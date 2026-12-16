// Single-GPU queue worker: picks the highest-priority job, runs it on ComfyUI or tela, stores outputs.
import fs from 'node:fs';
import path from 'node:path';
import { db, now, getSetting, setSetting, audit } from './db.mjs';
import { DIRS } from './config.mjs';
import { getApp, buildPrompt, collectOutputs, MEDIA_TYPES } from './apps.mjs';
import {
  bus, startComfy, stopComfy, comfyAlive, comfyJSON, uploadToComfy, downloadFromComfy, connectWS, CLIENT_ID,
} from './comfy.mjs';
import { ensureTela, stopTela, buildTela, submitTela, pollTela, cancelTela, downloadTela } from './tela.mjs';
import { noteComfyPrompt } from './runtime.mjs';
import {
  llmPriority, gpuLlmActive, llmGpuReserved, deferGpuLlmForGeneration, canResumeDeferredLlm, resumeDeferredLlm, stopLlm,
} from './llm.mjs';
import { generationArbitration, shouldResumeLlm } from './gpu-arbitration.mjs';

// Server states: online (runs jobs) | paused (keeps queue, ComfyUI stays loaded) | offline (ComfyUI killed, VRAM free)
export const getState = () => getSetting('server_state', 'online');
let active = null; // { job, promptId, telaId, cancelled, engine }
let busy = false;
export const activeJob = () => active?.job || null;
export const isWorkerBusy = () => busy;

export function hasQueuedTelaJob() {
  const job = nextJob();
  return !!(job && getApp(job.app_id)?.manifest.engine === 'tela');
}

export function sanitizeJobError(msg) {
  return String(msg || 'Erreur inconnue')
    .replace(/[A-Za-z]:\\(?:Users|GenStudio)[^\s"'|,)]+/gi, '[chemin]')
    .slice(0, 1500);
}

export async function setState(state, actorId = null) {
  if (!['online', 'paused', 'offline'].includes(state)) throw Object.assign(new Error('état invalide'), { status: 400 });
  setSetting('server_state', state);
  audit(actorId, 'server.state', state);
  if (state === 'offline') {
    if (active) await interruptActive('Serveur coupé (mode jeu)', true);
    await stopComfy();
    await stopTela();
    await stopLlm();
  }
  emitQueue();
  return state;
}

export function queueSnapshot() {
  const rows = db.prepare(`SELECT j.id, j.user_id, j.app_id, j.status, j.priority, j.used_joker, j.progress, j.stage,
      j.created_at, j.started_at, j.params, u.username, u.display_name
    FROM jobs j JOIN users u ON u.id = j.user_id
    WHERE j.status IN ('queued','running') ORDER BY (j.status='running') DESC, j.priority DESC, j.created_at`).all();
  const avg = getSetting('app_durations', {});
  let eta = 0;
  return rows.map((r, i) => {
    const est = avg[r.app_id] || getApp(r.app_id)?.manifest.estSeconds || 60;
    let remaining = est;
    if (r.status === 'running' && r.started_at) remaining = Math.max(5, est - (now() - r.started_at) / 1000);
    eta += remaining;
    return { ...r, params: JSON.parse(r.params), position: i, etaSeconds: Math.round(eta) };
  });
}

let emitTimer = null;
export function emitQueue() {
  clearTimeout(emitTimer);
  emitTimer = setTimeout(() => bus.emit('queue', { state: getState(), jobs: queueSnapshot() }), 150);
}

function nextJob() {
  return db.prepare(`SELECT * FROM jobs WHERE status='queued' ORDER BY priority DESC, created_at LIMIT 1`).get();
}

function setJob(id, fields) {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => fields[k]), id);
}

export async function interruptActive(reason, requeue = false) {
  if (!active) return;
  const cur = active;
  cur.cancelled = { reason, requeue };
  if (cur.engine === 'tela') {
    if (cur.telaId) await cancelTela(cur.telaId);
    await stopTela();   // frees the GPU at once whatever the server does with the cancel
    return cur.job.id;
  }
  try { await comfyJSON('/interrupt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt_id: cur.promptId }) }); } catch { /* ignore */ }
  try { if (cur.promptId) await comfyJSON('/queue', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ delete: [cur.promptId] }) }); } catch { /* ignore */ }
  return cur.job.id;
}

async function runJob(job) {
  const app = getApp(job.app_id);
  if (!app) throw new Error(`app inconnue ${job.app_id}`);
  const params = JSON.parse(job.params);

  // Upload user files to ComfyUI input dir.
  const uploadMeta = verifiedUploads(app, params, job.user_id);
  const uploads = {};
  for (const [id, meta] of Object.entries(uploadMeta)) {
    if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
    uploads[id] = await uploadToComfy(meta.path, `gs_${id}${path.extname(meta.path)}`);
  }
  if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
  const { prompt, resolved } = buildPrompt(app, params, { uploads, uploadMeta, prefix: `genstudio/job_${job.id}` });
  setJob(job.id, { params: JSON.stringify(resolved), stage: 'Envoi à ComfyUI' });
  emitQueue();

  connectWS();
  const res = await comfyJSON('/prompt', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, client_id: CLIENT_ID }),
  });
  noteComfyPrompt(prompt, job.app_id);
  active.promptId = res.prompt_id;
  setJob(job.id, { comfy_prompt_id: res.prompt_id });
  if (active.cancelled) {   // cancelled while uploading / posting
    await interruptActive(active.cancelled.reason, active.cancelled.requeue);
    throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
  }

  const total = Object.keys(prompt).length;
  const doneNodes = new Set();
  let lastProgressWrite = 0;
  const onMsg = (m) => {
    const d = m.data || {};
    if (d.prompt_id && d.prompt_id !== res.prompt_id) return;
    if (m.type === 'executing' && d.node) {
      doneNodes.add(d.node);
      const cls = prompt[d.node]?.class_type || d.node;
      setJob(job.id, { stage: cls, progress: Math.min(0.99, doneNodes.size / total) });
      emitQueue();
    } else if (m.type === 'progress' && d.max) {
      const cls = prompt[d.node]?.class_type || 'Génération';
      const t = Date.now();
      if (t - lastProgressWrite >= 500 || d.value === d.max) {
        lastProgressWrite = t;
        setJob(job.id, { stage: `${cls} ${d.value}/${d.max}`, progress: Math.min(0.99, d.value / d.max) });
      }
      bus.emit('progress', { jobId: job.id, value: d.value, max: d.max, stage: cls });
    }
  };
  bus.on('comfy-msg', onMsg);
  try {
    // Poll history (robust even if the WS drops).
    const t0 = Date.now();
    const maxMs = (app.manifest.timeoutMinutes || 60) * 60e3;
    let failures = 0;
    for (;;) {
      if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
      await new Promise((r) => setTimeout(r, 2000));
      let h = {};
      try { h = await comfyJSON(`/history/${res.prompt_id}`); failures = 0; }
      catch { if (++failures >= 5 && !(await comfyAlive(true))) throw new Error('ComfyUI s’est arrêté pendant le rendu (VRAM ?)'); }
      const entry = h[res.prompt_id];
      if (entry?.status?.completed || entry?.status?.status_str === 'success') return { entry, resolved };
      if (entry?.status?.status_str === 'error') {
        const msg = entry.status.messages?.find((x) => x[0] === 'execution_error')?.[1];
        throw new Error(msg ? `${msg.node_type}: ${msg.exception_message}`.slice(0, 1500) : 'Erreur d’exécution ComfyUI');
      }
      if (Date.now() - t0 > maxMs) throw new Error('Délai dépassé');
    }
  } catch (e) {
    // Make sure ComfyUI stops working on this prompt whatever the failure.
    try { await comfyJSON('/interrupt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt_id: res.prompt_id }) }); } catch { /* ignore */ }
    throw e;
  } finally { bus.off('comfy-msg', onMsg); }
}

function verifiedUploads(app, params, userId) {
  const uploads = {};
  for (const inp of app.manifest.inputs || []) {
    if (!MEDIA_TYPES.has(inp.type)) continue;
    const values = inp.multiple ? (params[inp.key] || []) : [params[inp.key]];
    for (const id of values) {
      if (!id) continue;
      const meta = db.prepare('SELECT * FROM uploads WHERE id = ?').get(id);
      if (!meta) throw new Error(`fichier ${inp.label} introuvable`);
      if (meta.user_id !== userId) throw new Error('fichier non autorisé');
      if (meta.kind !== inp.type) throw new Error(`type de fichier incorrect pour ${inp.label}`);
      if (!fs.existsSync(meta.path)) throw new Error(`fichier ${inp.label} manquant sur le disque`);
      uploads[id] = meta;
    }
  }
  return uploads;
}

async function runTelaJob(job, app) {
  const params = JSON.parse(job.params);
  const uploadMeta = verifiedUploads(app, params, job.user_id);
  const { server, request } = buildTela(app, params, uploadMeta);
  setJob(job.id, { params: JSON.stringify({ ...params, seed: request.seed }), stage: 'Préparation (tela)' }); emitQueue();
  if (await comfyAlive(true)) { setJob(job.id, { stage: 'Libération du GPU (ComfyUI)' }); emitQueue(); await stopComfy(); }
  await ensureTela(server, (st) => { setJob(job.id, { stage: st }); emitQueue(); });
  if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
  const v = await submitTela(request, { isCancelled: () => !!active?.cancelled });
  active.telaId = v.id;
  setJob(job.id, { comfy_prompt_id: `tela:${v.id}` });
  if (active.cancelled) {
    await cancelTela(v.id);
    throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
  }
  const t0 = Date.now();
  const maxMs = (app.manifest.timeoutMinutes || 60) * 60e3;
  let failures = 0;
  for (;;) {
    if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
    await new Promise((r) => setTimeout(r, 2000));
    let st;
    try { st = await pollTela(v.id); failures = 0; }
    catch (e) {
      if (active.cancelled) throw Object.assign(new Error(active.cancelled.reason), { cancelled: true });
      if (++failures >= 5) throw new Error(`tela ne répond plus : ${e.message}`);
      continue;
    }
    if (st.status === 'completed') break;
    if (st.status === 'failed' || st.error) throw new Error(`tela : ${st.error?.message || st.error || 'échec'}`.slice(0, 1500));
    const prog = typeof st.progress === 'number' ? Math.min(0.99, st.progress > 1 ? st.progress / 100 : st.progress) : 0;
    setJob(job.id, { stage: `Génération (tela) ${Math.round(prog * 100)} %`, progress: prog }); emitQueue();
    if (Date.now() - t0 > maxMs) { await cancelTela(v.id); throw new Error('Délai dépassé'); }
  }
  setJob(job.id, { stage: 'Récupération des fichiers', progress: 0.995 }); emitQueue();
  const dir = path.join(DIRS.outputs, String(job.id));
  fs.mkdirSync(dir, { recursive: true });
  const name = `job_${job.id}_tela.mp4`;
  await downloadTela(v.id, path.join(dir, name));
  return [{ name, kind: 'video', size: fs.statSync(path.join(dir, name)).size }];
}

async function storeOutputs(job, entry) {
  const dir = path.join(DIRS.outputs, String(job.id));
  fs.mkdirSync(dir, { recursive: true });
  const files = collectOutputs(entry).filter((f) => f.type === 'output');
  const saved = [];
  for (const f of files) {
    const safe = path.basename(f.filename).replace(/[^\w.\-]/g, '_');
    await downloadFromComfy(f, path.join(dir, safe));
    const ext = path.extname(safe).toLowerCase();
    const kind = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? 'image'
      : ['.mp4', '.webm', '.mov', '.mkv'].includes(ext) ? 'video'
      : ['.glb', '.gltf', '.obj', '.fbx', '.stl', '.usdz', '.ply'].includes(ext) ? '3d'
      : ['.wav', '.mp3', '.flac', '.ogg'].includes(ext) ? 'audio' : 'file';
    saved.push({ name: safe, kind, size: fs.statSync(path.join(dir, safe)).size });
  }
  return saved;
}

function recordDuration(appId, seconds) {
  const avg = getSetting('app_durations', {});
  avg[appId] = Math.round(avg[appId] ? avg[appId] * 0.7 + seconds * 0.3 : seconds);
  setSetting('app_durations', avg);
}

export function startWorker() {
  // Jobs left "running" by a crash go back to the queue.
  db.prepare(`UPDATE jobs SET status='queued', progress=0, stage=NULL WHERE status='running'`).run();
  let startFailures = 0;
  setInterval(async () => {
    if (busy || active || getState() !== 'online') return;
    const job = nextJob();
    if (!job) {
      if (!shouldResumeLlm({ canResume: canResumeDeferredLlm(), priority: llmPriority(), queued: false })) return;
      busy = true;
      try {
        await resumeDeferredLlm({ allowGpu: () => true });
      } catch (e) {
        console.error('[llm] reprise impossible :', e.message);
      } finally {
        busy = false;
      }
      return;
    }
    if (llmGpuReserved()) return;
    busy = true;
    try {
      const app = getApp(job.app_id);
      const isTela = app?.manifest.engine === 'tela';
      const arbitration = generationArbitration({ gpuLlmActive: gpuLlmActive(), priority: llmPriority() });
      if (arbitration === 'wait') return;
      if (arbitration === 'stop-llm') {
        setJob(job.id, { stage: 'Libération du GPU (LLM)' });
        emitQueue();
        await deferGpuLlmForGeneration();
        if (gpuLlmActive()) return;
      }
      if (!isTela && !(await comfyAlive(true))) {
        await stopTela();   // tela and ComfyUI never share the GPU
        setJob(job.id, { stage: 'Démarrage de ComfyUI…' }); emitQueue();
        await startComfy();
      }
      // Re-check: state may have changed while ComfyUI was starting.
      if (getState() !== 'online') return;
      const t = now();
      // The job may have been cancelled/edited while ComfyUI was starting: only run it if still queued, with fresh params.
      const upd = db.prepare(`UPDATE jobs SET status='running', started_at=?, progress=0, stage='Préparation' WHERE id=? AND status='queued'`).run(t, job.id);
      if (!upd.changes) return;
      const fresh = db.prepare('SELECT * FROM jobs WHERE id = ?').get(job.id);
      active = { job: fresh, promptId: null, telaId: null, cancelled: null, engine: isTela ? 'tela' : 'comfy' };
      emitQueue();
      try {
        let outputs;
        if (isTela) outputs = await runTelaJob(active.job, app);
        else {
          const { entry } = await runJob(active.job);
          setJob(job.id, { stage: 'Récupération des fichiers', progress: 0.995 }); emitQueue();
          outputs = await storeOutputs(job, entry);
        }
        const secs = (now() - t) / 1000;
        setJob(job.id, { status: 'done', progress: 1, stage: null, outputs: JSON.stringify(outputs), finished_at: now() });
        recordDuration(job.app_id, secs);
        bus.emit('job-done', { jobId: job.id, userId: job.user_id });
      } catch (e) {
        const cancelInfo = active?.cancelled;
        if ((e.cancelled || cancelInfo) && cancelInfo?.requeue) {
          setJob(job.id, { status: 'queued', progress: 0, stage: null, started_at: null });
        } else if (e.cancelled || cancelInfo) {
          setJob(job.id, { status: 'cancelled', stage: null, error: cancelInfo?.reason || e.message, finished_at: now() });
        } else {
          console.error(`[job ${job.id}]`, e.message);
          setJob(job.id, { status: 'failed', stage: null, error: sanitizeJobError(e.message), finished_at: now() });
        }
      } finally { active = null; emitQueue(); }
    } catch (e) {
      console.error('[worker]', e.message);
      startFailures++;
      setJob(job.id, { stage: `En attente : ${sanitizeJobError(e.message)}`.slice(0, 300) }); emitQueue();
      // Exponential backoff (10 s → 5 min) so a broken ComfyUI is not relaunched in a tight loop.
      await new Promise((r) => setTimeout(r, Math.min(300e3, 10e3 * 2 ** (startFailures - 1))));
      return;
    } finally { busy = false; }
    startFailures = 0;
  }, 1000);
}
