// <Slot> host component (src/app/shell/Slot.jsx) rendered by preact in a real page: items render with the host's ctx, fallback when empty, order,
// `when` filter, `expert` items only in the "Chuyên gia" mode, one throwing item does not take the host or its siblings down, the host re-renders when a module is removed (removeOwner).
//   node tools/slot_ui_test.mjs
import path from 'node:path';
import { build } from 'esbuild';
import { launch } from './browser.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const p = (rel) => path.join(ROOT, rel).replace(/\\/g, '/');
const entry = `
import { render, h } from 'preact';
import { Slot, useSlotFilled } from '${p('src/app/shell/Slot.jsx')}';
import { registry, registerSlot } from '${p('src/app/core/registry.js')}';
import { setUiMode } from '${p('src/app/core/uimode.js')}';
import { setRole } from '${p('src/app/core/role.js')}';
const Filled = () => (useSlotFilled('t.host') ? h('b', { id: 'filled' }, 'filled') : h('b', { id: 'notfilled' }, 'empty'));
const Host = () => h('div', { id: 'host' }, h(Slot, { name: 't.host', ctx: { n: 5 }, fallback: h('i', { id: 'fb' }, 'fallback') }), h(Filled));
render(h(Host), document.body);
window.T = { registry, registerSlot, h, setUiMode, setRole };
`;
const out = await build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'jsx' }, bundle: true, format: 'iife', platform: 'browser', target: 'es2020', write: false, logLevel: 'warning',
  jsx: 'automatic', jsxImportSource: 'preact', loader: { '.js': 'jsx', '.woff2': 'dataurl', '.svg': 'dataurl' },
});
const js = out.outputFiles[0].text;

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const browser = await launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/plug-in crashed/.test(m.text())) errors.push(m.text()); });   // the boundary logs 'plug-in crashed' on purpose
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
try {
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ content: js });
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const text = () => page.evaluate(() => [...document.querySelectorAll('#host [data-t]')].map((e) => e.dataset.t).join(','));
  await settle();

  ok(await page.locator('#fb').count() === 1 && await page.locator('#notfilled').count() === 1, 'empty slot renders the fallback and useSlotFilled is false');

  await page.evaluate(() => {
    const { registry, registerSlot, h } = window.T;
    const Item = (name) => (props) => h('span', { 'data-t': name + props.n + ':' + props.slotId });
    registry.withOwner('modA', () => {
      registerSlot({ id: 'b', slot: 't.host', order: 20, component: Item('b') });
      registerSlot({ id: 'a', slot: 't.host', order: 10, component: Item('a') });
    });
    registry.withOwner('modB', () => {
      registerSlot({ id: 'hidden', slot: 't.host', order: 5, when: (c) => c.n > 99, component: Item('hidden') });
      registerSlot({ id: 'boom', slot: 't.host', order: 15, component: () => { throw new Error('item crashed'); } });
    });
  });
  await settle();
  ok(await text() === 'a5:a,b5:b', 'items render in order with the host ctx and their slotId; `when` hides one (got ' + await text() + ')');
  ok(await page.locator('#fb').count() === 0 && await page.locator('#filled').count() === 1, 'fallback gone, useSlotFilled true');
  ok(await page.locator('#host .empty, #host .safe-err').count() >= 1, 'the throwing item shows the boundary notice');
  ok(await page.locator('#host').count() === 1 && await page.locator('[data-t]').count() === 2, 'the host and the other items survive the throwing item');

  // the UI mode: an `expert` item is hidden in Cơ bản (the default) and shown, in its order, in Chuyên gia
  await page.evaluate(() => { const { registry, registerSlot, h } = window.T; registry.withOwner('modC', () => registerSlot({ id: 'ex', slot: 't.host', order: 12, expert: true, component: (p) => h('span', { 'data-t': 'ex' + p.n }) })); });
  await settle();
  ok(await text() === 'a5:a,b5:b', 'basic: an expert item is not rendered (got ' + await text() + ')');
  await page.evaluate(() => window.T.setUiMode('expert')); await settle();
  ok(await text() === 'a5:a,ex5,b5:b', 'expert: the item appears in its order, the host re-renders (got ' + await text() + ')');
  await page.evaluate(() => window.T.setUiMode('basic')); await settle();
  ok(await text() === 'a5:a,b5:b', 'back to basic: it is hidden again (got ' + await text() + ')');
  // roles: an item with `roles` follows the role, not the mode, and ignores `expert`
  await page.evaluate(() => { const { registry, registerSlot, h } = window.T; registry.withOwner('modC', () => {
    registerSlot({ id: 'rv', slot: 't.host', order: 13, roles: ['ve'], component: (p) => h('span', { 'data-t': 'rv' + p.n }) });
    registerSlot({ id: 'rud', slot: 't.host', order: 14, roles: ['ua', 'dev'], expert: true, component: (p) => h('span', { 'data-t': 'rud' + p.n }) });
  }); });
  await settle();
  const has = (k) => page.locator('[data-t=' + k + '5]').count();
  ok(await has('rud') === 1 && await has('rv') === 0 && await has('ex') === 0, 'UA (the default role): the ua+dev item shows although it is marked expert, the VE item and the expert-only item do not');
  await page.evaluate(() => window.T.setRole('ve')); await settle();
  ok(await has('rv') === 1 && await has('rud') === 0 && await has('ex') === 1, 'VE: the VE item shows, the ua+dev item does not, the expert-only item does (VE runs expert)');
  await page.evaluate(() => window.T.setRole('dev')); await settle();
  ok(await has('rud') === 1 && await has('rv') === 0 && await has('ex') === 1, 'Dev: the ua+dev item and the expert-only item show, the VE item does not');
  await page.evaluate(() => window.T.setRole('ua')); await settle();
  ok(await has('rud') === 1 && await has('rv') === 0 && await has('ex') === 0, 'back to UA: the expert-only item is hidden again');
  await page.evaluate(() => window.T.registry.removeOwner('modC'));
  await page.evaluate(() => window.T.registry.removeOwner('modA'));
  await settle();
  ok(await text() === '', 'removeOwner(modA) re-renders the host without modA items (got ' + await text() + ')');
  await page.evaluate(() => window.T.registry.removeOwner('modB'));
  await settle();
  ok(await page.locator('#fb').count() === 1 && await page.locator('#notfilled').count() === 1, 'with every owner removed the fallback is back');
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors[0] : ''));
} finally { await browser.close(); }
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
process.exit(n === all ? 0 : 1);
