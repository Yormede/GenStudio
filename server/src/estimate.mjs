// Calibrated duration + staged memory estimator. History is measured from completed jobs;
// model sizes come from the installed files and host RAM is read live on every call.
import os from 'node:os';
import path from 'node:path';
import { db } from './db.mjs';
import { config } from './config.mjs';
import { getApp, buildPrompt, getModelCatalog, capabilityFor, applyTransform, MEDIA_TYPES } from './apps.mjs';
import { bus, comfyAlive } from './comfy.mjs';
import { telaRuntime, telaKey, telaAlive } from './tela.mjs';
import { getComfyRuntime, summaryFromPrompt } from './runtime.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;
const fmt1 = (v) => String(round1(v)).replace('.', ',');
const GB = 2 ** 30;

function parseMemGB(raw, fallback) {
  const m = String(raw || '').trim().match(/^(\d+(?:\.\d+)?)\s*(g|gb|gib|m|mb|mib)?$/i);
  if (!m) return fallback;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return /^m/i.test(m[2] || '') ? n / 1024 : n;
}

const TELA_VRAM_BUDGET_GB = parseMemGB(config.tela?.vramBudget, 22);
const TELA_USABLE_BUDGET_GB = TELA_VRAM_BUDGET_GB - 1.05; // matches dit_load budget_mib=20798 + arena slack
const TELA_TOTAL_BLOCKS = 50;
const COMFY_ALERT_VRAM_GB = 23.0;
const COMFY_RED_VRAM_GB = 28.0;

const valueOf = (inp, params) => {
  let v = params?.[inp.key];
  if (v === undefined || v === null || v === '') {
    if (inp.default !== undefined) v = inp.default;
    else if (inp.multiple) v = [];
    else v = null;
  }
  return v;
};
const selectedOption = (inp, params) => {
  const o = inp.options?.find((x) => x.value === valueOf(inp, params));
  return o && { input: inp, option: o };
};
const ratioFromText = (s) => {
  const m = String(s || '').match(/(?:^|\D)(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return Number(m[1]) / Number(m[2]);
};
const dimsFromText = (s) => {
  const m = String(s || '').match(/(\d{2,5})x(\d{2,5})/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
};

function mediaIds(app, params) {
  const ids = [];
  for (const inp of app.manifest.inputs || []) {
    if (!MEDIA_TYPES.has(inp.type)) continue;
    const v = valueOf(inp, params);
    if (inp.multiple) ids.push(...(Array.isArray(v) ? v : []));
    else if (typeof v === 'string' && v) ids.push(v);
  }
  return [...new Set(ids)];
}

function batchFetchUploads(ids, includeOwner = false) {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))];
  const map = new Map();
  if (!unique.length) return map;
  const cols = includeOwner ? 'id,user_id,kind,mime,size,width,height' : 'id,kind,mime,size,width,height';
  // Chunk to stay comfortably below SQLite's parameter limit.
  for (let i = 0; i < unique.length; i += 400) {
    const slice = unique.slice(i, i + 400);
    const rows = db.prepare(`SELECT ${cols} FROM uploads WHERE id IN (${slice.map(() => '?').join(',')})`).all(...slice);
    for (const r of rows) map.set(r.id, r);
  }
  return map;
}

export function ownedUploadMeta(app, params, userId) {
  const ids = mediaIds(app, params);
  const fetched = batchFetchUploads(ids, true);
  const meta = {};
  for (const id of ids) {
    const row = fetched.get(id);
    if (!row || row.user_id !== userId) throw Object.assign(new Error('Fichier introuvable ou non autorisé'), { status: 400 });
    meta[id] = row;
  }
  return meta;
}

function aspectAndMegapixels(app, params, uploadMeta) {
  let width = null, height = null, megapixels = null, ratio = null;
  let aspectInp = null;
  for (const inp of app.manifest.inputs || []) {
    const picked = selectedOption(inp, params);
    if (picked) {
      const directSize = picked.option.tela?.request?.size || null;
      const dims = dimsFromText(directSize) || dimsFromText(picked.option.label) || dimsFromText(picked.option.value);
      if (dims && !width) { width = dims.w; height = dims.h; }
      for (const [, field, val] of picked.option.set || []) {
        if (/megapixels/i.test(field) && Number.isFinite(Number(val))) megapixels = Number(val);
        const presetDims = typeof val === 'string' ? dimsFromText(val) : null;
        if (presetDims && !width) { width = presetDims.w; height = presetDims.h; }
      }
    }
    if (inp.key === 'aspect') aspectInp = inp;
  }
  if (params.width && params.height) {
    width = Number(params.width); height = Number(params.height);
  }
  if (aspectInp) {
    const v = valueOf(aspectInp, params);
    const opt = aspectInp.options?.find((o) => o.value === v);
    ratio = ratioFromText(opt?.label || opt?.value || v);
    if (v === 'auto' && aspectInp.autoFrom) {
      const id = params[aspectInp.autoFrom];
      const m = uploadMeta[id];
      if (m?.width && m?.height) ratio = m.width / m.height;
    }
  }
  if (!ratio) {
    const auto = (app.manifest.inputs || []).find((i) => i.autoFrom);
    if (auto) {
      const id = params[auto.autoFrom];
      const m = uploadMeta[id];
      if (m?.width && m?.height) ratio = m.width / m.height;
    }
  }
  ratio ||= app.manifest.kind === 'video' ? 16 / 9 : 1;
  if (!width && megapixels) {
    const pixels = megapixels * 1e6;
    width = Math.round(Math.sqrt(pixels * ratio));
    height = Math.round(pixels / width);
  }
  if (!width && ratio) {
    const mp = megapixels || (app.manifest.kind === 'video' ? 0.9 : 1);
    const pixels = mp * 1e6;
    width = Math.round(Math.sqrt(pixels * ratio));
    height = Math.round(pixels / width);
  }
  if (!megapixels) megapixels = (width * height) / 1e6;
  return { width, height, megapixels };
}

function frameCount(app, params, kind) {
  const appId = app.manifest.id;
  if (kind === 'image' || kind === '3d') return 1;
  for (const inp of app.manifest.inputs || []) {
    const picked = selectedOption(inp, params);
    if (!picked) continue;
    for (const [, field, val] of picked.option.set || []) if (field === 'frames' && Number.isFinite(Number(val))) return Number(val);
    const frames = Number(picked.option.tela?.request?.frames);
    if (Number.isFinite(frames) && frames > 0) return frames;
  }
  const duration = Number(params.duration);
  if (Number.isFinite(duration) && duration > 0) {
    const cap = capabilityFor(app.manifest);
    if (cap?.duration?.frameRule === '17k+5' || cap?.duration?.transform === 'secondsToH3Frames') {
      return applyTransform('secondsToH3Frames', duration);
    }
    if (app.manifest.engine === 'tela') return Math.round(duration);
    if (app.manifest.kind === 'video' && appId !== 'video-dwd') return Math.max(1, Math.round(duration * 24));
  }
  if (appId === 'upscale-image') return 1;
  if (app.manifest.kind === 'video') return 124;
  return 1;
}

function stepCount(app, params) {
  const appId = app.manifest.id;
  const explicit = Number(params.steps);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  for (const inp of app.manifest.inputs || []) {
    const picked = selectedOption(inp, params);
    if (!picked) continue;
    const n = Number(picked.option.tela?.request?.steps);
    if (Number.isFinite(n) && n > 0) return n;
    const text = `${picked.option.label || ''} ${picked.option.value || ''}`;
    const m = text.match(/(\d+)\s*étapes/i) || text.match(/\b(\d+)\s*steps?\b/i);
    if (m) return Number(m[1]);
  }
  if (/turbo/.test(appId)) return 8;
  if (/quality/.test(appId)) return 25;
  if (app.manifest.engine === 'tela') return 6;
  return app.manifest.kind === 'video' ? 4 : 12;
}

export function workload(app, params, uploadMeta = {}) {
  const m = app.manifest;
  const appId = m.id;
  const dims = aspectAndMegapixels(app, params, uploadMeta);
  const frames = frameCount(app, params, m.kind);
  const steps = stepCount(app, params);
  const loraInp = (m.inputs || []).find((i) => i.key === 'lora' || i.key === 'accel');
  const lora = loraInp ? String(valueOf(loraInp, params) ?? 'none') : 'default';
  const model = String(valueOf((m.inputs || []).find((i) => i.key === 'model') || {}, params) ?? 'default');
  let complexity = 1;
  let refImages = 0;
  let refVideos = 0;
  const countList = (inp) => {
    if (!inp) return 0;
    const v = valueOf(inp, params);
    if (Array.isArray(v)) return v.length || (inp.required ? (inp.min ?? 1) : 0);
    return v ? 1 : 0;
  };
  for (const inp of m.inputs || []) {
    const n = countList(inp);
    if (inp.key === 'refs' || inp.tela?.ref) { complexity += 0.35 * n; refImages += n; }
    else if (inp.key === 'ref_videos') { complexity += 0.5 * n; refVideos += n; }
    else if (inp.key === 'audio_ref' || inp.type === 'audio') complexity += 0.2 * n;
    else if (['ref1', 'ref2', 'ref3', 'image2', 'first_frame', 'last_frame'].includes(inp.key)) {
      complexity += 0.25 * n;
      if (inp.type === 'image') refImages += n;
    }
  }
  if (appId === 'video-tela-extend' || appId === 'video-tela-dub') complexity *= 1.5;
  if (appId === 'video-tela-edit') complexity *= countList((m.inputs || []).find((i) => i.key === 'mask')) ? 1.5 : 1.1;
  const work = Math.max(0.01, dims.megapixels * frames * steps * complexity);
  return { ...dims, frames, steps, lora, model, complexity, refImages, refVideos, work };
}

function resolveTelaServer(app, params) {
  const server = { ...(app.manifest.tela?.server || {}) };
  for (const inp of app.manifest.inputs || []) {
    const picked = selectedOption(inp, params);
    if (picked?.option.tela?.server) Object.assign(server, picked.option.tela.server);
  }
  return server;
}

function configurationFor(app, params, uploadMeta = {}) {
  if (app.manifest.engine === 'tela') {
    const cfg = resolveTelaServer(app, params);
    return { engine: 'tela', key: telaKey(cfg), cfg };
  }
  const uploads = new Proxy({}, { get: () => 'estimate-upload' });
  let prompt = {};
  try { prompt = buildPrompt(app, params, { uploads, uploadMeta, prefix: 'estimate/' }).prompt; } catch { /* estimator remains usable with partial fields */ }
  const summary = summaryFromPrompt(prompt);
  return { engine: 'comfy', key: summary.key, models: summary.models };
}

function cleanModelName(v) {
  if (typeof v !== 'string' || !v || /^(none|off|auto)$/i.test(v)) return null;
  const n = path.basename(v.split(',')[0].split('|')[0].split(':')[0].trim());
  return /\.(safetensors|gguf|ckpt|pt|pth)$/i.test(n) ? n : null;
}

function lookupModels(names) {
  const cat = getModelCatalog();
  const files = [];
  const missing = [];
  let bytes = 0;
  for (const raw of names) {
    const name = cleanModelName(raw);
    if (!name) continue;
    const hit = cat.get(name);
    if (hit) { bytes += hit.bytes; files.push({ name, gb: round1(hit.bytes / GB), bytes: hit.bytes }); }
    else missing.push(name);
  }
  return { gb: bytes / GB, files, missing };
}

function estimateStagedMemory(app, metrics, configInfo, engineAlive) {
  const ramFreeGB = os.freemem() / GB;
  const ramTotalGB = os.totalmem() / GB;
  const pixelFrames = metrics.megapixels * metrics.frames;
  const appId = app.manifest.id;

  if (configInfo.engine === 'tela') {
    const ckpt = lookupModels([configInfo.cfg.checkpoint]);
    const loraRaw = String(configInfo.cfg.lora || '');
    const loraFolded = /:fold\b/i.test(loraRaw);
    const loraInfo = lookupModels(loraRaw ? [loraRaw] : []);
    const textInfo = lookupModels([config.tela?.textEncoder || 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors']);
    const vaeNames = appId === 'video-tela-dub'
      ? ['minimax_h3_audio_vae_fp32.safetensors']
      : ['minimax_h3_video_vae_int8_convrot.safetensors', 'minimax_h3_audio_vae_fp32.safetensors'];
    const vaeInfo = lookupModels(vaeNames);

    const files = [...ckpt.files, ...loraInfo.files, ...textInfo.files, ...vaeInfo.files];
    const missing = [...new Set([...ckpt.missing, ...loraInfo.missing, ...textInfo.missing, ...vaeInfo.missing])];

    // Stages run sequentially: text encoder (evicted after encode) -> DiT -> VAE decode.
    const stageTextGB = textInfo.gb + 1.0;
    const vaeActGB = appId === 'video-tela-dub' ? 0.6 : clamp(1.2 + pixelFrames * 0.012, 1.2, 6.5);
    const stageVaeGB = vaeInfo.gb + vaeActGB + 0.8;

    // DiT stage calibrated on logs/tela.log (864x480/73: 0/50 streamed, 21.5 GiB;
    // 1280x704/124: 5/50 streamed, arena 2.51 GiB, ring 0.72 GiB, 21.5 GiB;
    // R2V 9 imgs + 2 vids at 864x480/73: 5/50 streamed, arena 2.35 GiB, 21.4 GiB).
    const ditWeightsGB = ckpt.gb + (loraFolded ? 0 : loraInfo.gb);
    const blockGB = Math.max(0.15, (ditWeightsGB * 0.945) / TELA_TOTAL_BLOCKS);
    const refArenaGB = 0.08 * metrics.refImages + 0.25 * metrics.refVideos;
    const ditArenaGB = 0.58 + 0.0173 * pixelFrames + refArenaGB;
    const ditDemandGB = ditWeightsGB + ditArenaGB;

    let streamedBlocks = 0;
    let stageDitGB;
    if (ditDemandGB <= TELA_USABLE_BUDGET_GB) {
      stageDitGB = ditDemandGB + 0.8; // CUDA runtime context (~0.8 GiB)
    } else {
      const ringGB = 2 * blockGB;
      const overflowGB = ditDemandGB + ringGB - TELA_USABLE_BUDGET_GB;
      streamedBlocks = clamp(Math.ceil(overflowGB / blockGB), 1, TELA_TOTAL_BLOCKS - 2);
      stageDitGB = Math.min(TELA_VRAM_BUDGET_GB, TELA_USABLE_BUDGET_GB + 0.55 + Math.min(0.45, streamedBlocks * 0.015));
    }

    const vramGB = Math.max(stageTextGB, stageDitGB, stageVaeGB);
    const unstreamedVramGB = Math.max(stageTextGB, ditDemandGB + 0.8, stageVaeGB);
    const slowdownPct = streamedBlocks <= 6 ? 0 : Math.round(clamp(10 + (streamedBlocks - 4) * 2.6, 12, 160));
    const offloadFactor = 1 + slowdownPct / 100;

    // Working host RAM needed (base + spilled DiT blocks + arena/staging; text encoder is mmap'd).
    const ramGB = Math.max(5, 4.5 + streamedBlocks * blockGB * 1.4 + ditArenaGB * 0.7);
    const ramLow = ramFreeGB < 4.5 || (!engineAlive && ramFreeGB < ramGB);
    const ramTight = !ramLow && ramFreeGB < Math.max(8, ramGB * 1.15);

    let level = 'green';
    if (streamedBlocks > 20 || ramLow) level = 'red';
    else if (streamedBlocks > 6 || ramTight) level = 'orange';

    return {
      vramGB, unstreamedVramGB, ramGB, ramFreeGB, ramTotalGB, ramLow, ramTight,
      level, slowdownPct, offloadFactor,
      offload: level === 'red' && streamedBlocks > 20,
      partialOffload: level === 'orange' && streamedBlocks > 6,
      streamedBlocks, totalBlocks: TELA_TOTAL_BLOCKS,
      activationGB: ditArenaGB,
      modelGB: ditWeightsGB,
      stages: { textGB: round1(stageTextGB), ditGB: round1(stageDitGB), vaeGB: round1(stageVaeGB) },
      files: files.map(({ name, gb }) => ({ name, gb })),
      missing,
    };
  }

  // ComfyUI dynamic VRAM loading: models are staged per phase (text -> DiT/main -> VAE).
  const m = configInfo.models || { model: [], lora: [], text: [], vae: [] };
  const textInfo = lookupModels(m.text || []);
  const modelInfo = lookupModels(m.model || []);
  const loraInfo = lookupModels(m.lora || []);
  const vaeInfo = lookupModels(m.vae || []);

  const files = [...modelInfo.files, ...loraInfo.files, ...textInfo.files, ...vaeInfo.files];
  const missing = [...new Set([...modelInfo.missing, ...loraInfo.missing, ...textInfo.missing, ...vaeInfo.missing])];

  // Text encoders run sequentially (e.g. prompt enhancer then CLIP): peak is max single text model.
  const maxTextGB = textInfo.files.reduce((a, f) => Math.max(a, f.bytes / GB), 0);
  const stageTextGB = maxTextGB > 0 ? maxTextGB + 1.2 + 0.8 : 0;

  // Main diffusion / 3D / upscale stage. When a large UNet (>10 GiB) is present, auxiliary models
  // (like latent upscaler) run in a separate step; smaller pipelines (3D) can keep small encoders nearby.
  const maxModelGB = modelInfo.files.reduce((a, f) => Math.max(a, f.bytes / GB), 0);
  const ditWeightsGB = maxModelGB >= 10
    ? maxModelGB + 0.3 * loraInfo.files.length
    : modelInfo.gb + 0.3 * loraInfo.files.length;

  let ditActGB;
  if (app.manifest.kind === 'image') ditActGB = clamp(1.2 + metrics.megapixels * 0.45, 1.2, 3.5);
  else if (app.manifest.kind === '3d') ditActGB = 4.0;
  else if (appId.startsWith('upscale')) ditActGB = clamp(2.0 + pixelFrames / 7000, 2.0, 6.0);
  else if (appId === 'video-dwd') ditActGB = clamp(1.2 + pixelFrames * 0.0062, 1.2, 6.5);
  else ditActGB = clamp(1.6 + pixelFrames * 0.009, 1.6, 7.5);
  const stageDitGB = ditWeightsGB > 0 ? ditWeightsGB + ditActGB + 0.8 : 0;

  const vaeActGB = vaeInfo.gb > 0 ? clamp(1.0 + Math.min(pixelFrames, 200) * 0.015, 1.0, 5.5) : 0;
  const stageVaeGB = vaeInfo.gb > 0 ? vaeInfo.gb + vaeActGB + 0.8 : 0;

  const vramGB = Math.max(stageTextGB, stageDitGB, stageVaeGB, 2.0);
  const overflowGB = Math.max(0, vramGB - COMFY_ALERT_VRAM_GB);
  const slowdownPct = overflowGB <= 0
    ? 0
    : Math.round(clamp(vramGB > COMFY_RED_VRAM_GB ? overflowGB * 12 : Math.max(5, overflowGB * 8), 5, 180));
  const offloadFactor = 1 + slowdownPct / 100;

  const ramGB = Math.max(4, 4.0 + Math.max(0, vramGB - 22) * 1.4 + ditActGB * 0.6);
  const ramLow = ramFreeGB < 4.5 || (!engineAlive && ramFreeGB < ramGB);
  const ramTight = !ramLow && ramFreeGB < Math.max(8, ramGB * 1.15);

  let level = 'green';
  if (vramGB > COMFY_RED_VRAM_GB || ramLow) level = 'red';
  else if (vramGB > COMFY_ALERT_VRAM_GB || ramTight) level = 'orange';

  return {
    vramGB, unstreamedVramGB: vramGB, ramGB, ramFreeGB, ramTotalGB, ramLow, ramTight,
    level, slowdownPct, offloadFactor,
    offload: level === 'red' && vramGB > COMFY_RED_VRAM_GB,
    partialOffload: level === 'orange' && vramGB > COMFY_ALERT_VRAM_GB,
    streamedBlocks: null, totalBlocks: null,
    activationGB: ditActGB,
    modelGB: ditWeightsGB,
    stages: { textGB: round1(stageTextGB), ditGB: round1(stageDitGB), vaeGB: round1(stageVaeGB) },
    files: files.map(({ name, gb }) => ({ name, gb })),
    missing,
  };
}

const startupFor = (app) => app.manifest.engine === 'tela' ? 30 : (app.manifest.id === 'video-dwd' ? 56 : 20);
const median = (a) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null;
};
const push = (map, key, v) => { if (!map.has(key)) map.set(key, []); map.get(key).push(v); };

let historyCache = { at: 0, groups: null };
bus.on('job-done', () => { historyCache.groups = null; });

function historicalSlowdownFactor(app, metrics, cfg) {
  const mem = estimateStagedMemory(app, metrics, cfg, true);
  return mem.slowdownPct > 0 ? mem.offloadFactor : 1;
}

function calibrationGroups() {
  if (historyCache.groups && Date.now() - historyCache.at < 60e3) return historyCache.groups;
  const rows = db.prepare(`SELECT app_id, params, started_at, finished_at FROM (
      SELECT app_id, params, started_at, finished_at FROM jobs
        WHERE status = 'done' AND started_at IS NOT NULL AND finished_at IS NOT NULL
      UNION ALL
      SELECT app_id, params, started_at, finished_at FROM job_timings)
    ORDER BY started_at DESC LIMIT 600`).all().reverse();

  // Single pass to parse params and collect all referenced upload IDs -> 1 batch SQL query instead of N+1.
  const parsed = [];
  const allUploadIds = [];
  for (const row of rows) {
    const app = getApp(row.app_id);
    if (!app) continue;
    let params;
    try { params = JSON.parse(row.params); } catch { continue; }
    const ids = mediaIds(app, params);
    for (const id of ids) allUploadIds.push(id);
    parsed.push({ row, app, params, ids });
  }
  const uploadMap = batchFetchUploads(allUploadIds, false);

  const exact = new Map(), appLora = new Map(), appOnly = new Map();
  let prev = null;
  for (const { row, app, params, ids } of parsed) {
    const meta = {};
    for (const id of ids) { const m = uploadMap.get(id); if (m) meta[id] = m; }
    let metrics, cfg;
    try { metrics = workload(app, params, meta); cfg = configurationFor(app, params, meta); } catch { continue; }
    const actual = (row.finished_at - row.started_at) / 1000;
    if (!(actual > 0) || !(metrics.work > 0)) continue;
    const startup = prev && prev.engine === cfg.engine && prev.key === cfg.key ? 0 : startupFor(app);
    const net = Math.max(actual - startup, actual * 0.15);
    const histFactor = historicalSlowdownFactor(app, metrics, cfg);
    const ratio = net / (metrics.work * histFactor);
    if (Number.isFinite(ratio) && ratio > 0) {
      push(exact, `${app.manifest.id}|${metrics.lora}|${metrics.steps}|${metrics.model}`, ratio);
      push(appLora, `${app.manifest.id}|${metrics.lora}`, ratio);
      push(appOnly, app.manifest.id, ratio);
    }
    prev = cfg;
  }
  historyCache = { at: Date.now(), groups: { exact, appLora, appOnly } };
  return historyCache.groups;
}

function fallbackCoefficient(app) {
  const defaults = {};
  for (const inp of app.manifest.inputs || []) {
    if (inp.multiple) defaults[inp.key] = inp.required ? Array.from({ length: inp.min ?? 1 }, (_, i) => `estimate_${i}`) : [];
    else if (inp.type === 'image' || inp.type === 'video' || inp.type === 'audio') defaults[inp.key] = inp.required ? `estimate_${inp.key}` : null;
    else if (inp.default !== undefined) defaults[inp.key] = inp.default;
  }
  const work = workload(app, defaults, {}).work;
  return { coef: (app.manifest.estSeconds || 60) / Math.max(0.01, work), source: 'seuil manuel', samples: 0 };
}

function calibratedCoefficient(app, metrics) {
  const g = calibrationGroups();
  const candidates = [
    [`${app.manifest.id}|${metrics.lora}|${metrics.steps}|${metrics.model}`, g.exact, 'app/LoRA/étapes/modèle'],
    [`${app.manifest.id}|${metrics.lora}`, g.appLora, 'app/LoRA'],
    [app.manifest.id, g.appOnly, 'app'],
  ];
  for (const [key, map, source] of candidates) {
    const values = map.get(key);
    if (values?.length) return { coef: median(values), source, samples: values.length };
  }
  return fallbackCoefficient(app);
}

export async function estimateJob({ appId, params, userId }) {
  const app = getApp(appId);
  if (!app) throw Object.assign(new Error('Mode inconnu'), { status: 404 });
  const input = { ...(params || {}) };
  const uploadMeta = ownedUploadMeta(app, input, userId);
  const metrics = workload(app, input, uploadMeta);
  const cal = calibratedCoefficient(app, metrics);
  const configInfo = configurationFor(app, input, uploadMeta);
  let startup = 0;
  let engineAlive = false;
  if (configInfo.engine === 'tela') {
    const loaded = telaRuntime();
    engineAlive = await telaAlive();
    if (!engineAlive || !loaded || loaded.key !== configInfo.key) startup = startupFor(app);
  } else {
    engineAlive = await comfyAlive();
    const loaded = getComfyRuntime();
    if (!engineAlive || !loaded || loaded.key !== configInfo.key) startup = startupFor(app);
  }

  const mem = estimateStagedMemory(app, metrics, configInfo, engineAlive);
  // Apply streaming/offload slowdown multiplier when exceeding the normal calibration regime.
  const durationFactor = mem.slowdownPct > 0 ? mem.offloadFactor : 1;
  const seconds = Math.max(1, metrics.work * cal.coef * durationFactor + startup);

  const warnings = [];
  const notes = [];
  if (mem.missing.length) warnings.push(`Modèles introuvables : ${mem.missing.join(', ')}`);

  if (configInfo.engine === 'tela') {
    if (mem.level === 'red' && mem.streamedBlocks > 20) {
      warnings.push(`Débord VRAM fort : ${mem.streamedBlocks}/${mem.totalBlocks} blocs diffusés depuis la RAM (+${mem.slowdownPct} % de temps, offload ×${mem.offloadFactor.toFixed(1).replace('.', ',')})`);
    } else if (mem.partialOffload) {
      warnings.push(`Débord VRAM partiel : ${mem.streamedBlocks}/${mem.totalBlocks} blocs diffusés (+${mem.slowdownPct} % de temps estimé)`);
    }
  } else {
    if (mem.level === 'red' && mem.vramGB > COMFY_RED_VRAM_GB) {
      warnings.push(`Pic VRAM estimé ${fmt1(mem.vramGB)} Go (> ${COMFY_RED_VRAM_GB} Go) : débord fort en RAM (offload ×${mem.offloadFactor.toFixed(1).replace('.', ',')})`);
    } else if (mem.partialOffload) {
      warnings.push(`Pic VRAM estimé ${fmt1(mem.vramGB)} Go (> ${COMFY_ALERT_VRAM_GB} Go) : débord partiel en mémoire hôte (+${mem.slowdownPct} % de temps estimé)`);
    }
  }

  if (mem.ramLow) {
    warnings.push(`RAM hôte libre insuffisante (${fmt1(mem.ramFreeGB)} Go libres sur ${fmt1(mem.ramTotalGB)} Go, ~${fmt1(mem.ramGB)} Go requis) : ferme les applications lourdes`);
  } else if (mem.ramTight) {
    warnings.push(`Mémoire hôte libre serrée (${fmt1(mem.ramFreeGB)} Go disponibles pour ~${fmt1(mem.ramGB)} Go estimés)`);
  }

  if (startup) notes.push(`Moteur ou LoRA non chargé : environ +${startup} s de démarrage inclus`);

  const maxSeconds = (app.manifest.timeoutMinutes || 60) * 60;
  if (seconds > maxSeconds * 0.85) warnings.push(`Durée proche ou supérieure au délai configuré (${app.manifest.timeoutMinutes || 60} min)`);

  return {
    seconds: Math.round(seconds),
    vramGB: round1(mem.vramGB),
    ramGB: round1(mem.ramGB),
    ramFreeGB: round1(mem.ramFreeGB),
    ramTotalGB: round1(mem.ramTotalGB),
    level: mem.level,
    offload: mem.offload,
    partialOffload: mem.partialOffload,
    offloadFactor: round1(mem.offloadFactor),
    slowdownPct: mem.slowdownPct,
    streamedBlocks: mem.streamedBlocks,
    totalBlocks: mem.totalBlocks,
    warnings,
    notes,
    startupSeconds: startup,
    calibration: { source: cal.source, samples: cal.samples },
    details: {
      width: metrics.width, height: metrics.height, frames: metrics.frames, steps: metrics.steps,
      modelGB: round1(mem.modelGB), activationGB: round1(mem.activationGB),
      unstreamedVramGB: round1(mem.unstreamedVramGB),
      stages: mem.stages, models: mem.files,
    },
  };
}
