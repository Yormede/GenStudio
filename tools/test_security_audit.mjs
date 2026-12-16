// Automated security, race-condition, ownership, upload & streaming test suite.
// Runs against an isolated temporary GENSTUDIO_ROOT (never touches production DB or secrets).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-test-'));
fs.mkdirSync(path.join(tmpRoot, 'secrets'), { recursive: true });
fs.mkdirSync(path.join(tmpRoot, 'server', 'apps'), { recursive: true });
fs.mkdirSync(path.join(tmpRoot, 'web'), { recursive: true });
// Copy just two lightweight app manifests (one tela, one comfy) for testing.
for (const appName of ['video-tela', 'video-tela-extend', 'video-tela-r2v', 'image-edit-turbo']) {
  fs.cpSync(path.join('C:/GenStudio/server/apps', appName), path.join(tmpRoot, 'server', 'apps', appName), { recursive: true });
}
const TEST_LOCAL_TOKEN = 'test-local-token-0123456789abcdef';
fs.writeFileSync(path.join(tmpRoot, 'secrets', 'local.token'), TEST_LOCAL_TOKEN);
process.env.GENSTUDIO_ROOT = tmpRoot;

const { serve } = await import('../server/node_modules/@hono/node-server/dist/index.mjs');
const { db, now, monthKey } = await import('../server/src/db.mjs');
const { hashPassword } = await import('../server/src/auth.mjs');
const { loadApps, getApp } = await import('../server/src/apps.mjs');
const { buildApp } = await import('../server/src/routes.mjs');
const { buildTela, measureTelaJson, streamTelaJson } = await import('../server/src/tela.mjs');

loadApps();
const app = buildApp();

let server;
let port;
let base;

function rawReq(reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function makeUser(username, password, role = 'user', jokers = 3) {
  const r = db.prepare(`INSERT INTO users(username,display_name,pass_hash,role,jokers,jokers_month,max_queued,created_at)
    VALUES(?,?,?,?,?,?,3,?)`).run(username, username, hashPassword(password), role, jokers, monthKey(), now());
  return Number(r.lastInsertRowid);
}

async function login(username, password, extraHeaders = {}) {
  const r = await rawReq('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', ...extraHeaders },
    body: JSON.stringify({ username, password }),
  });
  const sc = Array.isArray(r.headers['set-cookie']) ? r.headers['set-cookie'][0] : (r.headers['set-cookie'] || '');
  return { ...r, cookie: sc.split(';')[0], rawCookie: sc };
}

// Minimal valid 1x1 PNG (67 bytes)
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c636000020000050001e226059b0000000049454e44ae426082',
  'hex',
);

test.before(async () => {
  server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  await new Promise((r) => server.once('listening', r));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
  makeUser('admin1', 'AdminPass12345!', 'admin', 10);
  makeUser('alice', 'AlicePass12345!', 'user', 1);
  makeUser('bob', 'BobPass123456!', 'user', 2);
});

test.after(async () => {
  await new Promise((r) => server.close(r));
  try { db.close(); } catch { /* ignore */ }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('1. /local/* est strictement bloqué derrière tunnel Cloudflare ou proxy', async () => {
  const ok = await rawReq('/local/state', { headers: { 'x-local-token': TEST_LOCAL_TOKEN } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.state, 'online');

  const blockedCases = [
    { 'x-local-token': TEST_LOCAL_TOKEN, 'cf-connecting-ip': '203.0.113.9' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'cf-ray': '8a1234567890-CDG' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'cf-access-authenticated-user-email': 'a@b.fr' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'x-forwarded-for': '203.0.113.9' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'x-forwarded-proto': 'https' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'forwarded': 'for=203.0.113.9' },
    { 'x-local-token': TEST_LOCAL_TOKEN, 'tailscale-user-login': 'ahmi@tailnet' },
    { 'x-local-token': TEST_LOCAL_TOKEN, host: 'genstudio.yormede.fr' },
    { 'x-local-token': TEST_LOCAL_TOKEN, host: 'machine.exemple.ts.net' },
    // Multi-byte UTF-8 token with identical JS .length must return 403, NOT 500 RangeError!
    { 'x-local-token': 'é'.repeat(TEST_LOCAL_TOKEN.length) },
  ];
  for (const h of blockedCases) {
    const r = await rawReq('/local/state', { headers: h });
    assert.equal(r.status, 403, `Expected 403 for headers ${JSON.stringify(h)}, got ${r.status}`);
  }
  const notFound = await rawReq('/local/does-not-exist', { headers: { 'x-local-token': TEST_LOCAL_TOKEN } });
  assert.equal(notFound.status, 404);
  assert.equal(notFound.json?.error, 'Introuvable');
});

test('2. En-têtes de sécurité, HSTS derrière proxy HTTPS, Cache-Control no-store', async () => {
  const r = await login('alice', 'AlicePass12345!', { 'cf-visitor': '{"scheme":"https"}' });
  assert.equal(r.status, 200);
  assert.match(r.headers['strict-transport-security'] || '', /max-age=31536000/);
  assert.match(r.rawCookie, /Secure/i);
  assert.match(r.rawCookie, /HttpOnly/i);
  assert.match(r.rawCookie, /SameSite=Strict/i);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.match(r.headers['content-security-policy'] || '', /frame-ancestors 'none'/);
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('3. CSRF : en-tête x-requested-with et vérification Origin', async () => {
  const noHdr = await rawReq('/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'alice', password: 'AlicePass12345!' }),
  });
  assert.equal(noHdr.status, 403);

  const badOrigin = await rawReq('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', origin: 'https://evil.example' },
    body: JSON.stringify({ username: 'alice', password: 'AlicePass12345!' }),
  });
  assert.equal(badOrigin.status, 403);

  const okOrigin = await rawReq('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', origin: base },
    body: JSON.stringify({ username: 'alice', password: 'AlicePass12345!' }),
  });
  assert.equal(okOrigin.status, 200);
});

test('4. DoS : limite de taille des corps JSON et gestion des JSON non-objets', async () => {
  const big = JSON.stringify({ username: 'a', password: 'x'.repeat(300 * 1024) });
  const rBig = await rawReq('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio' },
    body: big,
  });
  assert.equal(rBig.status, 413);

  for (const payload of ['null', '[]', '"str"', '{bad']) {
    const r = await rawReq('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio' },
      body: payload,
    });
    assert.equal(r.status, 400, `Payload ${payload} should yield 400, got ${r.status}`);
  }
});

test('5. Anti-usurpation IP (CF-Connecting-IP / X-Forwarded-For) et brute-force', async () => {
  // Attacker varies leftmost X-Forwarded-For while real proxy IP is rightmost (198.51.100.7)
  for (let i = 0; i < 8; i++) {
    const r = await login('bob', 'wrong-pass-000', { 'x-forwarded-for': `10.0.0.${i}, 198.51.100.7` });
    assert.equal(r.status, 401);
  }
  const blockedXff = await login('bob', 'BobPass123456!', { 'x-forwarded-for': '10.0.0.99, 198.51.100.7' });
  assert.equal(blockedXff.status, 429);

  // Behind Cloudflare: CF-Connecting-IP wins over spoofed X-Forwarded-For
  for (let i = 0; i < 8; i++) {
    const r = await login('nobody_cf', 'wrong-pass-000', {
      'cf-ray': '12345-CDG', 'cf-connecting-ip': '203.0.113.55', 'x-forwarded-for': `1.1.1.${i}`,
    });
    assert.equal(r.status, 401);
  }
  const blockedCf = await login('nobody_cf', 'wrong-pass-000', {
    'cf-ray': '12345-CDG', 'cf-connecting-ip': '203.0.113.55', 'x-forwarded-for': '8.8.8.8',
  });
  assert.equal(blockedCf.status, 429);

  // Per-IP spraying across distinct usernames
  for (let i = 0; i < 25; i++) {
    const r = await login(`spray_${i}`, 'wrong-pass-000', { 'cf-ray': '999-CDG', 'cf-connecting-ip': '192.0.2.88' });
    assert.equal(r.status, 401);
  }
  const blockedSpray = await login('spray_26', 'wrong-pass-000', { 'cf-ray': '999-CDG', 'cf-connecting-ip': '192.0.2.88' });
  assert.equal(blockedSpray.status, 429);
});

test('6. Rotation de session au changement de mot de passe', async () => {
  makeUser('carol', 'CarolPass12345!', 'user', 1);
  const s1 = await login('carol', 'CarolPass12345!');
  assert.equal(s1.status, 200);
  const chg = await rawReq('/api/me/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: s1.cookie },
    body: JSON.stringify({ current: 'CarolPass12345!', next: 'CarolNewPass987!' }),
  });
  assert.equal(chg.status, 200);
  const newCookie = (Array.isArray(chg.headers['set-cookie']) ? chg.headers['set-cookie'][0] : chg.headers['set-cookie']).split(';')[0];
  assert.notEqual(newCookie, s1.cookie);
  const oldMe = await rawReq('/api/me', { headers: { cookie: s1.cookie } });
  assert.equal(oldMe.status, 401);
  const newMe = await rawReq('/api/me', { headers: { cookie: newCookie } });
  assert.equal(newMe.status, 200);
});

test('7. Validation des uploads (magic bytes, tailles, dimensions) & isolation propriétaire', async () => {
  const sAlice = await login('alice', 'AlicePass12345!');
  const sBob = await login('bob', 'BobPass123456!', { 'x-forwarded-for': '198.51.100.99' });
  assert.equal(sAlice.status, 200);
  assert.equal(sBob.status, 200);

  async function uploadBuf(cookie, buf, name) {
    const fd = new FormData();
    fd.append('file', new Blob([buf]), name);
    const r = await fetch(`${base}/api/uploads`, {
      method: 'POST', headers: { 'x-requested-with': 'genstudio', cookie }, body: fd,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  }

  // Bad files rejected
  assert.equal((await uploadBuf(sAlice.cookie, Buffer.alloc(0), 'empty.png')).status, 400);
  assert.equal((await uploadBuf(sAlice.cookie, Buffer.from('<script>alert(1)</script>'), 'xss.png')).status, 415);
  assert.equal((await uploadBuf(sAlice.cookie, Buffer.from([0xff, 0xe2]), 'tiny.mp3')).status, 415);
  // Fake PNG with absurd 50000x50000 dimensions
  const bombPng = Buffer.from(VALID_PNG);
  bombPng.writeUInt32BE(50000, 16);
  bombPng.writeUInt32BE(50000, 20);
  assert.equal((await uploadBuf(sAlice.cookie, bombPng, 'bomb.png')).status, 415);

  // Valid PNG accepted
  const okUp = await uploadBuf(sAlice.cookie, VALID_PNG, 'ok.png');
  assert.equal(okUp.status, 200);
  assert.equal(okUp.json.width, 1);
  assert.equal(okUp.json.height, 1);
  const aliceUploadId = okUp.json.id;

  // Bob cannot read Alice's upload, nor estimate with it, nor submit or PATCH a job with it
  assert.equal((await rawReq(`/api/uploads/${aliceUploadId}`, { headers: { cookie: sBob.cookie } })).status, 404);
  const bobEst = await rawReq('/api/estimate', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: sBob.cookie },
    body: JSON.stringify({ appId: 'image-edit-turbo', params: { image: aliceUploadId, prompt: 'steal' } }),
  });
  assert.equal(bobEst.status, 400);

  const bobJob = await rawReq('/api/jobs', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: sBob.cookie },
    body: JSON.stringify({ appId: 'video-tela', params: { prompt: 'bob prompt' } }),
  });
  assert.equal(bobJob.status, 200);

  const bobUpload = await uploadBuf(sBob.cookie, VALID_PNG, 'bob.png');
  const bobEditJob = await rawReq('/api/jobs', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: sBob.cookie },
    body: JSON.stringify({ appId: 'image-edit-turbo', params: { image: bobUpload.json.id, prompt: 'mine' } }),
  });
  assert.equal(bobEditJob.status, 200);
  // Attempt to swap image via PATCH to Alice's upload -> MUST be 400!
  const bobPatch = await rawReq(`/api/jobs/${bobEditJob.json.id}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: sBob.cookie },
    body: JSON.stringify({ params: { image: aliceUploadId, prompt: 'stolen' } }),
  });
  assert.equal(bobPatch.status, 400);

  // Alice cannot see Bob's prompt in /api/queue
  const qAlice = await rawReq('/api/queue', { headers: { cookie: sAlice.cookie } });
  const bobInQ = qAlice.json.jobs.find((j) => j.id === bobJob.json.id);
  assert.ok(bobInQ);
  assert.equal(bobInQ.prompt, undefined);

  // Path traversal attempt on /api/files
  const trav = await rawReq(`/api/files/${bobJob.json.id}/..%2F..%2Fsecrets%2Flocal.token`, { headers: { cookie: sBob.cookie } });
  assert.equal(trav.status, 404);
});

test('8. Condition de course jokers : annulations concurrentes ne dupliquent pas les jokers', async () => {
  const sAlice = await login('alice', 'AlicePass12345!');
  const j = await rawReq('/api/jobs', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio', cookie: sAlice.cookie },
    body: JSON.stringify({ appId: 'video-tela', params: { prompt: 'joker test' }, useJoker: true }),
  });
  assert.equal(j.status, 200);
  const meAfterCreate = await rawReq('/api/me', { headers: { cookie: sAlice.cookie } });
  assert.equal(meAfterCreate.json.user.jokers, 0);

  // Fire 5 concurrent cancels on the same queued job
  const cancels = await Promise.all(Array.from({ length: 5 }, () => rawReq(`/api/jobs/${j.json.id}/cancel`, {
    method: 'POST', headers: { 'x-requested-with': 'genstudio', cookie: sAlice.cookie },
  })));
  const okCount = cancels.filter((r) => r.status === 200).length;
  const conflictCount = cancels.filter((r) => r.status === 409).length;
  assert.equal(okCount, 1);
  assert.equal(conflictCount, 4);

  const meAfterCancel = await rawReq('/api/me', { headers: { cookie: sAlice.cookie } });
  assert.equal(meAfterCancel.json.user.jokers, 1, 'Joker must be refunded exactly once!');
});

test('9. Streaming base64 tela : longueur exacte et sortie JSON bit-à-bit identique', async () => {
  const binPath = path.join(tmpRoot, 'sample.mp4');
  // Non-multiple-of-3 size (123457 bytes) to test carry handling across 48 KiB chunks
  const rawBytes = crypto.randomBytes(123457);
  fs.writeFileSync(binPath, rawBytes);
  const appExt = getApp('video-tela-extend');
  const { request } = buildTela(appExt, {
    prompt: 'extend test "quotes" \\ backslash', video: 'vid1', size: '864x480', duration: '73', lora: 'pika', model: 'int8', spark: 'on', seed: 77,
  }, { vid1: { path: binPath, mime: 'video/mp4' } });

  const expectedLen = measureTelaJson(request);
  const chunks = [];
  for await (const c of streamTelaJson(request)) chunks.push(Buffer.from(c));
  const full = Buffer.concat(chunks);
  assert.equal(full.length, expectedLen, 'Content-Length must match exact streamed byte count');
  const parsed = JSON.parse(full.toString('utf8'));
  assert.equal(parsed.extend, `data:video/mp4;base64,${rawBytes.toString('base64')}:39`);
  assert.equal(parsed.prompt, 'extend test "quotes" \\ backslash');
});

test('10. Limite de connexions SSE concurrentes par utilisateur', async () => {
  const sAlice = await login('alice', 'AlicePass12345!');
  const controllers = [];
  const opens = [];
  for (let i = 0; i < 8; i++) {
    const ac = new AbortController();
    controllers.push(ac);
    opens.push(fetch(`${base}/api/events`, { headers: { cookie: sAlice.cookie }, signal: ac.signal }));
  }
  const responses = await Promise.all(opens);
  for (const r of responses) assert.equal(r.status, 200);
  // 9th connection must be rejected with 429
  const extra = await rawReq('/api/events', { headers: { cookie: sAlice.cookie } });
  assert.equal(extra.status, 429);
  for (const ac of controllers) ac.abort();
  await new Promise((r) => setTimeout(r, 100));
});
