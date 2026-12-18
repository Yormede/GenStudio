// "Apps" = one manifest (app.json) + one ComfyUI API-format workflow.
// The manifest declares user-facing inputs and how each binds to workflow node fields.
//
// Input types: text | textarea | select | number | boolean | seed | image | video | audio
// Media inputs can set "multiple": true; values are then ordered upload-id arrays.
// Binding forms:
//   "bind": [["nodeId","field"], ...]           value written to each field
//   select option "set": [["nodeId","field",value], ...]  extra fixed writes for that option
//   boolean "setTrue"/"setFalse": same as "set" depending on value
//   image/video "optional": true -> when empty, the loader node and every link to it are pruned
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DIRS, config } from './config.mjs';

export const MEDIA_TYPES = new Set(['image', 'video', 'audio']);

// ---- Model availability (an app or option whose files are missing is shown disabled) ----
const MODEL_KEYS = ['unet_name', 'clip_name', 'vae_name', 'model_name', 'lora_name', 'bg_removal_name', 'ckpt_name', 'adapter_name'];
const MODEL_EXT_RE = /\.(safetensors|gguf|ckpt|pt|pth)$/i;
let catalog = new Map();
let scannedAt = 0;
function scanModels() {
  const next = new Map();
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }   // one unreadable dir must not abort the scan
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (MODEL_EXT_RE.test(e.name)) {
        try { next.set(e.name, { path: p, bytes: fs.statSync(p).size }); } catch { /* ignore */ }
      }
    }
  };
  walk(config.modelsDir);
  catalog = next;
  scannedAt = Date.now();
  return catalog;
}
const freshScan = () => { if (Date.now() - scannedAt > 30e3) scanModels(); return catalog; };
export function getModelCatalog() { return freshScan(); }
const isModelFile = (v) => typeof v === 'string' && MODEL_EXT_RE.test(v);
function missingFor(app) {
  // Nodes that a boolean can prune (optional branches such as prompt enhancers) are not required.
  const optional = new Set();
  for (const inp of app.manifest.inputs || []) for (const id of [...(inp.pruneTrue || []), ...(inp.pruneFalse || [])]) optional.add(id);
  const need = new Set();
  for (const [id, n] of Object.entries(app.workflow)) {
    if (optional.has(id)) continue;
    for (const k of MODEL_KEYS) if (isModelFile(n.inputs?.[k])) need.add(n.inputs[k]);
  }
  return [...need].filter((f) => !catalog.has(f));
}


let APPS = new Map();

// Options ajoutées localement (config.json ignoré) aux champs select d'un manifest.
function applyLocalAppOptions(manifest) {
  const all = config.localAppOptions;
  if (!all || typeof all !== 'object' || Array.isArray(all)) return;
  const additions = all[manifest.id];
  if (!additions || typeof additions !== 'object' || Array.isArray(additions)) return;
  for (const [key, options] of Object.entries(additions)) {
    if (!Array.isArray(options)) continue;
    const inp = (manifest.inputs || []).find((i) => i.key === key);
    if (!inp || inp.type !== 'select' || !Array.isArray(inp.options)) continue;
    for (const opt of options) {
      if (!opt || typeof opt !== 'object' || typeof opt.value !== 'string') continue;
      if (!inp.options.some((o) => o.value === opt.value)) inp.options.push(opt);
    }
  }
}

export function loadApps() {
  const next = new Map();
  for (const dir of fs.readdirSync(DIRS.apps, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const base = path.join(DIRS.apps, dir.name);
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(base, 'app.json'), 'utf8'));
      const workflow = JSON.parse(fs.readFileSync(path.join(base, manifest.workflow || 'workflow.api.json'), 'utf8'));
      manifest.id ||= dir.name;
      applyLocalAppOptions(manifest);
      checkBindings(manifest, workflow);
      next.set(manifest.id, { manifest, workflow });
    } catch (e) {
      console.error(`[apps] ${dir.name} ignorée : ${e.message}`);
    }
  }
  APPS = next;
  scanModels();
  return APPS;
}

function checkBindings(m, wf) {
  const refs = [];
  for (const inp of m.inputs || []) {
    for (const [n] of inp.bind || []) refs.push(n);
    for (const o of inp.options || []) for (const [n] of o.set || []) refs.push(n);
    for (const [n] of [...(inp.setTrue || []), ...(inp.setFalse || [])]) refs.push(n);
    refs.push(...(inp.pruneTrue || []), ...(inp.pruneFalse || []));
  }
  for (const [n] of m.fixed || []) refs.push(n);
  const missing = refs.filter((n) => !wf[n]);
  if (missing.length) throw new Error(`noeuds absents du workflow : ${[...new Set(missing)].join(', ')}`);
}

export const getApp = (id) => APPS.get(id);

export function capabilityFor(manifest) {
  const engine = manifest?.engine || 'comfy';
  return manifest?.capabilities?.[engine] || null;
}

export function getAppIdsByEngine(engine) {
  return [...APPS.values()]
    .filter((a) => !a.manifest.hidden && ((a.manifest.engine || 'comfy') === engine))
    .map((a) => a.manifest.id);
}

export function checkAppAvailability(app, cleanParams) {
  freshScan();
  const missing = missingFor(app);
  if (missing.length) return { ok: false, reason: `Modèles pas encore installés : ${missing.join(', ')}` };
  for (const inp of app.manifest.inputs || []) {
    const o = inp.options?.find((x) => x.value === cleanParams[inp.key]);
    if (!o?.set) continue;
    const miss = o.set.filter(([, f, v]) => MODEL_KEYS.includes(f) && isModelFile(v) && !catalog.has(v)).map(([, , v]) => v);
    if (miss.length) return { ok: false, reason: `${inp.label} « ${o.label} » : modèle pas encore installé (${miss.join(', ')})` };
  }
  return { ok: true };
}

export function listApps({ isAdmin = false } = {}) {
  freshScan();
  return [...APPS.values()].filter((a) => !a.manifest.hidden).map((a) => ({ a, m: a.manifest })).map(({ a, m }) => ({
    id: m.id, name: m.name, category: m.category, kind: m.kind, engine: m.engine || 'comfy', icon: m.icon, description: m.description,
    task: m.task || null, taskLabel: m.taskLabel || null, modelLabel: m.modelLabel || null, capabilities: m.capabilities || null,
    order: m.order ?? 100, estSeconds: m.estSeconds, license: m.license, beta: !!m.beta,
    legacyLists: m.legacyLists || null,
    missing: missingFor(a),
    inputs: (m.inputs || []).map(({ bind, setTrue, setFalse, pruneTrue, pruneFalse, ...rest }) => ({
      ...rest, options: rest.options?.filter((o) => isAdmin || !o.adminOnly).map(({ set, adminOnly, ...o }) => {
        const miss = (set || []).filter(([, f, v]) => MODEL_KEYS.includes(f) && isModelFile(v) && !catalog.has(v)).map(([, , v]) => v);
        return miss.length ? { ...o, disabled: true, missing: miss } : o;
      }),
    })),
  })).sort((a, b) => a.order - b.order);
}

/** True when the parameters select an option marked adminOnly in the manifest. */
export function isAdminOnlySelection(app, params) {
  const source = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
  for (const inp of app.manifest.inputs || []) {
    if (inp.type !== 'select') continue;
    let v = source[inp.key];
    if (v === undefined || v === null || v === '') v = inp.default;
    if (inp.options?.find((o) => o.value === v)?.adminOnly) return true;
  }
  return false;
}

/** Model files referenced only by adminOnly options, for redacting non-admin runtime status. */
export function adminOnlyModelFiles() {
  const out = new Set();
  for (const { manifest } of APPS.values()) {
    for (const inp of manifest.inputs || []) {
      for (const o of inp.options || []) {
        if (!o.adminOnly) continue;
        for (const [, field, value] of o.set || []) {
          if (MODEL_KEYS.includes(field) && isModelFile(value)) out.add(String(value).toLowerCase());
        }
      }
    }
  }
  return out;
}

/** Validate & normalise user params against the manifest. Throws {status:400}. */
export function validateParams(app, params, { isAdmin = false } = {}) {
  const out = {};
  const bad = (msg) => { throw Object.assign(new Error(msg), { status: 400 }); };
  const source = params && typeof params === 'object' && !Array.isArray(params) ? { ...params } : {};
  for (const [target, legacy] of Object.entries(app.manifest.legacyLists || {})) {
    if (source[target] !== undefined) continue;
    const values = (legacy || []).map((k) => source[k]).filter(Boolean);
    if (values.length) source[target] = values;
  }
  for (const inp of app.manifest.inputs || []) {
    let v = source[inp.key];
    if (v === undefined || v === null || v === '') v = inp.default;
    switch (inp.type) {
      case 'text': case 'textarea':
        if (v == null) v = '';
        if (typeof v !== 'string') bad(`${inp.label} : texte attendu`);
        if (v.length > (inp.maxLength || 4000)) bad(`${inp.label} : trop long`);
        if (inp.required && !v.trim()) bad(`${inp.label} est obligatoire`);
        break;
      case 'select': {
        if (inp.legacyValues && inp.legacyValues[String(v)] !== undefined) v = inp.legacyValues[String(v)];
        const opt = inp.options.find((o) => o.value === v);
        if (!opt || (opt.adminOnly && !isAdmin)) bad(`${inp.label} : valeur invalide`);
        break;
      }
      case 'number': {
        v = Number(v);
        if (!Number.isFinite(v)) bad(`${inp.label} : nombre attendu`);
        if (inp.min != null && v < inp.min) bad(`${inp.label} : minimum ${inp.min}`);
        if (inp.max != null && v > inp.max) bad(`${inp.label} : maximum ${inp.max}`);
        if (inp.integer) v = Math.round(v);
        break;
      }
      case 'boolean': v = v === true || v === 'true' || v === 1; break;
      case 'seed':
        v = v == null || v === -1 || v === '-1' ? -1 : Number(v);
        if (!Number.isSafeInteger(v) || v < -1) bad('Seed invalide');
        break;
      case 'image': case 'video': case 'audio':
        if (inp.multiple) {
          if (v == null) v = [];
          if (!Array.isArray(v)) bad(`${inp.label} : liste de fichiers attendue`);
          const ids = [];
          for (const item of v) {
            if (typeof item !== 'string' || !/^[\w-]{8,64}$/.test(item)) bad(`${inp.label} : fichier invalide`);
            if (!ids.includes(item)) ids.push(item);
          }
          const min = inp.min ?? (inp.required ? 1 : 0);
          const max = inp.max ?? 9;
          if (ids.length < min) bad(`${inp.label} : ${min} fichier${min > 1 ? 's' : ''} minimum`);
          if (ids.length > max) bad(`${inp.label} : ${max} fichiers maximum`);
          v = ids;
          break;
        }
        if (v == null) { if (inp.required) bad(`${inp.label} est obligatoire`); v = null; break; }
        if (typeof v !== 'string' || !/^[\w-]{8,64}$/.test(v)) bad(`${inp.label} : fichier invalide`);
        break;
      default: bad(`type inconnu ${inp.type}`);
    }
    out[inp.key] = v;
  }
  checkCapabilities(app.manifest, out, bad);
  return out;
}

function checkCapabilities(manifest, params, bad) {
  const cap = capabilityFor(manifest);
  if (!cap) return;

  if (cap.duration) {
    const d = cap.duration;
    if (d.input && params[d.input] !== undefined) {
      const value = Number(params[d.input]);
      if (!Number.isFinite(value)) bad('Durée invalide');
      if (d.min != null && value < d.min) bad(`Durée : minimum ${d.min} ${d.unit || ''}`.trim());
      if (d.max != null && value > d.max) bad(`Durée : maximum ${d.max} ${d.unit || ''}`.trim());
      const field = (manifest.inputs || []).find((x) => x.key === d.input);
      if (field?.type === 'select' && !field.options?.some((o) => o.value === params[d.input])) {
        bad('Durée : choix invalide');
      }
      if (d.transform === 'secondsToH3Frames' && d.maxFrames) {
        const frames = applyTransform('secondsToH3Frames', value);
        if (frames > d.maxFrames) bad(`Durée : ${frames} images dépasse le maximum de ${d.maxFrames}`);
      }
    }
  }

  for (const format of cap.formats || []) {
    if (!format.input || !Array.isArray(format.values) || params[format.input] === undefined) continue;
    if (!format.values.includes(params[format.input])) bad(`Format ou définition invalide pour ${format.input}`);
  }

  for (const entries of Object.values(cap.references || {})) {
    for (const ref of entries || []) {
      if (!ref.input || params[ref.input] === undefined) continue;
      const raw = params[ref.input];
      const count = Array.isArray(raw) ? raw.length : (raw ? 1 : 0);
      if (ref.min != null && count < ref.min) bad(`${ref.label || ref.input} : ${ref.min} fichier${ref.min > 1 ? 's' : ''} minimum`);
      if (ref.max != null && count > ref.max) bad(`${ref.label || ref.input} : ${ref.max} fichier${ref.max > 1 ? 's' : ''} maximum`);
    }
  }

}

const randomSeed = () => crypto.randomInt(1, 2 ** 47);

/**
 * Build the ComfyUI prompt.
 * @param uploads map uploadId -> comfy file name already uploaded to ComfyUI input dir
 */
const ASPECTS = { '1:1 (Square)': 1, '2:3 (Portrait Photo)': 2 / 3, '3:2 (Photo)': 1.5, '3:4 (Portrait Standard)': 0.75,
  '4:3 (Standard)': 4 / 3, '9:16 (Portrait Widescreen)': 9 / 16, '16:9 (Widescreen)': 16 / 9, '21:9 (Ultrawide)': 21 / 9 };
export function nearestAspect(w, h) {
  const r = w / h;
  return Object.entries(ASPECTS).sort((a, b) => Math.abs(Math.log(a[1] / r)) - Math.abs(Math.log(b[1] / r)))[0][0];
}

export function buildPrompt(app, params, { uploads = {}, uploadMeta = {}, prefix }) {
  const wf = structuredClone(app.workflow);
  const write = (nodeId, field, value) => { wf[nodeId].inputs[field] = value; };
  const prune = new Set();
  const resolved = { ...params };

  for (const inp of app.manifest.inputs || []) {
    let v = params[inp.key];
    if (inp.type === 'seed' && v === -1) { v = randomSeed(); resolved[inp.key] = v; }
    if (inp.autoFrom && v === 'auto') {
      const m = uploadMeta[params[inp.autoFrom]];
      v = m?.width && m?.height ? nearestAspect(m.width, m.height) : '16:9 (Widescreen)';
      for (const [n, f] of inp.bind || []) write(n, f, v);
      continue;
    }
    if (MEDIA_TYPES.has(inp.type)) {
      if (v == null) { if (inp.optional) for (const [n] of inp.bind) prune.add(n); continue; }
      v = uploads[v];
      if (!v) throw new Error(`fichier ${inp.key} non transmis à ComfyUI`);
    }
    for (const [n, f] of inp.bind || []) write(n, f, inp.transform ? applyTransform(inp.transform, v) : v);
    if (inp.type === 'select') for (const [n, f, val] of inp.options.find((o) => o.value === v)?.set || []) write(n, f, val);
    if (inp.type === 'boolean') {
      for (const [n, f, val] of (v ? inp.setTrue : inp.setFalse) || []) write(n, f, val);
      for (const n of (v ? inp.pruneTrue : inp.pruneFalse) || []) prune.add(n);   // drop unused branches (avoids needing their models)
    }
  }
  for (const [n, f, val] of app.manifest.fixed || []) write(n, f, val);
  // Unique output prefix per job so files never collide.
  for (const node of Object.values(wf)) {
    if (typeof node.inputs?.filename_prefix === 'string') node.inputs.filename_prefix = prefix;
  }
  pruneNodes(wf, prune);
  return { prompt: wf, resolved };
}

export function applyTransform(t, v) {
  if (t === 'secondsToH3Frames') { const f = Math.max(5, Math.round(v * 24)); return f + ((5 - (f % 17)) + 17) % 17; }
  return v;
}

/** Remove nodes and, recursively, any input link pointing at a removed node. */
function pruneNodes(wf, ids) {
  let changed = ids.size > 0;
  for (const id of ids) delete wf[id];
  while (changed) {
    changed = false;
    for (const node of Object.values(wf)) {
      for (const [k, val] of Object.entries(node.inputs || {})) {
        if (Array.isArray(val) && val.length === 2 && typeof val[0] === 'string' && !wf[val[0]]) {
          delete node.inputs[k]; changed = true;
        }
      }
    }
  }
}

/** Collect saved output files from a /history entry (ignores temp previews). */
export function collectOutputs(historyEntry) {
  const files = [];
  const walk = (x) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (x && typeof x === 'object') {
      if (typeof x.filename === 'string' && (x.type === 'output' || x.type === undefined)) {
        files.push({ filename: x.filename, subfolder: x.subfolder || '', type: x.type || 'output' });
      } else Object.values(x).forEach(walk);
    }
  };
  walk(historyEntry?.outputs || {});
  const seen = new Set();
  return files.filter((f) => { const k = `${f.subfolder}/${f.filename}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
