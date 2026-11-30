// Open an exported Zombie Hunter playable from file:// in headless Chrome, play it (bot or idle), save frames and report console errors + network requests.
//   node tools/zh_play_shot.mjs <file.html> [--out dir] [--bot skill|idle] [--size 412x915] [--times 1,4,8,14] [--max 60]
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './browser.mjs';

const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const file = path.resolve(argv[0]);
const out = path.resolve(val('--out', 'scratch/shots'));
const [W, H] = val('--size', '412x915').split('x').map(Number);
const times = val('--times', '1,4,8,14').split(',').map(Number);
const botArg = val('--bot', '1');
const maxT = +val('--max', '60');
fs.mkdirSync(out, { recursive: true });

const browser = await launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [], requests = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 4).join(' | ')));
page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url()); });
await page.goto('file://' + file);
await page.waitForFunction(() => window.__playable && (window.__playable.status === 'ready' || window.__playable.status === 'error'), null, { timeout: 60000 });
const status = await page.evaluate(() => window.__playable.status + (window.__playable.error ? ': ' + window.__playable.error : ''));
const base = path.basename(file, '.html');
await page.screenshot({ path: path.join(out, `${base}_00_ready.png`) });
await page.mouse.click(W / 2, H / 2);   // first tap: begin
if (botArg !== 'idle') await page.evaluate((s) => window.__playable.game.setBot({ skill: s }), +botArg);
const t0 = Date.now();
let k = 1;
for (const t of times) {
  while ((Date.now() - t0) / 1000 < t) await page.waitForTimeout(100);
  const st = await page.evaluate(() => { const g = window.__playable.game, s = g.sim.snapshot(); return { phase: g.phase, simT: +s.time.toFixed(1), hp: Math.round(s.hp), kills: s.totalKills, ammo: s.ammo, weapon: s.weapon, z: s.zombies.length }; });
  await page.screenshot({ path: path.join(out, `${base}_${String(k++).padStart(2, '0')}_${t}s.png`) });
  console.log(`t=${t}s`, JSON.stringify(st));
}
let end = null;
while ((Date.now() - t0) / 1000 < maxT) {
  end = await page.evaluate(() => { const g = window.__playable.game; return g.phase === 'won' || g.phase === 'lost' || g.phase === 'end' || g.sim.done ? { phase: g.phase, result: g.sim.result, simT: +g.sim.time.toFixed(1) } : null; });
  if (end) break;
  await page.waitForTimeout(250);
}
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, `${base}_99_end.png`) });
const ctx = await page.evaluate(() => { const c = document.querySelector('canvas'); const gl = c && (c.getContext('webgl2') || c.getContext('webgl')); return gl ? gl.getParameter(gl.RENDERER) : 'no gl'; });
console.log(JSON.stringify({ status, end, errors, externalRequests: requests, renderer: ctx }, null, 1));
await browser.close();
process.exitCode = errors.length || requests.length ? 1 : 0;
