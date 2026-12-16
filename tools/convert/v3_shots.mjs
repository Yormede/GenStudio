import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.GENSTUDIO_ROOT || 'C:/GenStudio');
const BASE = process.env.GS_BASE || 'http://127.0.0.1:8787';
const pw = fs.readFileSync(path.join(ROOT, 'secrets', 'selftest.pw'), 'utf8').trim();
const shots = path.join(here, '..', '..', 'bench');
fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const check = (condition, message) => { if (!condition) throw new Error(message); };

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.fill('input[autocomplete=username]', 'gs_selftest');
await page.fill('input[type=password]', pw);
await page.click('button[type=submit]');
await page.waitForSelector('.task-grid');
await page.waitForSelector('#runtime-bar:not(.loading)');
errors.length = 0;

const navLabels = await page.locator('nav button').allInnerTexts();
check(['Image', 'Vidéo', 'Texte', 'File', 'Galerie', 'Admin', 'Aide', 'Moi'].every((x) => navLabels.some((l) => l.includes(x))), `Navigation incomplète : ${navLabels.join(', ')}`);
check(await page.locator('.task-btn').count() >= 3, 'Les tâches Image ne sont pas proposées.');
check(await page.locator('.mode').count() >= 2, 'Les modèles Image ne sont pas proposés.');
check(await page.locator('details.adv').count() >= 1, 'Les réglages avancés Image sont absents.');
const mobileLayout = await page.evaluate(() => ({ innerWidth, scrollWidth: document.documentElement.scrollWidth }));
check(mobileLayout.scrollWidth <= mobileLayout.innerWidth, `Débordement mobile Image : ${JSON.stringify(mobileLayout)}`);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(shots, 'v3_image_mobile.png') });

await page.locator('nav button').filter({ hasText: 'Vidéo' }).click();
await page.waitForSelector('.task-grid');
await page.locator('.task-btn').filter({ hasText: 'Créer depuis un texte' }).click();
await page.locator('.mode').filter({ hasText: 'Vidéo rapide (tela)' }).click();
await page.waitForSelector('#create-form');
const duration = page.locator('label.f').filter({ has: page.locator('span', { hasText: 'Durée (s)' }) }).locator('input[type=range]');
await duration.waitFor();
check(await duration.getAttribute('min') === '3' && await duration.getAttribute('max') === '15', 'Le curseur tela n’est pas borné de 3 à 15 s.');
await duration.evaluate((el) => { el.value = '15'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForFunction(() => document.body.innerText.includes('362 images'), {}, { timeout: 3000 });
check(await page.locator('.chip').filter({ hasText: /^Rapide$/ }).count() === 1, 'Le préréglage qualité Rapide manque.');
check(await page.locator('#create-form details.adv').count() === 1, 'Les réglages avancés Vidéo sont absents.');
const fields = await page.locator('#create-form label.f').allInnerTexts();
check(fields.some((t) => /Durée/.test(t)) && fields.some((t) => /Format/.test(t)), 'Les champs simples Vidéo sont incomplets.');
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(shots, 'v3_video_mobile.png') });

await page.locator('nav button').filter({ hasText: 'Texte' }).click();
await page.waitForSelector('.llm-profile');
check(await page.locator('.llm-profile').count() === 6, 'Les six profils LLM ne sont pas affichés.');
check(await page.locator('#llm-chat-messages').count() === 1, 'Le bac à sable de chat est absent.');
check(await page.locator('.llm-status-card').innerText().then((t) => t.includes('API locale')), 'L’adresse de l’API LLM est absente.');
check(await page.locator('.llm-profile').first().innerText().then((t) => /Réglages avancés/.test(t)), 'Les réglages avancés LLM sont absents.');
const textLayout = await page.evaluate(() => ({ innerWidth, scrollWidth: document.documentElement.scrollWidth }));
check(textLayout.scrollWidth <= textLayout.innerWidth, `Débordement mobile Texte : ${JSON.stringify(textLayout)}`);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(shots, 'v3_text_mobile.png') });

await page.setViewportSize({ width: 1440, height: 900 });
await page.locator('nav button').filter({ hasText: 'Vidéo' }).click();
await page.waitForSelector('.mode');
const desktopLayout = await page.evaluate(() => ({ innerWidth, scrollWidth: document.documentElement.scrollWidth }));
check(desktopLayout.scrollWidth <= desktopLayout.innerWidth, `Débordement desktop : ${JSON.stringify(desktopLayout)}`);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(shots, 'v3_video_desktop.png') });

console.log(JSON.stringify({
  ok: true,
  base: BASE,
  errors,
  navLabels,
  screenshots: ['v3_image_mobile.png', 'v3_video_mobile.png', 'v3_text_mobile.png', 'v3_video_desktop.png'],
}));
await browser.close();
