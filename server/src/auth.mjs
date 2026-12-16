// Password hashing (scrypt), sessions (opaque token, hashed at rest), login & API throttling.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db, now, refreshJokers, tx } from './db.mjs';
import { config } from './config.mjs';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function hashPasswordAsync(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(pw, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

function parseScrypt(stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return null;
  const N = Number(parts[1]);
  if (!Number.isInteger(N) || N < 1024 || N > (1 << 20)) return null;
  const salt = Buffer.from(parts[2], 'base64');
  const key = Buffer.from(parts[3], 'base64');
  if (!salt.length || !key.length) return null;
  return { N, salt, key };
}

export function verifyPassword(pw, stored) {
  const p = parseScrypt(stored);
  if (!p) return false;
  try {
    const test = crypto.scryptSync(String(pw ?? ''), p.salt, p.key.length, { ...SCRYPT, N: p.N });
    return test.length === p.key.length && crypto.timingSafeEqual(p.key, test);
  } catch { return false; }
}

export async function verifyPasswordAsync(pw, stored) {
  const p = parseScrypt(stored);
  if (!p) return false;
  try {
    const test = await scryptAsync(String(pw ?? ''), p.salt, p.key.length, { ...SCRYPT, N: p.N });
    return test.length === p.key.length && crypto.timingSafeEqual(p.key, test);
  } catch { return false; }
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Mot de passe : 10 caractères minimum';
  if (pw.length > 200) return 'Mot de passe trop long';
  return null;
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const hashToken = (s) => crypto.createHash('sha256').update(String(s || '')).digest('hex');

export function createSession(userId, userAgent) {
  const token = randomToken();
  const t = now();
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at,user_agent) VALUES(?,?,?,?,?)')
    .run(hashToken(token), userId, t, t + config.sessionDays * 864e5, String(userAgent || '').slice(0, 200));
  return token;
}

export function rotateUserSessions(userId, userAgent) {
  return tx(() => {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    return createSession(userId, userAgent);
  });
}

export function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function userFromToken(token) {
  if (!token || typeof token !== 'string' || token.length > 256) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`).get(hashToken(token), now());
  return row ? refreshJokers(row) : null;
}

export function publicUser(u) {
  return {
    id: u.id, username: u.username, displayName: u.display_name || u.username, role: u.role,
    jokers: u.jokers, monthlyJokers: u.monthly_jokers, maxQueued: u.max_queued,
    disabled: !!u.disabled, mustChangePassword: !!u.must_change_password, createdAt: u.created_at,
  };
}

// ---- Bounded sliding-window rate limiter ----------------------------------
export function createRateLimiter({ max, windowMs, maxEntries = 5000 }) {
  const buckets = new Map();
  let lastPrune = Date.now();
  const prune = (t) => {
    if (t - lastPrune < 60e3 && buckets.size < maxEntries) return;
    lastPrune = t;
    for (const [k, v] of buckets) if (t - v.first > windowMs) buckets.delete(k);
    // Hard cap against memory exhaustion by random keys.
    while (buckets.size >= maxEntries) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  };
  return {
    allowed(key) {
      const t = Date.now();
      const f = buckets.get(key);
      if (!f) return true;
      if (t - f.first > windowMs) { buckets.delete(key); return true; }
      return f.count < max;
    },
    hit(key) {
      const t = Date.now();
      prune(t);
      const f = buckets.get(key);
      if (!f || t - f.first > windowMs) { buckets.set(key, { first: t, count: 1 }); return 1; }
      f.count++;
      return f.count;
    },
    consume(key) {
      if (!this.allowed(key)) return false;
      this.hit(key);
      return true;
    },
    clear(key) { buckets.delete(key); },
  };
}

// ---- Login throttling: per IP+user (8/15m), per IP (25/15m), per user (20/15m) ----
const WINDOW_15M = 15 * 60e3;
const failPair = createRateLimiter({ max: 8, windowMs: WINDOW_15M });
const failIp = createRateLimiter({ max: 25, windowMs: WINDOW_15M });
const failUser = createRateLimiter({ max: 20, windowMs: WINDOW_15M });

export function loginAllowed(ipAddr, username) {
  const u = String(username || '').trim().toLowerCase();
  const ip = String(ipAddr || '');
  return failPair.allowed(`${ip}|${u}`) && failIp.allowed(ip) && (!u || failUser.allowed(u));
}
export function noteLoginFailure(ipAddr, username) {
  const u = String(username || '').trim().toLowerCase();
  const ip = String(ipAddr || '');
  failPair.hit(`${ip}|${u}`);
  failIp.hit(ip);
  if (u) failUser.hit(u);
}
export function clearLoginFailures(ipAddr, username) {
  const u = String(username || '').trim().toLowerCase();
  const ip = String(ipAddr || '');
  failPair.clear(`${ip}|${u}`);
  failUser.clear(u);
}
