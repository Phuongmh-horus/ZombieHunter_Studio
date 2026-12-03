// Pixel regression of the playable host and of the editor viewport (renderer / viewport changes must not change a pixel unless intended).
//   node tools/regress_render.mjs game   out.json [--game mock|real] [--png dir]   playable host: 3 stages x 3 frame shapes x 3 moments
//   node tools/regress_render.mjs editor out.json [file.html]                     editor viewport: 3 stages x 3 views (fit stage, game width, close-up)
//   node tools/regress_render.mjs compare a.json b.json                           lists differing keys (exit 1 when any differs)
// SwiftShader output is deterministic on one machine; compare hashes taken with the same Chromium.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { bundle, serve } from './serve.mjs';
import { launch, newPage } from './browser.mjs';
import { openStudio } from './studio_test.mjs';

const [mode, out, third] = process.argv.slice(2);
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 16);
const hashes = {};
// game mode (mock game): three fixed stages of growing size, frozen in tools/fixtures/mock-levels (the shipped data/levels holds only the PLA original and the KICHBAN sample since 2026-12-03);
// editor mode: every stage the studio ships.
const MOCK_STAGES = ['1', '2', '3'];
const MOCK_ROUTES = Object.fromEntries(MOCK_STAGES.map((id) => [`/data/levels/${id}.json`, `/tools/fixtures/mock-levels/${id}.json`]));

if (mode === 'compare') {
  const a = JSON.parse(fs.readFileSync(out, 'utf8')), b = JSON.parse(fs.readFileSync(third, 'utf8'));
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const diff = keys.filter((k) => a[k] !== b[k]);
  for (const k of diff) console.log('DIFF', k, a[k], b[k]);
  console.log(`${keys.length - diff.length}/${keys.length} identical`);
  process.exit(diff.length ? 1 : 0);
} else if (mode === 'game') {
  const game = opt('game', 'mock'), pngDir = opt('png', '');
  await bundle('tools/test_runtime/entry.js', 'tools/test_runtime/bundle.js', { game: game === 'mock' ? 'src/game-mock/index.js' : '' });
  const srv = await serve(MOCK_ROUTES); const browser = await launch();
  try {
    for (const lv of MOCK_STAGES) for (const [w, h] of [[800, 450], [450, 800], [600, 600]]) {
      const page = await newPage(browser, w, h);
      await page.goto(srv.url + '/tools/test_runtime/index.html');
      await page.evaluate((id) => window.__boot(id + '.json', { seed: 7 }), lv);
      await page.evaluate(() => window.__game.begin());
      for (const t of [0, 1, 3]) {
        await page.evaluate((tt) => { const g = window.__game; const steps = Math.round(tt / 0.02) - Math.round(g.sim.time / 0.02); for (let i = 0; i < steps; i++) g.advance(0.02, false); g.advance(0.0, true); }, t);
        const png = await page.screenshot();
        hashes[`game/${lv}/${w}x${h}/t${t}`] = sha(png);
        if (pngDir) { fs.mkdirSync(pngDir, { recursive: true }); fs.writeFileSync(path.join(pngDir, `${lv}_${w}x${h}_t${t}.png`), png); }
      }
      await page.close();
    }
  } catch (e) {
    const msg = String((e && e.message) || e).split('\n').find((l) => /Error/.test(l)) || String(e);
    if (/not implemented/.test(msg)) { console.log(`PENDING (${game}): ${msg.replace(/^.*Error: /, '')}`); process.exit(0); }   // the real game is still a stub
    throw e;
  } finally { await browser.close(); srv.close(); }
} else if (mode === 'editor') {
  const s = await openStudio({ file: third || 'dist/dev.html' });
  try {
    for (const id of await s.ev(() => __studio.assets.templates().map((x) => String(x.id)))) {
      await s.ev((x) => __studio.openTemplate(x), id); await s.settle(400);
      for (const [name, f] of [['stage', { fit: 'level', animate: false }], ['width', { fit: 'width', animate: false }], ['closeup', { x: 0, y: -4, ppu: 60, animate: false }]]) {
        await s.ev((ff) => { __studio.setHover(null); __studio.focus(ff); }, f); await s.settle(300);
        hashes[`editor/${id}/${name}`] = sha(await s.page.locator('.vp-host').screenshot());
      }
    }
    if (s.errors.length) { console.log('console errors:', s.errors.slice(0, 5)); process.exitCode = 1; }
  } finally { await s.close(); }
} else { console.log('usage: node tools/regress_render.mjs game|editor|compare ...'); process.exit(2); }
if (out && mode !== 'compare') { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, JSON.stringify(hashes, null, 1)); }
console.log(`${Object.keys(hashes).length} hashes${out ? ' -> ' + out : ''}`);
