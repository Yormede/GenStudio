// Convert ComfyUI UI-format templates to API-format prompts using the real frontend.
import { chromium } from 'playwright';
import fs from 'node:fs'; import path from 'node:path';
const [,, srcDir, outDir, ...names] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,200)));
await page.goto((process.env.COMFY_URL || 'http://127.0.0.1:8188/'), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.app && window.app.graph && window.app.graphToPrompt, null, { timeout: 120000 });
await page.waitForTimeout(3000);
for (const n of names) {
  const wf = JSON.parse(fs.readFileSync(path.join(srcDir, n + '.json'), 'utf8'));
  try {
    const res = await page.evaluate(async (wf) => {
      await window.app.loadGraphData(wf, true, false, 'conv');
      await new Promise(r => setTimeout(r, 1500));
      const p = await window.app.graphToPrompt();
      return p.output;
    }, wf);
    fs.writeFileSync(path.join(outDir, n + '.api.json'), JSON.stringify(res, null, 1));
    console.log('OK', n, Object.keys(res).length, 'nodes');
  } catch (e) { console.log('FAIL', n, String(e).slice(0, 300)); }
}
await browser.close();


