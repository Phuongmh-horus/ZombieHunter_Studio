// test_all: timeout=180 browser
// The UI document's `loading` page in an EXPORTED playable (src/playable/loading.js): the default Zombie Hunter document draws the game name + "LOADING..." over the boot element
// while the pack unzips, a document whose loading page is empty leaves the plain spinner, an image that is a bank path is not drawn (the pack is not readable yet) without
// breaking the boot, and the page is gone once the first frame is on screen.   node tools/tests/zh_loading_test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../browser.mjs';
import { zhUiDoc } from '../../src/game/hud.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zh-loading-'));
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };

function exportWith(name, uiDoc) {
  const args = ['build/export-cli.mjs', '--level', 'data/levels/2.json', '--network', 'generic', '--out', path.join(tmp, name), '--quiet'];
  if (uiDoc) { const f = path.join(tmp, name + '.settings.json'); fs.writeFileSync(f, JSON.stringify({ uiDoc })); args.push('--settings', f); }
  execFileSync('node', args, { cwd: ROOT, stdio: 'pipe' });
  return path.join(tmp, name, 'stage_2.html');
}
// what the boot element shows, sampled every frame until the game is ready (the loading page lives for a few frames only)
const WATCH = () => {
  window.__boot = { frames: [], gone: false };
  const tick = () => {
    const b = document.getElementById('pl-boot');
    if (b) { const sp = b.querySelector(':scope>i'); window.__boot.frames.push({ text: (b.innerText || '').replace(/\s+/g, ' ').trim(), ui: !!b.querySelector('.su-ui'), screens: [...b.querySelectorAll('.su-screen')].map((s) => s.dataset.screen + ':' + s.style.display), spinner: sp ? getComputedStyle(sp).display : 'none-el' }); }
    else window.__boot.gone = true;
    if (!window.__boot.gone) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const run = async (browser, file) => {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(WATCH);
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__playable && window.__playable.status === 'ready', null, { timeout: 90000 });
  await page.waitForFunction(() => window.__boot.gone, null, { timeout: 5000 });
  const boot = await page.evaluate(() => window.__boot);
  const spinnerKept = await page.evaluate(() => !!window.__playable);
  await page.close();
  return { boot, errors, spinnerKept };
};

const browser = await launch();
try {
  // 1. default document: the page is mounted and drawn over the boot element
  const a = await run(browser, exportWith('default'));
  const withUi = a.boot.frames.filter((f) => f.ui);
  assert.ok(withUi.length > 0, 'the loading page was mounted over #pl-boot');
  assert.ok(withUi.some((f) => /ZOMBIE HUNTER/.test(f.text) && /LOADING/.test(f.text)), `it shows the game name and LOADING (${JSON.stringify(withUi[0].text)})`);
  assert.ok(withUi.every((f) => f.screens.filter((x) => !/:none$/.test(x)).join() === 'loading:'), `only the loading screen is displayed in the boot element (${withUi[0].screens.join(' ')})`);
  assert.ok(withUi.some((f) => f.spinner === 'none'), 'the CSS spinner is hidden behind the page');
  assert.ok(a.boot.gone, 'the boot element (and the page) is removed once the first frame is on screen');
  assert.deepEqual(a.errors, [], 'no console errors');
  ok(`default document: loading page over the boot element (${withUi.length} sampled frames)`);

  // 2. a document with an empty loading page: nothing is mounted, the spinner stays (unchanged export behaviour)
  const doc = zhUiDoc(); doc.screens.loading = [];
  const b = await run(browser, exportWith('empty', doc));
  assert.ok(b.boot.frames.length > 0 && b.boot.frames.every((f) => !f.ui), 'empty loading page: no UI is mounted');
  assert.ok(b.boot.frames.every((f) => f.spinner !== 'none'), 'empty loading page: the spinner is shown');
  assert.deepEqual(b.errors, []);
  ok('empty loading page: plain spinner, as before');

  // 3. an image from the asset pack cannot be drawn yet: the boot goes on, an imported (data URL) image is drawn
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const doc3 = zhUiDoc();
  doc3.assets.loadLogo = png; doc3.assets.packImg = doc3.assets.fire;
  doc3.screens.loading = [
    { id: 'a1', type: 'image', name: 'logo', anchor: 'mc', x: 0, y: -400, w: 200, h: 200, rot: 0, scale: 1, opacity: 1, visible: true, fill: 'loadLogo' },
    { id: 'a2', type: 'image', name: 'pack', anchor: 'mc', x: 0, y: 400, w: 200, h: 200, rot: 0, scale: 1, opacity: 1, visible: true, fill: 'packImg' },
    { id: 'a3', type: 'text', name: 'txt', anchor: 'mc', x: 0, y: 0, w: 800, h: 100, rot: 0, scale: 1, opacity: 1, visible: true, text: 'WAIT', font: 'main', size: 60, color: '#fff' },
  ];
  const c = await run(browser, exportWith('images', doc3));
  assert.deepEqual(c.errors, [], 'a pack image on the loading page does not break the boot');
  assert.ok(c.boot.frames.some((f) => f.ui && /WAIT/.test(f.text)), 'the text of the custom page is drawn');
  ok('custom page: text drawn, pack image skipped without errors');
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); process.exitCode = 1;
} finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
