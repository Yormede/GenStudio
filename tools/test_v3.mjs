// Tests ciblés V3 : contrat de capacités et arbitrage GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-v3-test-'));
fs.mkdirSync(path.join(tmpRoot, 'server'), { recursive: true });
fs.cpSync(path.resolve('server/apps'), path.join(tmpRoot, 'server', 'apps'), { recursive: true });
process.env.GENSTUDIO_ROOT = tmpRoot;

const { loadApps, getApp, listApps, validateParams, buildPrompt, capabilityFor } = await import('../server/src/apps.mjs');
const { buildTela } = await import('../server/src/tela.mjs');
const { gpuLlmStartVerdict, generationArbitration, shouldResumeLlm } = await import('../server/src/gpu-arbitration.mjs');

loadApps();

test('tous les modes exposent tâche, catégorie et capacités du moteur', () => {
  const apps = listApps();
  const expectedIds = fs.readdirSync(path.resolve('server/apps'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      try {
        const manifest = JSON.parse(fs.readFileSync(path.resolve('server/apps', d.name, 'app.json'), 'utf8'));
        return manifest.hidden ? null : (manifest.id || d.name);
      } catch { return null; }
    })
    .filter(Boolean)
    .sort();
  assert.deepEqual(apps.map((a) => a.id).sort(), expectedIds);
  for (const app of apps) {
    assert.ok(['image', 'video', 'text'].includes(app.category), `${app.id}: catégorie`);
    assert.ok(app.task && app.taskLabel && app.modelLabel, `${app.id}: tâche/modèle`);
    const cap = app.capabilities?.[app.engine];
    assert.ok(cap, `${app.id}: capacités ${app.engine}`);
    assert.equal(cap.engine, app.engine);
    for (const key of cap.simple || []) {
      assert.ok(app.inputs.some((inp) => inp.key === key), `${app.id}: champ simple inconnu ${key}`);
    }
    const qInput = cap.quality?.input;
    if (qInput) {
      const inp = app.inputs.find((x) => x.key === qInput);
      assert.ok(inp, `${app.id}: qualité vers champ inconnu ${qInput}`);
      for (const value of Object.values(cap.quality.presets || {})) {
        if (value === null) continue;
        if (inp.type === 'select') assert.ok(inp.options.some((o) => o.value === value), `${app.id}: qualité ${value}`);
        if (inp.type === 'number') assert.ok(Number(value) >= inp.min && Number(value) <= inp.max, `${app.id}: qualité ${value}`);
      }
    }
  }
});

test('la capacité H3 pilote la validation et produit 362 images à 15 s', () => {
  const tela = getApp('video-tela');
  const clean = validateParams(tela, { prompt: 'test', duration: 15 });
  assert.equal(clean.duration, 15);
  const { request } = buildTela(tela, clean, {});
  assert.equal(request.frames, 362);
  assert.throws(() => validateParams(tela, { prompt: 'test', duration: 16 }), (e) => e.status === 400 && /maximum 15/.test(e.message));
  assert.equal(capabilityFor(tela.manifest).duration.maxFrames, 362);

  const dwd = getApp('video-dwd');
  const dwdClean = validateParams(dwd, { prompt: 'test', duration: 15 });
  const { prompt } = buildPrompt(dwd, dwdClean, { uploads: {}, prefix: 'test/' });
  assert.equal(prompt['8'].inputs.frames, 362);
  assert.throws(() => validateParams(dwd, { prompt: 'test', duration: 2.5 }), (e) => e.status === 400);
});

test('les références et les réglages avancés restent dans le contrat', () => {
  const r2v = getApp('video-tela-r2v');
  const refs = Array.from({ length: 10 }, (_, i) => `ref000000${i}`);
  assert.throws(() => validateParams(r2v, { prompt: 'test', refs }), (e) => e.status === 400 && /maximum/.test(e.message));
  const okRefs = refs.slice(0, 9);
  const clean = validateParams(r2v, { prompt: 'test', refs: okRefs, duration: 15 });
  assert.equal(clean.refs.length, 9);

  const quality = getApp('image-quality');
  assert.equal(validateParams(quality, { prompt: 'test', steps: 15 }).steps, 15);
});

test('arbitrage GPU : un rendu et le LLM ne démarrent jamais ensemble', () => {
  assert.equal(gpuLlmStartVerdict({ activeJob: true, workerBusy: false }), 'Un rendu est en cours ou démarre : attends la fin de la file GPU avant de lancer le LLM.');
  assert.equal(gpuLlmStartVerdict({ activeJob: false, workerBusy: true }), 'Un rendu est en cours ou démarre : attends la fin de la file GPU avant de lancer le LLM.');
  assert.equal(gpuLlmStartVerdict({ activeJob: false, workerBusy: false }), true);
  assert.equal(generationArbitration({ gpuLlmActive: false, priority: 'llm' }), 'run');
  assert.equal(generationArbitration({ gpuLlmActive: true, priority: 'llm' }), 'wait');
  assert.equal(generationArbitration({ gpuLlmActive: true, priority: 'generations' }), 'stop-llm');
  assert.equal(shouldResumeLlm({ canResume: true, priority: 'generations', queued: false }), true);
  assert.equal(shouldResumeLlm({ canResume: true, priority: 'generations', queued: true }), false);
  assert.equal(shouldResumeLlm({ canResume: true, priority: 'llm', queued: false }), false);
  assert.equal(shouldResumeLlm({ canResume: false, priority: 'generations', queued: false }), false);
});

test.after(async () => {
  const { db } = await import('../server/src/db.mjs');
  try { db.close(); } catch { /* déjà fermé */ }
  fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
