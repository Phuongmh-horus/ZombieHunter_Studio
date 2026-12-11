// test_all: timeout=120 browser
// Kịch bản › Người chơi now holds the weapon AND the zombie numbers; Nhịp độ holds only the rounds (this file moved them out of Pacing). An edit is one undo step in
// level.weapons / level.zombieStats and survives "save as preset" -> apply.   node tools/tests/zh_player_stats_test.mjs [dist/dev.html]
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const studio = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = studio;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
try {
  await ev(() => __studio.run('scenario.open'));
  const tab = (re) => page.getByRole('tab', { name: re }).click();
  const q = (sel) => page.locator(sel).count();
  const steps = () => ev(() => __studio.history.undoStack.length);

  await tab(/^(Nhịp độ|Pacing)$/);
  await page.waitForSelector('[data-sc-tab=pace]');
  assert.equal(await q('[data-sc-weapon]') + await q('[data-sc-zombie]') + await q('[data-sc=weaponStats]'), 0, 'no weapon / zombie numbers in Pacing');
  assert.ok(await q('[data-sc=group]') > 0, 'Pacing keeps the rounds');
  ok('Pacing has the rounds only');

  await tab(/^(Người chơi|Player)$/);
  await page.waitForSelector('[data-sc-tab=player]');
  assert.ok(await q('[data-sc-weapon]') >= 4 && await q('[data-sc-zombie]') >= 4, 'chips for weapons and zombies');
  ok(`Player shows ${await q('[data-sc-weapon]')} weapon chips and ${await q('[data-sc-zombie]')} zombie chips`);

  // a zombie number: one undo step in level.zombieStats; the "worth" line follows
  const kind = await page.locator('[data-sc-zombie]').first().getAttribute('data-sc-zombie');
  const base = await ev(() => JSON.stringify(__studio.level.zombieStats ?? null));   // the saved sample (data/sample-overrides) may already carry its own zombie numbers
  const before = await steps(), sum0 = await page.locator('[data-sc=zombieStats]').innerText();
  const hp = page.locator('.sc-sec-zombies .sc-grid2 input').first();
  await hp.fill('777'); await hp.press('Enter'); await studio.settle(300);
  assert.equal(await steps(), before + 1, 'one undo step');
  assert.equal(await ev((k) => __studio.level.zombieStats && __studio.level.zombieStats[k] && __studio.level.zombieStats[k].health, kind), 777);
  assert.notEqual(await page.locator('[data-sc=zombieStats]').innerText(), sum0, 'the summary line follows the number');
  assert.ok(await ev((k) => __studio.compiled.zombies[k] === undefined || __studio.compiled.zombies[k].health === 777, kind), 'the compiled level uses it');
  ok('zombie health: one undo step, written to level.zombieStats, compiled');

  // the reset button and the back-to-original value remove the key (nothing left behind)
  await page.locator('.sc-sec-zombies').getByRole('button', { name: /Về số mặc định|Back to default/ }).click(); await studio.settle(200);
  assert.equal(await ev(() => JSON.stringify(__studio.level.zombieStats ?? null)), base, 'reset brings back the sample\'s own numbers (no key left behind)');
  ok('reset removes the edit');
  await ev(() => __studio.undo()); await studio.settle(200);
  assert.equal(await ev((k) => __studio.level.zombieStats[k].health, kind), 777, 'undo brings the edit back');

  // a weapon number still works from here
  const w0 = await steps();
  await page.locator('[data-sc-weapon]').first().click();
  const dmg = page.locator('.sc-sec-weapons .sc-grid2 input').first();
  await dmg.fill('55'); await dmg.press('Enter'); await studio.settle(300);
  assert.equal(await steps(), w0 + 1);
  assert.ok(await ev(() => Object.values(__studio.level.weapons || {}).some((w) => w.damage === 55)), 'weapon damage written to level.weapons');
  ok('weapon damage edit from the Player tab');

  // a user preset is scene only (map, lighting, camera, layout, weaponView; presets.js SCENE_KEYS): applying it leaves the zombie / weapon numbers as they are
  await tab(/^(Thư viện|Library)$/);
  const lib = page.locator('[data-sc-tab=lib]');
  await lib.getByPlaceholder(/^(Tên preset|Preset name)$/).fill('Stats check');
  await lib.getByRole('button', { name: /^(Lưu thành preset|Save as preset)$/ }).click();
  await studio.settle(200);
  await lib.locator('[data-sc=preset]').filter({ hasText: 'Stats check' }).getByRole('button', { name: /^(Áp dụng|Apply)$/ }).click(); await studio.settle(300);
  assert.equal(await ev((k) => __studio.level.zombieStats && __studio.level.zombieStats[k].health, kind), 777, 'zombie numbers are not touched by a scene preset');
  assert.ok(await ev(() => Object.values(__studio.level.weapons || {}).some((w) => w.damage === 55)), 'weapon numbers are not touched by a scene preset');
  ok('a scene preset keeps zombieStats and weapons');
  assert.equal(studio.errors.length, 0, 'no console errors: ' + JSON.stringify(studio.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e));
  await studio.shot('scratch/logs/player_stats_fail.png').catch(() => {});
  process.exitCode = 1;
} finally { await studio.close(); }
