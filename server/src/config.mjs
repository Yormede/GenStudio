// Central configuration. Override with C:\GenStudio\config.json (same keys).
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = process.env.GENSTUDIO_ROOT || 'C:\\GenStudio';

const defaults = {
  host: '127.0.0.1',            // never expose directly: use `tailscale serve`
  port: 8787,
  llm: {
    root: 'C:\\Users\\Ahmi\\Documents\\LocalLLM',
    exe: 'rustingstrata.exe',
    profilesFile: path.join(ROOT, 'server', 'llm-profiles.json'),
    port: 8080,
    startupTimeoutSeconds: 900,
  },
  comfy: {
    port: 8190,                 // dedicated headless ComfyUI (separate from Comfy Desktop on 8188)
    installDir: 'C:\\Users\\Ahmi\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Installs\\ComfyUI\\ComfyUI',
    python: 'C:\\Users\\Ahmi\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Installs\\ComfyUI\\ComfyUI\\.venv\\Scripts\\python.exe',
    modelPaths: 'C:\\Users\\Ahmi\\AppData\\Roaming\\Comfy Desktop\\instance-model-paths\\inst-1797120846620.yaml',
    extraArgs: ['--disable-auto-launch', '--preview-method', 'none'],
    autostart: true,
  },
  tunnel: {
    enabled: true,               // connecteur Cloudflare lancé et surveillé par le serveur
    exe: 'C:\\Users\\Ahmi\\Apps\\cloudflared\\cloudflared.exe',
    tokenFile: path.join(ROOT, 'secrets', 'cloudflared.token'),
    hostname: 'genstudio.yormede.fr',
  },
  modelsDir: 'C:\\Users\\Ahmi\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Shared\\models',
  maxUploadMB: 40,
  defaultMonthlyJokers: 5,
  sessionDays: 30,
  outputRetentionDays: 0,       // 0 = keep forever
  localAppOptions: {},          // options locales ajoutées aux modes, jamais publiées
};

function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) a[k] = deepMerge({ ...(a[k] || {}) }, v);
    else a[k] = v;
  }
  return a;
}

let user = {};
try { user = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')); } catch { /* optional */ }

export const config = deepMerge(structuredClone(defaults), user);
if (process.env.GENSTUDIO_PORT !== undefined) {
  const envPort = Number(process.env.GENSTUDIO_PORT);
  if (!Number.isInteger(envPort) || envPort < 1 || envPort > 65535) {
    throw new Error('GENSTUDIO_PORT invalide');
  }
  config.port = envPort;
}
if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('Port GenStudio invalide');
}
export const DIRS = {
  data: path.join(ROOT, 'data'),
  uploads: path.join(ROOT, 'data', 'uploads'),
  outputs: path.join(ROOT, 'data', 'outputs'),
  logs: path.join(ROOT, 'logs'),
  secrets: path.join(ROOT, 'secrets'),
  apps: path.join(ROOT, 'server', 'apps'),
  web: path.join(ROOT, 'web'),
  comfyIO: path.join(ROOT, 'data', 'comfy'),
};
for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });
