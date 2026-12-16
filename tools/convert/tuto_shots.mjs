import { chromium } from 'playwright';
import fs from 'node:fs';
import { AIDE_SECTIONS } from '../../web/aide-content.js';

const ROOT = 'C:/GenStudio';
const password = fs.readFileSync(`${ROOT}/secrets/selftest.pw`, 'utf8').trim();
const appSource = fs.readFileSync(`${ROOT}/web/app.js`, 'utf8');
const aideSource = fs.readFileSync(`${ROOT}/web/aide-content.js`, 'utf8');
const swSource = fs.readFileSync(`${ROOT}/web/sw.js`, 'utf8');
const tutoSource = fs.readFileSync(`${ROOT}/TUTO.md`, 'utf8').replace(/\r\n/g, '\n').trimEnd();

const check = (condition, message) => { if (!condition) throw new Error(message); };

const expectedMarkdown = ['# Guide GenStudio pour débuter', '', 'Ce guide suit l’écran Aide intégré à GenStudio. Il explique uniquement les actions disponibles dans l’application, avec des mots simples.', ''];
for (const section of AIDE_SECTIONS) {
  expectedMarkdown.push(`## ${section.title}`, '');
  for (const block of section.blocks) {
    if (block.type === 'h') expectedMarkdown.push(`### ${block.text}`, '');
    else if (block.type === 'p') expectedMarkdown.push(block.text, '');
    else if (block.type === 'steps') expectedMarkdown.push(...block.items.map((item, i) => `${i + 1}. ${item}`), '');
    else if (block.type === 'bullets') expectedMarkdown.push(...block.items.map((item) => `- ${item}`), '');
    else if (block.type === 'note') expectedMarkdown.push(`> **À retenir :** ${block.text}`, '');
  }
}
const normalizedTuto = tutoSource.replace(/`(<(?:Picture|Video) [^>]+>)`/g, '$1');
check(normalizedTuto === expectedMarkdown.join('\n').trimEnd(), 'TUTO.md ne correspond pas aux sections de l’Aide.');
check(!/\b(?:inner|outer)HTML\s*=|insertAdjacentHTML|document\.write/.test(appSource + aideSource), 'Écriture HTML injectée détectée.');
check(/function readStorage\(key\)[\s\S]*?try \{ return localStorage\.getItem\(key\); \} catch/.test(appSource), 'Lecture du bandeau non protégée par try/catch.');
check(/function writeStorage\(key, value\)[\s\S]*?try \{ localStorage\.setItem\(key, value\); \} catch/.test(appSource), 'Écriture du bandeau non protégée par try/catch.');
check(swSource.includes("'genstudio-v5'") && swSource.includes("'/aide-content.js'"), 'Cache service worker non mis à jour.');

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
let viewport = null;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

  await page.goto('http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' });
  await page.fill('input[autocomplete=username]', 'gs_selftest');
  await page.fill('input[type=password]', password);
  await page.click('button[type=submit]');
  await page.waitForSelector('.modes');
  await page.waitForSelector('#runtime-bar:not(.loading)');
  errors.length = 0;

  check(await page.evaluate(() => localStorage.getItem('gs_tuto_banner_hidden')) === null, 'Le bandeau est masqué dès le premier lancement.');
  const banner = page.locator('.tuto-banner');
  await banner.waitFor();
  check((await banner.innerText()).includes('Découvrir l’app'), 'Titre du bandeau absent.');
  check(await banner.locator('button').filter({ hasText: 'Ouvrir l’aide' }).count() === 1, 'Bouton Ouvrir l’aide absent.');
  viewport = await page.evaluate(() => {
    const b = document.querySelector('.tuto-banner').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.tuto-banner button')].map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    });
    return {
      innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      banner: { left: b.left, right: b.right, top: b.top, bottom: b.bottom },
      buttons,
    };
  });
  check(viewport.scrollWidth <= viewport.innerWidth, 'Débordement horizontal sur le bandeau mobile.');
  check(viewport.banner.left >= 0 && viewport.banner.right <= 390, 'Bandeau hors de l’écran mobile.');
  check(viewport.buttons.every((b) => b.left >= 0 && b.right <= 390 && b.height >= 44), 'Bouton du bandeau trop petit ou hors écran.');
  await page.screenshot({ path: `${ROOT}/bench/tuto_bandeau.png` });

  await page.locator('.tuto-banner button').filter({ hasText: 'Ouvrir l’aide' }).click();
  await page.waitForFunction(() => document.querySelector('.topbar h1')?.textContent === 'Aide');
  await page.waitForTimeout(450);
  check(await page.evaluate(() => localStorage.getItem('gs_tuto_banner_hidden')) === '1', 'Ouverture de l’Aide non mémorisée.');
  check(await page.locator('.tuto-section').count() === AIDE_SECTIONS.length, 'Toutes les sections de l’Aide ne sont pas rendues.');
  const titles = await page.locator('.tuto-section > summary').allTextContents();
  check(titles.every((title, i) => title === AIDE_SECTIONS[i].title), 'Titres de sections différents de la source.');
  check(await page.locator('.tuto-section').first().evaluate((el) => el.open), 'La première section devrait être dépliée.');
  const helpLayout = await page.evaluate(() => {
    const sections = [...document.querySelectorAll('.tuto-section')].map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    });
    const summaries = [...document.querySelectorAll('.tuto-section > summary')].map((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    });
    const unnamed = [...document.querySelectorAll('.tuto button')].filter((el) => !(el.getAttribute('aria-label') || el.textContent.trim())).length;
    return { innerWidth, scrollWidth: document.documentElement.scrollWidth, sections, summaries, unnamed };
  });
  check(helpLayout.scrollWidth <= helpLayout.innerWidth, 'Débordement horizontal sur l’écran Aide mobile.');
  check(helpLayout.sections.every((s) => s.left >= 0 && s.right <= 390), 'Section d’aide hors écran.');
  check(helpLayout.summaries.every((s) => s.height >= 44 && s.scrollWidth <= s.clientWidth), 'Titre de section trop petit ou tronqué.');
  check(helpLayout.unnamed === 0, 'Bouton sans nom accessible dans l’Aide.');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${ROOT}/bench/tuto_aide.png` });

  const refSummary = page.locator('.tuto-section > summary').filter({ hasText: 'Créer une vidéo depuis des références' });
  await refSummary.click();
  const refText = await refSummary.locator('..').innerText();
  check(/1 à 9 images/.test(refText) && /<Picture 1>/.test(refText) && /0 à 2 vidéos/.test(refText) && /un seul fichier audio/.test(refText), 'Instructions de références incomplètes dans l’Aide.');

  await page.locator('.nav button').filter({ hasText: 'Moi' }).click();
  await page.waitForSelector('button:has-text("Aide et guide de démarrage")');

  await page.evaluate(() => {
    localStorage.removeItem('gs_tuto_banner_hidden');
    localStorage.setItem('gs_view', 'create');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.modes');
  await page.waitForSelector('.tuto-banner');
  await page.locator('.tuto-banner button[aria-label="Fermer le bandeau d’aide"]').click();
  await page.waitForSelector('.tuto-banner', { state: 'detached' });
  check(await page.evaluate(() => localStorage.getItem('gs_tuto_banner_hidden')) === '1', 'Fermeture du bandeau non mémorisée.');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.modes');
  await page.waitForSelector('#runtime-bar:not(.loading)');
  check(await page.locator('.tuto-banner').count() === 0, 'Le bandeau réapparaît après rechargement.');

  await page.locator('.nav button').filter({ hasText: 'Moi' }).click();
  await page.waitForSelector('button:has-text("Se déconnecter")');
  await page.locator('button').filter({ hasText: 'Se déconnecter' }).click();
  await page.waitForSelector('input[autocomplete=username]');

  check(errors.length === 0, `Erreurs navigateur : ${errors.join(' | ')}`);
  console.log(JSON.stringify({
    ok: true,
    errors,
    sections: AIDE_SECTIONS.length,
    tutoBytes: Buffer.byteLength(tutoSource),
    viewport: { width: 390, height: 844 },
    bannerButtons: viewport.buttons.map((b) => ({ width: Math.round(b.width), height: Math.round(b.height) })),
    screenshots: ['tuto_bandeau.png', 'tuto_aide.png'],
  }));
} finally {
  await browser.close();
}
