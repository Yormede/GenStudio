import { chromium } from 'playwright';
import fs from 'node:fs';

const pw = fs.readFileSync('C:/GenStudio/secrets/selftest.pw', 'utf8').trim();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const check = (condition, message) => { if (!condition) throw new Error(message); };
const shot = async (name) => page.screenshot({ path: `C:/GenStudio/bench/ui_v2_${name}.png` });
const field = (label) => page.locator('label.gfilter-field').filter({ has: page.locator('span', { hasText: new RegExp(`^${label}$`) }) });
const tileCount = (n) => page.waitForFunction((want) => document.querySelectorAll('.tile[data-job]').length === want, n, { timeout: 10000 });

await page.goto('http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' });
await page.fill('input[autocomplete=username]', 'gs_selftest');
await page.fill('input[type=password]', pw);
await page.click('button[type=submit]');
await page.waitForSelector('.modes');
await page.waitForSelector('#runtime-bar:not(.loading)');
errors.length = 0; // La sonde anonyme /api/me répond 401 avant la connexion, c'est attendu.

// Écran Créer : références dynamiques, estimation live et aide tactile.
await page.locator('.cats > button').filter({ hasText: /^Vidéo$/ }).click();
await page.locator('.mode').filter({ hasText: 'Vidéo références → vidéo (tela)' }).click();
await page.waitForSelector('.estimate:not(.loading) .est-grid');
const refLists = await page.locator('.media-list-wrap').count();
const refCounter = await page.locator('.media-list-wrap').first().locator('text=0/9').count();
check(refLists >= 2 && refCounter === 1, 'Les références r2v ne sont pas des listes dynamiques 0/9.');
await page.locator('.estimate').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(650);
await shot('create_estimate');
const optionHelp = page.locator('.choice > .help-btn').first();
await optionHelp.scrollIntoViewIfNeeded();
await optionHelp.click();
await page.waitForSelector('.help-bubble');
await page.waitForTimeout(150);
const helpText = (await page.locator('.help-bubble').innerText()).trim();
check(helpText.length > 20, 'La bulle d’aide est vide.');
await shot('help');
await page.keyboard.press('Escape');
await page.waitForSelector('.help-bubble', { state: 'detached' });

// Galerie : recherche + filtres combinés et tri.
await page.locator('nav button').filter({ hasText: 'Galerie' }).click();
await page.waitForSelector('.gallery-filters');
await tileCount(5);
await page.fill('.gallery-search', 'knight');
await tileCount(3);
await field('Format').locator('select').selectOption('video');
await tileCount(2);
await field('Moteur').locator('select').selectOption('tela');
await tileCount(2);
await field('LoRA').locator('select').selectOption('pika');
await tileCount(2);
await field('Durée du rendu').locator('select').selectOption('medium');
await tileCount(2);
await field('Mode').locator('select').selectOption('video-tela-r2v');
await tileCount(1);
await field('Depuis').locator('input').fill('2026-12-16');
await tileCount(1);
await field('Jusqu’au').locator('input').fill('2026-12-16');
await tileCount(1);
const activeLabel = await page.locator('#gallery-active-count').innerText();
check(activeLabel.startsWith('8 filtres actifs'), `Compteur de filtres inattendu : ${activeLabel}`);
await page.locator('.gallery-filters').scrollIntoViewIfNeeded();
await page.waitForTimeout(700);
await shot('gallery_filters');
await page.click('#gallery-reset');
await tileCount(5);
await field('Tri').locator('select').selectOption('oldest');
await page.waitForFunction(() => document.querySelector('.tile[data-job]')?.getAttribute('data-job') === '28');
check(await page.locator('.tile[data-job="28"]').count() === 1, 'Le tri ancien ne place pas le job 28 en premier.');

// État : lancer un vrai rendu court, attendre la génération, capturer puis annuler.
const started = await page.evaluate(async () => {
  const r = await fetch('/api/jobs', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'genstudio' },
    body: JSON.stringify({ appId: 'video-tela', params: {
      prompt: 'A quiet rain over a stone courtyard, static camera, ambient water sound.',
      size: '864x480', duration: '73', lora: 'pika', model: 'int8', spark: 'on', seed: 424260,
    } }),
  });
  return { status: r.status, ...(await r.json()) };
});
check(started.status === 200 && started.id, `Création du job d’état impossible : ${JSON.stringify(started)}`);
try {
  await page.waitForFunction(() => /Rendu #\d+.*Génération/.test(document.querySelector('.runtime-render')?.textContent || ''), {}, { timeout: 90000 });
  await page.locator('nav button').filter({ hasText: 'Admin' }).click();
  await page.waitForSelector('.gpu');
  await page.waitForFunction(() => /Rendu #\d+.*Génération/.test(document.querySelector('.runtime-render')?.textContent || ''), {}, { timeout: 15000 });
  await page.waitForTimeout(700);
  const statusText = await page.locator('#runtime-bar').innerText();
  check(/Tela/.test(statusText) && /VRAM/.test(statusText) && /°C/.test(statusText) && /Rendu #/.test(statusText), 'Bandeau d’état incomplet.');
  await shot('status');
} finally {
  await page.evaluate(async (id) => {
    await fetch(`/api/jobs/${id}/cancel`, { method: 'POST', headers: { 'x-requested-with': 'genstudio' } });
  }, started.id);
  await page.waitForFunction(() => !/Rendu #/.test(document.querySelector('.runtime-render')?.textContent || ''), {}, { timeout: 30000 }).catch(() => {});
}
console.log(JSON.stringify({ ok: true, errors, helpText, activeLabel, statusJob: started.id, screenshots: ['create_estimate', 'help', 'gallery_filters', 'status'].map((x) => `ui_v2_${x}.png`) }));
await browser.close();
