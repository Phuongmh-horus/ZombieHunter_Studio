// test_all: timeout=120
// UI document core (src/shared/ui: studio-ui/1 schema + editor ops) and its export seam: settings.uiDoc / backgroundImage validation, the UI document's bank
// images packed into the ad (GameAdapter.ui on the MOCK game), a game without `ui` exporting exactly as before.   node tools/tests/ui_doc_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { b64ToBytes } from '../../src/engine/bank.js';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString, ROOT } from '../../build/runtime.mjs';
import { mockAdapter } from '../../src/game-mock/index.js';
import { exportPlayable } from '../../src/export/exporter.js';
import { exportSettingsFor } from '../../src/export/presets.js';
import { validateSettings } from '../../src/export/validate.js';
import { collectAssets } from '../../src/export/game-hooks.js';
import { UI_FORMAT, defaultUiDoc, normalizeDoc, validateDoc, findElement, docAssetPaths, resolveUiDoc, bindText, readPath, walkElements } from '../../src/shared/ui/doc.mjs';
import * as U from '../../src/shared/ui/ops.mjs';
import { moveDrag, rotateDrag, resizeDrag, HANDLES } from '../../src/shared/ui/stage.mjs';
import { nineRects } from '../../src/shared/ui/runtime.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const ids = (d, s) => { const o = []; walkElements(d.screens[s], (e) => o.push(e.id)); return o; };

// ---- schema
const D = defaultUiDoc();
ok(D.format === UI_FORMAT && validateDoc(D).ok && !validateDoc(D).warnings.length, 'the default document is valid, no warnings');
ok(['hud', 'start', 'win', 'lose'].every((s) => Array.isArray(D.screens[s]) && D.screens[s].length), 'default screens hud / start / win / lose');
ok(normalizeDoc(null).format === UI_FORMAT && normalizeDoc({ format: 'other' }).screens.hud.length === D.screens.hud.length, 'no / foreign document -> the default');
const legacy = normalizeDoc({ format: 'jelly-ui/1', screens: { hud: [{ id: 'a', type: 'text', w: 10, h: 10, text: 'x' }] }, assets: { k: 'ui/k.webp' } });
ok(legacy.format === UI_FORMAT && legacy.screens.hud[0].id === 'a' && legacy.screens.win.length && legacy.assets.k === 'ui/k.webp', 'jelly-ui/1 migrates (own screens kept, missing ones from the base)');
const input = { format: UI_FORMAT, screens: { hud: [] } }; normalizeDoc(input);
ok(JSON.stringify(input) === JSON.stringify({ format: UI_FORMAT, screens: { hud: [] } }), 'normalizeDoc never mutates its input');
const bad = { format: UI_FORMAT, screens: { hud: [{ id: 'a', type: 'nope', w: 1, h: 1 }, { id: 'a', type: 'text', w: 1, h: 1, anchor: 'zz' }, { type: 'image', w: 'x', h: 1, img: 'missing' }] } };
const codes = validateDoc(bad).errors.map((e) => e.code).sort().join(',');
ok(codes === 'ANCHOR,ID_DUP,ID_MISSING,SIZE,TYPE_UNKNOWN',`validateDoc error codes (${codes})`);
ok(validateDoc(bad).warnings.some((w) => w.code === 'ASSET_MISSING'), 'missing asset is a warning');
ok(validateDoc({ format: 'x' }).errors[0].code === 'FORMAT', 'wrong format');

// ---- bindings
const scope = { texts: { cta: 'GET' }, time: 65.2, score: 12.6, p: 0.456, nul: null, o: Object.create({ inherited: 1 }) };
ok(bindText('{texts.cta}!', scope) === 'GET!' && bindText('{time|time}', scope) === '01:06' && bindText('{p|pct}%', scope) === '46%' && bindText('{score|int}', scope) === '13', 'templates: paths, time, pct, int');
ok(bindText('[{nope.x}][{nul}][{o.inherited}][{__proto__}]', scope) === '[][][][]', 'unknown / null / inherited / __proto__ render empty');
ok(readPath(scope, 'texts.cta') === 'GET' && readPath(scope, 'a.b') === undefined, 'readPath');

// ---- ops (pure)
let d = D; const before = JSON.stringify(d);
const add = U.addElement(d, 'hud', 'text'); d = add.doc;
ok(JSON.stringify(D) === before && findElement(d, add.id).screen === 'hud' && validateDoc(d).ok, `addElement ${add.id} (input untouched, still valid)`);
for (const ty of ['button', 'image', 'progress', 'group']) { const r = U.addElement(d, 'hud', ty); d = r.doc; ok(findElement(d, r.id).el.type === ty && validateDoc(d).ok, 'addElement ' + ty); }
d = U.patchElement(d, add.id, { x: 10, w: 222 });
ok(findElement(d, add.id).el.x === 10 && findElement(d, add.id).el.w === 222, 'patchElement (portrait = base)');
d = U.patchElement(d, add.id, { x: 99, text: 'L' }, 'landscape');
const e1 = findElement(d, add.id).el;
ok(e1.x === 10 && e1.responsive.landscape.x === 99 && e1.text === 'L' && U.viewOf(e1, 'landscape').x === 99 && U.viewOf(e1, 'portrait').x === 10, 'layout field in landscape -> responsive override; content field -> base');
ok(!findElement(U.clearResponsive(d, add.id, 'landscape'), add.id).el.responsive.landscape, 'clearResponsive');
ok(!('x' in findElement(U.patchElement(d, add.id, { x: undefined }), add.id).el), 'undefined deletes a field');
const dup = U.duplicateElement(d, 'cta');
ok(dup.id && ids(dup.doc, 'hud').indexOf(dup.id) === ids(dup.doc, 'hud').indexOf('cta') + 1 && findElement(dup.doc, dup.id).el.x === (findElement(d, 'cta').el.x || 0) + 30, 'duplicate right after the original, offset 30');
ok(!findElement(U.removeElement(d, 'cta'), 'cta'), 'removeElement');
const last = ids(d, 'hud').at(-1);
ok(ids(U.reorderElement(d, 'cta', Infinity), 'hud').at(-1) === 'cta' && ids(U.reorderElement(d, last, -Infinity), 'hud')[0] === last, 'reorder to front / back');
ok(U.renameId(d, 'cta', add.id) === d && U.renameId(d, 'cta', '  ') === d && findElement(U.renameId(d, 'cta', 'buy'), 'buy'), 'renameId refuses taken / empty ids');
const grp = d.screens.hud.find((e) => e.type === 'group').id;
const into = U.moveIntoGroup(d, 'cta', grp);
ok(findElement(into, 'cta').parent && findElement(into, 'cta').parent.id === grp && validateDoc(into).ok, 'moveIntoGroup reparents');
const out = U.moveElementTo(into, 'cta', add.id);
ok(!findElement(out, 'cta').parent && ids(out, 'hud').indexOf('cta') === ids(out, 'hud').indexOf(add.id) + 1, 'moveElementTo: out of the group, right above the target');
ok(U.moveIntoGroup(into, grp, 'cta') === into && U.moveElementTo(into, grp, 'cta') === into, 'no move into its own subtree');
const across = U.moveElementTo(d, 'cta', 'winTitle');
ok(findElement(across, 'cta').screen === 'win', 'moveElementTo across screens');
const g2 = U.duplicateElement(into, grp);
const allIds = []; for (const s of Object.keys(g2.doc.screens)) walkElements(g2.doc.screens[s], (e) => allIds.push(e.id));
ok(new Set(allIds).size === allIds.length && validateDoc(g2.doc).ok, 'duplicating a group gives its children fresh ids');
ok(U.assetKey({ assets: { up_a: 1 } }, 'a.png') === 'up_a_2' && U.assetKey({}, 'My pic!.webp') === 'up_My_pic_', 'assetKey');
ok(U.checkUpload(100) === 'ok' && U.checkUpload(301 * 1024) === 'warn' && U.checkUpload(3 * 1024 * 1024 + 1) === 'refuse', 'upload size policy 300 KB / 3 MB');

// ---- stage maths (pure)
const v0 = { x: 0, y: 0, w: 100, h: 50, rot: 0 };
ok(JSON.stringify(moveDrag(v0, 20, 6, 2)) === '{"x":10,"y":3}' && JSON.stringify(moveDrag(v0, 20, 6, 2, true)) === '{"x":10,"y":0}', 'moveDrag (Shift locks the axis)');
const east = resizeDrag(v0, [1, 0], 20, 0, 1);
ok(east.w === 120 && east.h === 50 && east.x === 10 && east.y === 0, 'east handle: +20 wide, centre pivot moves half (left edge stays)');
const west = resizeDrag({ ...v0, pivot: [0, 0.5] }, [-1, 0], -20, 0, 1);
ok(west.w === 120 && west.x === -20, 'west handle with a left pivot: x follows the left edge');
const rot90 = resizeDrag({ ...v0, rot: 90 }, [1, 0], 0, 20, 1);
ok(rot90.w === 120 && rot90.y === 10, 'resize works in the rotated frame');
const corner = resizeDrag(v0, [1, 1], 50, 0, 1, true);
ok(corner.w === 150 && corner.h === 75, 'Shift on a corner keeps the ratio');
ok(resizeDrag(v0, [1, 0], -500, 0, 1).w === 4, 'minimum size 4');
ok(rotateDrag(10, 0, 0, 0).rot === 90 && rotateDrag(0, -10, 0, 0).rot === 0 && rotateDrag(10, -9, 0, 0, true).rot === 45, 'rotateDrag (0 = up, Shift 15 deg)');
ok(HANDLES.length === 8, '8 handles');

// ---- adapter seam
ok(resolveUiDoc({}, {}) === null, 'no GameAdapter.ui: no document (the host keeps its built-in UI)');
const game = { ui: { defaultDoc: () => ({ ...defaultUiDoc(), assets: { logo: 'ui/logo.png' }, screens: { hud: [{ id: 'logo', type: 'image', w: 100, h: 100, img: 'logo' }] } }) } };
const r0 = resolveUiDoc(game, {});
ok(r0.screens.hud[0].id === 'logo' && r0.screens.win.length, 'the game default document');
const r1 = resolveUiDoc(game, { uiDoc: U.patchElement(r0, 'logo', { x: 5 }) });
ok(r1.screens.hud[0].x === 5, 'settings.uiDoc wins over the default');
ok(JSON.stringify(docAssetPaths({ ...r1, assets: { ...r1.assets, up: 'data:image/png;base64,AA' }, fonts: { f: { family: 'F', src: 'fonts/f.woff' } } })) === JSON.stringify(['fonts/f.woff', 'ui/logo.png']), 'docAssetPaths: used bank images + fonts, not data URLs');

// ---- settings validation
ok(!validateSettings({ uiDoc: D, backgroundImage: 'bg.webp' }).length && !validateSettings({ uiDoc: undefined, backgroundImage: undefined }).length, 'uiDoc / backgroundImage are known settings (undefined = reset)');
ok(validateSettings({ uiDoc: { format: 'x' } }).some((f) => f.code === 'SETTINGS_TYPE' && /uiDoc/.test(f.message)) && validateSettings({ backgroundImage: 3 }).some((f) => f.code === 'SETTINGS_TYPE'), 'bad uiDoc / backgroundImage are errors');

// ---- export: GameAdapter.ui on the mock game
const runtimeJs = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const mk = () => { const b = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) }); b.files.set('ui/logo.png', png); b.files.set('ui/bg.png', png); b.files.set('ui/unused.png', png); return b; };
const exp = async (settings) => {
  const r = await exportPlayable({ level, settings: exportSettingsFor({ adapter: mockAdapter, settings }), ad: { storeUrls: { default: 'https://example.com/app' } }, network: 'generic', bank: mk(), runtimeJs, options: { throwOnError: false } });
  const html = Buffer.from(r.html).toString('utf8');
  return { r, html, pack: unzipSync(b64ToBytes(html.match(/id="pl-assets">([^<]*)</)[1].replace(/\s+/g, ''))) };
};
const plain = await exp({ backgroundImage: 'ui/bg.png' });
ok(plain.r.report.ok && !plain.pack['ui/logo.png'] && plain.pack['ui/bg.png'], 'no GameAdapter.ui: only the background image is added to the pack');
mockAdapter.ui = game.ui;
try {
  const c = await collectAssets({ level, settings: {}, bank: mk() });
  ok(c.paths.includes('ui/logo.png') && c.reasons.get('ui/logo.png') === 'ui document' && !c.paths.includes('ui/unused.png'), 'collectAssets adds the default document images, not the unused ones');
  const miss = await collectAssets({ level, settings: { uiDoc: U.addAsset(U.patchElement(r0, 'logo', { img: 'gone' }), 'gone', 'ui/gone.png') }, bank: mk() });
  ok(miss.missing.some((m) => m.id === 'ui/gone.png' && m.fatal === false) && !miss.paths.includes('ui/gone.png'), 'a UI image missing from the bank is a warning, not packed');
  const edited = U.patchElement(r0, 'logo', { x: 77 });
  const x = await exp({ uiDoc: edited });
  ok(x.r.report.ok && x.pack['ui/logo.png'], 'the export packs the UI image');
  const cfg = JSON.parse(x.html.match(/window\.__PLAYABLE__\s*=\s*(\{.*?\});?\s*<\/script>/s)?.[1] || 'null') || null;
  ok(cfg ? cfg.settings.uiDoc.screens.hud[0].x === 77 : /"uiDoc"/.test(x.html), 'settings.uiDoc reaches the ad config');
} finally { delete mockAdapter.ui; }

// ---- 9-slice geometry (runtime.js nineRects): borders keep slice * r / 2 px in a large box, shrink in proportion in a small one, never cross
{
  const g = nineRects(400, 300, 100, 80, [20, 25, 20, 25], 2, false);
  ok(g.dx.join() === '0,25,375,400' && g.dy.join() === '0,20,280,300', `nineRects: a large box keeps slice * r/2 px borders (${g.dx} / ${g.dy})`);
  ok(g.sx.join() === '0,25,75,100' && g.sy.join() === '0,20,60,80', 'nineRects: the source edges are the slice insets of the image');
  const half = nineRects(200, 100, 32, 32, [39, 26, 22, 36], 2, false);   // sprite halved by the pack: slices (62 / 61 px) exceed it, the middle must survive
  ok(half.sx[2] - half.sx[1] >= 2 && half.sy[2] - half.sy[1] >= 2, `nineRects: a downscaled image keeps a middle slice (${half.sx} / ${half.sy})`);
  const h = nineRects(100, 40, 100, 80, [30, 30, 30, 30], 1, true);
  ok(h.dx[1] === 15 && h.dy[1] === 15 && h.dx[2] === 85 && h.dy[2] === 25, `nineRects byH: borders scale with the box height, round caps stay round (${h.dx} / ${h.dy})`);
  let bad = 0;
  for (const [W, H] of [[30, 20], [8, 8], [1, 1], [200, 6], [6, 200], [64, 64], [1000, 1000]]) for (const s of [[225, 225, 225, 225], [10, 40, 10, 40], [0, 0, 0, 0], [60, 5, 60, 5]]) for (const byH of [false, true]) {
    const q = nineRects(W, H, 450, 450, s, 2, byH);
    for (const [e, D] of [[q.dx, W], [q.dy, H]]) if (e[0] !== 0 || e[3] !== D || e[1] > e[2] + 1 || e.some((v, i) => i && v < e[i - 1] - 1 || v < 0 || v > D)) bad++;
  }
  ok(bad === 0, `nineRects: destination edges stay inside the box and in order for small and thin boxes (${bad} bad)`);
}

console.log(fail ? `FAIL ${fail}/${pass + fail} checks` : `PASS ${pass}/${pass} checks`);
process.exit(fail ? 1 : 0);
