// GenStudio self-test / benchmark client.
//   node selftest.mjs login
//   node selftest.mjs run <appId> '<json params>' [--image path] [--image2 path] [--video path] [--key k]
// Uses the temporary admin "gs_selftest" (password in secrets/selftest.pw). Prints JSON results.
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.GS_BASE || 'http://127.0.0.1:8787';
const ROOT = process.env.GENSTUDIO_ROOT || 'C:/GenStudio';
const pw = fs.readFileSync(path.join(ROOT, 'secrets', 'selftest.pw'), 'utf8').trim();
let cookie = '';
const H = () => ({ 'x-requested-with': 'genstudio', cookie });

async function call(p, { method = 'GET', body, form } = {}) {
  const opts = { method, headers: H() };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(BASE + p, opts);
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p} -> ${r.status} ${j.error || ''}`);
  return j;
}
async function login() { return (await call('/api/login', { method: 'POST', body: { username: 'gs_selftest', password: pw } })).user; }
async function upload(file) {
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  return (await call('/api/uploads', { method: 'POST', form: fd })).id;
}

const [, , cmd, appId, paramsJson, ...rest] = process.argv;
const u = await login();
if (cmd === 'login') { console.log(JSON.stringify({ user: u.username, apps: (await call('/api/apps')).apps.map((a) => a.id) })); process.exit(0); }
const parseParams = (raw) => JSON.parse(raw?.startsWith('@') ? fs.readFileSync(raw.slice(1), 'utf8').replace(/^\uFEFF/, '') : (raw || '{}'));
if (cmd === 'estimate') {
  const params = parseParams(paramsJson);
  console.log(JSON.stringify(await call('/api/estimate', { method: 'POST', body: { appId, params } }), null, 2));
  process.exit(0);
}
if (cmd === 'run') {
  const params = parseParams(paramsJson);
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i + 1]) throw new Error(`fichier manquant après ${rest[i]}`);
    const key = rest[i].replace(/^--/, '');
    const id = await upload(rest[i + 1]);
    if (Array.isArray(params[key])) params[key].push(id);
    else params[key] = id;
  }
  const t0 = Date.now();
  const { id } = await call('/api/jobs', { method: 'POST', body: { appId, params } });
  let job; let lastStage = '';
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    job = (await call(`/api/jobs/${id}`)).job;
    if (job.stage && job.stage !== lastStage) { lastStage = job.stage; console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${job.stage}`); }
    if (['done', 'failed', 'cancelled'].includes(job.status)) break;
  }
  console.log(JSON.stringify({ id, appId, status: job.status, error: job.error, wallSeconds: (Date.now() - t0) / 1000,
    runSeconds: job.finishedAt && job.startedAt ? (job.finishedAt - job.startedAt) / 1000 : null, outputs: job.outputs, params: job.params }));
}
