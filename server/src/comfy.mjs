// Dedicated headless ComfyUI process + HTTP/WS client + GPU telemetry.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config, DIRS } from './config.mjs';
import { clearComfyRuntime } from './runtime.mjs';

export const bus = new EventEmitter();
bus.setMaxListeners(200);

const C = config.comfy;
if (!Number.isInteger(C.port) || C.port < 1 || C.port > 65535) throw new Error('Port ComfyUI invalide');
export const comfyURL = `http://127.0.0.1:${C.port}`;
let proc = null;
let starting = null;
let gen = 0; // Incremented on stopComfy() to abort any concurrent startComfy()
const logFile = path.join(DIRS.logs, 'comfy.log');

let aliveCache = { at: 0, value: false, inflight: null };
export function resetComfyAliveCache() { aliveCache = { at: 0, value: false, inflight: null }; }

export async function comfyAlive(force = false) {
  const t = Date.now();
  if (!force && t - aliveCache.at < 2000) return aliveCache.value;
  if (!force && aliveCache.inflight) return aliveCache.inflight;
  const p = (async () => {
    try {
      const r = await fetch(`${comfyURL}/system_stats`, { signal: AbortSignal.timeout(2500) });
      aliveCache = { at: Date.now(), value: r.ok, inflight: null };
      return r.ok;
    } catch {
      aliveCache = { at: Date.now(), value: false, inflight: null };
      return false;
    }
  })();
  aliveCache.inflight = p;
  return p;
}

export async function startComfy() {
  if (await comfyAlive(true)) return true;
  if (starting) return starting;
  const myGen = gen;
  starting = (async () => {
    clearComfyRuntime();
    fs.mkdirSync(path.join(DIRS.comfyIO, 'input'), { recursive: true });
    fs.mkdirSync(path.join(DIRS.comfyIO, 'output'), { recursive: true });
    if (gen !== myGen) throw new Error('Démarrage de ComfyUI annulé');
    const args = ['-s', 'main.py', '--listen', '127.0.0.1', '--port', String(C.port),
      '--extra-model-paths-config', C.modelPaths,
      '--input-directory', path.join(DIRS.comfyIO, 'input'),
      '--output-directory', path.join(DIRS.comfyIO, 'output'),
      ...C.extraArgs];
    const out = fs.openSync(logFile, 'a');
    let child;
    try {
      child = spawn(C.python, args, { cwd: C.installDir, stdio: ['ignore', out, out], windowsHide: true });
    } finally {
      try { fs.closeSync(out); } catch { /* ignore */ }
    }
    proc = child;
    child.on('error', (e) => { console.error('[comfy] lancement impossible :', e.message); if (proc === child) proc = null; });
    child.on('exit', (code) => {
      console.log(`[comfy] arrêt (code ${code})`);
      if (proc === child) proc = null;
      resetComfyAliveCache();
      bus.emit('comfy', { alive: false });
    });
    bus.emit('comfy', { alive: false, starting: true });
    const t0 = Date.now();
    while (Date.now() - t0 < 240e3) {
      if (gen !== myGen) {
        if (child.pid) await run('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {});
        throw new Error('Démarrage de ComfyUI annulé');
      }
      if (await comfyAlive(true)) { bus.emit('comfy', { alive: true }); return true; }
      if (proc !== child) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error('ComfyUI ne démarre pas (voir logs/comfy.log)');
  })().finally(() => { starting = null; });
  return starting;
}

export async function stopComfy() {
  gen++;
  clearComfyRuntime();
  resetComfyAliveCache();
  try { ws?.close(); } catch { /* ignore */ }
  ws = null;
  // Kill our process tree; also any orphan still bound to our port.
  const pids = new Set();
  if (Number.isInteger(proc?.pid) && proc.pid > 0) pids.add(proc.pid);
  try {
    const out = await run('powershell', ['-NoProfile', '-Command',
      `(Get-NetTCPConnection -LocalPort ${C.port} -State Listen -ErrorAction SilentlyContinue).OwningProcess`]);
    out.split(/\s+/).filter(Boolean).forEach((p) => {
      const n = Number(p);
      if (Number.isInteger(n) && n > 0) pids.add(n);
    });
  } catch { /* ignore */ }
  for (const pid of pids) { try { await run('taskkill', ['/PID', String(pid), '/T', '/F']); } catch { /* gone */ } }
  proc = null;
  resetComfyAliveCache();
  bus.emit('comfy', { alive: false });
}

function run(cmd, args) {
  return new Promise((res, rej) => execFile(cmd, args, { windowsHide: true, timeout: 20e3 },
    (e, stdout) => (e ? rej(e) : res(String(stdout)))));
}

// ---- API helpers ----------------------------------------------------------
export async function comfyJSON(p, opts = {}) {
  const r = await fetch(comfyURL + p, { ...opts, signal: opts.signal || AbortSignal.timeout(30e3) });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!r.ok) {
    const err = new Error(typeof body === 'object' ? summarizeComfyError(body) : String(body).slice(0, 500));
    err.status = r.status; err.body = body; throw err;
  }
  return body;
}

function summarizeComfyError(b) {
  const parts = [b?.error?.message || 'Erreur ComfyUI'];
  for (const [id, ne] of Object.entries(b?.node_errors || {})) {
    for (const e of ne.errors || []) parts.push(`#${id} ${ne.class_type}: ${e.message} ${e.details || ''}`.trim());
  }
  return parts.join(' | ').slice(0, 1500);
}

export async function uploadToComfy(filePath, name) {
  const fd = new FormData();
  const buf = await fs.promises.readFile(filePath);
  fd.append('image', new Blob([buf]), name);
  fd.append('overwrite', 'true');
  const r = await comfyJSON('/upload/image', { method: 'POST', body: fd, signal: AbortSignal.timeout(120e3) });
  return r.subfolder ? `${r.subfolder}/${r.name}` : r.name;
}

export async function downloadFromComfy(file, destPath) {
  const q = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || '', type: file.type || 'output' });
  const r = await fetch(`${comfyURL}/view?${q}`, { signal: AbortSignal.timeout(300e3) });
  if (!r.ok) throw new Error(`téléchargement ${file.filename} : HTTP ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(destPath));   // streamed: no full video in RAM
}

// ---- WebSocket progress stream --------------------------------------------
export const CLIENT_ID = 'genstudio-' + Math.random().toString(36).slice(2);
let ws = null;
export function connectWS() {
  if (ws && ws.readyState <= 1) return;
  try {
    ws = new WebSocket(`ws://127.0.0.1:${C.port}/ws?clientId=${CLIENT_ID}`);
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;           // binary = previews, ignored
      try { const m = JSON.parse(ev.data); bus.emit('comfy-msg', m); } catch { /* ignore */ }
    };
    ws.onclose = () => { ws = null; };
    ws.onerror = () => { try { ws?.close(); } catch { /* ignore */ } };
  } catch { ws = null; }
}

// ---- GPU telemetry (nvidia-smi) --------------------------------------------
export let gpu = null;
const GPU_FIELDS = 'name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw,power.limit,clocks.sm,clocks.mem,fan.speed,pcie.link.gen.current,pcie.link.width.current';
let gpuTimer = null;
let csvPath = null;

export function startGpuMonitor(getActiveJob) {
  let inFlight = false;
  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const out = await run('nvidia-smi', [`--query-gpu=${GPU_FIELDS}`, '--format=csv,noheader,nounits']);
      const v = out.trim().split('\n')[0].split(',').map((s) => s.trim());
      gpu = {
        name: v[0], temp: +v[1], util: +v[2], memUsed: +v[3], memTotal: +v[4], power: +v[5], powerLimit: +v[6],
        smClock: +v[7], memClock: +v[8], fan: v[9] === '[N/A]' ? null : +v[9], pcieGen: +v[10], pcieWidth: +v[11], at: Date.now(),
      };
      bus.emit('gpu', gpu);
      const job = getActiveJob();
      const day = new Date().toISOString().slice(0, 10);
      const p = path.join(DIRS.logs, `gpu_${day}.csv`);
      if (p !== csvPath && !fs.existsSync(p)) {
        await fs.promises.writeFile(p, 'iso,job_id,app,' + GPU_FIELDS.replaceAll('.', '_') + '\n');
      }
      csvPath = p;
      await fs.promises.appendFile(p, `${new Date().toISOString()},${job?.id ?? ''},${job?.app_id ?? ''},${v.join(',')}\n`);
    } catch { gpu = null; }
    finally { inFlight = false; }
  };
  // Green polling: 2 s while a job runs or an admin watches the GPU panel, else 30 s.
  let last = 0;
  const loop = () => {
    const fast = getActiveJob() || bus.listenerCount('gpu') > 0;
    if (Date.now() - last >= (fast ? 2000 : 30000)) { last = Date.now(); tick(); }
    gpuTimer = setTimeout(loop, 1000);
  };
  loop();
  return () => clearTimeout(gpuTimer);
}
