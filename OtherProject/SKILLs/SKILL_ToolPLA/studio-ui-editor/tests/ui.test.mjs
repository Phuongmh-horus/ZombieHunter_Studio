// node --test tests/ui.test.mjs   (pure parts of the UI editor: schema, ops, stage maths, bindings)
import test from 'node:test';
import assert from 'node:assert/strict';
import { UI_FORMAT, defaultUiDoc, normalizeDoc, validateDoc, findElement, walkElements, docAssetPaths, resolveUiDoc, bindText } from '../scripts/doc.mjs';
import * as U from '../scripts/ops.mjs';
import { moveDrag, resizeDrag, rotateDrag, HANDLES } from '../scripts/stage.mjs';

const ids = (d, s) => { const o = []; walkElements(d.screens[s], (e) => o.push(e.id)); return o; };

test('schema: default, migration, validation', () => {
  const D = defaultUiDoc();
  assert.equal(D.format, UI_FORMAT);
  assert.ok(validateDoc(D).ok);
  for (const s of ['hud', 'start', 'win', 'lose']) assert.ok(D.screens[s].length, s);
  const legacy = normalizeDoc({ format: 'jelly-ui/1', screens: { hud: [{ id: 'a', type: 'text', w: 1, h: 1, text: 'x' }] } });
  assert.equal(legacy.format, UI_FORMAT);
  assert.equal(legacy.screens.hud[0].id, 'a');
  assert.ok(legacy.screens.win.length);
  const bad = { format: UI_FORMAT, screens: { hud: [{ id: 'a', type: 'nope', w: 1, h: 1 }, { id: 'a', type: 'text', w: 1, h: 1 }] } };
  assert.deepEqual(validateDoc(bad).errors.map((e) => e.code).sort(), ['ID_DUP', 'TYPE_UNKNOWN']);
  assert.equal(validateDoc({ format: 'x' }).errors[0].code, 'FORMAT');
});

test('bindings: templates, formats, no prototype access', () => {
  const s = { texts: { cta: 'GET' }, time: 65.2, p: 0.456, n: 12.6 };
  assert.equal(bindText('{texts.cta} {time|time} {p|pct}% {n|int}', s), 'GET 01:06 46% 13');
  assert.equal(bindText('[{nope}][{__proto__}][{texts.constructor}]', s), '[][][]');
});

test('ops: pure edits', () => {
  const D = defaultUiDoc(), snap = JSON.stringify(D);
  const a = U.addElement(D, 'hud', 'text');
  assert.equal(JSON.stringify(D), snap, 'input untouched');
  assert.equal(findElement(a.doc, a.id).screen, 'hud');
  let d = U.patchElement(a.doc, a.id, { x: 5 });
  d = U.patchElement(d, a.id, { x: 99, text: 'L' }, 'landscape');
  const e = findElement(d, a.id).el;
  assert.equal(e.x, 5); assert.equal(e.responsive.landscape.x, 99); assert.equal(e.text, 'L');
  assert.equal(U.viewOf(e, 'landscape').x, 99);
  assert.ok(!findElement(U.clearResponsive(d, a.id, 'landscape'), a.id).el.responsive.landscape);
  const dup = U.duplicateElement(d, 'cta');
  assert.equal(ids(dup.doc, 'hud').indexOf(dup.id), ids(dup.doc, 'hud').indexOf('cta') + 1);
  assert.ok(!findElement(U.removeElement(d, 'cta'), 'cta'));
  assert.equal(ids(U.reorderElement(d, 'cta', Infinity), 'hud').at(-1), 'cta');
  assert.equal(U.renameId(d, 'cta', a.id), d, 'taken id refused');
  const g = U.addElement(d, 'hud', 'group'); d = g.doc;
  const into = U.moveIntoGroup(d, 'cta', g.id);
  assert.equal(findElement(into, 'cta').parent.id, g.id);
  assert.equal(U.moveElementTo(into, g.id, 'cta'), into, 'no move into own subtree');
  assert.equal(findElement(U.moveElementTo(d, 'cta', 'winTitle'), 'cta').screen, 'win');
  assert.equal(U.checkUpload(301 * 1024), 'warn'); assert.equal(U.checkUpload(4e6), 'refuse');
});

test('stage maths', () => {
  const v = { x: 0, y: 0, w: 100, h: 50, rot: 0 };
  assert.deepEqual(moveDrag(v, 20, 6, 2), { x: 10, y: 3 });
  assert.deepEqual(moveDrag(v, 20, 6, 2, true), { x: 10, y: 0 });
  assert.deepEqual(resizeDrag(v, [1, 0], 20, 0, 1), { w: 120, h: 50, x: 10, y: 0 });
  assert.equal(resizeDrag({ ...v, rot: 90 }, [1, 0], 0, 20, 1).w, 120);
  const c = resizeDrag(v, [1, 1], 50, 0, 1, true); assert.equal(c.w / c.h, 2);
  assert.equal(rotateDrag(10, 0, 0, 0).rot, 90);
  assert.equal(rotateDrag(10, -9, 0, 0, true).rot, 45);
  assert.equal(HANDLES.length, 8);
});

test('adapter seam + export paths', () => {
  assert.equal(resolveUiDoc({}, {}), null);
  const game = { ui: { defaultDoc: () => ({ ...defaultUiDoc(), assets: { logo: 'ui/logo.png' }, screens: { hud: [{ id: 'logo', type: 'image', w: 1, h: 1, img: 'logo' }] } }) } };
  const doc = resolveUiDoc(game, { uiDoc: undefined });
  assert.equal(doc.screens.hud[0].id, 'logo');
  assert.deepEqual(docAssetPaths({ ...doc, assets: { ...doc.assets, up: 'data:image/png;base64,AA' } }), ['ui/logo.png']);
});
