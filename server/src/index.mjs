// GenStudio entry point.
import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { config, DIRS, ROOT } from './config.mjs';
import { startTunnel } from './tunnel.mjs';

process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err?.stack || err);
});

// Secrets must exist before routes load.
const tokenFile = path.join(DIRS.secrets, 'local.token');
if (!fs.existsSync(tokenFile)) {
  const { randomBytes } = await import('node:crypto');
  fs.writeFileSync(tokenFile, randomBytes(32).toString('base64url'));
}

const [{ db, now, audit, monthKey, pruneExpiredSessions }, { hashPassword, randomToken }, { loadApps }, { buildApp }, { startWorker, activeJob, getState, hasQueuedTelaJob }, { startComfy, startGpuMonitor }] = await Promise.all([
  import('./db.mjs'),
  import('./auth.mjs'),
  import('./apps.mjs'),
  import('./routes.mjs'),
  import('./queue.mjs'),
  import('./comfy.mjs'),
]);

// Bootstrap the admin account AHMI on first run.
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  const pw = randomToken(12);
  db.prepare(`INSERT INTO users(username,display_name,pass_hash,role,jokers,jokers_month,must_change_password,created_at)
    VALUES('AHMI','Ahmi',?,'admin',99,?,1,?)`).run(hashPassword(pw), monthKey(), now());
  const f = path.join(DIRS.secrets, 'admin-initial-password.txt');
  fs.writeFileSync(f, `Compte : AHMI\nMot de passe initial : ${pw}\n(à changer à la première connexion, puis supprimer ce fichier)\n`);
  audit(null, 'bootstrap.admin', 'AHMI');
  console.log(`[setup] compte admin AHMI créé — mot de passe dans ${f}`);
}

pruneExpiredSessions();
setInterval(() => { try { pruneExpiredSessions(); } catch { /* ignore */ } }, 6 * 3600e3).unref();

loadApps();
const app = buildApp();
app.use('/*', serveStatic({ root: path.relative(process.cwd(), DIRS.web) || '.' }));
const INDEX = fs.readFileSync(path.join(DIRS.web, 'index.html'), 'utf8');
app.get('*', (c) => c.html(INDEX));

startGpuMonitor(activeJob);
startWorker();
if (config.comfy.autostart && getState() === 'online' && !hasQueuedTelaJob()) {
  startComfy().catch((e) => console.error('[comfy]', e.message));
}

serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (i) =>
  console.log(`[genstudio] http://${config.host}:${i.port}  (racine ${ROOT})`));

// Lien public genstudio.yormede.fr : connecteur Cloudflare géré par le serveur.
startTunnel();
