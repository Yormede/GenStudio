// Test réel V3 sur l'instance de développement uniquement.
// Prérequis : prod mise en pause par l'opérateur avant de lancer ce script.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const BASE = process.env.GS_BASE || 'http://127.0.0.1:8789';
const ROOT = path.resolve(process.env.GENSTUDIO_ROOT || 'C:/GenStudio-dev');
if (ROOT.toLowerCase() === path.resolve('C:/GenStudio').toLowerCase()) {
  throw new Error('Refus : ce test réel ne doit jamais être exécuté sur C:/GenStudio.');
}
process.env.GENSTUDIO_ROOT = ROOT;
const { config } = await import('../server/src/config.mjs');
const pw = fs.readFileSync(path.join(ROOT, 'secrets', 'selftest.pw'), 'utf8').trim();
let cookie = '';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ts = () => new Date().toISOString();
const log = (message) => console.error(`[${ts()}] ${message}`);

async function api(method, route, { body, raw = false } = {}) {
  const headers = { 'x-requested-with': 'genstudio' };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${BASE}${route}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  if (raw) return response;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${method} ${route} -> ${response.status} ${data.error || ''}`.trim());
  return data;
}

async function waitFor(description, check, timeoutMs, intervalMs = 2000) {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return { value, seconds: (Date.now() - started) / 1000 };
    if (Date.now() - started > timeoutMs) throw new Error(`Délai dépassé : ${description}`);
    await sleep(intervalMs);
  }
}

async function waitJob(id, timeoutMs = 20 * 60e3, onPoll = null) {
  const started = Date.now();
  let last = '';
  for (;;) {
    const { job } = await api('GET', `/api/jobs/${id}`);
    const line = `${job.status}${job.stage ? ` · ${job.stage}` : ''}`;
    if (line !== last) { log(`job #${id} ${line}`); last = line; }
    if (onPoll) await onPoll(job);
    if (['done', 'failed', 'cancelled'].includes(job.status)) return { job, wallSeconds: (Date.now() - started) / 1000 };
    if (Date.now() - started > timeoutMs) throw new Error(`Délai dépassé pour le job #${id}`);
    await sleep(3000);
  }
}

function ffprobe(file) {
  const exe = config.tela?.ffprobe || 'C:\\Users\\Ahmi\\Apps\\ffmpeg\\ffmpeg-master-latest-win64-gpl\\bin\\ffprobe.exe';
  const out = execFileSync(exe, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_frames,width,height,r_frame_rate:format=duration',
    '-of', 'json', file,
  ], { encoding: 'utf8' });
  return JSON.parse(out);
}

let llmTouched = false;
const summary = { base: BASE, root: ROOT };

try {
  log('connexion au compte de test');
  await api('POST', '/api/login', { body: { username: 'gs_selftest', password: pw } });

  await api('POST', '/api/admin/llm/stop').catch(() => {});
  await api('PUT', '/api/admin/llm/priority', { body: { priority: 'generations' } });
  const initialStatus = (await api('GET', '/api/llm/status')).status;
  summary.initialServerState = (await api('GET', '/api/status')).state;
  summary.initialLlmState = initialStatus.state;

  // 1) Rendu tela à la durée maximale retenue : 15 s = 362 images.
  {
    const reusedId = Number(process.env.V3_REUSE_TELA_JOB || 0);
    let id;
    let result;
    if (reusedId > 0) {
      log(`réutilisation du job tela terminé #${reusedId}`);
      id = reusedId;
      const { job } = await api('GET', `/api/jobs/${id}`);
      result = { job, wallSeconds: 0 };
    } else {
      log('création du job tela 15 s');
      ({ id } = await api('POST', '/api/jobs', { body: {
        appId: 'video-tela',
        params: {
          prompt: 'A calm mountain lake at sunrise, gentle ripples, fixed camera, soft wind and distant birds.',
          size: '864x480', duration: 15, lora: 'pika', model: 'int8', spark: 'on', seed: 424243,
        },
      } }));
      result = await waitJob(id, 20 * 60e3);
    }
    if (result.job.status !== 'done') throw new Error(`tela a échoué : ${result.job.error || result.job.status}`);
    const file = result.job.outputs.map((o) => path.join(ROOT, 'data', 'outputs', String(id), o.name)).find((p) => /\.mp4$/i.test(p));
    if (!file || !fs.existsSync(file)) throw new Error('Sortie vidéo tela introuvable');
    const probe = ffprobe(file);
    const stream = probe.streams?.[0] || {};
    const duration = Number(probe.format?.duration);
    if (Number(stream.nb_frames) !== 362) throw new Error(`Nombre d'images tela inattendu : ${stream.nb_frames}`);
    summary.tela = {
      jobId: id, status: 'done', wallSeconds: Math.round(result.wallSeconds * 10) / 10,
      runSeconds: Math.round(((result.job.finishedAt - result.job.startedAt) / 1000) * 10) / 10,
      requestedSeconds: result.job.params.duration, frames: Number(stream.nb_frames),
      duration: Math.round(duration * 1000) / 1000, width: stream.width, height: stream.height,
      fps: stream.r_frame_rate, bytes: fs.statSync(file).size, file: path.relative(ROOT, file).replaceAll('\\', '/'),
    };
  }

  // 2) Démarrage réel du LLM GPU rapide et vérification OpenAI.
  log('démarrage de qwen4-rapide sur le port 8081');
  llmTouched = true;
  const startAt = Date.now();
  await api('POST', '/api/admin/llm/start', { body: {
    profileId: 'qwen4-rapide',
    overrides: { ctx: 262144, kv: 'q8', mtp: 1, threads: 8, parallel: 1, port: 8081 },
  } });
  const ready = await waitFor('qwen4-rapide prêt', async () => {
    const status = (await api('GET', '/api/llm/status')).status;
    if (status.state === 'error') throw new Error(`LLM en erreur : ${status.error}`);
    return status.state === 'ready' ? status : null;
  }, 10 * 60e3, 2000);
  const modelsResponse = await fetch('http://127.0.0.1:8081/v1/models');
  if (!modelsResponse.ok) throw new Error(`/v1/models HTTP ${modelsResponse.status}`);
  const models = await modelsResponse.json();
  if (!models.data?.some((m) => m.id === 'qwen4')) throw new Error('Alias qwen4 absent de /v1/models');

  const chatResponse = await api('POST', '/api/llm/chat', { raw: true, body: {
    messages: [{ role: 'user', content: 'Réponds uniquement par OK.' }],
    temperature: 0, enableThinking: false, maxTokens: 32,
  } });
  if (!chatResponse.ok) throw new Error(`chat HTTP ${chatResponse.status}`);
  const reader = chatResponse.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let chatText = '';
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    buffer += decoder.decode(part.value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const chunk = JSON.parse(payload);
        chatText += chunk.choices?.[0]?.delta?.content || '';
      } catch { /* ligne non JSON */ }
    }
  }
  if (!chatText.trim()) throw new Error('Réponse de chat vide');
  summary.llm = {
    profileId: ready.value.profileId, state: ready.value.state,
    startupSeconds: Math.round(((Date.now() - startAt) / 1000) * 10) / 10,
    models: models.data.map((m) => m.id), chatText: chatText.trim().slice(0, 120),
  };

  // 3) Priorité LLM : le job reste en file, le LLM reste prêt.
  await api('PUT', '/api/admin/llm/priority', { body: { priority: 'llm' } });
  log('création du job image pendant que le LLM tourne');
  {
    const { id } = await api('POST', '/api/jobs', { body: {
      appId: 'image-turbo',
      params: {
        prompt: 'A small red ceramic cup on a wooden table, soft natural daylight, clean studio background.',
        aspect: '1:1 (Square)', size: '1', enhance: false, transparent: false, negative: '', seed: 424244,
      },
    } });
    await sleep(5000);
    const blockedJob = (await api('GET', `/api/jobs/${id}`)).job;
    const blockedRuntime = await api('GET', '/api/status');
    const blockedLlm = (await api('GET', '/api/llm/status')).status;
    if (blockedJob.status !== 'queued') throw new Error(`Job image non bloqué : ${blockedJob.status}`);
    if (blockedRuntime.activeJob) throw new Error('Un job actif existe alors que le LLM prioritaire tourne.');
    if (blockedLlm.state !== 'ready') throw new Error(`LLM non prêt pendant le blocage : ${blockedLlm.state}`);
    summary.arbitrationWait = {
      jobId: id, jobStatus: blockedJob.status, activeJob: null,
      llmState: blockedLlm.state, queueCount: blockedRuntime.queueCount,
      message: 'GPU occupé par le LLM',
    };

    await api('PUT', '/api/admin/llm/priority', { body: { priority: 'generations' } });
    let sawGenerationWhileLlmStopped = false;
    const result = await waitJob(id, 10 * 60e3, async (job) => {
      if (job.status === 'running') {
        const status = (await api('GET', '/api/status')).llm;
        if (status.state !== 'ready') sawGenerationWhileLlmStopped = true;
      }
    });
    if (result.job.status !== 'done') throw new Error(`Image échouée : ${result.job.error || result.job.status}`);
    if (!sawGenerationWhileLlmStopped) throw new Error('Le LLM n’a pas été arrêté pendant le rendu image.');
    const image = result.job.outputs.find((o) => o.kind === 'image');
    if (!image) throw new Error('Sortie image absente');
    const imageFile = path.join(ROOT, 'data', 'outputs', String(id), image.name);
    if (!fs.existsSync(imageFile) || fs.statSync(imageFile).size < 1024) throw new Error('Fichier image invalide');

    const resumed = await waitFor('reprise automatique de qwen4-rapide', async () => {
      const status = (await api('GET', '/api/llm/status')).status;
      if (status.state === 'error') throw new Error(`Reprise LLM en erreur : ${status.error}`);
      return status.state === 'ready' ? status : null;
    }, 8 * 60e3, 2000);
    if (resumed.value.profileId !== 'qwen4-rapide') throw new Error(`Mauvais profil repris : ${resumed.value.profileId}`);
    summary.image = {
      jobId: id, status: 'done', wallSeconds: Math.round(result.wallSeconds * 10) / 10,
      runSeconds: Math.round(((result.job.finishedAt - result.job.startedAt) / 1000) * 10) / 10,
      bytes: fs.statSync(imageFile).size, file: path.relative(ROOT, imageFile).replaceAll('\\', '/'),
    };
    summary.arbitrationPreempt = {
      llmStoppedDuringGeneration: sawGenerationWhileLlmStopped,
      resumedProfile: resumed.value.profileId,
      resumeSeconds: Math.round(resumed.seconds * 10) / 10,
    };
  }

  await api('POST', '/api/admin/llm/stop');
  const stopped = await waitFor('arrêt du LLM', async () => {
    const status = (await api('GET', '/api/llm/status')).status;
    return status.state === 'stopped' ? status : null;
  }, 30e3, 1000);
  summary.llmStopped = stopped.value.state;
  await api('PUT', '/api/admin/llm/priority', { body: { priority: 'generations' } });
  summary.ok = true;
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  summary.ok = false;
  summary.error = error.message;
  try {
    if (llmTouched) await api('POST', '/api/admin/llm/stop');
    await api('PUT', '/api/admin/llm/priority', { body: { priority: 'generations' } });
  } catch { /* nettoyage best effort */ }
  try {
    const status = (await api('GET', '/api/llm/status')).status;
    summary.llmLogs = (status.logs || []).slice(-8);
  } catch { /* ignore */ }
  console.error(JSON.stringify(summary, null, 2));
  process.exitCode = 1;
}
