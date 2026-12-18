// HTTP API (Hono).
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { bodyLimit } from 'hono/body-limit';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { db, now, audit, changeJokers, jokerRules, setSetting, tx, monthKey } from './db.mjs';
import { config, DIRS } from './config.mjs';
import {
  hashPasswordAsync, verifyPasswordAsync, validatePassword, createSession, rotateUserSessions,
  destroySession, userFromToken, publicUser, loginAllowed, noteLoginFailure, clearLoginFailures,
  randomToken, createRateLimiter,
} from './auth.mjs';
import { listApps, getApp, validateParams, loadApps, getAppIdsByEngine, checkAppAvailability, isAdminOnlySelection, adminOnlyModelFiles, MEDIA_TYPES } from './apps.mjs';
import { bus, gpu, comfyAlive } from './comfy.mjs';
import { getState, setState, queueSnapshot, emitQueue, interruptActive, activeJob, isWorkerBusy } from './queue.mjs';
import { estimateJob } from './estimate.mjs';
import { tunnelStatus } from './tunnel.mjs';
import { telaAlive, telaRuntime } from './tela.mjs';
import { getComfyRuntime } from './runtime.mjs';
import {
  listLlmProfiles, llmStatus, startLlmProfile, stopLlmProfile, setLlmPriority, proxyLlmChat,
} from './llm.mjs';
import { gpuLlmStartVerdict } from './gpu-arbitration.mjs';

const COOKIE = 'gs_session';
const LOCAL_TOKEN_BUF = Buffer.from(fs.readFileSync(path.join(DIRS.secrets, 'local.token'), 'utf8').trim(), 'utf8');

const LOOPBACK_RE = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;
const LOCAL_HOST_RE = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i;
const PROXY_EXACT_HEADERS = new Set(['forwarded', 'via', 'x-real-ip', 'true-client-ip']);

const err = (status, message) => Object.assign(new Error(message), { status });
const int = (v) => { const n = Number(v); if (!Number.isSafeInteger(n)) throw err(400, 'identifiant invalide'); return n; };
const likeEscape = (s) => s.replace(/[\\%_]/g, '\\$&');

const rawRemote = (c) => c.env?.incoming?.socket?.remoteAddress || '';
const isLoopback = (c) => LOOPBACK_RE.test(rawRemote(c));

function hasProxyHeader(c) {
  for (const [k] of c.req.raw.headers) {
    const lk = k.toLowerCase();
    if (PROXY_EXACT_HEADERS.has(lk) || lk.startsWith('x-forwarded-') || lk.startsWith('cf-') || lk.startsWith('tailscale-')) {
      return true;
    }
  }
  return false;
}

function ip(c) {
  const remote = rawRemote(c);
  if (!LOOPBACK_RE.test(remote)) return remote.slice(0, 64);
  // Behind Cloudflare Tunnel (cloudflared on 127.0.0.1): CF-Connecting-IP is overwritten by Cloudflare
  // and cannot be forged by the end client, unlike the leftmost entry of X-Forwarded-For.
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  if (cfIp && c.req.header('cf-ray')) return cfIp.slice(0, 64);
  // Behind Tailscale Serve or another local proxy: take the rightmost (proxy-appended) entry.
  const xff = c.req.header('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  const realIp = c.req.header('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return remote.slice(0, 64);
}

function isSecure(c) {
  if (!isLoopback(c)) return false;
  if (c.req.header('x-forwarded-proto')?.toLowerCase() === 'https') return true;
  const cfv = c.req.header('cf-visitor') || '';
  return /"scheme"\s*:\s*"https"/i.test(cfv);
}

async function readJsonObj(c) {
  let body;
  try { body = await c.req.json(); } catch { throw err(400, 'JSON invalide'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw err(400, 'Objet JSON attendu');
  return body;
}

function isInsideDir(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function verifyUserUploads(app, cleanParams, ownerUserId) {
  for (const inp of app.manifest.inputs || []) {
    if (!MEDIA_TYPES.has(inp.type)) continue;
    const ids = inp.multiple ? (cleanParams[inp.key] || []) : (cleanParams[inp.key] ? [cleanParams[inp.key]] : []);
    for (const id of ids) {
      const up = db.prepare('SELECT user_id, kind, path FROM uploads WHERE id = ?').get(id);
      if (!up || up.user_id !== ownerUserId || !fs.existsSync(up.path)) {
        throw err(400, `${inp.label} : fichier introuvable`);
      }
      if (up.kind !== inp.type) {
        const expected = { image: 'image', video: 'vidéo', audio: 'audio' }[inp.type];
        throw err(400, `${inp.label} : ${expected} attendu${inp.type === 'audio' ? '' : 'e'}`);
      }
    }
  }
}

function dateBound(raw, endOfDay = false) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw err(400, 'Date invalide (AAAA-MM-JJ attendu)');
  const d = new Date(`${s}T00:00:00`);
  if (!Number.isFinite(d.getTime())) throw err(400, 'Date invalide');
  if (endOfDay) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function queueCount() {
  return db.prepare(`SELECT COUNT(*) n FROM jobs WHERE status IN ('queued','running')`).get().n;
}

const MAX_SSE_PER_USER = 8;
const MAX_PROFILES_PER_USER = 100;

export function buildApp() {
  const app = new Hono();
  const sseCounts = new Map();
  const pwLimit = createRateLimiter({ max: 10, windowMs: 15 * 60e3 });
  const uploadLimit = createRateLimiter({ max: 60, windowMs: 10 * 60e3 });
  const jobCreateLimit = createRateLimiter({ max: 30, windowMs: 10 * 60e3 });

  // ---- Security headers & CSRF -------------------------------------------
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'same-origin');
    c.header('X-Frame-Options', 'DENY');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    c.header('Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (isSecure(c)) {
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (c.req.path.startsWith('/api/') && !c.res.headers.has('cache-control')) {
      c.header('Cache-Control', 'no-store');
    }
  });

  const jsonBodyLimit = bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) => c.json({ error: 'Corps de requête trop volumineux' }, 413),
  });

  app.use('/api/*', async (c, next) => {
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      if (c.req.header('x-requested-with') !== 'genstudio') throw err(403, 'requête refusée');
      const origin = c.req.header('origin');
      if (origin) {
        const expectedHost = (isLoopback(c) && c.req.header('x-forwarded-host')?.split(',')[0].trim())
          || c.req.header('host');
        let originHost = null;
        try { originHost = new URL(origin).host; } catch { /* invalid origin */ }
        if (!originHost || !expectedHost || originHost.toLowerCase() !== expectedHost.toLowerCase()) {
          throw err(403, 'origine refusée');
        }
      }
      if (!(c.req.path === '/api/uploads' && c.req.method === 'POST')) {
        return jsonBodyLimit(c, next);
      }
    }
    await next();
  });

  app.onError((e, c) => {
    const status = e.status || 500;
    if (e instanceof SyntaxError) return c.json({ error: 'JSON invalide' }, 400);
    if (status >= 500) console.error('[api]', e);
    return c.json({ error: status >= 500 ? 'Erreur serveur' : e.message }, status);
  });

  // ---- Auth helpers ------------------------------------------------------------
  const auth = async (c, next) => {
    const u = userFromToken(getCookie(c, COOKIE));
    if (!u) throw err(401, 'Non connecté');
    // A temporary password must be changed before anything else.
    if (u.must_change_password && !['/api/me', '/api/me/password', '/api/logout'].includes(c.req.path)) {
      throw err(403, 'Change ton mot de passe d’abord');
    }
    c.set('user', u);
    await next();
  };
  const admin = async (c, next) => {
    if (c.get('user')?.role !== 'admin') throw err(403, 'Réservé à l’administrateur');
    await next();
  };

  // ---- Session -------------------------------------------------------------------
  app.post('/api/login', async (c) => {
    const { username, password } = await readJsonObj(c);
    if (typeof username !== 'string' || typeof password !== 'string') throw err(400, 'Identifiants manquants');
    const name = username.trim();
    const clientIp = ip(c);
    if (!loginAllowed(clientIp, name)) throw err(429, 'Trop de tentatives, réessaie dans 15 minutes');
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(name);
    const valid = !!(u && !u.disabled && await verifyPasswordAsync(password, u.pass_hash));
    if (!valid) {
      noteLoginFailure(clientIp, name); audit(u?.id, 'login.fail', name.slice(0, 64), null, clientIp);
      throw err(401, 'Identifiants incorrects');
    }
    clearLoginFailures(clientIp, name);
    const token = createSession(u.id, c.req.header('user-agent'));
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Strict', secure: isSecure(c), path: '/', maxAge: config.sessionDays * 86400 });
    audit(u.id, 'login', null, null, clientIp);
    return c.json({ user: publicUser(userFromToken(token)) });
  });

  app.post('/api/logout', (c) => {
    destroySession(getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, { path: '/', httpOnly: true, sameSite: 'Strict', secure: isSecure(c) });
    return c.json({ ok: true });
  });

  app.get('/api/me', auth, (c) => c.json({ user: publicUser(c.get('user')) }));

  app.post('/api/me/password', auth, async (c) => {
    const u = c.get('user');
    if (!pwLimit.consume(String(u.id))) throw err(429, 'Trop de tentatives, réessaie plus tard');
    const { current, next } = await readJsonObj(c);
    if (!(await verifyPasswordAsync(String(current || ''), u.pass_hash))) throw err(400, 'Mot de passe actuel incorrect');
    const bad = validatePassword(next); if (bad) throw err(400, bad);
    const newHash = await hashPasswordAsync(next);
    db.prepare('UPDATE users SET pass_hash = ?, must_change_password = 0 WHERE id = ?').run(newHash, u.id);
    // Rotate current session and revoke all other sessions.
    const freshToken = rotateUserSessions(u.id, c.req.header('user-agent'));
    setCookie(c, COOKIE, freshToken, { httpOnly: true, sameSite: 'Strict', secure: isSecure(c), path: '/', maxAge: config.sessionDays * 86400 });
    audit(u.id, 'password.change', u.id, null, ip(c));
    return c.json({ ok: true });
  });

  // ---- Catalogue & status ---------------------------------------------------------
  app.get('/api/apps', auth, (c) => c.json({ apps: listApps({ isAdmin: c.get('user')?.role === 'admin' }) }));
  app.get('/api/status', auth, async (c) => {
    const [comfy, tela] = await Promise.all([comfyAlive(), telaAlive()]);
    const ref = activeJob();
    const active = ref ? db.prepare(`SELECT id, app_id, status, stage, progress, started_at
      FROM jobs WHERE id = ?`).get(ref.id) : null;
    const activeEngine = active ? (getApp(active.app_id)?.manifest.engine || 'comfy') : null;
    const engine = activeEngine || (comfy ? 'comfy' : (tela ? 'tela' : null));
    let loaded = { engine: null, model: null, lora: null, loras: [], textEncoder: null, vae: null };
    if (engine === 'tela' && tela) {
      const r = telaRuntime();
      if (r) loaded = {
        engine: 'tela',
        model: r.checkpoint ? path.basename(r.checkpoint) : null,
        lora: r.lora ? path.basename(r.lora.split(':')[0]) : null,
        loras: r.lora ? [path.basename(r.lora.split(':')[0])] : [],
        textEncoder: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
        vae: 'minimax_h3_video_vae_int8_convrot.safetensors',
      };
    } else if (engine === 'comfy' && comfy) {
      const r = getComfyRuntime();
      if (r) {
        const loras = r.models?.lora || [];
        loaded = {
          engine: 'comfy', model: r.models?.model?.[0] || null, lora: loras[0] || null, loras,
          textEncoder: r.models?.text?.[0] || null, vae: r.models?.vae?.[0] || null,
        };
      }
    }
    const u = c.get('user');
    if (u.role !== 'admin') {
      const hidden = adminOnlyModelFiles();
      const keep = (v) => v == null || !hidden.has(String(v).toLowerCase());
      const loras = (loaded.loras || []).filter(keep);
      loaded = {
        ...loaded,
        model: keep(loaded.model) ? loaded.model : null,
        lora: loras[0] || null,
        loras,
        textEncoder: keep(loaded.textEncoder) ? loaded.textEncoder : null,
        vae: keep(loaded.vae) ? loaded.vae : null,
      };
    }
    return c.json({
      state: getState(), engine, comfy, tela, loaded, gpu,
      llm: llmStatus(),
      activeJob: active ? {
        id: active.id, appId: active.app_id, engine: activeEngine, stage: active.stage,
        progress: active.progress, startedAt: active.started_at,
      } : null,
      activeJobId: active?.id ?? null,
      queueCount: queueCount(),
      vramUsedGB: gpu?.memUsed != null ? Math.round(gpu.memUsed / 102.4) / 10 : null,
      vramTotalGB: gpu?.memTotal != null ? Math.round(gpu.memTotal / 102.4) / 10 : null,
      temperatureC: gpu?.temp ?? null,
    });
  });

  // ---- Local LLM launcher -----------------------------------------------------------
  app.get('/api/llm/profiles', auth, (c) => c.json({ profiles: listLlmProfiles() }));
  app.get('/api/llm/status', auth, (c) => c.json({ status: llmStatus() }));
  app.post('/api/llm/chat', auth, async (c) => {
    const body = await readJsonObj(c);
    return proxyLlmChat(body);
  });
  app.post('/api/estimate', auth, async (c) => {
    const u = c.get('user');
    const { appId, params, uploads } = await readJsonObj(c);
    // The client may send upload metadata, but the server re-resolves every id
    // against the authenticated owner's rows before estimating.
    void uploads;
    const input = (params && typeof params === 'object' && !Array.isArray(params)) ? params : {};
    const a = getApp(appId);
    if (!a) throw err(404, 'Mode inconnu');
    if (u.role !== 'admin' && isAdminOnlySelection(a, input)) throw err(400, 'Paramètres invalides');
    return c.json(await estimateJob({ appId, params: input, userId: u.id }));
  });

  // ---- Uploads ----------------------------------------------------------------------
  const MAGIC = [
    { kind: 'image', mime: 'image/png', ext: '.png', test: (b) => b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a },
    { kind: 'image', mime: 'image/jpeg', ext: '.jpg', test: (b) => b.length >= 16 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { kind: 'image', mime: 'image/webp', ext: '.webp', test: (b) => b.length >= 20 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
    { kind: 'video', mime: 'video/mp4', ext: '.mp4', test: (b) => b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp' && b.readUInt32BE(0) >= 8 && b.readUInt32BE(0) <= b.length },
    { kind: 'video', mime: 'video/webm', ext: '.webm', test: (b) => b.length >= 16 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
    { kind: 'audio', mime: 'audio/wav', ext: '.wav', test: (b) => b.length >= 44 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE' },
    { kind: 'audio', mime: 'audio/flac', ext: '.flac', test: (b) => b.length >= 16 && b.toString('ascii', 0, 4) === 'fLaC' },
    { kind: 'audio', mime: 'audio/ogg', ext: '.ogg', test: (b) => b.length >= 28 && b.toString('ascii', 0, 4) === 'OggS' },
    { kind: 'audio', mime: 'audio/mpeg', ext: '.mp3', test: (b) => b.length >= 128 && (
      b.toString('ascii', 0, 3) === 'ID3' ||
      (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0 && (b[2] & 0xf0) !== 0xf0 && (b[2] & 0x0c) !== 0x0c)
    ) },
  ];
  // bodyLimit also caps chunked bodies (no Content-Length), which parseBody would otherwise buffer unbounded.
  app.post('/api/uploads', auth, bodyLimit({ maxSize: config.maxUploadMB * 1048576 + 65536,
    onError: (c) => c.json({ error: `Fichier trop lourd (max ${config.maxUploadMB} Mo)` }, 413) }), async (c) => {
    const u = c.get('user');
    if (u.role !== 'admin' && !uploadLimit.consume(String(u.id))) throw err(429, 'Trop de fichiers envoyés, réessaie plus tard');
    let body;
    try { body = await c.req.parseBody(); } catch { throw err(400, 'Corps multipart invalide'); }
    const file = body.file;
    if (!(file instanceof File)) throw err(400, 'Fichier manquant');
    if (file.size === 0) throw err(400, 'Fichier vide');
    if (file.size > config.maxUploadMB * 1048576) throw err(413, `Fichier trop lourd (max ${config.maxUploadMB} Mo)`);
    const buf = Buffer.from(await file.arrayBuffer());
    const t = MAGIC.find((m) => m.test(buf));
    if (!t) throw err(415, 'Format non supporté (PNG, JPEG, WebP, MP4, WebM, WAV, MP3, FLAC, OGG)');
    const dim = t.kind === 'image' ? imageSize(buf) : null;
    if (t.kind === 'image' && (!dim || dim.w < 1 || dim.h < 1 || dim.w > 32768 || dim.h > 32768)) {
      throw err(415, 'Image invalide ou dimensions hors limites');
    }
    const id = randomToken(12);
    const dir = path.join(DIRS.uploads, String(u.id));
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, id + t.ext);
    await fs.promises.writeFile(p, buf);
    db.prepare('INSERT INTO uploads(id,user_id,path,kind,mime,size,width,height,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, u.id, p, t.kind, t.mime, buf.length, dim?.w ?? null, dim?.h ?? null, now());
    return c.json({ id, kind: t.kind, mime: t.mime, size: buf.length, width: dim?.w ?? null, height: dim?.h ?? null });
  });
  app.get('/api/uploads/:id', auth, (c) => {
    const row = db.prepare('SELECT * FROM uploads WHERE id = ?').get(c.req.param('id'));
    const u = c.get('user');
    if (!row || (row.user_id !== u.id && u.role !== 'admin')) throw err(404, 'Introuvable');
    if (!isInsideDir(DIRS.uploads, row.path)) throw err(403, 'Chemin interdit');
    return sendFile(c, row.path, row.mime);
  });

  // ---- Jobs ------------------------------------------------------------------------------
  app.post('/api/jobs', auth, async (c) => {
    const u = c.get('user');
    if (u.role !== 'admin' && !jobCreateLimit.consume(String(u.id))) throw err(429, 'Trop de générations soumises, attends quelques minutes');
    const { appId, params, useJoker } = await readJsonObj(c);
    const a = getApp(appId); if (!a) throw err(404, 'Mode inconnu');
    const clean = validateParams(a, params || {}, { isAdmin: u.role === 'admin' });
    const avail = checkAppAvailability(a, clean);
    if (!avail.ok) throw err(409, avail.reason);
    verifyUserUploads(a, clean, u.id);

    // Atomic transaction: max_queued check + insert + optional joker deduction (zero race window).
    const id = tx(() => {
      const pending = db.prepare(`SELECT COUNT(*) n FROM jobs WHERE user_id = ? AND status IN ('queued','running')`).get(u.id).n;
      if (u.role !== 'admin' && pending >= u.max_queued) throw err(429, `Maximum ${u.max_queued} générations en attente`);
      let priority = 0;
      let usedJoker = 0;
      if (useJoker) {
        const fresh = db.prepare('SELECT jokers FROM users WHERE id = ?').get(u.id);
        if (!fresh || fresh.jokers < 1) throw err(409, 'Plus de joker disponible');
        priority = 1;
        usedJoker = 1;
      }
      const t = now();
      const r = db.prepare(`INSERT INTO jobs(user_id,app_id,params,priority,used_joker,created_at) VALUES(?,?,?,?,?,?)`)
        .run(u.id, appId, JSON.stringify(clean), priority, usedJoker, t);
      const jobId = Number(r.lastInsertRowid);
      if (useJoker) {
        db.prepare('UPDATE users SET jokers = jokers - 1 WHERE id = ?').run(u.id);
        db.prepare('INSERT INTO joker_ledger(user_id,delta,reason,actor_id,job_id,created_at) VALUES(?,?,?,?,?,?)')
          .run(u.id, -1, 'priorité file', u.id, jobId, t);
      }
      return jobId;
    });
    audit(u.id, 'job.create', id, { appId, joker: !!useJoker }, ip(c));
    emitQueue();
    return c.json({ id });
  });

  function spendJoker(u, jobId) {
    tx(() => {
      const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId);
      if (!job || job.user_id !== u.id) throw err(404, 'Introuvable');
      if (job.status !== 'queued') throw err(409, 'La génération a déjà commencé');
      if (job.used_joker) throw err(409, 'Joker déjà utilisé');
      const fresh = db.prepare('SELECT jokers FROM users WHERE id = ?').get(u.id);
      if (!fresh || fresh.jokers < 1) throw err(409, 'Plus de joker disponible');
      const upd = db.prepare(`UPDATE jobs SET priority = MAX(priority,1), used_joker = 1 WHERE id = ? AND status = 'queued' AND used_joker = 0`).run(jobId);
      if (!upd.changes) throw err(409, 'La génération a déjà commencé');
      db.prepare('UPDATE users SET jokers = jokers - 1 WHERE id = ?').run(u.id);
      db.prepare('INSERT INTO joker_ledger(user_id,delta,reason,actor_id,job_id,created_at) VALUES(?,?,?,?,?,?)')
        .run(u.id, -1, 'priorité file', u.id, jobId, now());
    });
  }
  app.post('/api/jobs/:id/joker', auth, (c) => {
    spendJoker(c.get('user'), int(c.req.param('id')));
    emitQueue();
    return c.json({ ok: true });
  });

  app.get('/api/queue', auth, (c) => c.json({ state: getState(), jobs: redactQueue(queueSnapshot(), c.get('user')) }));

  app.get('/api/jobs', auth, (c) => {
    const u = c.get('user');
    const q = c.req.query();
    const all = q.all === '1' && u.role === 'admin';
    const sort = q.sort === 'oldest' ? 'oldest' : 'recent';
    const limit = Math.max(1, Math.min(Math.floor(Number(q.limit) || 40), 100));
    const where = ["j.status IN ('done','failed')"];
    const values = [];
    if (!all) { where.push('j.user_id = ?'); values.push(u.id); }
    if (q.fav === '1') where.push('j.favorite = 1');
    if (q.before !== undefined && q.before !== '') {
      const before = int(q.before); where.push('j.id < ?'); values.push(before);
    }
    if (q.after !== undefined && q.after !== '') {
      const after = int(q.after); where.push('j.id > ?'); values.push(after);
    }
    const appId = String(q.app || '').trim();
    if (appId) {
      if (!getApp(appId)) throw err(400, 'Mode inconnu');
      where.push('j.app_id = ?'); values.push(appId);
    }
    const engine = String(q.engine || '').trim();
    if (engine) {
      if (!['tela', 'comfy'].includes(engine)) throw err(400, 'Moteur invalide');
      const ids = getAppIdsByEngine(engine);
      if (!ids.length) where.push('1 = 0');
      else { where.push(`j.app_id IN (${ids.map(() => '?').join(',')})`); values.push(...ids); }
    }
    const lora = String(q.lora || '').trim();
    if (lora) {
      where.push("(json_extract(j.params, '$.lora') = ? OR json_extract(j.params, '$.accel') = ?)");
      values.push(lora, lora);
    }
    const format = String(q.format || q.kind || '').replace(/[^\w]/g, '');
    if (format) {
      if (!['image', 'video', '3d', 'audio'].includes(format)) throw err(400, 'Format invalide');
      where.push('j.outputs LIKE ?'); values.push(`%"kind":"${format}"%`);
    }
    const text = String(q.q || '').trim().slice(0, 200);
    if (text) {
      where.push("json_extract(j.params, '$.prompt') LIKE ? ESCAPE '\\'");
      values.push(`%${likeEscape(text)}%`);
    }
    const from = dateBound(q.from, false);
    const to = dateBound(q.to, true);
    if (from != null) { where.push('j.created_at >= ?'); values.push(from); }
    if (to != null) { where.push('j.created_at < ?'); values.push(to); }
    if (q.duration) {
      if (!['short', 'medium', 'long'].includes(q.duration)) throw err(400, 'Durée invalide');
      where.push('j.started_at IS NOT NULL AND j.finished_at IS NOT NULL');
      if (q.duration === 'short') where.push('(j.finished_at - j.started_at) < 60000');
      else if (q.duration === 'medium') where.push('(j.finished_at - j.started_at) >= 60000 AND (j.finished_at - j.started_at) < 180000');
      else where.push('(j.finished_at - j.started_at) >= 180000');
    }
    const rows = db.prepare(`SELECT j.*, u.username FROM jobs j JOIN users u ON u.id = j.user_id
      WHERE ${where.join(' AND ')} ORDER BY j.id ${sort === 'oldest' ? 'ASC' : 'DESC'} LIMIT ?`).all(...values, limit);
    const cursor = rows.at(-1)?.id ?? null;
    return c.json({
      jobs: rows.map(jobView), end: rows.length < limit, nextBefore: sort === 'recent' ? cursor : null,
      nextAfter: sort === 'oldest' ? cursor : null, nextCursor: cursor, sort,
    });
  });

  app.get('/api/jobs/:id', auth, (c) => c.json({ job: jobView(ownedJob(c)) }));

  app.patch('/api/jobs/:id', auth, async (c) => {
    const u = c.get('user');
    const job = ownedJob(c);
    const body = await readJsonObj(c);
    if ('favorite' in body) db.prepare('UPDATE jobs SET favorite = ? WHERE id = ?').run(body.favorite ? 1 : 0, job.id);
    if ('priority' in body) {
      if (u.role !== 'admin') throw err(403, 'Réservé à l’administrateur');
      db.prepare('UPDATE jobs SET priority = ? WHERE id = ?').run(Math.max(0, Math.min(9, int(body.priority))), job.id);
      audit(u.id, 'job.priority', job.id, body.priority, ip(c));
    }
    if ('params' in body) {
      if (job.status !== 'queued') throw err(409, 'Modifiable seulement en attente');
      const a = getApp(job.app_id);
      if (!a) throw err(404, 'Mode inconnu');
      const ownerRole = db.prepare('SELECT role FROM users WHERE id = ?').get(job.user_id)?.role;
      const clean = validateParams(a, body.params, { isAdmin: ownerRole === 'admin' });
      const avail = checkAppAvailability(a, clean);
      if (!avail.ok) throw err(409, avail.reason);
      verifyUserUploads(a, clean, job.user_id);
      const upd = db.prepare(`UPDATE jobs SET params = ? WHERE id = ? AND status = 'queued'`).run(JSON.stringify(clean), job.id);
      if (!upd.changes) throw err(409, 'Modifiable seulement en attente');
      audit(u.id, 'job.edit', job.id, null, ip(c));
    }
    emitQueue();
    return c.json({ job: jobView(db.prepare('SELECT j.*, u.username FROM jobs j JOIN users u ON u.id=j.user_id WHERE j.id = ?').get(job.id)) });
  });

  app.post('/api/jobs/:id/cancel', auth, async (c) => {
    const u = c.get('user');
    const job = ownedJob(c);
    if (job.status === 'queued') {
      // Atomic queued cancel + conditional joker refund (prevents concurrent double-refund).
      const cancelled = tx(() => {
        const upd = db.prepare(`UPDATE jobs SET status='cancelled', finished_at=? WHERE id=? AND status='queued'`).run(now(), job.id);
        if (!upd.changes) return false;
        if (job.used_joker) {
          db.prepare('UPDATE users SET jokers = jokers + 1 WHERE id = ?').run(job.user_id);
          db.prepare('INSERT INTO joker_ledger(user_id,delta,reason,actor_id,job_id,created_at) VALUES(?,?,?,?,?,?)')
            .run(job.user_id, 1, 'remboursement (annulé)', u.id, job.id, now());
        }
        return true;
      });
      if (!cancelled) {
        const fresh = db.prepare('SELECT status FROM jobs WHERE id = ?').get(job.id);
        if (fresh?.status === 'running') {
          await interruptActive(u.id === job.user_id ? 'Annulé par l’utilisateur' : 'Annulé par l’administrateur');
        } else {
          throw err(409, 'Déjà terminé');
        }
      }
    } else if (job.status === 'running') {
      await interruptActive(u.id === job.user_id ? 'Annulé par l’utilisateur' : 'Annulé par l’administrateur');
    } else throw err(409, 'Déjà terminé');
    audit(u.id, 'job.cancel', job.id, null, ip(c));
    emitQueue();
    return c.json({ ok: true });
  });

  app.post('/api/jobs/:id/retry', auth, (c) => {
    const u = c.get('user');
    if (u.role !== 'admin' && !jobCreateLimit.consume(String(u.id))) throw err(429, 'Trop de générations soumises, attends quelques minutes');
    const job = ownedJob(c);
    const params = JSON.parse(job.params);
    const a = getApp(job.app_id);
    if (!a) throw err(404, 'Mode inconnu');
    const ownerRole = db.prepare('SELECT role FROM users WHERE id = ?').get(job.user_id)?.role;
    for (const inp of a.manifest.inputs || []) if (inp.type === 'seed' && c.req.query('newSeed') === '1') params[inp.key] = -1;
    const clean = validateParams(a, params, { isAdmin: ownerRole === 'admin' });
    const avail = checkAppAvailability(a, clean);
    if (!avail.ok) throw err(409, avail.reason);
    verifyUserUploads(a, clean, job.user_id);

    const newId = tx(() => {
      const owner = db.prepare('SELECT role, max_queued FROM users WHERE id = ?').get(job.user_id);
      if (!owner) throw err(404, 'Propriétaire introuvable');
      const pending = db.prepare(`SELECT COUNT(*) n FROM jobs WHERE user_id = ? AND status IN ('queued','running')`).get(job.user_id).n;
      if (owner.role !== 'admin' && pending >= owner.max_queued) throw err(429, `Maximum ${owner.max_queued} générations en attente`);
      const r = db.prepare(`INSERT INTO jobs(user_id,app_id,params,created_at) VALUES(?,?,?,?)`).run(job.user_id, job.app_id, JSON.stringify(clean), now());
      return Number(r.lastInsertRowid);
    });
    audit(u.id, 'job.retry', job.id, null, ip(c));
    emitQueue();
    return c.json({ id: newId });
  });

  app.delete('/api/jobs/:id', auth, (c) => {
    const u = c.get('user');
    const job = ownedJob(c);
    if (['queued', 'running'].includes(job.status)) throw err(409, 'Annule d’abord la génération');
    db.prepare('DELETE FROM jobs WHERE id = ?').run(job.id);
    fs.rmSync(path.join(DIRS.outputs, String(job.id)), { recursive: true, force: true });
    audit(u.id, 'job.delete', job.id, null, ip(c));
    return c.json({ ok: true });
  });

  app.get('/api/files/:jobId/:name', auth, (c) => {
    const job = ownedJob(c, 'jobId');
    const name = path.basename(c.req.param('name'));
    const outs = JSON.parse(job.outputs || '[]');
    if (!outs.some((o) => o.name === name)) throw err(404, 'Introuvable');
    const target = path.join(DIRS.outputs, String(job.id), name);
    if (!isInsideDir(DIRS.outputs, target)) throw err(403, 'Chemin interdit');
    return sendFile(c, target);
  });

  // Turn a generated file into an upload so it can feed another mode (animate, 3D, upscale…).
  app.post('/api/jobs/:id/outputs/:name/reuse', auth, async (c) => {
    const u = c.get('user');
    if (u.role !== 'admin' && !uploadLimit.consume(String(u.id))) throw err(429, 'Trop de fichiers envoyés, réessaie plus tard');
    const job = ownedJob(c);
    const name = path.basename(c.req.param('name'));
    const out = JSON.parse(job.outputs || '[]').find((o) => o.name === name);
    if (!out || !['image', 'video', 'audio'].includes(out.kind)) throw err(404, 'Introuvable');
    const src = path.join(DIRS.outputs, String(job.id), name);
    if (!isInsideDir(DIRS.outputs, src) || !fs.existsSync(src)) throw err(404, 'Fichier manquant');
    const stat = fs.statSync(src);
    if (stat.size > config.maxUploadMB * 1048576) throw err(413, `Fichier trop lourd (max ${config.maxUploadMB} Mo)`);
    const ext = path.extname(name).toLowerCase();
    const id = randomToken(12);
    const dir = path.join(DIRS.uploads, String(u.id));
    fs.mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, id + ext);
    await fs.promises.copyFile(src, dst);
    const dim = out.kind === 'image' ? readImageSizeFromFile(dst) : null;
    db.prepare('INSERT INTO uploads(id,user_id,path,kind,mime,size,width,height,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, u.id, dst, out.kind, MIME[ext] || 'application/octet-stream', stat.size, dim?.w ?? null, dim?.h ?? null, now());
    return c.json({ id, kind: out.kind });
  });

  function ownedJob(c, param = 'id') {
    const u = c.get('user');
    const job = db.prepare('SELECT j.*, u.username FROM jobs j JOIN users u ON u.id = j.user_id WHERE j.id = ?').get(int(c.req.param(param)));
    if (!job || (job.user_id !== u.id && u.role !== 'admin')) throw err(404, 'Introuvable');
    return job;
  }

  // ---- Profiles (saved presets) ----------------------------------------------------------
  app.get('/api/profiles', auth, (c) => c.json({
    profiles: db.prepare('SELECT id,name,app_id,params,created_at FROM profiles WHERE user_id = ? ORDER BY name').all(c.get('user').id)
      .map((p) => ({ ...p, params: JSON.parse(p.params) })),
  }));
  app.post('/api/profiles', auth, async (c) => {
    const u = c.get('user');
    const { name, appId, params } = await readJsonObj(c);
    if (typeof name !== 'string' || !name.trim() || name.length > 60) throw err(400, 'Nom invalide');
    const a = getApp(appId); if (!a) throw err(404, 'Mode inconnu');
    const clean = validateParams(a, (params && typeof params === 'object' && !Array.isArray(params)) ? { ...params } : {}, { isAdmin: u.role === 'admin' });
    for (const inp of a.manifest.inputs) if (MEDIA_TYPES.has(inp.type)) delete clean[inp.key];
    const count = db.prepare('SELECT COUNT(*) n FROM profiles WHERE user_id = ?').get(u.id).n;
    if (count >= MAX_PROFILES_PER_USER) throw err(429, `Maximum ${MAX_PROFILES_PER_USER} profils par compte`);
    const r = db.prepare('INSERT INTO profiles(user_id,name,app_id,params,created_at) VALUES(?,?,?,?,?)')
      .run(u.id, name.trim(), appId, JSON.stringify(clean), now());
    return c.json({ id: Number(r.lastInsertRowid) });
  });
  app.delete('/api/profiles/:id', auth, (c) => {
    db.prepare('DELETE FROM profiles WHERE id = ? AND user_id = ?').run(int(c.req.param('id')), c.get('user').id);
    return c.json({ ok: true });
  });

  // ---- Live events (SSE) --------------------------------------------------------------------
  app.get('/api/events', auth, (c) => {
    const u = c.get('user');
    const token = getCookie(c, COOKIE);
    const curCount = sseCounts.get(u.id) || 0;
    if (curCount >= MAX_SSE_PER_USER) throw err(429, 'Trop de connexions temps réel ouvertes');
    sseCounts.set(u.id, curCount + 1);

    return streamSSE(c, async (stream) => {
      let closed = false;
      let finish;
      const done = new Promise((resolve) => { finish = resolve; });
      const close = () => { if (!closed) { closed = true; finish(); } };

      const send = (event, data) => {
        if (closed) return;
        stream.writeSSE({ event, data: JSON.stringify(data) }).catch(close);
      };
      const onQueue = (q) => send('queue', { state: q.state, jobs: redactQueue(q.jobs, u) });
      const onProgress = (p) => send('progress', p);
      const onGpu = (g) => send('gpu', g);   // admins only (GPU panel); listener count also drives polling rate
      const onDone = (d) => { if (d.userId === u.id || u.role === 'admin') send('done', d); };

      bus.on('queue', onQueue); bus.on('progress', onProgress); bus.on('job-done', onDone);
      if (u.role === 'admin') bus.on('gpu', onGpu);
      send('queue', { state: getState(), jobs: redactQueue(queueSnapshot(), u) });

      const ping = setInterval(() => {
        if (!userFromToken(token)) { close(); return; }
        send('ping', now());
      }, 20e3);
      stream.onAbort(close);
      try {
        await done;
      } finally {
        clearInterval(ping);
        bus.off('queue', onQueue); bus.off('progress', onProgress); bus.off('gpu', onGpu); bus.off('job-done', onDone);
        const rem = (sseCounts.get(u.id) || 1) - 1;
        if (rem <= 0) sseCounts.delete(u.id);
        else sseCounts.set(u.id, rem);
      }
    });
  });

  // ---- Admin ---------------------------------------------------------------------------------
  const A = new Hono();
  A.use('*', auth, admin);

  A.get('/users', (c) => {
    const users = db.prepare('SELECT * FROM users ORDER BY created_at').all();
    const stats = db.prepare(`SELECT user_id, COUNT(*) total, SUM(status='done') done FROM jobs GROUP BY user_id`).all();
    const by = Object.fromEntries(stats.map((s) => [s.user_id, s]));
    return c.json({ users: users.map((u) => ({ ...publicUser(u), totalJobs: by[u.id]?.total || 0, doneJobs: by[u.id]?.done || 0 })) });
  });
  A.post('/users', async (c) => {
    const { username, displayName, role = 'user', monthlyJokers = null, maxQueued = 3 } = await readJsonObj(c);
    if (!/^[\w.-]{3,32}$/.test(username || '')) throw err(400, 'Identifiant : 3 à 32 caractères (lettres, chiffres, . _ -)');
    if (!['user', 'admin'].includes(role)) throw err(400, 'Rôle invalide');
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw err(409, 'Identifiant déjà pris');
    const cleanMonthly = monthlyJokers === null || monthlyJokers === '' ? null : Math.max(0, Math.min(500, int(monthlyJokers)));
    const cleanMaxQueued = Math.max(1, Math.min(50, int(maxQueued)));
    const cleanDisplay = String(displayName || username).trim().slice(0, 60) || username;
    const temp = randomToken(9);
    const rules = jokerRules();
    const passHash = await hashPasswordAsync(temp);
    const r = db.prepare(`INSERT INTO users(username,display_name,pass_hash,role,monthly_jokers,max_queued,must_change_password,jokers,jokers_month,created_at)
      VALUES(?,?,?,?,?,?,1,?,?,?)`).run(username, cleanDisplay, passHash, role,
      cleanMonthly, cleanMaxQueued, cleanMonthly ?? rules.monthly, monthKey(), now());
    audit(c.get('user').id, 'user.create', r.lastInsertRowid, { username, role }, ip(c));
    return c.json({ id: Number(r.lastInsertRowid), temporaryPassword: temp });
  });
  A.patch('/users/:id', async (c) => {
    const id = int(c.req.param('id'));
    const me = c.get('user');
    const b = await readJsonObj(c);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id); if (!u) throw err(404, 'Introuvable');
    if (id === me.id && (b.role === 'user' || b.disabled)) throw err(400, 'Tu ne peux pas te retirer tes propres droits');
    const set = {};
    if ('displayName' in b) set.display_name = String(b.displayName).slice(0, 60);
    if ('role' in b) { if (!['user', 'admin'].includes(b.role)) throw err(400, 'Rôle invalide'); set.role = b.role; }
    if ('disabled' in b) set.disabled = b.disabled ? 1 : 0;
    if ('monthlyJokers' in b) set.monthly_jokers = b.monthlyJokers === null || b.monthlyJokers === '' ? null : Math.max(0, Math.min(500, int(b.monthlyJokers)));
    if ('maxQueued' in b) set.max_queued = Math.max(1, Math.min(50, int(b.maxQueued)));
    let temporaryPassword;
    if (b.resetPassword) { temporaryPassword = randomToken(9); set.pass_hash = await hashPasswordAsync(temporaryPassword); set.must_change_password = 1; }
    const keys = Object.keys(set);
    if (keys.length) db.prepare(`UPDATE users SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id = ?`).run(...keys.map((k) => set[k]), id);
    if (set.disabled || b.resetPassword) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    audit(me.id, 'user.update', id, { ...b, resetPassword: !!b.resetPassword }, ip(c));
    return c.json({ ok: true, temporaryPassword });
  });
  A.delete('/users/:id', (c) => {
    const id = int(c.req.param('id'));
    if (id === c.get('user').id) throw err(400, 'Impossible de supprimer ton propre compte');
    if (activeJob()?.user_id === id) throw err(409, 'Annule d’abord le rendu en cours de cet utilisateur');
    const jobIds = db.prepare('SELECT id FROM jobs WHERE user_id = ?').all(id).map((r) => r.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    for (const jid of jobIds) fs.rmSync(path.join(DIRS.outputs, String(jid)), { recursive: true, force: true });
    fs.rmSync(path.join(DIRS.uploads, String(id)), { recursive: true, force: true });
    audit(c.get('user').id, 'user.delete', id, null, ip(c));
    return c.json({ ok: true });
  });
  A.post('/users/:id/jokers', async (c) => {
    const { delta, reason } = await readJsonObj(c);
    const balance = changeJokers(int(c.req.param('id')), int(delta), String(reason || 'ajustement admin').slice(0, 120), c.get('user').id);
    audit(c.get('user').id, 'jokers.adjust', c.req.param('id'), { delta, reason }, ip(c));
    return c.json({ balance });
  });
  A.get('/joker-rules', (c) => c.json(jokerRules()));
  A.put('/joker-rules', async (c) => {
    const b = await readJsonObj(c);
    const rules = { monthly: Math.max(0, int(b.monthly)), carryOver: !!b.carryOver, maxBalance: Math.max(1, int(b.maxBalance)) };
    setSetting('joker_rules', rules);
    audit(c.get('user').id, 'jokers.rules', null, rules, ip(c));
    return c.json(rules);
  });
  A.get('/audit', (c) => c.json({
    entries: db.prepare(`SELECT a.*, u.username FROM audit a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.id < ? ORDER BY a.id DESC LIMIT 200`).all(Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER),
  }));
  A.get('/ledger', (c) => c.json({
    entries: db.prepare(`SELECT l.*, u.username, a.username actor FROM joker_ledger l JOIN users u ON u.id = l.user_id
      LEFT JOIN users a ON a.id = l.actor_id ORDER BY l.id DESC LIMIT 300`).all(),
  }));
  A.post('/server', async (c) => {
    const { state } = await readJsonObj(c);
    return c.json({ state: await setState(state, c.get('user').id) });
  });
  A.post('/llm/start', async (c) => {
    const { profileId, overrides } = await readJsonObj(c);
    const status = await startLlmProfile({
      profileId,
      overrides: overrides || {},
      allowGpu: () => gpuLlmStartVerdict({ activeJob: !!activeJob(), workerBusy: isWorkerBusy() }),
    });
    audit(c.get('user').id, 'llm.start', profileId, { hardware: status.hardware, port: status.port }, ip(c));
    return c.json({ status });
  });
  A.post('/llm/stop', async (c) => {
    const status = await stopLlmProfile('manual');
    audit(c.get('user').id, 'llm.stop', status.profileId, null, ip(c));
    return c.json({ status });
  });
  A.put('/llm/priority', async (c) => {
    const { priority } = await readJsonObj(c);
    const value = setLlmPriority(priority);
    audit(c.get('user').id, 'llm.priority', value, null, ip(c));
    return c.json({ priority: value, status: llmStatus() });
  });
  A.post('/apps/reload', (c) => { loadApps(); return c.json({ apps: listApps({ isAdmin: true }).length }); });
  app.route('/api/admin', A);
  app.all('/api/*', (c) => c.json({ error: 'Introuvable' }, 404));

  // ---- Local control (PC only, token from secrets/local.token) -------------------------------
  // Must NEVER be reachable through Cloudflare Tunnel (cloudflared) or Tailscale Serve,
  // even though both connect from 127.0.0.1: enforce loopback socket + loopback Host + zero proxy headers.
  app.use('/local/*', async (c, next) => {
    if (!isLoopback(c)) throw err(403, 'interdit');
    const host = (c.req.header('host') || '').trim();
    if (!LOCAL_HOST_RE.test(host)) throw err(403, 'interdit');
    if (hasProxyHeader(c)) throw err(403, 'interdit');
    const tBuf = Buffer.from(c.req.header('x-local-token') || '', 'utf8');
    const ok = tBuf.length === LOCAL_TOKEN_BUF.length && crypto.timingSafeEqual(tBuf, LOCAL_TOKEN_BUF);
    if (!ok) throw err(403, 'interdit');
    await next();
  });
  app.get('/local/state', async (c) => c.json({ state: getState(), comfy: await comfyAlive(), queue: queueCount(), gpu, llm: llmStatus().state, tunnel: tunnelStatus() }));
  app.post('/local/state/:state', async (c) => c.json({ state: await setState(c.req.param('state'), null) }));
  app.all('/local/*', (c) => c.json({ error: 'Introuvable' }, 404));

  return app;
}

// Others' prompts stay private: non-admins see owner + mode + status only.
function redactQueue(jobs, u) {
  return jobs.map((j) => {
    const mine = j.user_id === u.id;
    const base = { id: j.id, appId: j.app_id, status: j.status, priority: j.priority, joker: !!j.used_joker,
      progress: j.progress, stage: j.stage, position: j.position, etaSeconds: j.etaSeconds, createdAt: j.created_at,
      startedAt: j.started_at, owner: j.display_name || j.username, mine };
    if (mine || u.role === 'admin') base.prompt = String(j.params?.prompt || '').slice(0, 300);
    return base;
  });
}

function jobView(j) {
  return {
    id: j.id, appId: j.app_id, owner: j.username, userId: j.user_id, status: j.status, priority: j.priority,
    joker: !!j.used_joker, progress: j.progress, stage: j.stage, params: JSON.parse(j.params),
    outputs: JSON.parse(j.outputs || '[]'), error: j.error, favorite: !!j.favorite,
    createdAt: j.created_at, startedAt: j.started_at, finishedAt: j.finished_at,
  };
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.obj': 'text/plain', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg' };

/** Streams a file with HTTP Range support (needed for video seeking on iOS). */
function sendFile(c, p, mime) {
  if (!fs.existsSync(p)) throw err(404, 'Fichier manquant');
  const size = fs.statSync(p).size;
  const type = mime || MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
  if (c.req.query('dl') === '1') {
    const safeName = path.basename(p).replace(/["\r\n\\]/g, '_');
    headers['Content-Disposition'] = `attachment; filename="${safeName}"`;
  }
  const range = c.req.header('range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    if (!m[1] && !m[2]) return c.body(null, 416, { 'Content-Range': `bytes */${size}` });
    if (start >= size || start > end) return c.body(null, 416, { 'Content-Range': `bytes */${size}` });
    end = Math.min(end, size - 1);
    return c.body(nodeStream(p, { start, end }), 206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) });
  }
  return c.body(nodeStream(p), 200, { ...headers, 'Content-Length': String(size) });
}

function readImageSizeFromFile(p) {
  let fd;
  try {
    fd = fs.openSync(p, 'r');
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return imageSize(buf.subarray(0, n));
  } catch { return null; }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* ignore */ } }
}

/** Width/height from PNG, JPEG or WebP headers (no dependency). */
export function imageSize(b) {
  try {
    if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.length >= 16 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length - 9) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if ((m >= 0xc0 && m <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        const segLen = b.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
    if (b.length >= 30 && b.toString('ascii', 8, 12) === 'WEBP') {
      const f = b.toString('ascii', 12, 16);
      if (f === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (f === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (f === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    }
  } catch { /* ignore */ }
  return null;
}

const nodeStream = (p, opts) => Readable.toWeb(fs.createReadStream(p, opts));
