// test_all: timeout=120 browser
// UI editor pages: the page list names the end cards and the Loading page, each page explains itself, the loading page is shown alone on the stage (no HUD under it,
// the HUD stays under the start / end card pages), and an image from the asset pack on the loading page is flagged.   node tools/tests/uiedit_pages_test.mjs [dist/dev.html]
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = s;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
const shown = () => page.evaluate(() => [...document.querySelectorAll('.ue-studio .su-screen')].filter((x) => x.style.display !== 'none').map((x) => x.dataset.screen));
try {
  await page.keyboard.press('Control+Shift+U');
  await page.waitForSelector('.ue-side select');
  const opts = await page.locator('.ue-side select option').evaluateAll((o) => o.map((x) => [x.value, x.textContent]));
  assert.deepEqual(opts.map((o) => o[0]), ['hud', 'start', 'win', 'lose', 'loading'], 'the five pages');
  assert.ok(/màn kết/i.test(opts[2][1]) && /màn kết/i.test(opts[3][1]) && /Màn tải/i.test(opts[4][1]), `labels: ${opts.map((o) => o[1]).join(' | ')}`);
  ok('pages: HUD, start, win (end card), lose (end card), loading');

  for (const [page_, re] of [['win', /Màn kết khi thắng/], ['lose', /Màn kết khi thua/], ['loading', /gói tài nguyên còn đang giải nén/]]) {
    await page.locator('.ue-side select').first().selectOption(page_); await s.settle(500);
    assert.match(await page.locator('[data-ue=page-note]').innerText(), re, page_ + ' note');
  }
  ok('each page explains itself');

  // the loading page alone; the end card pages keep the HUD under them
  await page.locator('.ue-side select').first().selectOption('loading'); await s.settle(700);
  assert.deepEqual(await shown(), ['loading'], 'loading is shown alone');
  assert.ok(await page.locator('.ue-studio .su-el[data-id=loadName]').count() === 1 && await page.locator('.ue-studio .su-el[data-id=loadText]').count() === 1, 'the default loading elements are on the stage');
  await page.locator('.ue-side select').first().selectOption('win'); await s.settle(700);
  assert.deepEqual((await shown()).sort(), ['hud', 'win'], 'win keeps the HUD under the end card');
  ok('stage: loading alone, end cards over the HUD');

  // a pack image on the loading page is flagged, an imported one is not
  await page.locator('.ue-side select').first().selectOption('loading'); await s.settle(400);
  assert.equal(await page.locator('[data-ue=loading-bank]').count(), 0, 'no warning for the default page');
  const doc = await ev(() => { const A = __studio.adapter.ui; return JSON.parse(JSON.stringify(__studio.settings.uiDoc || A.defaultDoc())); });
  doc.screens.loading.push({ id: 'logoPack', type: 'image', name: 'logo', anchor: 'mc', x: 0, y: -300, w: 200, h: 200, rot: 0, scale: 1, opacity: 1, visible: true, fill: 'fire' });
  await ev((d) => __studio.patch('settings', 'uiDoc', d, { label: 'test: pack image on loading' }), doc);
  await s.settle(600);
  assert.equal(await page.locator('[data-ue=loading-bank]').count(), 1, 'a pack image on the loading page is flagged');
  assert.match(await page.locator('[data-ue=loading-bank]').innerText(), /1 ảnh/, 'the warning counts it');
  await ev(() => __studio.undo()); await s.settle(500);
  assert.equal(await page.locator('[data-ue=loading-bank]').count(), 0, 'undo removes the warning');
  ok('pack image on the loading page is flagged');

  // an element added on the loading page is one undo step
  const before = await ev(() => __studio.history.undoStack.length);
  await page.locator('[data-ue=add-text]').click(); await s.settle(400);
  assert.equal(await ev(() => __studio.history.undoStack.length), before + 1, 'adding an element is one undo step');
  assert.ok(await ev(() => __studio.settings.uiDoc.screens.loading.length >= 3), 'it was added to the loading screen');
  ok('editing the loading page works like any page');
  assert.deepEqual(s.errors, [], 'no console errors: ' + JSON.stringify(s.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); await s.shot('scratch/logs/uiedit_pages_fail.png').catch(() => {}); process.exitCode = 1;
} finally { await s.close(); }
