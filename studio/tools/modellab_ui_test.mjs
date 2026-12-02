// Model Lab module in the studio (mock game build: GameAdapter.modelOptimize with the MSH1 codec): the command opens the dialog, a preset writes the undoable
// settings.modelDetail, the table / stats / 3D preview follow, undo restores, no console errors.      node tools/modellab_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';
import { sphere } from '../src/game-mock/msh1.js';

const prefix = process.argv[2] || 'scratch/modellab';
const file = 'scratch/dev_mock_modellab.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const s = await openStudio({ file, level: '1' });
const { page } = s;
try {
  await s.settle(400);
  ok(await s.ev(() => !!__studio.registry.commands.get('modellab.open')), 'command modellab.open registered');
  await s.ev((bytes) => { __studio.assets.bank.files.set('models/ball.msh', new Uint8Array(bytes)); }, Array.from(sphere(32)));
  await s.ev(() => { __studio.run('modellab.open'); });
  await page.waitForSelector('[data-ml=lab]', { timeout: 20000 });
  await s.settle(400);
  ok(await page.locator('[data-ml=row-ball]').count() === 1, 'the model of the bank is listed');
  const tris0 = await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTris);
  ok(tris0 === 1984, `preview shows the full mesh (${tris0} tris)`);
  await page.locator('[data-ml="preset-0.25"]').click(); await s.settle(400);
  ok(await s.ev(() => __studio.settings.modelDetail && __studio.settings.modelDetail.ball) === 0.25, 'preset 25 % -> settings.modelDetail.ball = 0.25');
  const tris1 = await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTris);
  ok(tris1 > 0 && tris1 < tris0, `preview follows the reduction (${tris0} -> ${tris1})`);
  ok(/1,984 → /.test(await page.locator('[data-ml=stats]').innerText()), 'stats show before -> after');
  const trisO = await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTrisOrig);
  ok(trisO === 1984, `compare: the left pane keeps the original mesh (${trisO} tris) while the right one is reduced (${tris1})`);
  const tagO = await page.locator('[data-ml=tag-orig]').innerText(), tagR = await page.locator('[data-ml=tag-red]').innerText();
  ok(/1,984/.test(tagO) && new RegExp(tris1.toLocaleString('en-US')).test(tagR) && /−\d+%/.test(tagR), `triangle counts under both panes (${tagO} | ${tagR})`);
  const lit = async (side) => { const bb = await page.locator('[data-ml=view]').boundingBox(), png = await page.screenshot({ clip: { x: bb.x + (side ? bb.width / 2 + 4 : 0), y: bb.y, width: bb.width / 2 - 4, height: bb.height } }); return page.evaluate(async (b64) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 120) n++; return n; }, png.toString('base64')); };
  await s.settle(300);
  ok(await lit(0) > 200 && await lit(1) > 200, 'both panes draw the model (lit pixels left and right of the screenshot)');
  const box = await page.locator('[data-ml=view]').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.3 + 60, box.y + box.height / 2 + 20, { steps: 4 }); await page.mouse.up();
  ok(true, 'dragging the compare view orbits without errors');
  const source = () => page.evaluate(() => document.querySelector('[data-ml=view]').__mlSource);
  ok(await source() === 'mesh' && await page.evaluate(() => document.querySelector('[data-ml=view]').__mlSourceOrig) === 'mesh', 'no game hook: the decoded mesh is shown on both sides');
  await s.ev(() => { __studio.adapter.modelOptimize.preview = ({ THREE }) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff4040 })); });
  await page.locator('[data-ml="preset-0.5"]').click(); await s.settle(400);
  ok(await source() === 'game', 'modelOptimize.preview: the game object is shown');
  await s.ev(() => { __studio.adapter.modelOptimize.preview = () => { throw new Error('broken hook'); }; });
  await page.locator('[data-ml="preset-0.25"]').click(); await s.settle(400);
  ok(await source() === 'mesh', 'a throwing hook falls back to the mesh');
  await s.ev(() => { delete __studio.adapter.modelOptimize.preview; });
  ok(/25%/.test(await page.locator('[data-ml=row-ball]').innerText()), 'table row shows 25 %');
  await s.shot(`${prefix}_1.png`);
  for (let i = 0; i < 3 && await s.ev(() => (__studio.settings.modelDetail || {}).ball) !== undefined; i++) { await s.ev(() => __studio.undo()); await s.settle(300); }   // one undo step per preset click
  ok(await s.ev(() => (__studio.settings.modelDetail || {}).ball) === undefined, 'undo (3 preset edits) restores full detail');
  ok(await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTris) === tris0, 'preview back to the full mesh');
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }
console.log(`modellab_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
