// Connecteur Cloudflare Tunnel géré par GenStudio : lancé au démarrage du serveur,
// relancé automatiquement s'il s'arrête, coupé avec le serveur.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, DIRS } from './config.mjs';

const st = { enabled: false, running: false, connected: false, connections: 0, pid: null, restarts: 0, lastError: null, startedAt: null };
let child = null;
let stopping = false;
let retryTimer = null;
let backoff = 2000;
let log = null;

export function tunnelStatus() {
  return { ...st, hostname: config.tunnel.hostname || null };
}

function writeLog(line) {
  try {
    if (!log) log = fs.createWriteStream(path.join(DIRS.logs, 'tunnel.log'), { flags: 'a' });
    log.write(line.endsWith('\n') ? line : line + '\n');
  } catch { /* ignore */ }
}

// Arrête un connecteur resté orphelin (serveur tué de force) qui utilise le même jeton.
function killStale() {
  return new Promise((resolve) => {
    const tf = config.tunnel.tokenFile.replace(/'/g, "''");
    const ps = `Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object { $_.CommandLine -like '*${tf}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000 }, () => resolve());
  });
}

function scheduleRestart() {
  if (stopping || retryTimer) return;
  const wait = backoff;
  backoff = Math.min(backoff * 2, 60000);
  retryTimer = setTimeout(() => { retryTimer = null; launch().catch(() => {}); }, wait);
  retryTimer.unref?.();
}

async function launch() {
  if (stopping || child) return;
  const { exe, tokenFile } = config.tunnel;
  if (!fs.existsSync(exe)) { st.lastError = `cloudflared introuvable : ${exe}`; return; }
  if (!fs.existsSync(tokenFile)) { st.lastError = 'jeton du tunnel absent (secrets/cloudflared.token)'; return; }
  await killStale();
  if (stopping || child) return;
  writeLog(`[${new Date().toISOString()}] GenStudio lance le connecteur Cloudflare.`);
  const p = spawn(exe, ['tunnel', '--no-autoupdate', 'run', '--token-file', tokenFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child = p;
  Object.assign(st, { running: true, connected: false, connections: 0, pid: p.pid, startedAt: Date.now(), lastError: null });
  const onData = (buf) => {
    const text = buf.toString();
    writeLog(text);
    for (const line of text.split(/\r?\n/)) {
      if (/Registered tunnel connection/i.test(line)) st.connections += 1;
      else if (/Unregistered tunnel connection/i.test(line)) st.connections = Math.max(0, st.connections - 1);
      if (/\bERR\b/.test(line)) st.lastError = line.slice(0, 240);
    }
    st.connected = st.connections > 0;
    if (st.connected) backoff = 2000;
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.on('error', (e) => { st.lastError = e.message; });
  p.on('exit', (code) => {
    writeLog(`[${new Date().toISOString()}] Connecteur arrêté (code ${code}).`);
    if (child === p) child = null;
    Object.assign(st, { running: false, connected: false, connections: 0, pid: null });
    if (!stopping) { st.restarts += 1; scheduleRestart(); }
  });
}

export function startTunnel() {
  const t = config.tunnel;
  if (!t?.enabled || process.env.GENSTUDIO_NO_TUNNEL === '1') { st.enabled = false; return; }
  st.enabled = true;
  stopping = false;
  launch().catch((e) => { st.lastError = e.message; scheduleRestart(); });
  // Filet de sécurité : relance si le connecteur a disparu sans événement de sortie.
  setInterval(() => { if (!stopping && !child && !retryTimer) launch().catch(() => {}); }, 60000).unref();
}

export function stopTunnel() {
  stopping = true;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  if (child) { try { child.kill(); } catch { /* ignore */ } }
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.on(sig, () => { stopTunnel(); process.exit(0); });
}
process.on('exit', stopTunnel);