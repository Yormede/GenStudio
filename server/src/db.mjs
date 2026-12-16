// SQLite storage (node:sqlite, no native dependency).
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { DIRS, config } from './config.mjs';

export const db = new DatabaseSync(path.join(DIRS.data, 'genstudio.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  disabled INTEGER NOT NULL DEFAULT 0,
  jokers INTEGER NOT NULL DEFAULT 0,
  monthly_jokers INTEGER,               -- NULL = global default
  jokers_month TEXT,                    -- 'YYYY-MM' of last monthly refill
  max_queued INTEGER NOT NULL DEFAULT 3,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id TEXT NOT NULL,
  params TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed','cancelled')),
  priority INTEGER NOT NULL DEFAULT 0,  -- 1 = joker, 2 = admin boost
  used_joker INTEGER NOT NULL DEFAULT 0,
  progress REAL NOT NULL DEFAULT 0,
  stage TEXT,
  comfy_prompt_id TEXT,
  outputs TEXT,
  error TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(status, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS jobs_user ON jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_status_created ON jobs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_app_created ON jobs(app_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_favorite_created ON jobs(favorite, created_at DESC);
CREATE TABLE IF NOT EXISTS profiles (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  app_id TEXT NOT NULL,
  params TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS joker_ledger (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  actor_id INTEGER,
  job_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Durées des rendus terminés, conservées après suppression de la galerie (calibrage des estimations).
CREATE TABLE IF NOT EXISTS job_timings (
  id INTEGER PRIMARY KEY,
  app_id TEXT NOT NULL,
  params TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  kind TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
`);

// Migrations (idempotent)
for (const col of ['width INTEGER', 'height INTEGER']) {
  try { db.exec(`ALTER TABLE uploads ADD COLUMN ${col}`); } catch { /* exists */ }
}
for (const sql of [
  "CREATE INDEX IF NOT EXISTS jobs_lora ON jobs(json_extract(params, '$.lora'))",
  "CREATE INDEX IF NOT EXISTS jobs_accel ON jobs(json_extract(params, '$.accel'))",
  'CREATE INDEX IF NOT EXISTS jobs_run_ms ON jobs((finished_at - started_at))',
  'CREATE INDEX IF NOT EXISTS jobs_user_id ON jobs(user_id, id DESC)',
  'CREATE INDEX IF NOT EXISTS jobs_user_status_id ON jobs(user_id, status, id DESC)',
  'CREATE INDEX IF NOT EXISTS jobs_status_id ON jobs(status, id DESC)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)',
  'CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at)',
  'CREATE INDEX IF NOT EXISTS uploads_user ON uploads(user_id)',
  'CREATE INDEX IF NOT EXISTS profiles_user_name ON profiles(user_id, name)',
  'CREATE INDEX IF NOT EXISTS joker_ledger_user ON joker_ledger(user_id, id DESC)',
]) {
  try { db.exec(sql); } catch { /* JSON1/expression indexes remain optional */ }
}

export const now = () => Date.now();

export function getSetting(key, fallback) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : fallback;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(value));
}

export function audit(actorId, action, target = null, detail = null, ip = null) {
  db.prepare('INSERT INTO audit(actor_id,action,target,detail,ip,created_at) VALUES(?,?,?,?,?,?)')
    .run(actorId ?? null, action, target == null ? null : String(target),
      detail == null ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)), ip, now());
}

export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---- Jokers -------------------------------------------------------------
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function pruneExpiredSessions() {
  return db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now()).changes;
}

export function jokerRules() {
  return getSetting('joker_rules', { monthly: config.defaultMonthlyJokers, carryOver: false, maxBalance: 50 });
}

/** Monthly refill, lazily applied inside a transaction to avoid concurrent double-refills. */
export function refreshJokers(user) {
  const m = monthKey();
  if (user.jokers_month === m) return user;
  const rules = jokerRules();
  const updated = tx(() => {
    const fresh = db.prepare('SELECT jokers, jokers_month, monthly_jokers FROM users WHERE id = ?').get(user.id);
    if (!fresh) return null;
    if (fresh.jokers_month === m) return fresh;
    const allowance = fresh.monthly_jokers ?? rules.monthly;
    const base = rules.carryOver ? fresh.jokers : 0;
    const next = Math.min(base + allowance, rules.maxBalance);
    db.prepare('UPDATE users SET jokers = ?, jokers_month = ? WHERE id = ?').run(next, m, user.id);
    db.prepare('INSERT INTO joker_ledger(user_id,delta,reason,created_at) VALUES(?,?,?,?)')
      .run(user.id, next - fresh.jokers, `recharge mensuelle ${m}`, now());
    return { jokers: next, jokers_month: m };
  });
  return updated ? { ...user, jokers: updated.jokers, jokers_month: updated.jokers_month } : user;
}

export function changeJokers(userId, delta, reason, actorId = null, jobId = null) {
  return tx(() => {
    const u = db.prepare('SELECT jokers FROM users WHERE id = ?').get(userId);
    if (!u) throw new Error('utilisateur inconnu');
    const next = u.jokers + delta;
    if (next < 0) throw Object.assign(new Error('Plus de joker disponible'), { status: 409 });
    db.prepare('UPDATE users SET jokers = ? WHERE id = ?').run(next, userId);
    db.prepare('INSERT INTO joker_ledger(user_id,delta,reason,actor_id,job_id,created_at) VALUES(?,?,?,?,?,?)')
      .run(userId, delta, reason, actorId, jobId, now());
    return next;
  });
}
