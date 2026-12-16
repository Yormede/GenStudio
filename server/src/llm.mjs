// Local RustingStrata LLM launcher and OpenAI-compatible chat proxy.
// Only the process spawned by this GenStudio instance is stopped, and only by PID.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { config, DIRS } from './config.mjs';
import { getSetting, setSetting } from './db.mjs';
import { comfyAlive, stopComfy } from './comfy.mjs';
import { stopTela, telaAlive } from './tela.mjs';

const L = config.llm || {};
const ROOT = path.resolve(L.root || 'C:\\Users\\Ahmi\\Documents\\LocalLLM');
const EXE = path.isAbsolute(L.exe || '') ? L.exe : path.join(ROOT, L.exe || 'rustingstrata.exe');
const PROFILES_FILE = path.resolve(L.profilesFile || path.join(process.cwd(), 'server', 'llm-profiles.json'));
const LOG_FILE = path.join(DIRS.logs, 'llm.log');
const DEFAULT_PORT = Number.isInteger(Number(L.port)) ? Number(L.port) : 8080;
const STARTUP_MS = Math.max(30, Number(L.startupTimeoutSeconds) || 900) * 1000;
const KV_VALUES = new Set(['f16', 'q8', 'q4', 'q2']);

let child = null;
let resumeTarget = null;
let expectedStop = false;
let gpuReservation = false;
let startInProgress = false;

let runtime = {
  state: 'stopped',
  profileId: null,
  profileName: null,
  hardware: null,
  pid: null,
  startedAt: null,
  readyAt: null,
  error: null,
  port: DEFAULT_PORT,
  overrides: null,
  deferred: false,
};

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function configuredPort() {
  return Number.isInteger(DEFAULT_PORT) && DEFAULT_PORT >= 1 && DEFAULT_PORT <= 65535 ? DEFAULT_PORT : 8080;
}

function profileFile(profile) {
  return path.resolve(ROOT, profile.model);
}

function pleFile(profile) {
  return profile.ple ? path.resolve(ROOT, profile.ple) : null;
}

function profileAvailable(profile) {
  const missing = [];
  if (!fs.existsSync(profileFile(profile))) missing.push(profile.model);
  if (profile.ple && !fs.existsSync(pleFile(profile))) missing.push(profile.ple);
  if (!fs.existsSync(EXE)) missing.push(path.basename(EXE));
  return missing.length
    ? { ok: false, reason: `Fichier${missing.length > 1 ? 's' : ''} manquant${missing.length > 1 ? 's' : ''} : ${missing.join(', ')}` }
    : { ok: true };
}

function readProfilesFile() {
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8')); }
  catch (e) { throw bad(`Profils LLM illisibles : ${e.message}`, 500); }
  if (!parsed || !Array.isArray(parsed.profiles)) throw bad('Format des profils LLM invalide', 500);
  return parsed.profiles;
}

function normalizeProfile(profile) {
  const available = profileAvailable(profile);
  return {
    id: profile.id,
    name: profile.name,
    usage: profile.usage,
    hardware: profile.hardware,
    model: profile.model,
    ple: profile.ple || null,
    ctx: profile.ctx,
    kv: profile.kv,
    mtp: profile.mtp,
    threads: profile.threads,
    parallel: profile.parallel,
    port: configuredPort(),
    alias: profile.alias || 'qwen4',
    speed: profile.speed,
    vramGB: profile.vramGB,
    limits: {
      ctxMin: profile.limits?.ctxMin ?? 1024,
      ctxMax: profile.limits?.ctxMax ?? profile.ctx,
      mtpMin: 0,
      mtpMax: profile.hardware === 'cpu' ? 0 : (profile.limits?.mtpMax ?? 0),
      threadsMin: 1,
      threadsMax: Math.max(1, os.cpus().length),
      parallelMin: 1,
      parallelMax: profile.limits?.parallelMax ?? 1,
      portMin: 1,
      portMax: 65535,
      kv: [...KV_VALUES],
    },
    available: available.ok,
    reason: available.ok ? null : available.reason,
  };
}

export function listLlmProfiles() {
  return readProfilesFile().map(normalizeProfile);
}

function profileById(profileId) {
  return readProfilesFile().find((p) => p.id === profileId);
}

export function llmPriority() {
  return getSetting('llm_priority', 'generations') === 'llm' ? 'llm' : 'generations';
}

export function setLlmPriority(priority) {
  if (!['generations', 'llm'].includes(priority)) throw bad('Priorité LLM invalide');
  setSetting('llm_priority', priority);
  return priority;
}

function integerIn(value, fallback, min, max, label) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n)) throw bad(`${label} : entier attendu`);
  if (n < min || n > max) throw bad(`${label} : de ${min} à ${max}`);
  return n;
}

function cleanOverrides(profile, raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('Réglages avancés invalides');
  const limits = profile.limits || {};
  const hardware = profile.hardware === 'cpu' ? 'cpu' : 'gpu';
  const kv = raw.kv === undefined || raw.kv === '' ? profile.kv : String(raw.kv);
  if (!KV_VALUES.has(kv)) throw bad('Format KV invalide (f16, q8, q4 ou q2)');
  return {
    ctx: integerIn(raw.ctx, profile.ctx, limits.ctxMin ?? 1024, limits.ctxMax ?? profile.ctx, 'Contexte'),
    kv,
    mtp: integerIn(raw.mtp, hardware === 'cpu' ? 0 : profile.mtp, 0, hardware === 'cpu' ? 0 : (limits.mtpMax ?? 0), 'MTP'),
    threads: integerIn(raw.threads, profile.threads, 1, Math.max(1, os.cpus().length), 'Threads'),
    parallel: integerIn(raw.parallel, profile.parallel, 1, limits.parallelMax ?? 4, 'Parallèle'),
    port: integerIn(raw.port, configuredPort(), 1, 65535, 'Port'),
  };
}

function buildArgs(profile, settings, gpu) {
  const args = ['serve', '--model', profileFile(profile)];
  if (gpu) args.push('--gpu', '--backend', 'cuda', '--device', '0');
  else args.push('--fast-cpu');
  args.push(
    '--ctx', String(settings.ctx),
    '--kv', settings.kv,
    '--cache-ram', '0',
    '--threads', String(settings.threads),
    '--parallel', String(settings.parallel),
    '--ram-margin', '4096',
  );
  if (gpu) args.push('--mtp', String(settings.mtp));
  if (profile.ple) args.push('--ple', pleFile(profile));
  args.push('--alias', profile.alias || 'qwen4', '--addr', `127.0.0.1:${settings.port}`);
  return args;
}

function appendLogHeader(profile, settings) {
  fs.mkdirSync(DIRS.logs, { recursive: true });
  fs.appendFileSync(LOG_FILE,
    `\n=== ${new Date().toISOString()} llm ${profile.id} ${profile.hardware} ctx=${settings.ctx} kv=${settings.kv} mtp=${settings.mtp} threads=${settings.threads} parallel=${settings.parallel} port=${settings.port}\n`);
}

function killPid(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return Promise.resolve();
  if (process.platform === 'win32') {
    return new Promise((resolve) => execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
  }
  return new Promise((resolve) => {
    try { process.kill(pid, 'SIGTERM'); } catch { /* déjà arrêté */ }
    resolve();
  });
}

function logTail(lines = 24) {
  try {
    const stat = fs.statSync(LOG_FILE);
    const start = Math.max(0, stat.size - 24 * 1024);
    const fd = fs.openSync(LOG_FILE, 'r');
    const buf = Buffer.alloc(Math.min(24 * 1024, stat.size - start));
    try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
    return buf.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-lines);
  } catch { return []; }
}

function logSince(offset, maxBytes = 512 * 1024) {
  try {
    const stat = fs.statSync(LOG_FILE);
    if (stat.size <= offset) return '';
    const start = Math.max(offset, stat.size - maxBytes);
    const fd = fs.openSync(LOG_FILE, 'r');
    const buf = Buffer.alloc(stat.size - start);
    try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
    return buf.toString('utf8');
  } catch { return ''; }
}

function statusWarnings(profile, hardware) {
  if (hardware !== 'cpu') return [];
  const freeGB = os.freemem() / 2 ** 30;
  if (freeGB >= 20) return [];
  return [`RAM libre faible (${freeGB.toFixed(1).replace('.', ',')} Go) : tela a besoin d’environ 20 Go ; les rendus vidéo longs peuvent échouer.`];
}

export function llmStatus() {
  const profile = runtime.profileId ? readProfilesFile().find((p) => p.id === runtime.profileId) : null;
  const port = runtime.port || configuredPort();
  return {
    ...runtime,
    profileName: profile?.name || runtime.profileName,
    apiUrl: `http://127.0.0.1:${port}/v1`,
    priority: llmPriority(),
    resumePending: !!resumeTarget,
    logs: logTail(),
    warnings: statusWarnings(profile, runtime.hardware),
  };
}

async function waitReady(entry, profile, settings, logStart) {
  const started = Date.now();
  const loadedMarker = `loaded ${profile.alias || 'qwen4'}`;
  while (Date.now() - started < STARTUP_MS) {
    if (child !== entry || expectedStop) return;
    if (!logSince(logStart).includes(loadedMarker)) {
      await sleep(2000);
      continue;
    }
    try {
      const response = await fetch(`http://127.0.0.1:${settings.port}/v1/models`, { signal: AbortSignal.timeout(2500) });
      if (response.ok) {
        const body = await response.json().catch(() => ({}));
        if (Array.isArray(body.data) && body.data.length) {
          if (child !== entry) return;
          runtime = { ...runtime, state: 'ready', readyAt: Date.now(), error: null };
          return;
        }
      }
    } catch { /* chargement en cours */ }
    await sleep(2000);
  }
  if (child === entry) {
    const pid = entry.pid;
    child = null;
    await killPid(pid);
    runtime = { ...runtime, state: 'error', pid: null, readyAt: null, error: 'Délai de démarrage du LLM dépassé' };
  }
}

function spawnProfile(profile, settings) {
  appendLogHeader(profile, settings);
  const logStart = fs.statSync(LOG_FILE).size;
  const out = fs.openSync(LOG_FILE, 'a');
  let proc;
  try {
    const env = { ...process.env };
    const cudaBin = path.join(ROOT, 'cuda', 'bin');
    const nvrtc = path.join(cudaBin, 'nvrtc64_120_0.dll');
    if (fs.existsSync(cudaBin)) {
      const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
      env[pathKey] = `${cudaBin}${path.delimiter}${env[pathKey] || ''}`;
      if (fs.existsSync(nvrtc)) env.STRATA_NVRTC = nvrtc;
    }
    proc = spawn(EXE, buildArgs(profile, settings, profile.hardware !== 'cpu'), {
      cwd: ROOT,
      env,
      stdio: ['ignore', out, out],
      windowsHide: true,
    });
  } finally {
    try { fs.closeSync(out); } catch { /* ignore */ }
  }
  child = proc;
  expectedStop = false;
  runtime = {
    state: 'loading',
    profileId: profile.id,
    profileName: profile.name,
    hardware: profile.hardware === 'cpu' ? 'cpu' : 'gpu',
    pid: proc.pid || null,
    startedAt: Date.now(),
    readyAt: null,
    error: null,
    port: settings.port,
    overrides: settings,
    deferred: false,
  };
  proc.on('error', (e) => {
    if (child !== proc) return;
    child = null;
    runtime = { ...runtime, state: 'error', pid: null, readyAt: null, error: `Lancement impossible : ${e.message}` };
  });
  proc.on('exit', (code) => {
    if (child !== proc) return;
    child = null;
    if (expectedStop) return;
    runtime = {
      ...runtime,
      state: 'error',
      pid: null,
      readyAt: null,
      error: `Le processus LLM s’est arrêté (code ${code ?? 'inconnu'}). Consulte les dernières lignes du journal.`,
    };
  });
  waitReady(proc, profile, settings, logStart).catch((e) => {
    if (child !== proc) return;
    child = null;
    runtime = { ...runtime, state: 'error', pid: null, readyAt: null, error: e.message };
  });
}

async function stopEnginesForGpu() {
  await Promise.all([stopComfy(), stopTela()]);
  for (let i = 0; i < 20; i++) {
    if (!(await comfyAlive(true)) && !(await telaAlive(true))) return;
    await sleep(500);
  }
  throw bad('Les moteurs ComfyUI ou tela ne se sont pas arrêtés ; le LLM GPU n’a pas été lancé.', 409);
}

export async function startLlmProfile({ profileId, overrides = {}, allowGpu = () => true } = {}) {
  if (typeof profileId !== 'string' || !profileId) throw bad('Profil LLM manquant');
  if (startInProgress) throw bad('Un démarrage de LLM est déjà en cours.', 409);
  startInProgress = true;
  try {
  if (child || ['loading', 'ready'].includes(runtime.state)) throw bad('Un profil LLM est déjà actif. Arrête-le avant d’en lancer un autre.', 409);
  const profile = profileById(profileId);
  if (!profile) throw bad('Profil LLM inconnu', 404);
  const available = profileAvailable(profile);
  if (!available.ok) throw bad(available.reason, 409);
  const settings = cleanOverrides(profile, overrides);
  const gpu = profile.hardware !== 'cpu';
  if (gpu) {
    if (gpuReservation) throw bad('Le GPU est déjà en cours de préparation pour le LLM.', 409);
    const verdict = allowGpu();
    if (verdict !== true) throw bad(typeof verdict === 'string' ? verdict : 'Un rendu est en cours ; impossible de lancer le LLM GPU.', 409);
    gpuReservation = true;
    try {
      await stopEnginesForGpu();
      resumeTarget = { profileId, overrides: settings };
      spawnProfile(profile, settings);
    } finally {
      gpuReservation = false;
    }
  } else {
    resumeTarget = null;
    spawnProfile(profile, settings);
  }
  return llmStatus();
  } finally {
    startInProgress = false;
  }
}

export async function stopLlmProfile(reason = 'manual') {
  const preserve = reason === 'generation' && runtime.hardware === 'gpu' && ['loading', 'ready'].includes(runtime.state);
  if (!preserve) resumeTarget = null;
  expectedStop = true;
  const proc = child;
  child = null;
  if (proc?.pid) await killPid(proc.pid);
  runtime = {
    ...runtime,
    state: 'stopped',
    pid: null,
    readyAt: null,
    error: null,
    deferred: preserve,
  };
  return llmStatus();
}

export function gpuLlmActive() {
  return runtime.hardware === 'gpu' && !!child && ['loading', 'ready'].includes(runtime.state);
}

export function llmGpuReserved() {
  return gpuReservation;
}

export async function deferGpuLlmForGeneration() {
  if (!gpuLlmActive()) return false;
  if (llmPriority() !== 'generations') return false;
  await stopLlmProfile('generation');
  return true;
}

export function canResumeDeferredLlm() {
  return !!(resumeTarget && runtime.deferred && runtime.hardware === 'gpu' && !child && llmPriority() === 'generations');
}

export async function resumeDeferredLlm({ allowGpu = () => true } = {}) {
  if (!canResumeDeferredLlm()) return null;
  const target = resumeTarget;
  runtime = { ...runtime, deferred: false };
  return startLlmProfile({ profileId: target.profileId, overrides: target.overrides, allowGpu });
}

export async function stopLlm() {
  return stopLlmProfile('manual');
}

function cleanChatBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Corps de chat invalide');
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 80) {
    throw bad('Messages invalides (1 à 80 messages)');
  }
  const messages = body.messages.map((m) => {
    if (!m || !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string') {
      throw bad('Message invalide');
    }
    if (!m.content.trim() || m.content.length > 24000) throw bad('Message vide ou trop long');
    return { role: m.role, content: m.content };
  });
  const temperature = body.temperature === undefined ? 0.7 : Number(body.temperature);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) throw bad('Température : de 0 à 2');
  const maxTokens = body.maxTokens === undefined ? 512 : Number(body.maxTokens);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) throw bad('Réponse : de 1 à 4096 jetons');
  return {
    messages,
    temperature,
    maxTokens,
    enableThinking: body.enableThinking === true,
  };
}

export async function proxyLlmChat(body) {
  if (runtime.state !== 'ready' || !child) throw bad('Le LLM n’est pas prêt.', 409);
  const clean = cleanChatBody(body);
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${runtime.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen4',
        messages: clean.messages,
        temperature: clean.temperature,
        max_tokens: clean.maxTokens,
        stream: true,
        chat_template_kwargs: { enable_thinking: clean.enableThinking },
      }),
      signal: AbortSignal.timeout(900e3),
    });
  } catch (e) {
    throw bad(`Le serveur LLM ne répond pas : ${e.message}`, 502);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw bad(`Le serveur LLM a refusé la requête (HTTP ${response.status}) ${text.slice(0, 400)}`.trim(), 502);
  }
  return new Response(response.body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store',
      'x-accel-buffering': 'no',
    },
  });
}

export const llmLogFile = LOG_FILE;
