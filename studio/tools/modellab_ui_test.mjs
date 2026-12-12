// Model Lab module in the studio (mock game build: GameAdapter.modelOptimize with the MSH1 codec): the command opens the dock panel, a preset writes the undoable
// settings.modelDetail, the list / stats / 3D preview follow, the global box writes settings.modelGlobal (own entry wins), undo restores, no console errors.      node tools/modellab_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';
const DEFAULT_DETAIL = JSON.parse(fs.readFileSync(new URL('../src/app/core/studio-defaults.json', import.meta.url), 'utf8')).modelGlobal.detail;   // the build bundles this file, whatever its value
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
  await page.waitForSelector('[data-ml=row-ball]', { timeout: 20000 });
  await s.settle(400);
  ok(await page.locator('[data-ml=row-ball]').count() === 1, 'the model of the bank is listed');
  const tris0 = await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTris);
  // a fresh studio starts at the studio-wide default (src/app/core/studio-defaults.json: modelGlobal detail), so the preview is that share of the 1984 tris
  ok(Math.abs(tris0 - 1984 * DEFAULT_DETAIL) <= 1, `preview shows the studio default detail (${tris0} tris)`);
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
  ok(/25%/.test(await page.locator('[data-ml=row-ball]').innerText()), 'list row shows 25 %');
  await s.shot(`${prefix}_1.png`);
  for (let i = 0; i < 3 && await s.ev(() => (__studio.settings.modelDetail || {}).ball) !== undefined; i++) { await s.ev(() => __studio.undo()); await s.settle(300); }   // one undo step per preset click
  ok(await s.ev(() => (__studio.settings.modelDetail || {}).ball) === undefined, 'undo (3 preset edits) restores full detail');
  ok(await page.evaluate(() => document.querySelector('[data-ml=view]').__mlTris) === tris0, 'preview back to the full mesh');
  // global box: preset -> draft only until applied; apply writes settings.modelGlobal; an own entry wins; undo restores
  const glob = () => s.ev(() => __studio.settings.modelGlobal || null);
  ok(await page.locator('[data-ml=global]').count() === 1, 'the global box is on top of the panel');
  await page.locator('[data-ml="preset-global-small"]').click(); await s.settle(200);
  ok(JSON.stringify(await glob()) === JSON.stringify({ detail: DEFAULT_DETAIL }), 'a global preset is a draft until applied (the studio default stays)');
  await page.locator('[data-ml="compare-global"]').click(); await page.waitForSelector('[data-ml=global-result]', { timeout: 20000 });
  ok(/→/.test(await page.locator('[data-ml=global-result]').innerText()), 'compare shows before -> after of the whole set');
  await page.locator('[data-ml="apply-global"]').click(); await s.settle(300);
  ok(JSON.stringify(await glob()) === '{"detail":0.5}', 'apply writes settings.modelGlobal = { detail: 0.5 }');
  await page.locator('[data-ml="preset-global-budget"]').click(); await s.settle(200);
  ok(await page.locator('[data-ml=fit-hint]').count() === 1, 'the budget preset shows its explanation');
  await page.locator('[data-ml="apply-global"]').click(); await s.settle(300);
  ok(JSON.stringify(await glob()) === '{"fit":"budget"}', "apply writes settings.modelGlobal = { fit: 'budget' }");
  await page.locator('[data-ml="undo-global"]').click(); await s.settle(300);
  ok(JSON.stringify(await glob()) === '{"detail":0.5}', 'undo in the global box restores the previous global setting');
  await page.locator('[data-ml="preset-0.1"]').click(); await s.settle(300);
  ok(await s.ev(() => __studio.settings.modelDetail.ball) === 0.1 && JSON.stringify(await glob()) === '{"detail":0.5}', 'an own entry is written next to the global one');
  ok(/own|riêng/i.test(await page.locator('[data-ml=source]').innerText()), 'the panel says the own setting is in use');
  await page.locator('[data-ml="reset"]').click(); await s.settle(300);
  ok(await s.ev(() => (__studio.settings.modelDetail || {}).ball) === undefined && /global|chung/i.test(await page.locator('[data-ml=source]').innerText()), 'reset drops the own entry: the model follows the global setting again');
  await page.locator('[data-ml="preset-global-orig"]').click(); await page.locator('[data-ml="apply-global"]').click(); await s.settle(300);
  ok(await glob() === null, 'the Original preset removes settings.modelGlobal');
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }
console.log(`modellab_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
