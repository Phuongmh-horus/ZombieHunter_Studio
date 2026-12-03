// test_all: timeout=240 browser
// Scenario lighting (doc.lighting, sim/scenario.mjs lightingOf + render/lighting.js): the data is clamped and inert when absent, the Scene seam adds / moves / duplicates /
// removes movable lights, and in an EXPORTED playable the brightness really changes the picture (measured on screenshots) while a scenario without `lighting` is untouched.
//   node tools/tests/zh_lighting_test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../browser.mjs';
import { compileScenario, lightingOf, MAX_LIGHTS } from '../../src/game/sim/scenario.mjs';
import { zhAdapter } from '../../src/game/index.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
// level 1 = the PLA original (no lighting key); level 2 (the KICHBAN sample) ships with a raised lightmap (user, 2026-12-03), checked below
const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/levels/1.json'), 'utf8'));
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };

// ---- data
assert.equal(base.lighting, undefined, 'the PLA original has no lighting key (its look is the Unity one)');
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/levels/2.json'), 'utf8')).lighting, { lightmap: 1.5 }, 'the KICHBAN sample raises the map lightmap');
assert.ok(!('lighting' in compileScenario(base)), 'no key: nothing in the compiled level');
const L = lightingOf({ brightness: 9, ambient: -2, lights: [{ pos: [1, 2, 3], color: 'red', intensity: 99, range: 0 }, { pos: [1, 2], color: '#ABCDEF' }, null, { pos: [4, 5, 6], color: '#ABCDEF', intensity: 1, range: 5 }] });
assert.deepEqual([L.brightness, L.ambient], [2, 0], 'brightness and ambient are clamped');
assert.equal(L.lights.length, 2, 'lights without a 3-number position are dropped');
assert.deepEqual([L.lights[0].color, L.lights[0].intensity, L.lights[0].range], ['#ffffff', 20, 1], 'bad colour -> white, intensity / range clamped');
assert.equal(L.lights[1].color, '#abcdef', 'a valid colour is kept (lower case)');
assert.equal(lightingOf({ lights: Array.from({ length: 30 }, () => ({ pos: [0, 0, 0] })) }).lights.length, MAX_LIGHTS, 'at most MAX_LIGHTS lights');
assert.deepEqual(lightingOf({}), { lightmap: 1, brightness: 1, ambient: 1, lights: [] }, 'defaults');
ok('lightingOf: clamped, validated, defaults');

// ---- Scene seam: add / move / duplicate / remove
const S = zhAdapter.scene, lv = structuredClone(base);
const nOf = () => S.entries(lv).filter((e) => e.kind === 'light').length;
assert.equal(nOf(), 0);
const key = S.addLight(lv);
assert.equal(key, 'light:1'); assert.equal(nOf(), 1);
const e1 = S.entries(lv).find((e) => e.kind === 'light');
assert.equal(e1.group, 'Ánh sáng'); assert.ok(e1.removable && !e1.scalable);
S.transformEntry(lv, 'light:1', { pos: [1, 2, 3] });
assert.deepEqual(lv.lighting.lights[0].pos, [1, 2, 3], 'moving writes the position');
assert.equal(S.duplicate(lv, 'light:1'), 'light:2'); assert.equal(nOf(), 2);
assert.deepEqual(lv.lighting.lights[1].pos, [2.5, 2, 3], 'a copy sits 1.5 m to the side');
assert.ok(zhAdapter.hasItem(lv, 'light', 2) && !zhAdapter.hasItem(lv, 'light', 3));
assert.ok(S.remove(lv, 'light:1')); assert.equal(nOf(), 1);
assert.deepEqual(lv.lighting.lights[0].pos, [2.5, 2, 3]);
for (let i = 0; i < 20; i++) S.addLight(lv);
assert.equal(nOf(), MAX_LIGHTS); assert.equal(S.addLight(lv), null, 'no more than MAX_LIGHTS');
assert.deepEqual(compileScenario(lv).lighting.lights[0].pos, [2.5, 2, 3], 'the compiled level carries the lights');
ok('Scene seam: add / move / duplicate / remove / limit');

// ---- exported playable: the picture follows the brightness
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zh-light-'));
const exportWith = (name, lighting) => {
  const level = { ...structuredClone(base), ...(lighting ? { lighting } : {}) };
  const f = path.join(tmp, name + '.json'); fs.writeFileSync(f, JSON.stringify(level));
  execFileSync('node', ['build/export-cli.mjs', '--level', f, '--network', 'generic', '--out', path.join(tmp, name), '--quiet'], { cwd: ROOT, stdio: 'pipe' });
  return fs.readdirSync(path.join(tmp, name)).map((x) => path.join(tmp, name, x)).find((x) => x.endsWith('.html'));
};
const browser = await launch();
try {
  const meter = await browser.newPage();
  const luma = async (png) => meter.evaluate(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const y0 = Math.floor(im.height * 0.2), h = Math.floor(im.height * 0.25), d = g.getImageData(0, y0, im.width, h).data;   // the sky / far map band: no HUD, no gun
    let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 4);
  }, png.toString('base64'));
  const shoot = async (file) => {
    const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('file://' + file);
    await page.waitForFunction(() => window.__playable && window.__playable.status === 'ready', null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    const out = { luma: await luma(await page.screenshot()), quad: await page.evaluate(() => { let q = null; window.__playable.game.scene.traverse((o) => { if (o.name === 'lighting-exposure') q = o; }); return q ? { visible: q.visible, k: q.material.uniforms.uK.value, dst: q.material.blendDst } : null; }), errors };
    await page.close();
    return out;
  };
  const plain = await shoot(exportWith('plain'));
  const bright = await shoot(exportWith('bright', { brightness: 1.8 }));
  const dark = await shoot(exportWith('dark', { brightness: 0.5 }));
  const lm = await shoot(exportWith('lm', { lightmap: 2 })), lmDark = await shoot(exportWith('lmdark', { lightmap: 0.4 }));
  console.log(`     lightmap luminance: x0.4 ${lmDark.luma.toFixed(1)} < x1 ${plain.luma.toFixed(1)} < x2 ${lm.luma.toFixed(1)}`);
  assert.equal(lm.quad, null, 'lightmap alone adds no exposure pass');
  assert.ok(lm.luma > plain.luma * 1.05, `lightmap x2 brightens the map (${plain.luma.toFixed(1)} -> ${lm.luma.toFixed(1)})`);
  assert.ok(lmDark.luma < plain.luma * 0.95, `lightmap x0.4 darkens it (${plain.luma.toFixed(1)} -> ${lmDark.luma.toFixed(1)})`);
  console.log(`     luminance: dark ${dark.luma.toFixed(1)} < plain ${plain.luma.toFixed(1)} < bright ${bright.luma.toFixed(1)}`);
  assert.equal(plain.quad, null, 'no lighting key: no exposure pass is created');
  assert.ok(bright.quad && bright.quad.visible && Math.abs(bright.quad.k - 0.8) < 1e-6, 'brightness 1.8: the pass adds 0.8 of the picture');
  assert.ok(dark.quad && dark.quad.visible && dark.quad.k === 0.5, 'brightness 0.5: the pass multiplies by 0.5');
  assert.ok(bright.luma > plain.luma * 1.4, `brightness 1.8 brightens the picture (${plain.luma.toFixed(1)} -> ${bright.luma.toFixed(1)})`);
  assert.ok(dark.luma < plain.luma * 0.7, `brightness 0.5 darkens it (${plain.luma.toFixed(1)} -> ${dark.luma.toFixed(1)})`);
  assert.deepEqual([plain.errors, bright.errors, dark.errors, lm.errors, lmDark.errors], [[], [], [], [], []], 'no page errors');
  ok('exported playable: brightness changes the picture, no key = untouched');
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1;
} finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
