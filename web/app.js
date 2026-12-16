import { AIDE_SECTIONS } from './aide-content.js';

// GenStudio front-end — vanilla ES modules, no build step.
// All user content is inserted via textContent (h() helper), never innerHTML.

// ---------- tiny DOM helper ----------
const SVG_NS = 'http://www.w3.org/2000/svg';
function h(tag, attrs = {}, ...kids) {
  const isSvg = ['svg', 'path', 'circle', 'defs', 'linearGradient', 'stop', 'rect', 'polyline', 'line', 'polygon'].includes(tag);
  const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    // `value` must be a property: <textarea> ignores a value attribute (prompts would render empty).
    else if (k in el && !isSvg && (typeof v !== 'string' || k === 'value')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
const TUTO_BANNER_KEY = 'gs_tuto_banner_hidden';
function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch { /* stockage indisponible */ }
}
let tutoBannerHidden = readStorage(TUTO_BANNER_KEY) === '1';

// ---------- icons (inline, stroke) ----------
const P = {
  sparkles: 'M12 3l1.8 4.6L18 9.5l-4.2 1.9L12 16l-1.8-4.6L6 9.5l4.2-1.9z M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9.5a1.5 1.5 0 1 0 0-.01',
  wand: 'M4 20L15 9 M14 4v3 M19 9h-3 M17.5 5.5l-2 2 M12.5 6.5L11 5',
  zap: 'M13 2L4 14h7l-1 8 9-12h-7z',
  film: 'M4 4h16v16H4z M8 4v16 M16 4v16 M4 9h4 M4 15h4 M16 9h4 M16 15h4',
  play: 'M7 4l13 8-13 8z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21c0-4 3-6 7-6s7 2 7 6 M17 11a3 3 0 1 0 0-6 M22 20c0-3-2-5-5-5',
  cube: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
  maximize: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  'fast-forward': 'M3 5l9 7-9 7z M12 5l9 7-9 7z',
  plus: 'M12 5v14 M5 12h14',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  x: 'M6 6l12 12 M18 6L6 18',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  download: 'M12 4v12 M7 11l5 5 5-5 M4 20h16',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  redo: 'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  logout: 'M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10',
  power: 'M12 3v9 M6.3 6.3a8 8 0 1 0 11.4 0',
  pause: 'M7 5h3v14H7z M14 5h3v14h-3z',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  up: 'M12 19V5 M6 11l6-6 6 6', down: 'M12 5v14 M6 13l6 6 6-6',
  save: 'M5 4h11l3 3v13H5z M8 4v5h7 M8 20v-6h8v6',
  back: 'M15 6l-6 6 6 6',
  copy: 'M8 8h12v12H8z M4 16V4h12',
  volume: 'M4 10v4h4l5 4V6l-5 4z M16 9a5 5 0 0 1 0 6 M19 6a9 9 0 0 1 0 12',
  info: 'M12 11v6 M12 7h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  message: 'M4 5h16v12H8l-4 4z M8 9h8 M8 13h5',
};
const icon = (n, extra = {}) => h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra },
  ...(P[n] || P.sparkles).split(' M').map((d, i) => h('path', { d: (i ? 'M' : '') + d })));

// ---------- API ----------
async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, headers: { 'x-requested-with': 'genstudio' }, credentials: 'same-origin' };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { S.user = null; render(); }
  if (!r.ok) throw new Error(data.error || `Erreur ${r.status}`);
  return data;
}

function toast(msg, type = '') {
  const t = h('div', { class: `toast ${type}` }, msg);
  $('#toasts').append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s, transform .3s'; t.style.opacity = 0; t.style.transform = 'translateY(-8px)'; setTimeout(() => t.remove(), 320); }, 3200);
}
let helpPopup = null;
let helpAnchor = null;
let helpCleanup = null;
function closeHelp() {
  helpCleanup?.();
  helpCleanup = null;
  helpPopup?.remove();
  helpPopup = null;
  helpAnchor?.setAttribute('aria-expanded', 'false');
  helpAnchor = null;
}
function showHelp(anchor, title, text) {
  if (helpAnchor === anchor && helpPopup?.isConnected) { closeHelp(); return; }
  closeHelp();
  helpAnchor = anchor;
  helpPopup = h('div', { class: 'help-bubble', role: 'tooltip' }, h('b', {}, title), h('div', {}, text));
  helpPopup.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(helpPopup);
  const r = anchor.getBoundingClientRect();
  const pr = helpPopup.getBoundingClientRect();
  const left = Math.max(10, Math.min(r.left, innerWidth - pr.width - 10));
  let top = r.bottom + 8;
  if (top + pr.height > innerHeight - 10) top = Math.max(10, r.top - pr.height - 8);
  helpPopup.style.left = `${left}px`;
  helpPopup.style.top = `${top}px`;
  const onDown = (e) => { if (!helpPopup?.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closeHelp(); };
  const onKey = (e) => { if (e.key === 'Escape') closeHelp(); };
  const onMove = () => closeHelp();
  const bind = () => {
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    addEventListener('resize', onMove);
    addEventListener('scroll', onMove, true);
  };
  setTimeout(bind, 0);
  helpCleanup = () => {
    document.removeEventListener('pointerdown', onDown);
    document.removeEventListener('keydown', onKey);
    removeEventListener('resize', onMove);
    removeEventListener('scroll', onMove, true);
  };
}
function helpButton(text, title) {
  if (!text) return null;
  const b = h('button', { type: 'button', class: 'help-btn', 'aria-label': `Aide : ${title}`, 'aria-expanded': 'false' }, icon('info'));
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    showHelp(b, title, text);
    b.setAttribute('aria-expanded', String(helpAnchor === b));
  });
  return b;
}
const fmtDur = (s) => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}` : `${(s / 3600).toFixed(1)} h`;
const fmtDate = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- state ----------
const initialView = readStorage('gs_view') === 'create' ? 'image' : (readStorage('gs_view') || 'image');
const S = {
  user: null, apps: [], view: initialView,
  queue: { state: 'online', jobs: [] }, gpu: null, profiles: [],
  runtime: null,
  llm: { profiles: [], status: null, chat: [], sending: false },
  form: {
    appId: readStorage('gs_app') || null, values: {}, uploads: {}, uploadMeta: {},
    taskByCategory: {}, selected: {},
  },
  gallery: {
    jobs: [], loading: false, end: false, cursor: null, seq: 0, debounce: null, all: false, fav: false,
    filters: { q: '', app: '', engine: '', lora: '', from: '', to: '', duration: '', format: '', sort: 'recent' },
  },
};
let es = null;
let statusPoller = null;
let statusDebounce = null;
let llmPollTimer = null;

function runtimeShortName(name) {
  if (!name) return '';
  const low = String(name).toLowerCase();
  const h3 = low.match(/minimax_h3_(fl2va|ref2va)_pruned_(int8|w6a8)/);
  if (h3) return `H3 ${h3[1].toUpperCase()} ${h3[2].toUpperCase()}`;
  if (low.includes('pika_h3_flex')) return `Pika Flex ${low.includes('ref2va') ? 'Ref2VA' : 'FL2VA'}`;
  if (low.includes('dmad_') && low.includes('minimax_h3')) return 'DMAD H3';
  const turbo = low.match(/minimax_h3_(fl2v|ref2v)_turbo/);
  if (turbo) return `H3 ${turbo[1].toUpperCase()} Turbo`;
  if (low.includes('qwen_image_2.1')) return low.includes('turbo') ? 'Qwen Image 2.1 Turbo' : 'Qwen Image 2.1';
  if (low.includes('seedvr2_7b')) return 'SeedVR2 7B';
  if (low.includes('seedvr2_3b')) return 'SeedVR2 3B';
  return String(name).replace(/\.(safetensors|gguf)$/i, '');
}

function runtimeBar() {
  const r = S.runtime;
  if (!r) return h('section', { class: 'runtime-bar loading', id: 'runtime-bar' }, 'État du serveur…');
  const llm = r.llm || {};
  const llmActive = ['loading', 'ready'].includes(llm.state);
  const gpuLlm = llmActive && llm.hardware === 'gpu';
  const shownEngine = r.engine || (llmActive ? 'llm' : null);
  const engine = shownEngine === 'tela' ? 'Tela' : shownEngine === 'comfy' ? 'ComfyUI' : shownEngine === 'llm' ? 'LLM' : 'Aucun moteur';
  const loaded = r.loaded || {};
  const active = r.activeJob;
  const app = active ? S.apps.find((a) => a.id === active.appId) : null;
  const stateLabel = r.state === 'online' ? null : r.state === 'paused' ? 'Pause' : 'Hors ligne';
  const model = !r.engine && llmActive ? (llm.profileName || llm.profileId) : loaded.model ? runtimeShortName(loaded.model) : (active ? 'Chargement…' : 'Aucun modèle chargé');
  const lora = !r.engine && llmActive ? (llm.hardware === 'cpu' ? 'processeur' : 'GPU') : loaded.lora ? `LoRA ${runtimeShortName(loaded.lora)}` : 'sans LoRA';
  const vram = r.vramUsedGB != null && r.vramTotalGB != null ? `${String(r.vramUsedGB).replace('.', ',')} / ${String(r.vramTotalGB).replace('.', ',')} Go` : '—';
  const temp = r.temperatureC != null ? `${Math.round(r.temperatureC)} °C` : '—';
  const progress = `${Math.round((active?.progress || 0) * 100)} %`;
  const stage = active?.stage ? (/%\s*$/.test(active.stage) ? active.stage : `${active.stage} · ${progress}`) : progress;
  const render = active
    ? `Rendu #${active.id} · ${app?.name || active.appId} · ${stage}`
    : gpuLlm && r.queueCount && llm.priority === 'llm' ? 'GPU occupé par le LLM — générations en attente'
      : r.queueCount ? `${r.queueCount} en attente` : 'Aucun rendu en cours';
  return h('section', { class: `runtime-bar ${shownEngine ? 'active' : 'idle'}`, id: 'runtime-bar', 'aria-label': 'État du serveur' },
    h('div', { class: 'runtime-engine' },
      h('span', { class: `dot ${shownEngine ? 'online' : 'offline'}` }),
      h('b', {}, engine),
      stateLabel ? h('span', { class: 'tag j' }, stateLabel) : null),
    h('div', { class: 'runtime-model', title: `${loaded.model || model} · ${loaded.lora || lora}` },
      h('span', { class: 'runtime-name' }, model), h('span', { class: 'dim' }, lora)),
    h('div', { class: 'runtime-meta' },
      h('span', {}, `VRAM ${vram}`), h('span', {}, temp), h('span', { class: 'runtime-render', title: render }, render)));
}
function refreshStatus() {
  return api('/api/status').then((r) => {
    S.runtime = r; S.gpu = r.gpu || S.gpu;
    const el = $('#runtime-bar');
    if (el) el.replaceWith(runtimeBar());
    const gpuEl = $('#gpu'); if (gpuEl) gpuEl.replaceWith(gpuPanel());
  }).catch(() => {});
}
function scheduleStatusRefresh() {
  clearTimeout(statusDebounce);
  statusDebounce = setTimeout(refreshStatus, 350);
}

function connectEvents() {
  es?.close();
  es = new EventSource('/api/events');
  es.addEventListener('queue', (e) => { S.queue = JSON.parse(e.data); refreshLive(); scheduleStatusRefresh(); });
  es.addEventListener('gpu', (e) => { S.gpu = JSON.parse(e.data); refreshGpu(); scheduleStatusRefresh(); });
  // Sampling-step progress (the server only re-emits 'queue' between nodes, so the ring would freeze otherwise).
  es.addEventListener('progress', (e) => {
    const p = JSON.parse(e.data);
    const j = S.queue.jobs.find((x) => x.id === p.jobId);
    if (j) { j.progress = Math.min(0.99, p.value / p.max); j.stage = `${p.stage} ${p.value}/${p.max}`; refreshLive(); }
  });
  es.addEventListener('done', (e) => {
    const d = JSON.parse(e.data);
    toast(`Génération #${d.jobId} terminée ✨`, 'ok');
    if (navigator.vibrate) navigator.vibrate(30);
    if (S.view === 'gallery') loadGallery(true);
  });
  es.onerror = () => { /* EventSource reconnects automatically */ };
}

function go(view) {
  if (S.view === view) return;
  S.view = view; writeStorage('gs_view', view);
  window.scrollTo(0, 0);
  if (document.startViewTransition) document.startViewTransition(() => render()); else render();
}

// ---------- root render ----------
async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try { S.user = (await api('/api/me')).user; } catch { S.user = null; }
  if (S.user) await afterLogin();
  render();
}
async function afterLogin() {
  if (S.user.mustChangePassword) return;
  const [{ apps }, { profiles }, { profiles: llmProfiles }, { status: llmStatus }] = await Promise.all([
    api('/api/apps'), api('/api/profiles'), api('/api/llm/profiles'), api('/api/llm/status'),
  ]);
  S.apps = apps; S.profiles = profiles; S.llm.profiles = llmProfiles; S.llm.status = llmStatus;
  if (!S.apps.find((a) => a.id === S.form.appId)) S.form.appId = S.apps[0]?.id;
  connectEvents();
  await refreshStatus();
  if (statusPoller) clearInterval(statusPoller);
  statusPoller = setInterval(refreshStatus, 5000);
}

function render() {
  const root = $('#root');
  root.replaceChildren();
  if (!S.user) return root.append(viewLogin());
  if (S.user.mustChangePassword) return root.append(viewForcePassword());
  const views = {
    image: () => viewCreate('image'), video: () => viewCreate('video'), text: viewText,
    queue: viewQueue, gallery: viewGallery, admin: viewAdmin, me: viewMe, help: viewAide,
  };
  if (!views[S.view]) S.view = 'image';
  if (S.view === 'admin' && S.user.role !== 'admin') S.view = 'image';
  root.append(h('div', { class: 'shell' }, nav(), h('main', { class: 'main' }, runtimeBar(), S.view === 'help' ? null : tutoBanner(), views[S.view]())));
}

function hideTutoBanner() {
  tutoBannerHidden = true;
  writeStorage(TUTO_BANNER_KEY, '1');
}

function openAide() {
  hideTutoBanner();
  go('help');
}

function tutoBanner() {
  if (tutoBannerHidden) return null;
  return h('section', { class: 'tuto-banner', 'aria-label': 'Découvrir l’app' },
    h('div', { class: 'tuto-banner-head' },
      h('span', { class: 'tuto-banner-icon', 'aria-hidden': 'true' }, icon('info')),
      h('div', { class: 'grow' },
        h('b', {}, 'Découvrir l’app'),
        h('div', { class: 'small muted' }, 'Un guide simple explique les images, les vidéos, la file et les jokers.'))),
    h('div', { class: 'tuto-banner-actions' },
      h('button', { type: 'button', class: 'btn sm primary', onclick: openAide }, 'Ouvrir l’aide'),
      h('button', { type: 'button', class: 'btn icon-btn ghost', 'aria-label': 'Fermer le bandeau d’aide', title: 'Fermer',
        onclick: () => { hideTutoBanner(); render(); } }, icon('x'))));
}

function nav() {
  const mine = S.queue.jobs.filter((j) => j.mine).length;
  const items = [
    ['image', 'image', 'Image'], ['video', 'film', 'Vidéo'], ['text', 'message', 'Texte'],
    ['queue', 'list', 'File', S.queue.jobs.length || null], ['gallery', 'grid', 'Galerie'],
    ...(S.user.role === 'admin' ? [['admin', 'shield', 'Admin']] : []),
    ['help', 'info', 'Aide'], ['me', 'user', 'Moi'],
  ];
  return h('nav', { class: 'nav', id: 'nav', 'aria-label': 'Navigation principale' },
    h('div', { class: 'brand' }, h('img', { src: '/icon.svg', alt: '' }), 'GenStudio'),
    items.map(([v, ic, label, badge]) => h('button', { type: 'button', class: S.view === v ? 'on' : '', onclick: () => go(v), 'aria-label': label, 'aria-current': S.view === v ? 'page' : null },
      icon(ic), h('span', {}, label), badge ? h('span', { class: 'badge', 'data-badge': v }, badge) : null)),
    mine ? null : null);
}

function topbar(title, ...right) {
  return h('div', { class: 'topbar' }, h('h1', {}, title), h('div', { class: 'sp' }), ...right);
}
const jokerPill = () => h('span', { class: 'joker', title: 'Jokers : passer devant la file' }, icon('star', { width: 15, height: 15 }), S.user.jokers);

// ---------- login ----------
function viewLogin() {
  const u = h('input', { class: 'in', autocomplete: 'username', placeholder: 'Identifiant', 'aria-label': 'Identifiant', required: true });
  const p = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', placeholder: 'Mot de passe', 'aria-label': 'Mot de passe', required: true });
  const b = h('button', { class: 'btn primary big', type: 'submit' }, 'Se connecter');
  return h('div', { class: 'login' }, h('form', { class: 'card stack', onsubmit: async (e) => {
    e.preventDefault(); b.disabled = true;
    try { S.user = (await api('/api/login', { method: 'POST', body: { username: u.value, password: p.value } })).user; await afterLogin(); render(); }
    catch (err) { toast(err.message, 'err'); b.disabled = false; }
  } }, h('img', { class: 'logo', src: '/icon.svg', alt: '' }), h('h1', {}, 'GenStudio'),
  h('p', { class: 'muted', style: { margin: '0 0 8px' } }, 'Image, vidéo et 3D sur ta propre carte graphique.'), u, p, b));
}

function viewForcePassword() {
  const cur = h('input', { class: 'in', type: 'password', placeholder: 'Mot de passe actuel / temporaire', 'aria-label': 'Mot de passe actuel ou temporaire', autocomplete: 'current-password' });
  const nx = h('input', { class: 'in', type: 'password', placeholder: 'Nouveau mot de passe (10+ caractères)', 'aria-label': 'Nouveau mot de passe', autocomplete: 'new-password' });
  return h('div', { class: 'login' }, h('form', { class: 'card stack', onsubmit: async (e) => {
    e.preventDefault();
    try { await api('/api/me/password', { method: 'POST', body: { current: cur.value, next: nx.value } }); S.user.mustChangePassword = false; toast('Mot de passe mis à jour', 'ok'); await afterLogin(); render(); }
    catch (err) { toast(err.message, 'err'); }
  } }, h('h1', {}, 'Nouveau mot de passe'), h('p', { class: 'muted' }, 'Première connexion : choisis ton mot de passe.'), cur, nx,
  h('button', { class: 'btn primary big', type: 'submit' }, 'Valider')));
}

// ---------- create ----------
function appCapability(app) {
  return app?.capabilities?.[app.engine || 'comfy'] || null;
}

function h3FramesFor(seconds) {
  const f = Math.max(5, Math.round(Number(seconds || 0) * 24));
  return f + ((5 - (f % 17)) + 17) % 17;
}

function capabilityInput(app, raw) {
  const cap = appCapability(app);
  const inp = { ...raw };
  if (cap?.duration?.input === inp.key) {
    Object.assign(inp, {
      type: 'number', ui: 'slider', min: cap.duration.min, max: cap.duration.max,
      step: cap.duration.step ?? 1, unit: cap.duration.unit || 's',
      fps: cap.duration.fps, frameRule: cap.duration.frameRule,
    });
  }
  const format = (cap?.formats || []).find((f) => f.input === inp.key);
  if (format?.values && inp.options) inp.options = inp.options.filter((o) => format.values.includes(o.value));
  for (const entries of Object.values(cap?.references || {})) {
    const ref = (entries || []).find((r) => r.input === inp.key);
    if (ref) { inp.min = ref.min; inp.max = ref.max; }
  }
  return inp;
}

function qualityPresetField(app, cap, values) {
  const q = cap?.quality;
  if (!q) return null;
  if (!q.input) {
    return h('div', { class: 'f' },
      h('span', { class: 'field-label' }, h('span', {}, 'Qualité'), helpButton(q.note || 'Ce mode a un seul niveau de qualité.', 'Qualité')),
      h('div', { class: 'chips' }, h('span', { class: 'chip on', 'aria-disabled': 'true' }, 'Équilibré fixe')));
  }
  const labels = [['rapide', 'Rapide'], ['equilibre', 'Équilibré'], ['qualite', 'Qualité']];
  return h('div', { class: 'f' },
    h('span', { class: 'field-label' }, h('span', {}, 'Qualité'), helpButton(q.note || 'Règle plusieurs paramètres d’un coup. Le détail reste disponible dans Réglages avancés.', 'Qualité')),
    h('div', { class: 'chips' }, labels.map(([key, label]) => {
      const value = q.presets?.[key];
      const disabled = value === null || value === undefined;
      const active = !disabled && String(values[q.input]) === String(value);
      return h('button', {
        type: 'button', class: `chip ${active ? 'on' : ''}`, disabled, 'aria-pressed': String(active),
        title: disabled ? 'Ce mode ne propose pas ce niveau.' : null,
        onclick: () => { values[q.input] = value; render(); },
      }, label);
    })));
}

function viewCreate(kind) {
  const apps = S.apps.filter((a) => a.category === kind);
  const title = kind === 'video' ? 'Vidéo' : 'Image';
  if (!apps.length) return h('div', { class: 'enter' }, topbar(title, jokerPill()), h('div', { class: 'empty' }, 'Aucun mode disponible.'));
  const taskMap = new Map();
  for (const a of apps) if (a.task) taskMap.set(a.task, a.taskLabel || a.task);
  const tasks = [...taskMap.entries()];
  let task = S.form.taskByCategory[kind];
  if (!taskMap.has(task)) task = tasks[0]?.[0] || null;
  if (task) S.form.taskByCategory[kind] = task;
  const modes = apps.filter((a) => a.task === task);
  const app = modes.find((a) => a.id === (S.form.selected[kind] || S.form.appId)) || modes[0];
  if (!app) return h('div', { class: 'enter' }, topbar(title, jokerPill()), h('div', { class: 'empty' }, 'Aucun mode disponible.'));
  S.form.selected[kind] = app.id;
  S.form.appId = app.id;
  const values = (S.form.values[app?.id] ||= {});
  for (const inp of app.inputs || []) {
    if (values[inp.key] === undefined && inp.default !== undefined) values[inp.key] = inp.default;
    if (inp.multiple && !Array.isArray(values[inp.key])) values[inp.key] = values[inp.key] ? [values[inp.key]] : [];
  }
  const cap = appCapability(app);
  const simpleKeys = cap?.simple || (app.inputs || []).filter((i) => !i.advanced).map((i) => i.key);
  const simpleSet = new Set(simpleKeys);

  const fields = h('div', { class: 'stack' });
  const adv = h('div', { class: 'stack' });
  for (const key of simpleKeys) {
    const raw = (app.inputs || []).find((i) => i.key === key);
    if (raw) fields.append(field(app, capabilityInput(app, raw), values));
  }
  const quality = qualityPresetField(app, cap, values);
  if (quality) fields.append(quality);
  for (const note of cap?.notes || []) fields.append(h('div', { class: 'small muted' }, note));
  for (const raw of app.inputs || []) {
    if (!simpleSet.has(raw.key)) adv.append(field(app, capabilityInput(app, raw), values));
  }
  const estimateEl = h('div', { class: 'estimate loading', 'aria-live': 'polite' }, h('span', {}, 'Estimation en cours…'));
  const recalc = () => { if (app) queueEstimate(app, values, estimateEl); };
  fields.addEventListener('input', recalc);
  fields.addEventListener('change', recalc);
  adv.addEventListener('input', recalc);
  adv.addEventListener('change', recalc);
  if (app) queueMicrotask(recalc);
  const myQueued = S.queue.jobs.filter((j) => j.mine).length;
  const useJoker = h('input', { type: 'checkbox', disabled: S.user.jokers <= 0 });
  const submit = h('button', { class: 'btn primary big', disabled: !!app?.missing?.length, onclick: () => submitJob(app, values, useJoker.checked, submit) }, icon('sparkles'), app?.missing?.length ? 'Modèles en cours d’installation…' : 'Générer');
  const ahead = S.queue.jobs.length;
  const eta = S.queue.jobs.at(-1)?.etaSeconds || 0;

  const profSel = h('select', { class: 'in', 'aria-label': 'Charger un profil enregistré', onchange: (e) => {
    const p = S.profiles.find((x) => String(x.id) === e.target.value); if (!p) return;
    const profileApp = S.apps.find((a) => a.id === p.app_id);
    if (!profileApp) return;
    S.form.taskByCategory[profileApp.category] = profileApp.task;
    S.form.selected[profileApp.category] = profileApp.id;
    S.form.appId = p.app_id; S.form.values[p.app_id] = expandLegacyParams(profileApp, p.params);
    S.view = profileApp.category; writeStorage('gs_view', S.view); render(); toast(`Profil « ${p.name} » chargé`);
  } }, h('option', { value: '' }, 'Charger un profil…'), S.profiles.map((p) => h('option', { value: p.id }, `${p.name} · ${S.apps.find((a) => a.id === p.app_id)?.name || p.app_id}`)));

  return h('div', { class: 'enter' },
    topbar(title, jokerPill()),
    S.queue.state !== 'online' ? stateBanner() : null,
    h('div', { class: 'sect' }, 'Que veux-tu faire ?'),
    h('div', { class: 'task-grid', role: 'group', 'aria-label': 'Tâches disponibles' }, tasks.map(([id, label]) => h('button', {
      type: 'button', class: `task-btn ${id === task ? 'on' : ''}`, 'aria-pressed': String(id === task),
      onclick: () => {
        S.form.taskByCategory[kind] = id;
        const first = apps.find((a) => a.task === id);
        if (first) { S.form.selected[kind] = first.id; writeStorage('gs_app', first.id); }
        render();
      },
    }, label))),
    h('div', { class: 'sect' }, 'Modèle et moteur'),
    h('div', { class: 'modes', style: { margin: '14px 0 18px' } }, modes.map((m) => h('button', { type: 'button', class: `mode ${m.id === app?.id ? 'on' : ''}`, 'aria-pressed': String(m.id === app?.id), onclick: () => {
      S.form.selected[kind] = m.id; S.form.appId = m.id; writeStorage('gs_app', m.id); render();
      if (innerWidth < 900) setTimeout(() => $('#create-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
    } },
      h('div', { class: 'ic' }, icon(m.icon)), h('b', {}, m.modelLabel || m.name),
      h('span', { class: 'model-sub' }, `${m.engine === 'tela' ? 'Tela' : 'ComfyUI'} · ${m.name}`),
      h('span', {}, m.missing?.length ? '⏳ Modèles en cours d’installation' : m.description)))),
    app ? h('div', { class: 'create-grid', id: 'create-form' },
      h('div', { class: 'card stack' }, fields, adv.childElementCount ? h('details', { class: 'adv' }, h('summary', {}, 'Réglages avancés'), adv) : null),
      h('div', { class: 'create-side stack' },
        h('div', { class: 'card stack' },
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', {}, app.name), h('div', { class: 'small muted' }, `≈ ${fmtDur(app.estSeconds || 60)} par rendu · ${app.license || ''}`))),
          h('div', { class: 'small muted' }, ahead ? `${ahead} génération${ahead > 1 ? 's' : ''} devant · attente ≈ ${fmtDur(eta)}` : 'File vide : démarrage immédiat'),
          estimateEl,
          h('label', { class: 'switch' }, useJoker, h('span', {}, 'Utiliser un joker (passer devant)', h('span', { class: 'small dim' }, ` — ${S.user.jokers} restant${S.user.jokers > 1 ? 's' : ''}`))),
          submit,
          myQueued ? h('button', { class: 'btn ghost', onclick: () => go('queue') }, `Voir mes ${myQueued} en cours →`) : null),
        h('div', { class: 'card stack' }, h('b', {}, 'Profils'), profSel,
          h('button', { class: 'btn sm', onclick: () => saveProfile(app, values) }, icon('save'), 'Enregistrer ces réglages')))) : h('div', { class: 'empty' }, 'Aucun mode disponible.'));
}

function openAppForm(appId, loadedValues = null) {
  const app = S.apps.find((a) => a.id === appId);
  if (!app) return;
  S.form.taskByCategory[app.category] = app.task;
  S.form.selected[app.category] = app.id;
  S.form.appId = app.id;
  if (loadedValues) S.form.values[app.id] = loadedValues;
  writeStorage('gs_app', app.id);
  if (S.view === app.category) render(); else go(app.category);
}

function field(app, inp, values) {
  if (values[inp.key] === undefined && inp.default !== undefined) values[inp.key] = inp.default;
  if (inp.multiple) {
    if (!Array.isArray(values[inp.key])) values[inp.key] = values[inp.key] ? [values[inp.key]] : [];
  }
  const set = (v) => { values[inp.key] = v; };
  const labelLine = (extra) => h('span', { class: 'field-label' }, h('span', {}, inp.label, extra || null), helpButton(inp.help, inp.label));
  const lab = (control, extra) => h('label', { class: 'f' }, labelLine(extra), control);
  switch (inp.type) {
    case 'textarea': return lab(h('textarea', { class: 'in', placeholder: inp.placeholder || '', maxLength: inp.maxLength || 4000, value: values[inp.key] || '', oninput: (e) => set(e.target.value) }));
    case 'text': return lab(h('input', { class: 'in', value: values[inp.key] || '', oninput: (e) => set(e.target.value) }));
    case 'select': {
      if (inp.ui === 'chips' || inp.options.length <= 4) {
        const wrap = h('div', { class: 'chips' });
        const draw = () => wrap.replaceChildren(...inp.options.map((o) => {
          const chip = h('button', { type: 'button', class: `chip ${o.help ? 'has-help' : ''} ${values[inp.key] === o.value ? 'on' : ''}`, 'aria-pressed': String(values[inp.key] === o.value), disabled: !!o.disabled,
            title: o.disabled ? 'Modèle en cours d’installation' : null, style: o.disabled ? { opacity: .4 } : null,
            onclick: () => { set(o.value); draw(); wrap.dispatchEvent(new Event('change', { bubbles: true })); } }, o.label, o.disabled ? ' ⏳' : '');
          if (!o.help) return chip;
          return h('span', { class: 'choice' }, chip, helpButton(o.help, `${inp.label} · ${o.label}`));
        }));
        draw(); return lab(wrap);
      }
      const select = h('select', { class: 'in', onchange: (e) => { set(e.target.value); syncHelp(); } }, inp.options.map((o) => h('option', { value: o.value, selected: values[inp.key] === o.value }, o.label)));
      const optionHelp = h('span', { class: 'select-help' });
      const syncHelp = () => {
        const opt = inp.options.find((o) => o.value === values[inp.key]) || inp.options[0];
        optionHelp.replaceChildren(helpButton(opt?.help, `${inp.label} · ${opt?.label}`));
      };
      syncHelp();
      return lab(h('div', { class: 'select-row' }, select, optionHelp));
    }
    case 'number': {
      if (inp.ui === 'slider') {
        const out = h('b', {}, values[inp.key]);
        const detail = h('span', { class: 'small dim' });
        const sync = () => {
          const v = Number(values[inp.key]);
          out.textContent = String(v).replace('.', ',');
          if (inp.fps && inp.frameRule === '17k+5') {
            const frames = h3FramesFor(v);
            detail.textContent = ` · ${frames} images (${(frames / inp.fps).toFixed(2).replace('.', ',')} s)`;
          } else {
            detail.textContent = '';
          }
        };
        sync();
        const range = h('input', {
          type: 'range', min: inp.min, max: inp.max, step: inp.step ?? 1, value: values[inp.key],
          oninput: (e) => { set(Number(e.target.value)); sync(); },
        });
        return h('label', { class: 'f' }, labelLine(),
          h('div', { class: 'slider-wrap' },
            h('div', { class: 'slider-head' },
              h('span', { class: 'slider-val' }, out, inp.unit || (inp.key === 'duration' ? ' s' : '')),
              detail),
            range));
      }
      return lab(h('input', { class: 'in', type: 'number', min: inp.min, max: inp.max, value: values[inp.key], oninput: (e) => set(Number(e.target.value)) }));
    }
    case 'boolean': return h('div', { class: 'bool-field' }, h('label', { class: 'switch grow' }, h('input', { type: 'checkbox', checked: !!values[inp.key], onchange: (e) => set(e.target.checked) }), h('span', {}, inp.label)), helpButton(inp.help, inp.label));
    case 'seed': return lab(h('div', { class: 'row' },
      h('input', { class: 'in grow', type: 'number', placeholder: 'Aléatoire', value: values[inp.key] === -1 ? '' : values[inp.key], oninput: (e) => set(e.target.value === '' ? -1 : Number(e.target.value)) })), h('span', { class: 'dim' }, ' (vide = aléatoire)'));
    case 'image': case 'video': case 'audio':
      return lab(inp.multiple ? mediaList(inp, values) : dropZone(inp, values));
    default: return h('div', {}, inp.label);
  }
}

const MEDIA_UI = {
  image: { accept: 'image/png,image/jpeg,image/webp', hint: 'une image' },
  video: { accept: 'video/mp4,video/webm', hint: 'une vidéo' },
  audio: { accept: 'audio/wav,audio/mpeg,audio/flac,audio/ogg,.wav,.mp3,.flac,.ogg', hint: 'un audio WAV, MP3, FLAC ou OGG' },
};

async function uploadMedia(file) {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api('/api/uploads', { method: 'POST', form: fd });
  S.form.uploads[r.id] = URL.createObjectURL(file);
  S.form.uploadMeta[r.id] = { id: r.id, kind: r.kind, mime: r.mime, size: r.size, width: r.width, height: r.height };
  return r.id;
}

function mediaPreview(type, id) {
  const src = S.form.uploads[id] || `/api/uploads/${id}`;
  if (type === 'image') return h('img', { src, alt: '' });
  if (type === 'audio') return h('div', { class: 'audio-prev' }, icon('volume'), h('audio', { src, controls: true, preload: 'metadata' }));
  return h('video', { src, muted: true, loop: true, autoplay: true, playsInline: true });
}

function mediaList(inp, values) {
  const ids = values[inp.key];
  const ui = MEDIA_UI[inp.type];
  const file = h('input', { type: 'file', accept: ui.accept, multiple: true, hidden: true });
  const list = h('div', { class: 'media-list' });
  const add = h('button', { type: 'button', class: 'btn sm', onclick: () => file.click() }, icon('plus'), 'Ajouter');
  const counter = h('span', { class: 'small dim' });
  const draw = () => {
    list.replaceChildren(...ids.map((id, i) => h('div', { class: 'media-item' },
      h('div', { class: 'media-thumb' }, mediaPreview(inp.type, id)),
      h('div', { class: 'grow' }, h('b', {}, `${inp.label} ${i + 1}`), h('div', { class: 'small dim' }, `upload ${id}`)),
      h('button', { type: 'button', class: 'btn icon-btn', 'aria-label': 'Retirer', title: 'Retirer',
        onclick: () => { ids.splice(i, 1); draw(); list.dispatchEvent(new Event('input', { bubbles: true })); } }, icon('x')))));
    const max = inp.max ?? 9;
    counter.textContent = `${ids.length}/${max}`;
    add.disabled = ids.length >= max;
  };
  file.addEventListener('change', async () => {
    const files = [...file.files];
    if (!files.length) return;
    add.disabled = true;
    try {
      for (const f of files) {
        if (ids.length >= (inp.max ?? 9)) break;
        ids.push(await uploadMedia(f));
        draw();
        list.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) { toast(e.message, 'err'); }
    file.value = '';
    draw();
  });
  draw();
  return h('div', { class: 'media-list-wrap' }, file, list,
    h('div', { class: 'row' }, add, counter,
      h('span', { class: 'small dim' }, `Touche ou glisse ${ui.hint}${inp.max ? ` (max ${inp.max})` : ''}`)));
}

function dropZone(inp, values) {
  const ui = MEDIA_UI[inp.type];
  const accept = ui.accept;
  const file = h('input', { type: 'file', accept, hidden: true });
  const zone = h('div', { class: 'drop', tabindex: 0 });
  const draw = () => {
    const id = values[inp.key];
    zone.replaceChildren(file);
    if (id) {
      zone.append(mediaPreview(inp.type, id),
        h('button', { type: 'button', class: 'btn icon-btn x', 'aria-label': 'Retirer', onclick: (e) => { e.stopPropagation(); values[inp.key] = null; draw(); zone.dispatchEvent(new Event('input', { bubbles: true })); } }, icon('x')));
    } else zone.append(h('div', { class: 'ph' }, icon('upload'), `Touche ou glisse ${ui.hint}`, h('div', { class: 'small dim' }, inp.optional ? 'optionnel' : '')));
  };
  const upload = async (f) => {
    if (!f) return;
    zone.replaceChildren(file, h('div', { class: 'ph' }, h('div', { class: 'spin', style: { margin: '0 auto 8px' } }), 'Envoi…'));
    try {
      values[inp.key] = await uploadMedia(f);
    } catch (e) { toast(e.message, 'err'); }
    draw();
    zone.dispatchEvent(new Event('input', { bubbles: true }));
  };
  zone.addEventListener('click', (e) => { if (!e.target.closest('audio, video')) file.click(); });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') file.click(); });
  file.addEventListener('change', () => { upload(file.files[0]); file.value = ''; });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); upload(e.dataTransfer.files[0]); });
  draw();
  return zone;
}

const estimateTimers = new Map();
const estimateVersions = new Map();

function queueEstimate(app, values, el) {
  const previous = estimateTimers.get(app.id);
  if (previous) clearTimeout(previous);
  estimateTimers.set(app.id, setTimeout(async () => {
    const version = (estimateVersions.get(app.id) || 0) + 1;
    estimateVersions.set(app.id, version);
    try {
      const e = await api('/api/estimate', {
        method: 'POST',
        body: { appId: app.id, params: values, uploads: S.form.uploadMeta || {} },
      });
      if (estimateVersions.get(app.id) !== version || !el.isConnected) return;
      drawEstimate(el, e);
    } catch (err) {
      if (estimateVersions.get(app.id) !== version || !el.isConnected) return;
      el.className = 'estimate warn-mild';
      el.replaceChildren(h('span', {}, 'Estimation indisponible'), h('div', { class: 'est-warn' }, err.message));
    }
  }, 280));
}

function drawEstimate(el, e) {
  const level = e.level || (e.offload ? 'red' : (e.warnings?.length ? 'orange' : 'green'));
  const cls = level === 'red' ? 'warn-hard' : (level === 'orange' ? 'warn-mild' : 'ok');
  el.className = `estimate ${cls}`;
  const metric = (label, value, title) => h('div', { class: 'est-metric', title }, h('span', {}, label), h('b', {}, value));
  const fmt1 = (v) => String(Math.round(Number(v || 0) * 10) / 10).replace('.', ',');
  let tag = null;
  if (Number.isFinite(e.streamedBlocks) && e.streamedBlocks > 0) {
    const tone = level === 'red' ? 'bad' : (level === 'orange' ? 'j' : 'ok');
    const slow = e.slowdownPct > 0 ? ` · +${Math.round(e.slowdownPct)} %` : '';
    tag = h('span', { class: `tag ${tone}` }, `${e.streamedBlocks}/${e.totalBlocks || 50} blocs${slow}`);
  } else if (e.partialOffload || e.offload || e.vramGB > 23) {
    const tone = level === 'red' ? 'bad' : 'j';
    const slow = e.slowdownPct > 0 ? ` · +${Math.round(e.slowdownPct)} %` : '';
    tag = h('span', { class: `tag ${tone}` }, `débord${slow}`);
  }
  const ramTitle = e.ramFreeGB != null
    ? `RAM libre : ${fmt1(e.ramFreeGB)} Go${e.ramTotalGB != null ? ` / ${fmt1(e.ramTotalGB)} Go` : ''}`
    : undefined;
  el.replaceChildren(
    h('div', { class: 'est-head' }, h('b', {}, 'Estimation du rendu'), tag),
    h('div', { class: 'est-grid' },
      metric('Durée', `≈ ${fmtDur(e.seconds)}`),
      metric('VRAM', `${String(e.vramGB).replace('.', ',')} Go`),
      metric('RAM', `${String(e.ramGB).replace('.', ',')} Go`, ramTitle)),
    ...(e.notes || []).map((w) => h('div', { class: 'est-note' }, w)),
    ...(e.warnings || []).map((w) => h('div', { class: 'est-warn' }, w)),
    h('div', { class: 'small dim' }, e.calibration?.samples
      ? `Calé sur ${e.calibration.samples} rendu${e.calibration.samples > 1 ? 's' : ''} réel${e.calibration.samples > 1 ? 's' : ''} (${e.calibration.source})`
      : 'Coefficient initial issu des mesures de référence'));
}

async function submitJob(app, values, useJoker, btn) {
  btn.disabled = true;
  try {
    const { id } = await api('/api/jobs', { method: 'POST', body: { appId: app.id, params: values, useJoker } });
    if (useJoker) S.user.jokers--;
    toast(`Ajouté à la file (#${id})`, 'ok');
    if (navigator.vibrate) navigator.vibrate(15);
    go('queue');
  } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
}

async function saveProfile(app, values) {
  const name = await promptModal('Nom du profil', 'Ex. : Trailer gore 768p');
  if (!name) return;
  try { await api('/api/profiles', { method: 'POST', body: { name, appId: app.id, params: values } }); S.profiles = (await api('/api/profiles')).profiles; toast('Profil enregistré', 'ok'); render(); }
  catch (e) { toast(e.message, 'err'); }
}

// ---------- queue ----------
function stateBanner() {
  const s = S.queue.state;
  const txt = { online: 'Serveur en ligne', paused: 'File en pause — les demandes sont conservées', offline: 'Serveur coupé (mode jeu) — les demandes attendent son retour' }[s];
  return h('div', { class: 'state-banner', id: 'state-banner' }, h('span', { class: `dot ${s}` }), h('div', { class: 'grow' }, txt));
}

function ring(p) {
  const C = 2 * Math.PI * 17;
  return h('svg', { class: 'ring', viewBox: '0 0 42 42' },
    h('defs', {}, h('linearGradient', { id: 'rg', x1: '0', y1: '0', x2: '1', y2: '1' }, h('stop', { offset: '0', 'stop-color': '#8b5cf6' }), h('stop', { offset: '1', 'stop-color': '#22d3ee' }))),
    h('circle', { class: 't', cx: 21, cy: 21, r: 17 }),
    h('circle', { class: 'v', cx: 21, cy: 21, r: 17, 'stroke-dasharray': C, 'stroke-dashoffset': C * (1 - (p || 0)) }));
}

function queueItem(j) {
  const app = S.apps.find((a) => a.id === j.appId);
  const isAdmin = S.user.role === 'admin';
  const run = j.status === 'running';
  const actions = h('div', { class: 'row', style: { gap: '4px' } },
    j.mine && !run && !j.joker && S.user.jokers > 0 ? h('button', { type: 'button', class: 'btn icon-btn', title: 'Utiliser un joker', 'aria-label': 'Utiliser un joker', onclick: () => act(`/api/jobs/${j.id}/joker`, 'Joker utilisé ⭐', () => S.user.jokers--) }, icon('star')) : null,
    isAdmin && !run ? h('button', { type: 'button', class: 'btn icon-btn', title: 'Monter', 'aria-label': 'Monter dans la file', onclick: () => api(`/api/jobs/${j.id}`, { method: 'PATCH', body: { priority: Math.min(9, j.priority + 1) } }).catch((e) => toast(e.message, 'err')) }, icon('up')) : null,
    isAdmin && !run && j.priority > 0 ? h('button', { type: 'button', class: 'btn icon-btn', title: 'Descendre', 'aria-label': 'Descendre dans la file', onclick: () => api(`/api/jobs/${j.id}`, { method: 'PATCH', body: { priority: j.priority - 1 } }).catch((e) => toast(e.message, 'err')) }, icon('down')) : null,
    (j.mine || isAdmin) && !run && j.prompt !== undefined ? h('button', { type: 'button', class: 'btn icon-btn', title: 'Modifier le prompt', 'aria-label': 'Modifier le prompt', onclick: () => editQueued(j) }, icon('edit')) : null,
    j.mine || isAdmin ? h('button', { type: 'button', class: 'btn icon-btn danger', title: 'Annuler', 'aria-label': 'Annuler la génération', onclick: () => act(`/api/jobs/${j.id}/cancel`, 'Annulé') }, icon('x')) : null);
  return h('div', { class: `qitem ${run ? 'run' : ''} ${j.mine ? 'mine' : ''}`, 'data-job': j.id },
    run ? ring(j.progress) : h('div', { class: 'pos' }, j.position),
    h('div', { style: { minWidth: 0 } },
      h('div', { class: 'qtitle' }, app?.name || j.appId, j.mine ? h('span', { class: 'tag me' }, 'moi') : h('span', { class: 'tag' }, j.owner),
        j.joker ? h('span', { class: 'tag j' }, '⭐ joker') : null, j.priority > 1 ? h('span', { class: 'tag j' }, `priorité ${j.priority}`) : null),
      j.prompt ? h('div', { class: 'small muted', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, j.prompt) : null,
      h('div', { class: 'small dim' }, run ? `${j.stage || 'En cours'} · ${Math.round((j.progress || 0) * 100)} %` : `${j.stage || 'En attente'} · prêt dans ≈ ${fmtDur(j.etaSeconds)}`),
      run ? h('div', { class: 'bar' }, h('i', { style: { width: `${Math.round((j.progress || 0) * 100)}%` } })) : null),
    actions);
}

async function act(url, okMsg, after) {
  try { await api(url, { method: 'POST' }); after?.(); toast(okMsg, 'ok'); } catch (e) { toast(e.message, 'err'); }
}
async function editQueued(j) {
  const v = await promptModal('Modifier le prompt', '', j.prompt, true);
  if (v == null) return;
  try {
    const { job } = await api(`/api/jobs/${j.id}`);
    await api(`/api/jobs/${j.id}`, { method: 'PATCH', body: { params: { ...job.params, prompt: v } } });
    toast('Prompt modifié', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

function viewQueue() {
  const list = h('div', { class: 'stack', id: 'queue-list' });
  fillQueue(list);
  return h('div', { class: 'enter' }, topbar('File d’attente', jokerPill()), stateBanner(), list);
}
function fillQueue(list) {
  list.replaceChildren(...(S.queue.jobs.length ? S.queue.jobs.map(queueItem)
    : [h('div', { class: 'empty' }, icon('list'), h('div', {}, 'Rien en attente.'), h('button', { class: 'btn', style: { marginTop: '14px' }, onclick: () => go('image') }, 'Créer quelque chose'))]));
}
function refreshLive() {
  const list = $('#queue-list'); if (list) fillQueue(list);
  const b = $('#state-banner'); if (b) b.replaceWith(stateBanner());
  const badge = $('[data-badge="queue"]');
  if (badge) badge.textContent = S.queue.jobs.length || ''; else if (S.queue.jobs.length && $('#nav')) $('#nav').replaceWith(nav());
  if (badge && !S.queue.jobs.length) badge.remove();
  const srv = $('#srv-seg'); if (srv) srv.replaceWith(serverSeg());
}

// ---------- gallery ----------
function galleryActiveCount() {
  const g = S.gallery;
  return Object.entries(g.filters).filter(([k, v]) => v && !(k === 'sort' && v === 'recent')).length + (g.fav ? 1 : 0);
}
function updateGalleryChrome() {
  const count = galleryActiveCount();
  const label = $('#gallery-active-count');
  if (label) label.textContent = count ? `${count} filtre${count > 1 ? 's' : ''} actif${count > 1 ? 's' : ''}` : 'Aucun filtre actif';
  const reset = $('#gallery-reset'); if (reset) reset.disabled = !count;
}
async function loadGallery(reset = false) {
  const g = S.gallery;
  if (!reset && (g.loading || g.end || g.cursor == null)) return;
  if (reset) {
    g.seq++;
    g.jobs = []; g.end = false; g.cursor = null;
    const oldGrid = $('#gallery'); if (oldGrid) fillGallery(oldGrid);
  }
  const seq = g.seq;
  g.loading = true;
  const q = new URLSearchParams({ limit: 40, sort: g.filters.sort || 'recent' });
  for (const key of ['q', 'app', 'engine', 'lora', 'from', 'to', 'duration']) {
    if (g.filters[key]) q.set(key, g.filters[key]);
  }
  if (g.filters.format) q.set('format', g.filters.format);
  if (g.fav) q.set('fav', '1');
  if (g.cursor != null) q.set(g.filters.sort === 'oldest' ? 'after' : 'before', g.cursor);
  if (g.all) q.set('all', '1');
  updateGalleryChrome();
  try {
    const r = await api(`/api/jobs?${q}`);
    if (seq !== g.seq) return;
    g.jobs.push(...r.jobs);
    g.end = r.end;
    g.cursor = g.filters.sort === 'oldest' ? r.nextAfter : r.nextBefore;
  } catch (e) {
    if (seq === g.seq) { toast(e.message, 'err'); g.end = true; }
  }
  if (seq !== g.seq) return;
  g.loading = false;
  const grid = $('#gallery'); if (grid) fillGallery(grid);
}

function selectField(label, value, options, onChange) {
  const sel = h('select', { class: 'in', onchange: (e) => onChange(e.target.value) },
    options.map(([v, l]) => h('option', { value: v, selected: String(value) === String(v) }, l)));
  return h('label', { class: 'gfilter-field' }, h('span', {}, label), sel);
}

function viewGallery() {
  const g = S.gallery;
  const grid = h('div', { class: 'gallery', id: 'gallery' });
  const foot = h('div', { class: 'gallery-foot', id: 'gallery-foot' });
  const sentinel = h('div', { style: { height: '1px' } });
  new IntersectionObserver((es) => es[0].isIntersecting && loadGallery()).observe(sentinel);
  queueMicrotask(() => loadGallery(true));
  const setFilter = (key, value) => { g.filters[key] = value; render(); };
  const loras = new Map();
  for (const app of S.apps) {
    for (const inp of app.inputs || []) {
      if (inp.key !== 'lora' && inp.key !== 'accel') continue;
      for (const o of inp.options || []) if (!loras.has(String(o.value))) loras.set(String(o.value), o.label || o.value);
    }
  }
  const activeCount = galleryActiveCount();
  let searchTimer = null;
  const search = h('input', { type: 'search', class: 'in gallery-search', placeholder: 'Rechercher dans les prompts…', 'aria-label': 'Rechercher dans les prompts', value: g.filters.q,
    oninput: (e) => { g.filters.q = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => loadGallery(true), 300); } });
  const reset = h('button', { type: 'button', class: 'btn sm ghost', id: 'gallery-reset', disabled: !activeCount, onclick: () => {
    g.filters = { q: '', app: '', engine: '', lora: '', from: '', to: '', duration: '', format: '', sort: 'recent' };
    g.fav = false; render();
  } }, 'Réinitialiser');
  const advCount = Object.entries(g.filters).filter(([k, v]) => k !== 'q' && v && !(k === 'sort' && v === 'recent')).length;
  const advFilters = h('details', { class: 'gfilter-details', open: innerWidth >= 900 || advCount > 0 },
    h('summary', {}, advCount ? `Filtres avancés (${advCount})` : 'Filtres avancés'),
    h('div', { class: 'gfilter-grid' },
      selectField('Mode', g.filters.app, [['', 'Tous les modes'], ...S.apps.map((a) => [a.id, a.name])], (v) => setFilter('app', v)),
      selectField('Moteur', g.filters.engine, [['', 'Tous'], ['tela', 'Tela'], ['comfy', 'ComfyUI']], (v) => setFilter('engine', v)),
      selectField('LoRA', g.filters.lora, [['', 'Tous les LoRA'], ...[...loras.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'))], (v) => setFilter('lora', v)),
      selectField('Format', g.filters.format, [['', 'Tous'], ['image', 'Images'], ['video', 'Vidéos'], ['3d', '3D'], ['audio', 'Audio']], (v) => setFilter('format', v)),
      selectField('Durée du rendu', g.filters.duration, [['', 'Toutes'], ['short', '< 1 min'], ['medium', '1–3 min'], ['long', '> 3 min']], (v) => setFilter('duration', v)),
      selectField('Tri', g.filters.sort, [['recent', 'Plus récents'], ['oldest', 'Plus anciens']], (v) => setFilter('sort', v)),
      h('label', { class: 'gfilter-field' }, h('span', {}, 'Depuis'), h('input', { class: 'in', type: 'date', value: g.filters.from, onchange: (e) => setFilter('from', e.target.value) })),
      h('label', { class: 'gfilter-field' }, h('span', {}, 'Jusqu’au'), h('input', { class: 'in', type: 'date', value: g.filters.to, onchange: (e) => setFilter('to', e.target.value) }))));
  const filters = h('div', { class: 'card stack gallery-filters' },
    h('div', { class: 'gsearch' }, icon('search'), search),
    h('div', { class: 'row gallery-actions' },
      h('button', { type: 'button', class: `chip ${g.fav ? 'on' : ''}`, 'aria-pressed': String(!!g.fav), onclick: () => { g.fav = !g.fav; render(); } }, icon('heart'), ' Favoris'),
      S.user.role === 'admin' ? h('label', { class: 'switch small' }, h('input', { type: 'checkbox', checked: !!g.all, onchange: (e) => { g.all = e.target.checked; loadGallery(true); } }), 'Tous les comptes') : null,
      h('span', { class: 'small dim grow', id: 'gallery-active-count' }, activeCount ? `${activeCount} filtre${activeCount > 1 ? 's' : ''} actif${activeCount > 1 ? 's' : ''}` : 'Aucun filtre actif'),
      reset),
    advFilters);
  return h('div', { class: 'enter' }, topbar('Galerie'), filters, grid, foot, sentinel);
}

const fileURL = (j, o) => `/api/files/${j.id}/${encodeURIComponent(o.name)}`;
function mainOutput(j) {
  return j.outputs.find((o) => o.kind === 'video') || j.outputs.find((o) => o.kind === '3d') || j.outputs.find((o) => o.kind === 'image') || j.outputs.find((o) => o.kind === 'audio') || j.outputs[0];
}
function fillGallery(grid) {
  const jobs = S.gallery.jobs;
  const foot = $('#gallery-foot');
  if (foot) foot.replaceChildren(...[
    S.gallery.loading ? h('span', { class: 'small muted' }, 'Chargement…') : null,
    !S.gallery.end && jobs.length ? h('button', { class: 'btn sm', disabled: S.gallery.loading, onclick: () => loadGallery(false) }, 'Charger la suite') : null,
  ].filter(Boolean));
  if (!jobs.length && S.gallery.end) return grid.replaceChildren(h('div', { class: 'empty', style: { columnSpan: 'all' } }, icon('grid'), h('div', {}, 'Aucun résultat avec ces filtres.')));
  if (!jobs.length) return grid.replaceChildren();
  grid.replaceChildren(...jobs.map((j) => {
    const o = mainOutput(j);
    const app = S.apps.find((a) => a.id === j.appId);
    let media;
    if (j.status === 'failed') media = h('div', { class: 'fail' }, 'Échec — ', (j.error || '').slice(0, 120));
    else if (!o) media = h('div', { class: 'fail' }, 'Aucun fichier');
    else if (o.kind === 'image') media = h('img', { src: fileURL(j, o), loading: 'lazy', alt: '' });
    else if (o.kind === 'video') media = h('video', { src: fileURL(j, o) + '#t=0.1', muted: true, loop: true, playsInline: true, preload: 'metadata',
      onmouseenter: (e) => e.target.play().catch(() => {}), onmouseleave: (e) => e.target.pause() });
    else if (o.kind === 'audio') media = h('div', { class: 'ph3d' }, icon('volume'), o.name.split('.').pop().toUpperCase());
    else media = h('div', { class: 'ph3d' }, icon('cube'), o.name.split('.').pop().toUpperCase());
    const run = j.finishedAt && j.startedAt ? fmtDur((j.finishedAt - j.startedAt) / 1000) : '';
    return h('div', { class: 'tile', role: 'button', tabindex: 0, 'aria-label': `Ouvrir rendu #${j.id} — ${app?.name || j.appId}`, 'data-job': j.id,
      onclick: () => openJob(j), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openJob(j); } } }, media,
      h('div', { class: 'meta' }, j.favorite ? '❤️' : null, h('span', { class: 'grow' }, app?.name || j.appId), run ? h('span', { class: 'tag' }, run) : null,
        j.owner !== S.user.username ? h('span', { class: 'tag' }, j.owner) : null));
  }));
}

let mvLoaded = null;
const loadModelViewer = () => (mvLoaded ||= import('/vendor/model-viewer.min.js').catch(() => null));
function expandLegacyParams(app, raw) {
  const params = { ...(raw || {}) };
  for (const inp of app?.inputs || []) {
    const mapped = inp.legacyValues?.[String(params[inp.key])];
    if (mapped !== undefined) params[inp.key] = mapped;
  }
  for (const [target, legacy] of Object.entries(app?.legacyLists || {})) {
    if (params[target] === undefined) {
      const values = (legacy || []).map((k) => params[k]).filter(Boolean);
      if (values.length) params[target] = values;
    }
    for (const k of legacy || []) delete params[k];
  }
  return params;
}
function paramPreview(inp, id) {
  const src = `/api/uploads/${id}`;
  if (inp?.type === 'image') return h('img', { src, alt: '', class: 'param-media' });
  if (inp?.type === 'video') return h('video', { src, muted: true, class: 'param-media' });
  if (inp?.type === 'audio') return h('audio', { src, controls: true, preload: 'metadata', class: 'param-audio' });
  return h('span', { class: 'tag' }, id);
}
function paramView(inp, value) {
  if (Array.isArray(value)) {
    if (!value.length) return null;
    if (inp && ['image', 'video', 'audio'].includes(inp.type)) return h('div', { class: 'param-list' }, value.map((id) => paramPreview(inp, id)));
    return value.join(', ');
  }
  if (inp && ['image', 'video', 'audio'].includes(inp.type)) return paramPreview(inp, value);
  if (inp?.type === 'boolean') return value ? 'oui' : 'non';
  if (inp?.options) return inp.options.find((o) => o.value === value)?.label || String(value);
  return String(value);
}

function openJob(j) {
  const app = S.apps.find((a) => a.id === j.appId);
  const params = expandLegacyParams(app, j.params);
  const o = mainOutput(j);
  let media = h('div', { class: 'media' });
  if (o?.kind === 'image') media.append(h('img', { src: fileURL(j, o), alt: '' }));
  else if (o?.kind === 'video') media.append(h('video', { src: fileURL(j, o), controls: true, autoplay: true, loop: true, playsInline: true }));
  else if (o?.kind === 'audio') media.append(h('audio', { src: fileURL(j, o), controls: true, preload: 'metadata', style: { width: '100%' } }));
  else if (o?.kind === '3d') { loadModelViewer(); media.append(h('model-viewer', { src: fileURL(j, o), 'camera-controls': true, 'auto-rotate': true, 'shadow-intensity': '1', exposure: '1.1', 'environment-image': 'neutral' })); }
  else if (j.error) media.append(h('div', { class: 'fail', style: { padding: '30px', color: 'var(--bad)' } }, j.error));
  const fav = h('button', { class: 'btn sm', onclick: async () => {
    j.favorite = !j.favorite; await api(`/api/jobs/${j.id}`, { method: 'PATCH', body: { favorite: j.favorite } }); fav.lastChild.textContent = j.favorite ? 'Retirer' : 'Favori';
  } }, icon('heart'), h('span', {}, j.favorite ? 'Retirer' : 'Favori'));
  const close = openModal(h('div', { class: 'stack' },
    h('div', { class: 'row' }, h('b', { class: 'grow', id: 'modal-title' }, `${app?.name || j.appId} · #${j.id}`), h('button', { type: 'button', class: 'btn icon-btn ghost', 'aria-label': 'Fermer', onclick: () => close() }, icon('x'))),
    media,
    h('div', { class: 'row' },
      j.outputs.map((x) => h('a', { class: 'btn sm', href: fileURL(j, x) + '?dl=1', download: x.name }, icon('download'), x.name.split('.').pop().toUpperCase())),
      fav,
      h('button', { class: 'btn sm', onclick: () => { const v = expandLegacyParams(app, j.params); close(); openAppForm(j.appId, v); } }, icon('copy'), 'Réutiliser'),
      h('button', { class: 'btn sm', onclick: async () => { try { await api(`/api/jobs/${j.id}/retry?newSeed=1`, { method: 'POST' }); toast('Relancé avec un nouveau seed', 'ok'); } catch (e) { toast(e.message, 'err'); } } }, icon('redo'), 'Variante'),
      o?.kind === 'image' ? h('button', { class: 'btn sm', onclick: () => reuseOutput(j, o, 'video-i2v', 'image', close) }, icon('play'), 'Animer') : null,
      o?.kind === 'image' ? h('button', { class: 'btn sm', onclick: () => reuseOutput(j, o, 'model-3d', 'image', close) }, icon('cube'), 'En 3D') : null,
      o?.kind === 'video' ? h('button', { class: 'btn sm', onclick: () => reuseOutput(j, o, 'upscale-video-fast-x2', 'video', close) }, icon('maximize'), 'Upscale') : null,
      h('button', { class: 'btn sm danger', onclick: async () => { if (!(await confirmModal('Supprimer définitivement cette génération ?'))) return; await api(`/api/jobs/${j.id}`, { method: 'DELETE' }); close(); loadGallery(true); } }, icon('trash'), 'Supprimer')),
    h('dl', { class: 'kv' }, h('dt', {}, 'Par'), h('dd', {}, j.owner), h('dt', {}, 'Date'), h('dd', {}, fmtDate(j.createdAt)),
      j.finishedAt && j.startedAt ? [h('dt', {}, 'Durée'), h('dd', {}, fmtDur((j.finishedAt - j.startedAt) / 1000))] : null,
      Object.entries(params).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => {
        const inp = app?.inputs.find((i) => i.key === k);
        return [h('dt', {}, inp?.label || k), h('dd', {}, paramView(inp, v))];
      }))));
}

async function reuseOutput(j, o, targetApp, key, close) {
  try {
    const { id } = await api(`/api/jobs/${j.id}/outputs/${encodeURIComponent(o.name)}/reuse`, { method: 'POST' });
    const values = { ...(S.form.values[targetApp] || {}), [key]: id };
    close(); openAppForm(targetApp, values);
  } catch (e) { toast(e.message, 'err'); }
}

// ---------- modal helpers ----------
function openModal(content) {
  const prev = document.activeElement;
  const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', tabindex: -1 }, content);
  const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(); } }, dialog);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() { bg.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.isConnected) prev.focus(); }
  document.addEventListener('keydown', onKey);
  document.body.append(bg);
  setTimeout(() => (dialog.querySelector('input, textarea, button') || dialog).focus(), 30);
  return close;
}
function promptModal(title, placeholder = '', value = '', multiline = false) {
  return new Promise((res) => {
    const inp = multiline ? h('textarea', { class: 'in', value, placeholder }) : h('input', { class: 'in', value, placeholder });
    let done = false;
    const close = openModal(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); done = true; close(); res(inp.value.trim() || null); } },
      h('b', {}, title), inp, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn grow', onclick: () => { close(); res(null); } }, 'Annuler'), h('button', { class: 'btn primary grow' }, 'OK'))));
    setTimeout(() => inp.focus(), 50);
    void done;
  });
}
function confirmModal(text) {
  return new Promise((res) => {
    const close = openModal(h('div', { class: 'stack' }, h('b', {}, text),
      h('div', { class: 'row' }, h('button', { class: 'btn grow', onclick: () => { close(); res(false); } }, 'Annuler'), h('button', { class: 'btn primary grow', onclick: () => { close(); res(true); } }, 'Confirmer'))));
  });
}

// ---------- texte / LLM local ----------
function llmStateLabel(state) {
  return { stopped: 'Arrêté', loading: 'Chargement…', ready: 'Prêt', error: 'Erreur' }[state] || 'Arrêté';
}

function llmFingerprint(status) {
  return JSON.stringify([
    status?.state, status?.profileId, status?.priority, status?.error,
    (status?.logs || []).at(-1) || '', status?.deferred, status?.resumePending,
  ]);
}

function scheduleLlmPoll() {
  if (llmPollTimer) return;
  const tick = async () => {
    llmPollTimer = null;
    if (S.view !== 'text') return;
    const before = llmFingerprint(S.llm.status);
    try {
      const { status } = await api('/api/llm/status');
      S.llm.status = status;
      if (before !== llmFingerprint(status)) render();
    } catch { /* le prochain essai réessaiera */ }
    if (S.view === 'text') llmPollTimer = setTimeout(tick, 2000);
  };
  llmPollTimer = setTimeout(tick, 2000);
}

function numField(label, value, min, max, disabled = false) {
  return h('label', { class: 'f' }, h('span', {}, label),
    h('input', { class: 'in', type: 'number', min, max, value, disabled }));
}

function renderChatMessages(container) {
  const messages = S.llm.chat;
  if (!messages.length) {
    container.replaceChildren(h('div', { class: 'empty small' }, 'Écris un message pour tester le modèle.'));
    return;
  }
  container.replaceChildren(...messages.map((m) => {
    const reasoning = m.reasoning ? h('div', { class: 'chat-reasoning small dim' }, m.reasoning) : null;
    const body = h('div', { class: 'chat-text' }, m.content || (m.streaming ? '…' : ''));
    m._dom = { body, reasoning };
    return h('div', { class: `chat-msg ${m.role} ${m.error ? 'error' : ''}` },
      h('b', {}, m.role === 'user' ? 'Toi' : 'LLM'),
      reasoning ? h('details', {}, h('summary', {}, 'Réflexion'), reasoning) : null,
      body);
  }));
  container.scrollTop = container.scrollHeight;
}

async function sendLlmChat({ input, sendBtn, container, temperature, thinking }) {
  const text = input.value.trim();
  if (!text || S.llm.sending) return;
  const history = S.llm.chat
    .filter((m) => !m.error && m.content.trim() && !m.streaming)
    .slice(-39)
    .map((m) => ({ role: m.role, content: m.content }));
  S.llm.chat.push({ role: 'user', content: text });
  const assistant = { role: 'assistant', content: '', reasoning: '', streaming: true };
  S.llm.chat.push(assistant);
  input.value = '';
  S.llm.sending = true;
  sendBtn.disabled = true;
  renderChatMessages(container);
  try {
    const response = await fetch('/api/llm/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio' },
      body: JSON.stringify({
        messages: [...history, { role: 'user', content: text }],
        temperature: Number(temperature.value),
        enableThinking: thinking.checked,
        maxTokens: 512,
      }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Erreur ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;
    while (!done) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        if (payload === '[DONE]') { done = true; break; }
        let chunk;
        try { chunk = JSON.parse(payload); } catch { continue; }
        const delta = chunk.choices?.[0]?.delta || {};
        if (typeof delta.reasoning_content === 'string') assistant.reasoning += delta.reasoning_content;
        if (typeof delta.content === 'string') assistant.content += delta.content;
        if (assistant._dom) {
          assistant._dom.body.textContent = assistant.content || (assistant.streaming ? '…' : '');
          if (assistant.reasoning && assistant._dom.reasoning) assistant._dom.reasoning.textContent = assistant.reasoning;
        }
        container.scrollTop = container.scrollHeight;
      }
    }
    if (!assistant.content && !assistant.reasoning) assistant.content = 'Réponse vide.';
  } catch (e) {
    assistant.content = `Erreur : ${e.message}`;
    assistant.error = true;
  } finally {
    assistant.streaming = false;
    S.llm.sending = false;
    renderChatMessages(container);
    sendBtn.disabled = !(S.llm.status?.state === 'ready');
  }
}

function llmProfileCard(p, status) {
  const busy = ['loading', 'ready'].includes(status.state);
  const current = status.profileId === p.id;
  const currentBusy = current && busy;
  const limits = p.limits || {};
  const ctx = h('input', { class: 'in', type: 'number', min: limits.ctxMin, max: limits.ctxMax, value: p.ctx });
  const kv = h('select', { class: 'in' }, (limits.kv || []).map((v) => h('option', { value: v, selected: p.kv === v }, v)));
  const mtp = h('input', { class: 'in', type: 'number', min: 0, max: limits.mtpMax, value: p.hardware === 'cpu' ? 0 : p.mtp, disabled: p.hardware === 'cpu' });
  const threads = h('input', { class: 'in', type: 'number', min: limits.threadsMin, max: limits.threadsMax, value: p.threads });
  const parallel = h('input', { class: 'in', type: 'number', min: limits.parallelMin, max: limits.parallelMax, value: p.parallel });
  const port = h('input', { class: 'in', type: 'number', min: limits.portMin, max: limits.portMax, value: p.port });
  const start = h('button', {
    type: 'button', class: 'btn primary', disabled: !p.available || busy,
    title: !p.available ? p.reason : busy ? 'Un profil LLM est déjà actif.' : null,
    onclick: async () => {
      start.disabled = true;
      try {
        const { status: next } = await api('/api/admin/llm/start', {
          method: 'POST',
          body: {
            profileId: p.id,
            overrides: {
              ctx: Number(ctx.value), kv: kv.value, mtp: Number(mtp.value || 0),
              threads: Number(threads.value), parallel: Number(parallel.value), port: Number(port.value),
            },
          },
        });
        S.llm.status = next; toast(`${p.name} : démarrage lancé`, 'ok'); render(); scheduleLlmPoll();
      } catch (e) { toast(e.message, 'err'); start.disabled = false; }
    },
  }, icon('play'), 'Démarrer');
  const stop = h('button', {
    type: 'button', class: 'btn danger',
    onclick: async () => {
      try {
        const { status: next } = await api('/api/admin/llm/stop', { method: 'POST' });
        S.llm.status = next; toast('LLM arrêté', 'ok'); render();
      } catch (e) { toast(e.message, 'err'); }
    },
  }, icon('x'), 'Arrêter');
  return h('div', { class: `card stack llm-profile ${current ? 'current' : ''}` },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('b', {}, p.name), h('div', { class: 'small muted' }, p.usage)),
      h('span', { class: `tag ${p.hardware === 'cpu' ? 'ok' : 'me'}` }, p.hardware === 'cpu' ? 'CPU' : 'GPU'),
     current ? h('span', { class: `tag ${status.state === 'error' ? 'bad' : status.state === 'ready' ? 'ok' : 'j'}` }, llmStateLabel(status.state)) : null),
    h('div', { class: 'llm-facts' },
      h('span', {}, p.speed), h('span', {}, `${Math.round(p.ctx / 1024)} K de contexte`),
      p.vramGB ? h('span', {}, `≈ ${String(p.vramGB).replace('.', ',')} Go VRAM`) : h('span', {}, p.hardware === 'cpu' ? 'sans GPU' : 'VRAM non publiée')),
    !p.available ? h('div', { class: 'small', style: { color: 'var(--bad)' } }, p.reason) : null,
    S.user.role === 'admin' ? h('div', { class: 'row' }, currentBusy ? stop : start) : null,
    h('details', { class: 'adv' }, h('summary', {}, 'Réglages avancés'),
      h('div', { class: 'llm-advanced stack' },
        h('label', { class: 'f' }, h('span', {}, `Contexte (${limits.ctxMin} à ${limits.ctxMax})`), ctx),
        h('label', { class: 'f' }, h('span', {}, 'Format KV'), kv),
        h('label', { class: 'f' }, h('span', {}, `MTP (0 à ${limits.mtpMax})`), mtp),
        h('label', { class: 'f' }, h('span', {}, `Threads (1 à ${limits.threadsMax})`), threads),
        h('label', { class: 'f' }, h('span', {}, `Parallèle (1 à ${limits.parallelMax})`), parallel),
        h('label', { class: 'f' }, h('span', {}, 'Port local'), port))));
}

function viewText() {
  const status = S.llm.status || { state: 'stopped', logs: [], priority: 'generations' };
  const ready = status.state === 'ready';
  const gpuBlocked = status.hardware === 'gpu' && ['loading', 'ready'].includes(status.state)
    && status.priority === 'llm' && S.queue.jobs.length > 0;
  const priorityControl = S.user.role === 'admin' ? h('div', { class: 'stack' },
    h('div', { class: 'sect' }, 'Priorité du GPU'),
    h('div', { class: 'chips' }, [['generations', 'Générations d’abord'], ['llm', 'LLM d’abord']].map(([value, label]) => h('button', {
      type: 'button', class: `chip ${status.priority === value ? 'on' : ''}`, 'aria-pressed': String(status.priority === value),
      onclick: async () => {
        try { const r = await api('/api/admin/llm/priority', { method: 'PUT', body: { priority: value } }); S.llm.status = r.status; render(); }
        catch (e) { toast(e.message, 'err'); }
      },
    }, label))),
    h('div', { class: 'small muted' }, status.priority === 'generations'
      ? 'Un rendu qui arrive arrête le LLM GPU, passe, puis relance automatiquement le même profil quand la file est vide.'
      : 'Les générations restent en file tant que le LLM GPU tourne.')) : null;
  const messages = h('div', { class: 'chat-messages', id: 'llm-chat-messages' });
  renderChatMessages(messages);
  const input = h('textarea', { class: 'in', rows: 3, placeholder: 'Message au modèle local…', 'aria-label': 'Message au modèle local', disabled: !ready });
  const send = h('button', { type: 'button', class: 'btn primary', disabled: !ready || S.llm.sending }, icon('sparkles'), S.llm.sending ? 'Réponse…' : 'Envoyer');
  const tempValue = h('span', { class: 'small dim' }, '0,7');
  const temperature = h('input', { type: 'range', min: 0, max: 2, step: 0.1, value: 0.7, oninput: (e) => { tempValue.textContent = Number(e.target.value).toFixed(1).replace('.', ','); } });
  const thinking = h('input', { type: 'checkbox' });
  send.addEventListener('click', () => sendLlmChat({ input, sendBtn: send, container: messages, temperature, thinking }));
  input.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') send.click(); });
  scheduleLlmPoll();
  return h('div', { class: 'enter' },
    topbar('Texte', jokerPill()),
    S.queue.state !== 'online' ? stateBanner() : null,
    gpuBlocked ? h('div', { class: 'state-banner', role: 'status' },
      h('span', { class: 'dot paused' }),
      h('div', { class: 'grow' }, h('b', {}, 'GPU occupé par le LLM'), h('div', { class: 'small muted' }, 'Les générations restent en file tant que ce profil GPU tourne.'))) : null,
    h('div', { class: 'card stack llm-status-card' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('b', {}, 'Serveur LLM local'),
          h('div', { class: 'small muted' }, status.state === 'stopped' && status.profileId ? `Dernier profil : ${status.profileName}` : (status.profileName || status.profileId || 'Aucun profil lancé'))),
        h('span', { class: `tag ${status.state === 'ready' ? 'ok' : status.state === 'error' ? 'bad' : status.state === 'loading' ? 'j' : ''}` }, llmStateLabel(status.state))),
      h('div', { class: 'small muted' }, h('span', {}, 'API locale : '), h('code', {}, status.apiUrl || 'http://127.0.0.1:8080/v1')),
      status.error ? h('div', { class: 'small', style: { color: 'var(--bad)' } }, status.error) : null,
      ...(status.warnings || []).map((w) => h('div', { class: 'est-warn' }, w)),
      h('pre', { class: 'llm-logs', 'aria-label': 'Dernières lignes du journal LLM' }, (status.logs || []).slice(-14).join('\n') || 'Aucune ligne de journal.')),
    priorityControl,
    h('div', { class: 'sect' }, 'Profils disponibles'),
    h('div', { class: 'stack' }, S.llm.profiles.map((p) => llmProfileCard(p, status))),
    h('div', { class: 'sect' }, 'Bac à sable de chat'),
    h('div', { class: 'card stack' },
      messages,
      input,
      h('div', { class: 'chat-controls' },
        h('label', { class: 'chat-temp' }, h('span', { class: 'small muted' }, 'Température ', tempValue), temperature),
        h('label', { class: 'switch small' }, thinking, h('span', {}, 'Réflexion (plus lente)'))),
      h('div', { class: 'row' }, send,
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { if (S.llm.sending) return; S.llm.chat = []; render(); } }, icon('trash'), 'Effacer')),
      !ready ? h('div', { class: 'small dim' }, S.user.role === 'admin' ? 'Démarre un profil prêt pour discuter.' : 'Un administrateur doit démarrer un profil.') : null));
}

// ---------- admin ----------
function serverSeg() {
  const s = S.queue.state;
  const opt = (k, ic, label) => h('button', { type: 'button', class: `${s === k ? 'on' : ''} ${k}`, 'aria-pressed': String(s === k), onclick: async () => {
    if (k === 'offline' && !(await confirmModal('Couper le moteur (ComfyUI / Tela) ? La génération en cours sera remise en file.'))) return;
    try { await api('/api/admin/server', { method: 'POST', body: { state: k } }); toast(`Serveur : ${label}`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  } }, icon(ic), label);
  return h('div', { class: 'seg', id: 'srv-seg', role: 'group', 'aria-label': 'État du serveur' }, opt('online', 'power', 'En ligne'), opt('paused', 'pause', 'Pause'), opt('offline', 'x', 'Coupé (jeu)'));
}
function gpuPanel() {
  const g = S.gpu;
  if (!g) return h('div', { class: 'muted small', id: 'gpu' }, 'Télémétrie GPU indisponible');
  const k = (v, l) => h('div', { class: 'k' }, h('b', {}, v), h('span', {}, l));
  return h('div', { class: 'gpu', id: 'gpu' },
    k(`${Math.round(g.temp)}°C`, 'Température'), k(`${g.util}%`, 'Utilisation'), k(`${(g.memUsed / 1024).toFixed(1)} / ${(g.memTotal / 1024).toFixed(0)} Go`, 'VRAM'),
    k(`${Math.round(g.power)} W`, `Conso (max ${Math.round(g.powerLimit)} W)`), k(g.fan == null ? '—' : `${g.fan}%`, 'Ventilateur'), k(`Gen${g.pcieGen} x${g.pcieWidth}`, 'Lien PCIe'));
}
function refreshGpu() { const el = $('#gpu'); if (el) el.replaceWith(gpuPanel()); }

function viewAdmin() {
  const box = h('div', { class: 'stack' });
  const tab = S.adminTab ||= 'server';
  const tabs = [['server', 'Serveur'], ['users', 'Utilisateurs'], ['jokers', 'Jokers'], ['logs', 'Journal']];
  const body = h('div', { class: 'stack' });
  ({ server: adminServer, users: adminUsers, jokers: adminJokers, logs: adminLogs })[tab](body);
  box.append(h('div', { class: 'cats', role: 'tablist', 'aria-label': 'Sections administration' }, tabs.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: `chip ${tab === k ? 'on' : ''}`, onclick: () => { S.adminTab = k; render(); } }, l))), body);
  return h('div', { class: 'enter' }, topbar('Administration'), box);
}
function adminServer(body) {
  body.append(h('div', { class: 'card stack' }, h('b', {}, 'État du serveur de génération'),
    h('div', { class: 'small muted' }, 'En ligne : la file tourne. Pause : on garde le moteur (ComfyUI / Tela) chargé mais on ne lance plus rien. Coupé : le moteur est arrêté et la VRAM libérée (pour jouer). Les demandes restent en file.'),
    serverSeg()), h('div', { class: 'card stack' }, h('b', {}, 'Carte graphique (live)'), gpuPanel()),
  h('div', { class: 'card row' }, h('div', { class: 'grow small muted' }, 'Après ajout d’un mode (dossier apps/), recharge le catalogue.'),
    h('button', { type: 'button', class: 'btn sm', onclick: async () => { const r = await api('/api/admin/apps/reload', { method: 'POST' }); S.apps = (await api('/api/apps')).apps; toast(`${r.apps} modes chargés`, 'ok'); } }, icon('redo'), 'Recharger')));
}
async function adminUsers(body) {
  const tbl = h('tbody');
  const load = async () => {
    const { users } = await api('/api/admin/users');
    tbl.replaceChildren(...users.map((u) => h('tr', {},
      h('td', {}, h('b', {}, u.username), u.role === 'admin' ? h('span', { class: 'tag j', style: { marginLeft: '6px' } }, 'admin') : null, u.disabled ? h('span', { class: 'tag bad', style: { marginLeft: '6px' } }, 'désactivé') : null),
      h('td', {}, h('div', { class: 'row', style: { gap: '4px', flexWrap: 'nowrap' } },
        h('button', { type: 'button', class: 'btn sm', 'aria-label': `Retirer un joker à ${u.username}`, onclick: () => adjJ(u, -1) }, '−'), h('span', { class: 'joker' }, u.jokers), h('button', { type: 'button', class: 'btn sm', 'aria-label': `Ajouter un joker à ${u.username}`, onclick: () => adjJ(u, 1) }, '+'))),
      h('td', {}, h('input', { class: 'in', style: { width: '74px', padding: '6px 8px' }, type: 'number', min: 0, placeholder: 'défaut', 'aria-label': `Jokers mensuels pour ${u.username}`, value: u.monthlyJokers ?? '',
        onchange: (e) => patch(u, { monthlyJokers: e.target.value === '' ? null : Number(e.target.value) }) })),
      h('td', {}, h('input', { class: 'in', style: { width: '64px', padding: '6px 8px' }, type: 'number', min: 1, max: 50, 'aria-label': `Max en file pour ${u.username}`, value: u.maxQueued, onchange: (e) => patch(u, { maxQueued: Number(e.target.value) }) })),
      h('td', { class: 'small muted' }, `${u.doneJobs}/${u.totalJobs}`),
      h('td', {}, h('div', { class: 'row', style: { gap: '4px', flexWrap: 'nowrap' } },
        h('button', { type: 'button', class: 'btn sm', title: 'Réinitialiser le mot de passe', onclick: async () => { if (!(await confirmModal(`Réinitialiser le mot de passe de ${u.username} ?`))) return; const r = await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { resetPassword: true } }); showSecret(u.username, r.temporaryPassword); } }, 'MDP'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => patch(u, { role: u.role === 'admin' ? 'user' : 'admin' }) }, u.role === 'admin' ? 'Rétrograder' : 'Admin'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => patch(u, { disabled: !u.disabled }) }, u.disabled ? 'Activer' : 'Désactiver'),
        h('button', { type: 'button', class: 'btn sm danger', 'aria-label': `Supprimer ${u.username}`, title: `Supprimer ${u.username}`, onclick: async () => { if (!(await confirmModal(`Supprimer ${u.username} et ses générations ?`))) return; await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }).catch((e) => toast(e.message, 'err')); load(); } }, icon('trash')))))));
  };
  const patch = async (u, b) => { try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: b }); load(); } catch (e) { toast(e.message, 'err'); } };
  const adjJ = async (u, d) => { try { await api(`/api/admin/users/${u.id}/jokers`, { method: 'POST', body: { delta: d, reason: d > 0 ? 'don admin' : 'retrait admin' } }); if (u.id === S.user.id) S.user.jokers += d; load(); } catch (e) { toast(e.message, 'err'); } };
  const nu = h('input', { class: 'in', placeholder: 'identifiant', 'aria-label': 'Identifiant du nouvel utilisateur' });
  body.append(h('div', { class: 'card stack' }, h('b', {}, 'Nouvel utilisateur'), h('div', { class: 'row' }, h('div', { class: 'grow' }, nu),
    h('button', { class: 'btn primary', onclick: async () => { try { const r = await api('/api/admin/users', { method: 'POST', body: { username: nu.value.trim() } }); showSecret(nu.value.trim(), r.temporaryPassword); nu.value = ''; load(); } catch (e) { toast(e.message, 'err'); } } }, icon('plus'), 'Créer'))),
  h('div', { class: 'card tblwrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Compte', 'Jokers', 'Mensuel', 'Max file', 'Rendus', ''].map((t) => h('th', {}, t)))), tbl)));
  load().catch((e) => toast(e.message, 'err'));
}
function showSecret(user, pw) {
  const close = openModal(h('div', { class: 'stack' }, h('b', {}, `Mot de passe temporaire de ${user}`),
    h('div', { class: 'in', style: { fontFamily: 'ui-monospace, monospace', fontSize: '18px', userSelect: 'all' } }, pw),
    h('div', { class: 'small muted' }, 'Affiché une seule fois. Il devra le changer à la première connexion.'),
    h('div', { class: 'row' }, h('button', { class: 'btn grow', onclick: () => navigator.clipboard?.writeText(pw).then(() => toast('Copié', 'ok')) }, icon('copy'), 'Copier'), h('button', { class: 'btn primary grow', onclick: () => close() }, 'OK'))));
}
async function adminJokers(body) {
  const r = await api('/api/admin/joker-rules').catch((e) => { toast(e.message, 'err'); return null; }); if (!r) return;
  const m = h('input', { class: 'in', type: 'number', min: 0, value: r.monthly });
  const mx = h('input', { class: 'in', type: 'number', min: 1, value: r.maxBalance });
  const co = h('input', { type: 'checkbox', checked: r.carryOver });
  const led = h('tbody');
  body.append(h('div', { class: 'card stack' }, h('b', {}, 'Règles mensuelles'),
    h('div', { class: 'small muted' }, 'Le 1er de chaque mois, chaque compte reçoit son quota (réglable par compte dans Utilisateurs). Un joker fait passer une génération devant la file.'),
    h('label', { class: 'f' }, 'Jokers par mois (défaut)', m), h('label', { class: 'f' }, 'Solde maximum', mx),
    h('label', { class: 'switch' }, co, 'Reporter les jokers non utilisés'),
    h('button', { class: 'btn primary', onclick: async () => { try { await api('/api/admin/joker-rules', { method: 'PUT', body: { monthly: Number(m.value), maxBalance: Number(mx.value), carryOver: co.checked } }); toast('Règles enregistrées', 'ok'); } catch (e) { toast(e.message, 'err'); } } }, 'Enregistrer')),
  h('div', { class: 'card tblwrap' }, h('b', {}, 'Historique des jokers'), h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Date', 'Compte', 'Δ', 'Motif', 'Par'].map((t) => h('th', {}, t)))), led)));
  const { entries } = await api('/api/admin/ledger');
  led.replaceChildren(...entries.map((e) => h('tr', {}, h('td', { class: 'small' }, fmtDate(e.created_at)), h('td', {}, e.username),
    h('td', {}, h('span', { class: `tag ${e.delta > 0 ? 'ok' : 'bad'}` }, (e.delta > 0 ? '+' : '') + e.delta)), h('td', { class: 'small' }, e.reason), h('td', { class: 'small muted' }, e.actor || '—'))));
}
async function adminLogs(body) {
  const tb = h('tbody');
  body.append(h('div', { class: 'card tblwrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Date', 'Qui', 'Action', 'Cible', 'Détail', 'IP'].map((t) => h('th', {}, t)))), tb)));
  const { entries } = await api('/api/admin/audit');
  tb.replaceChildren(...entries.map((e) => h('tr', {}, h('td', { class: 'small' }, fmtDate(e.created_at)), h('td', {}, e.username || '—'),
    h('td', {}, h('span', { class: `tag ${e.action.includes('fail') ? 'bad' : ''}` }, e.action)), h('td', { class: 'small' }, e.target || ''),
    h('td', { class: 'small muted', style: { maxWidth: '280px', wordBreak: 'break-word' } }, (e.detail || '').slice(0, 200)), h('td', { class: 'small dim' }, e.ip || ''))));
}

// ---------- me ----------
function renderAideBlocks(blocks) {
  return blocks.map((block) => {
    if (block.type === 'h') return h('h3', {}, block.text);
    if (block.type === 'p') return h('p', {}, block.text);
    if (block.type === 'steps') return h('ol', { class: 'tuto-list' }, block.items.map((item) => h('li', {}, item)));
    if (block.type === 'bullets') return h('ul', { class: 'tuto-list' }, block.items.map((item) => h('li', {}, item)));
    if (block.type === 'note') return h('p', { class: 'tuto-note' }, block.text);
    return null;
  });
}

function viewAide() {
  return h('div', { class: 'enter tuto' },
    topbar('Aide'),
    h('div', { class: 'card stack tuto-lead' },
      h('b', {}, 'Guide pas à pas'),
      h('p', { class: 'muted' }, 'Les gestes essentiels pour créer, retrouver et partager tes rendus. Touche une section pour la déplier.'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => go('me') }, icon('back'), 'Retour à Moi')),
    h('div', { class: 'stack' }, AIDE_SECTIONS.map((section, index) => h('details', { class: 'card tuto-section', open: index === 0 },
      h('summary', {}, h('span', {}, section.title)),
      h('div', { class: 'tuto-body' }, renderAideBlocks(section.blocks))))));
}

function viewMe() {
  const cur = h('input', { class: 'in', type: 'password', placeholder: 'Mot de passe actuel', 'aria-label': 'Mot de passe actuel', autocomplete: 'current-password' });
  const nx = h('input', { class: 'in', type: 'password', placeholder: 'Nouveau (10+ caractères)', 'aria-label': 'Nouveau mot de passe', autocomplete: 'new-password' });
  return h('div', { class: 'enter' }, topbar(S.user.displayName, jokerPill()),
    h('div', { class: 'card stack' }, h('div', { class: 'small muted' }, `Compte ${S.user.username} · ${S.user.role === 'admin' ? 'administrateur' : 'utilisateur'} · ${S.user.maxQueued} générations en file max`),
      h('div', { class: 'small muted' }, 'Installer l’app : sur iPhone, Partager → « Sur l’écran d’accueil ». Sur Android/PC : menu du navigateur → Installer.'),
      h('button', { type: 'button', class: 'btn', onclick: openAide }, icon('info'), 'Aide et guide de démarrage')),
    h('div', { class: 'sect' }, 'Profils enregistrés'),
    h('div', { class: 'card stack' }, S.profiles.length ? S.profiles.map((p) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', {}, p.name), h('div', { class: 'small muted' }, S.apps.find((a) => a.id === p.app_id)?.name || p.app_id)),
      h('button', { type: 'button', class: 'btn sm danger', 'aria-label': `Supprimer le profil ${p.name}`, title: 'Supprimer', onclick: async () => { await api(`/api/profiles/${p.id}`, { method: 'DELETE' }); S.profiles = S.profiles.filter((x) => x.id !== p.id); render(); } }, icon('trash')))) : h('div', { class: 'muted small' }, 'Aucun profil. Enregistre tes réglages depuis Image ou Vidéo.')),
    h('div', { class: 'sect' }, 'Sécurité'),
    h('form', { class: 'card stack', onsubmit: async (e) => { e.preventDefault(); try { await api('/api/me/password', { method: 'POST', body: { current: cur.value, next: nx.value } }); cur.value = nx.value = ''; toast('Mot de passe changé', 'ok'); } catch (err) { toast(err.message, 'err'); } } },
      cur, nx, h('button', { class: 'btn' }, 'Changer le mot de passe')),
    h('button', { class: 'btn danger', style: { marginTop: '18px', width: '100%' }, onclick: async () => { await api('/api/logout', { method: 'POST' }); es?.close(); S.user = null; render(); } }, icon('logout'), 'Se déconnecter'));
}

boot();
