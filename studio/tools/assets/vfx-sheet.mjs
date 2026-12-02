// Contact sheet of the Unity VFX as the game plays them (engine/particles.js): each effect alone, frames over time, grid 0.5 m.
//   node tools/assets/vfx-sheet.mjs [out.png] [--tier lite]
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { launch } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.resolve(process.argv[2] || path.join(ROOT, '../../docs/img/assets_vfx_runtime.png'));
const entry = `
import * as THREE from 'three';
import { UnityAssets } from '../src/game/engine/unity-model.js';
import { createVfxLibrary } from '../src/game/engine/particles.js';
(async () => {
const IDS = ['BloodEffectZom', 'MetalImpact', 'BomberExplotion_1', 'Weapon50'], TIMES = [0.03, 0.08, 0.15, 0.3, 0.6, 1.0];
const bank = { has: () => true, json: (p) => fetch('http://u.local/' + p.replace(/^unity\\//, '')).then((r) => r.json()) };
const A = new UnityAssets({ baseUrl: 'http://u.local/', tier: 'production', texTier: 'lite' });
const lib = createVfxLibrary({ bank, assets: A });
const W = 220, H = 220, gl = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }); gl.setSize(W, H); gl.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false;
const cv = document.createElement('canvas'); cv.width = W * TIMES.length; cv.height = (H + 18) * IDS.length; document.body.appendChild(cv); const g = cv.getContext('2d');
g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height); g.font = '12px sans-serif';
for (const [row, id] of IDS.entries()) {
  for (const [col, t] of TIMES.entries()) {
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x5a5f66);
    const grid = new THREE.GridHelper(4, 8, 0x999999, 0x777777); scene.add(grid);
    const mirror = new THREE.Group(); mirror.scale.z = -1; scene.add(mirror);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 50); cam.position.set(0, 0.8, 2.6); cam.lookAt(0, 0.4, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));   // facing the camera (Unity -z)
    const h = await lib.spawn(id, mirror, [0, 0.4, 0], [q.x, q.y, q.z, q.w]);
    if (h) { let s = 0; while (s < t) { h.update(1 / 60); s += 1 / 60; } }
    gl.render(scene, cam); g.drawImage(gl.domElement, col * W, row * (H + 18) + 18);
    g.fillStyle = '#ddd'; g.fillText(id + ' t=' + t + 's', col * W + 4, row * (H + 18) + 13);
    if (h) h.dispose();
  }
}
window.__done = true;
})();`;
fs.writeFileSync(path.join(ROOT, 'scratch/vfx_entry.js'), entry);
const r = await build({ entryPoints: [path.join(ROOT, 'scratch/vfx_entry.js')], bundle: true, write: false, format: 'iife', absWorkingDir: ROOT });
const html = path.join(ROOT, 'scratch/vfx_sheet.html');
fs.writeFileSync(html, `<!doctype html><body style="margin:0;background:#111"><script>${r.outputFiles[0].text}</script></body>`);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1300 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.route('http://u.local/**', (route) => { const p = path.join(ROOT, 'data/unity', new URL(route.request().url()).pathname); route.fulfill({ path: p }); });
await page.goto('file://' + html);
await page.waitForFunction(() => window.__done, null, { timeout: 120000 });
await page.locator('canvas').last().screenshot({ path: out });
console.log('wrote', out, 'errors', JSON.stringify(errors));
await browser.close();
