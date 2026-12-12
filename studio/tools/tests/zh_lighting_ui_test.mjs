// test_all: timeout=120 browser
// Lighting in the studio: Kịch bản › Bản đồ › Ánh sáng (brightness / ambient / add a light), the light is a Scene entry with its own inspector (colour, strength, reach),
// every edit is one undo step, and the Unity look comes back with "Về mặc định".   node tools/tests/zh_lighting_ui_test.mjs [dist/dev.html]
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = s;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
const steps = () => ev(() => __studio.history.undoStack.length);
const lighting = () => ev(() => __studio.level.lighting);
try {
  await ev(() => __studio.run('scenario.open'));
  await page.getByRole('tab', { name: /^(Bản đồ|Map)$/ }).click();
  await page.waitForSelector('.sc-sec-light');
  assert.deepEqual(await lighting(), { lightmap: 1.5, brightness: 1.5, ambient: 1.5 }, 'the shipped KICHBAN scenario carries the raised lighting grade');
  assert.equal(await page.locator('[data-sc=light-reset]').count(), 1, 'a graded scenario offers "back to default"');
  ok('the Ánh sáng section shows the shipped grade');

  // lightmap (the first slider) and brightness (the second): type a value, one undo step each
  const sliders = page.locator('.sc-sec-light .slider');
  const lm = sliders.nth(0).locator('input'), bright = sliders.nth(1).locator('input');
  const l0 = await steps();
  await lm.fill('2'); await lm.press('Enter'); await s.settle(300);
  assert.equal((await lighting()).lightmap, 2); assert.equal(await steps(), l0 + 1, 'one undo step');
  await ev(() => __studio.undo()); await s.settle(200);
  assert.equal((await lighting()).lightmap, 1.5, 'undo');
  const b0 = await steps();
  await bright.fill('1.6'); await bright.press('Enter'); await s.settle(300);
  assert.equal((await lighting()).brightness, 1.6); assert.equal(await steps(), b0 + 1, 'one undo step');
  await ev(() => __studio.undo()); await s.settle(200);
  assert.equal((await lighting()).brightness, 1.5, 'undo');
  ok('lightmap and brightness: written to level.lighting, one undo step each');

  // back to the Unity look removes the key
  await page.locator('[data-sc=light-reset]').click(); await s.settle(300);
  assert.equal(await lighting(), undefined, 'default = no key at all');
  assert.equal(await page.locator('[data-sc=light-reset]').count(), 0, 'the reset button goes away');
  ok('"Về mặc định" leaves no lighting key');

  // add a light: one undo step, selected, shown in the Scene hierarchy, with an inspector
  const a0 = await steps();
  await page.locator('[data-sc=light-add]').click(); await s.settle(500);
  assert.equal((await lighting()).lights.length, 1); assert.equal(await steps(), a0 + 1, 'adding a light is one undo step');
  assert.deepEqual(await ev(() => __studio.selectedItems().map((i) => i.kind)), ['light'], 'the new light is selected');
  await page.waitForSelector('[data-oi=light]');
  assert.ok(await page.getByText('Đèn 1').count() >= 1, 'the light is listed (Hierarchy / inspector)');
  assert.equal(await page.locator('[data-oi=light-color]').count(), 1, 'the inspector has a colour field');
  ok('a light is added, selected and inspectable');

  // the inspector edits the light
  await page.locator('[data-oi=light-color]').fill('#ff8800'); await s.settle(300);
  assert.equal((await lighting()).lights[0].color, '#ff8800', 'colour written');
  await ev(() => __studio.undo()); await s.settle(200);
  assert.equal((await lighting()).lights[0].color, '#ffffff', 'undo restores the colour');
  ok('light colour: one undo step');

  // duplicate and delete from the inspector (Ctrl+D / Del buttons)
  await page.locator('[data-oi=dup]').click(); await s.settle(400);
  assert.equal((await lighting()).lights.length, 2, 'duplicate');
  await page.locator('[data-oi=del]').click(); await s.settle(400);
  assert.equal((await lighting()).lights.length, 1, 'delete');
  ok('duplicate and delete');

  // the lights follow a preset (save -> clear -> apply)
  await ev(() => __studio.run('scenario.open'));   // selecting a light showed its inspector in Properties
  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  const lib = page.locator('[data-sc-tab=lib]');
  await lib.getByPlaceholder(/^(Tên preset|Preset name)$/).fill('Light check');
  await lib.getByRole('button', { name: /^(Lưu thành preset|Save as preset)$/ }).click();
  await ev(() => __studio.patch('level', 'lighting', undefined));
  await lib.locator('[data-sc=preset]').filter({ hasText: 'Light check' }).getByRole('button', { name: /^(Áp dụng|Apply)$/ }).click(); await s.settle(400);
  assert.equal((await lighting()).lights.length, 1, 'the preset brings the light back');
  ok('presets carry the lighting');

  // another map: the lights of the old map are dropped (they were placed on it)
  await page.getByRole('tab', { name: /^(Bản đồ|Map)$/ }).click();
  const other = page.locator('[data-sc-map][aria-selected=false]').first(); await other.waitFor();
  await other.click(); await s.settle(600);
  assert.equal(((await lighting()) || {}).lights, undefined, 'changing map clears the movable lights');
  ok('map change clears the lights');
  assert.deepEqual(s.errors, [], 'no console errors: ' + JSON.stringify(s.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); await s.shot('scratch/logs/lighting_ui_fail.png').catch(() => {}); process.exitCode = 1;
} finally { await s.close(); }
