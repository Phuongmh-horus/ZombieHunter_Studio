// The studio viewport against a game that HAS a renderer (src/game-mock, registered through a test build of the studio): checks the renderer contract of
// docs/EDITOR_CONTRACT.md section 7 - created once per viewport (mode 'edit'), `setLevel(compiled)` on every level change, `update(dt, null)` while drawing,
// the scene reaches the canvas (screenshot is not blank), no console errors.      node tools/studio_renderer_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/studio_renderer';
const file = 'scratch/dev_mock.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const s = await openStudio({ file, level: '1' });
try {
  const probe = () => s.ev(() => ({ ...globalThis.__mockRenderer, modes: [...globalThis.__mockRenderer.modes] }));
  await s.settle(500);
  let p = await probe();
  ok(p.created === 1 && p.modes[0] === 'edit', `renderer created once, mode 'edit' (created ${p.created}, modes ${p.modes})`);
  ok(p.setLevel >= 1, `setLevel called for the opened stage (${p.setLevel})`);
  ok(p.update >= 1, `update(dt, null) called while drawing (${p.update})`);
  const kids = await s.ev(() => window.__studio.adapter.id);
  ok(kids === 'mock', `studio registered the mock game (${kids})`);
  const before = p.setLevel;
  await s.ev(() => window.__studio.openTemplate('2'));
  await s.settle(400);
  p = await probe();
  ok(p.setLevel > before && p.created === 1, `another stage -> setLevel again, no second renderer (setLevel ${before} -> ${p.setLevel}, created ${p.created})`);
  const b2 = p.setLevel;
  const rows0 = await s.ev(() => window.__studio.frame.rows);
  await s.ev(() => window.__studio.patch('level', 'Grid.Rows', 25, { label: 'rows' }));
  await s.settle(300);
  p = await probe();
  ok(p.setLevel > b2 && p.created === 1, `an edit -> setLevel again (${b2} -> ${p.setLevel})`);
  await s.ev(() => window.__studio.undo());
  await s.settle(300);
  const frame = await s.ev(() => window.__studio.frame);
  ok(frame.rows === rows0, `undo restores the level (rows ${frame.rows}, was ${rows0})`);
  await s.ev(() => window.__studio.setViewMode('game')); await s.settle(300);
  await s.ev(() => window.__studio.setViewMode('edit')); await s.settle(300);
  p = await probe();
  ok(p.created === 1 && p.dispose === 0, `view mode switches keep the renderer (created ${p.created}, disposed ${p.dispose})`);
  await s.shot(prefix + '_mock.png');
  const png = fs.statSync(prefix + '_mock.png').size;
  ok(png > 20000, `screenshot has content (${png} bytes; read it: ${prefix}_mock.png)`);
  ok(s.errors.length === 0, `no console errors (${s.errors.length})${s.errors.length ? ' ' + s.errors[0].slice(0, 160) : ''}`);
} finally { await s.close(); }
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
process.exit(n === all ? 0 : 1);
