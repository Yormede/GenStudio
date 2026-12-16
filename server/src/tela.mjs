// Tela engine (C++/CUDA MiniMax-H3 server) used as an alternative to ComfyUI for some apps.
// One tela process at a time; the LoRA and checkpoint are fixed at start, so a job that needs
// another configuration restarts the process (~20 s). Tela and ComfyUI never hold the GPU together.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawn, execFile } from 'node:child_process';
import { DIRS, config } from './config.mjs';
import { getSetting, setSetting } from './db.mjs';
import { applyTransform } from './apps.mjs';

const T = {
  exe: 'C:\\Users\\Ahmi\\Apps\\tela\\bin\\tela.exe',
  cwd: 'C:\\Users\\Ahmi\\Apps\\tela',
  port: 18765,
  ffmpeg: 'C:\\Users\\Ahmi\\Apps\\ffmpeg\\ffmpeg-master-latest-win64-gpl\\bin\\ffmpeg.exe',
  ffprobe: 'C:\\Users\\Ahmi\\Apps\\ffmpeg\\ffmpeg-master-latest-win64-gpl\\bin\\ffprobe.exe',
  textEncoder: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
  vramBudget: '22gb',
  ramBudget: '20gb',
  ...(config.tela || {}),
};
if (!Number.isInteger(T.port) || T.port < 1 || T.port > 65535) throw new Error('Port tela invalide');
const base = `http://127.0.0.1:${T.port}`;
const logFile = path.join(DIRS.logs, 'tela.log');

let proc = null;
let procKey = null;
let starting = null;
let gen = 0; // Incremented on stopTela() to abort any concurrent ensureTela()

let aliveCache = { at: 0, value: false, inflight: null };
export function resetTelaAliveCache() { aliveCache = { at: 0, value: false, inflight: null }; }

export const telaKey = (cfg) => JSON.stringify([cfg.checkpoint, cfg.lora || '']);
export function telaRuntime() {
  if (!proc || !procKey) return getSetting('tela_loaded', null);
  try {
    const [checkpoint, lora] = JSON.parse(procKey);
    return { checkpoint, lora: lora || '', key: procKey, at: proc.at || 0 };
  } catch { return null; }
}

export async function telaAlive(force = false) {
  const t = Date.now();
  if (!force && t - aliveCache.at < 2000) return aliveCache.value;
  if (!force && aliveCache.inflight) return aliveCache.inflight;
  const p = (async () => {
    try {
      const r = await fetch(`${base}/v1/models`, { signal: AbortSignal.timeout(2500) });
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

function killTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return Promise.resolve();
  return new Promise((res) => execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => res()));
}

function assertSafeArg(val, label) {
  if (typeof val !== 'string' || !val || val.startsWith('-') || /[\0\r\n]/.test(val)) {
    throw new Error(`argument tela invalide (${label})`);
  }
}

export async function stopTela() {
  gen++;
  const p = proc; proc = null; procKey = null;
  setSetting('tela_loaded', null);
  resetTelaAliveCache();
  if (p?.pid) await killTree(p.pid);
  // Orphans from a previous server run.
  await new Promise((res) => execFile('taskkill', ['/IM', 'tela.exe', '/F'], { windowsHide: true }, () => res()));
  for (let i = 0; i < 20 && (await telaAlive(true)); i++) await new Promise((r) => setTimeout(r, 500));
  resetTelaAliveCache();
}

export async function ensureTela(cfg, onStage = () => {}) {
  assertSafeArg(cfg?.checkpoint, 'checkpoint');
  if (cfg.lora) assertSafeArg(cfg.lora, 'lora');
  const key = telaKey(cfg);
  if (proc && procKey === key && (await telaAlive(true))) return true;
  if (starting) await starting.catch(() => {});
  if (proc && procKey === key && (await telaAlive(true))) return true;
  starting = (async () => {
    await stopTela();
    const myGen = gen;
    onStage('Démarrage de tela…');
    const args = ['serve', '--listen', `127.0.0.1:${T.port}`, '--checkpoint', cfg.checkpoint,
      '--text-encoder', T.textEncoder, '--vram-budget', T.vramBudget, '--ram-budget', T.ramBudget];
    if (cfg.lora) args.push('--lora', cfg.lora);
    const env = {
      ...process.env,
      COMFYUI_MODELS: config.modelsDir,
      TELA_FFMPEG: T.ffmpeg, TELA_FFPROBE: T.ffprobe,
      TELA_OUTPUT_DIR: path.join(DIRS.data, 'tela-output'),
    };
    const out = fs.openSync(logFile, 'a');
    let p;
    try {
      fs.writeSync(out, `\n=== ${new Date().toISOString()} tela ${args.join(' ')}\n`);
      p = spawn(T.exe, args, { cwd: T.cwd, env, stdio: ['ignore', out, out], windowsHide: true });
    } finally {
      try { fs.closeSync(out); } catch { /* ignore */ }
    }
    proc = p; procKey = key; proc.at = Date.now();
    setSetting('tela_loaded', { checkpoint: cfg.checkpoint, lora: cfg.lora || '', key, at: proc.at });
    p.on('error', (e) => {
      console.error('[tela] lancement impossible :', e.message);
      if (proc === p) { proc = null; procKey = null; setSetting('tela_loaded', null); }
      resetTelaAliveCache();
    });
    p.on('exit', (code) => {
      if (proc === p) { proc = null; procKey = null; setSetting('tela_loaded', null); }
      resetTelaAliveCache();
      console.log(`[tela] arrêt (code ${code})`);
    });
    const t0 = Date.now();
    while (Date.now() - t0 < 180e3) {
      if (gen !== myGen) {
        if (p.pid) await killTree(p.pid);
        throw new Error('Démarrage de tela annulé');
      }
      if (proc !== p) throw new Error('tela s’est arrêté au démarrage (voir logs/tela.log)');
      if (await telaAlive(true)) return true;
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('tela ne démarre pas (voir logs/tela.log)');
  })().finally(() => { starting = null; });
  return starting;
}

// ---- Manifest -> server config + HTTP request (streamed media refs) ----
// app.json: "engine": "tela", "tela": { "server": {...}, "request": {...} }
// input:    "tela": "fieldName"            value copied into the request
// media input: "tela": "first_frame", { "ref": true }, or { "array": "videos" | "audios" }
// "multiple": true keeps the ordered upload-id array from the manifest.
// option:   "tela": { "server": {...}, "request": {...} }   merged when the option is chosen
const MEDIA_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg',
};
const MEDIA_REF = Symbol('telaMediaRef');

function mediaDescriptor(meta) {
  const mime = meta.mime || MEDIA_MIME[path.extname(meta.path).toLowerCase()];
  if (!mime) throw new Error('type de fichier inconnu pour tela');
  return { [MEDIA_REF]: true, path: meta.path, mime, suffix: '' };
}

export function buildTela(app, params, uploads = {}) {
  const m = app.manifest;
  const server = { ...(m.tela?.server || {}) };
  const request = { ...(m.tela?.request || {}) };
  const refs = [];
  const addArray = (field, value) => { (request[field] ||= []).push(value); };
  for (const inp of m.inputs || []) {
    const v = params[inp.key];
    if (inp.type === 'select') {
      const opt = (inp.options || []).find((o) => o.value === v);
      if (opt?.tela?.server) Object.assign(server, opt.tela.server);
      if (opt?.tela?.request) Object.assign(request, opt.tela.request);
    }
    if (inp.type === 'image' || inp.type === 'video' || inp.type === 'audio') {
      const ids = inp.multiple ? (Array.isArray(v) ? v : []) : (v === undefined || v === null || v === '' ? [] : [v]);
      if (!ids.length || !inp.tela) continue;
      for (const id of ids) {
        const meta = uploads[id];
        if (!meta?.path) throw new Error(`fichier ${inp.label || inp.key} non transmis à tela`);
        const value = mediaDescriptor(meta);
        if (typeof inp.tela === 'string') request[inp.tela] = value;
        else if (inp.tela.ref === true) refs.push(value);
        else if (typeof inp.tela.array === 'string' && /^(videos|audios|refs|images)$/.test(inp.tela.array)) {
          if (inp.tela.array === 'refs') refs.push(value);
          else addArray(inp.tela.array, value);
        } else throw new Error(`mapping tela invalide pour ${inp.key}`);
      }
      continue;
    }
    if (typeof inp.tela === 'string' && v !== undefined && v !== null && v !== '') {
      if (inp.type === 'seed') {
        request[inp.tela] = v === -1 || v === '-1' ? crypto.randomInt(1, 2 ** 31) : v;
      } else {
        request[inp.tela] = inp.transform ? applyTransform(inp.transform, v) : v;
      }
    }
  }
  for (const inp of m.inputs || []) {
    if (typeof inp.tela !== 'string' || !inp.telaSuffixByFrame) continue;
    const suffix = inp.telaSuffixByFrame[String(request.frames)];
    const target = request[inp.tela];
    if (suffix && target && typeof target === 'object' && target[MEDIA_REF]) target.suffix += suffix;
    else if (suffix && typeof target === 'string') request[inp.tela] += suffix;
  }
  if (refs.length) request.refs = refs;
  if (request.seed === undefined) request.seed = crypto.randomInt(1, 2 ** 31);
  return { server, request };
}

// ---- Streaming JSON encoder with exact Content-Length for base64 media ----
// Reads media files in 48 KiB chunks (multiple of 3 bytes -> zero base64 padding seams),
// keeping Node.js RSS constant even when 9 images + 2 videos are attached.
export function measureTelaJson(val) {
  if (val && typeof val === 'object' && val[MEDIA_REF]) {
    const size = fs.statSync(val.path).size;
    const prefix = JSON.stringify(`data:${val.mime};base64,`).slice(0, -1);
    const suffix = JSON.stringify(val.suffix || '').slice(1);
    return Buffer.byteLength(prefix) + 4 * Math.ceil(size / 3) + Buffer.byteLength(suffix);
  }
  if (Array.isArray(val)) {
    let n = 2; // []
    for (let i = 0; i < val.length; i++) {
      if (i) n += 1;
      n += val[i] === undefined ? 4 : measureTelaJson(val[i]);
    }
    return n;
  }
  if (val && typeof val === 'object') {
    let n = 2; // {}
    let first = true;
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      if (!first) n += 1;
      first = false;
      n += Buffer.byteLength(JSON.stringify(k)) + 1 + measureTelaJson(v);
    }
    return n;
  }
  return Buffer.byteLength(JSON.stringify(val));
}

export async function* streamTelaJson(val) {
  if (val && typeof val === 'object' && val[MEDIA_REF]) {
    yield JSON.stringify(`data:${val.mime};base64,`).slice(0, -1);
    let carry = Buffer.alloc(0);
    const rs = fs.createReadStream(val.path, { highWaterMark: 49152 }); // 48 KiB (multiple of 3)
    for await (const chunk of rs) {
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const rem = buf.length % 3;
      const mainLen = buf.length - rem;
      if (mainLen > 0) yield buf.subarray(0, mainLen).toString('base64');
      carry = rem > 0 ? Buffer.from(buf.subarray(mainLen)) : Buffer.alloc(0);
    }
    if (carry.length > 0) yield carry.toString('base64');
    yield JSON.stringify(val.suffix || '').slice(1);
    return;
  }
  if (Array.isArray(val)) {
    yield '[';
    for (let i = 0; i < val.length; i++) {
      if (i) yield ',';
      if (val[i] === undefined) yield 'null';
      else yield* streamTelaJson(val[i]);
    }
    yield ']';
    return;
  }
  if (val && typeof val === 'object') {
    yield '{';
    let first = true;
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      if (!first) yield ',';
      first = false;
      yield JSON.stringify(k) + ':';
      yield* streamTelaJson(v);
    }
    yield '}';
    return;
  }
  yield JSON.stringify(val);
}

async function telaJSON(p, opts = {}) {
  const r = await fetch(base + p, { ...opts, signal: opts.signal || AbortSignal.timeout(30e3) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || `tela HTTP ${r.status}`);
  return j;
}

export async function submitTela(request, { isCancelled = () => false } = {}) {
  // /v1/models answers before the weights are loaded: retry while the server says it is loading.
  const t0 = Date.now();
  for (;;) {
    if (isCancelled()) throw Object.assign(new Error('Annulé'), { cancelled: true });
    try {
      const contentLength = measureTelaJson(request);
      const body = Readable.toWeb(Readable.from(streamTelaJson(request)));
      return await telaJSON('/v1/videos', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(contentLength) },
        body,
        duplex: 'half',
        signal: AbortSignal.timeout(120e3),
      });
    } catch (e) {
      if (isCancelled()) throw Object.assign(new Error('Annulé'), { cancelled: true });
      if (!/loading/i.test(e.message) || Date.now() - t0 > 240e3) throw e;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

export const pollTela = (id) => telaJSON(`/v1/videos/${id}`, { signal: AbortSignal.timeout(15e3) });

export async function cancelTela(id) {
  try { await fetch(`${base}/v1/videos/${id}`, { method: 'DELETE', signal: AbortSignal.timeout(5000) }); } catch { /* ignore */ }
}

export async function downloadTela(id, dest) {
  const r = await fetch(`${base}/v1/videos/${id}/content`, { signal: AbortSignal.timeout(300e3) });
  if (!r.ok) throw new Error(`téléchargement tela impossible (HTTP ${r.status})`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(dest));
}
