// test_all: timeout=120 browser
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const studio = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1280, h: 800, level: '2' });
const { page, ev } = studio;
try {
  await ev(() => __studio.run('scenario.open'));
  const routes = { 'zombieNorsuit:0': [[1, 2, 3], [4, 5, 6]] };
  await ev((routePoints) => __studio.patch('level', 'layout', { routePoints }), routes);
  await page.getByRole('tab', { name: /^(Bản đồ|Map)$/ }).click();
  const otherMap = page.locator('[data-sc-map][aria-selected=false]').first();
  await otherMap.waitFor();
  const nextMap = await otherMap.getAttribute('data-sc-map');

  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  const library = page.locator('[data-sc-tab=lib]');
  await library.getByPlaceholder(/^(Tên preset|Preset name)$/).fill('Route check');
  await library.getByRole('button', { name: /^(Lưu thành preset|Save as preset)$/ }).click();
  const preset = library.locator('[data-sc=preset]').filter({ hasText: 'Route check' });
  const applyPreset = () => preset.getByRole('button', { name: /^(Áp dụng|Apply)$/ }).click();
  const readLayout = () => ev(() => __studio.level.layout?.routePoints);
  const gameplay = await ev(() => {
    __studio.patch('level', 'rounds.0.bots.0.wait', 23);
    __studio.patch('level', 'mechanics.gasProps.enabled', false);
    const { rounds, mechanics } = __studio.level;
    return { rounds, mechanics };
  });
  await applyPreset();
  assert.deepEqual(await ev(() => {
    const { rounds, mechanics } = __studio.level;
    return { rounds, mechanics };
  }), gameplay);
  const source = await ev(() => __studio.level.presetSource.id);

  await page.getByRole('tab', { name: /^(Bản đồ|Map)$/ }).click();
  await page.locator(`[data-sc-map="${nextMap}"]`).click();
  assert.equal(await readLayout(), undefined);
  await ev(() => __studio.undo());
  assert.deepEqual(await readLayout(), routes);
  await ev(() => __studio.redo());

  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  await applyPreset();
  assert.deepEqual(await readLayout(), routes);
  await ev((routePoints) => __studio.patch('level', 'layout', { routePoints }), { 'zombieNorsuit:0': [[7, 8, 9]] });
  await library.locator('[data-sc=preset-source]').getByRole('button', { name: /Lưu|Update|Save/ }).first().click();
  await applyPreset();
  assert.deepEqual(await readLayout(), { 'zombieNorsuit:0': [[7, 8, 9]] });
  assert.equal(await ev(() => __studio.level.presetSource.id), source);

  await ev(() => __studio.run('uiedit.open'));
  const stage = page.locator('[data-ue=stage]');
  await stage.waitFor();
  await stage.evaluate(async (node) => {
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 10;
    canvas.getContext('2d').fillRect(0, 0, 20, 10);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([blob], 'test-drop.png', { type: 'image/png' }));
    const bounds = node.getBoundingClientRect();
    node.dispatchEvent(new DragEvent('drop', {
      bubbles: true, cancelable: true, dataTransfer,
      clientX: bounds.left + bounds.width * 0.3, clientY: bounds.top + bounds.height * 0.7,
    }));
  });
  const imported = () => ev(() => __studio.settings.uiDoc?.screens.hud.find((e) => e.name === 'test-drop.png'));
  const when = page.locator('[data-ue=when] select');
  await when.waitFor();
  assert.equal(await page.locator('[data-ue=inspector]').getAttribute('data-el'), (await imported()).id);
  assert.ok((await imported()).anchor.every((n, i) => Math.abs(n - [0.3, 0.7][i]) < 0.01));
  assert.match(await ev(() => Object.values(__studio.settings.uiDoc.assets).find((v) => v.startsWith('data:'))), /^data:image\/webp/);
  await when.selectOption('tutSwipe');
  assert.equal((await imported()).when, 'tutSwipe');
  await ev(() => __studio.undo());
  assert.equal((await imported()).when, undefined);
  await ev(() => __studio.undo());
  assert.equal(await imported(), undefined);
  await page.locator('[data-ue=device] select').selectOption('pixel-7');
  const safeArea = page.locator('[data-ue=device-safe-overlay]');
  await safeArea.waitFor();
  await page.locator('[data-ue=device-safe]').click();
  assert.equal(await safeArea.count(), 0);
  await page.locator('[data-ue=device-safe]').click();
  await safeArea.waitFor();
  await page.locator('[data-ue=device-cut]').click();
  assert.equal(await page.locator('[data-ue=device-cut-overlay]').count(), 0);
  await page.locator('[data-ue=close]').click();

  await ev(() => __studio.run('scene.mode.3d'));
  const split = page.locator('[data-sc=hier-split]');
  const width = Number(await split.getAttribute('aria-valuenow'));
  await split.press('ArrowRight');
  await page.waitForFunction((next) => Number(document.querySelector('[data-sc=hier-split]').getAttribute('aria-valuenow')) === next, width + 16, { timeout: 4000 });
  await split.dblclick();
  await page.waitForFunction(() => document.querySelector('[data-sc=hier-split]').getAttribute('aria-valuenow') === '248', null, { timeout: 4000 });

  await ev(() => {
    const entry = __studio.adapter.scene.entries(__studio.level).find((e) => e.kind === 'spawn');
    __studio.selectItems([{ kind: entry.kind, id: entry.id }], 'set');
  });
  await page.locator('[data-oi=spawn]').waitFor();
  assert.equal(await page.locator('[data-pr=audio], [data-pr=camera]').count(), 0);

  await page.locator('[data-sc=cam-preview]').click();
  const device = page.locator('[data-pt=tab][data-inst=playtest]');
  await device.locator('[data-pt=device-over]').waitFor();
  const cutout = device.locator('[data-pt=cutout]');
  await cutout.waitFor();
  await device.locator('[data-pt=dev-cut]').click();
  assert.equal(await cutout.count(), 0);
  assert.deepEqual(studio.errors, []);
  console.log('PASS preset round trip, map change, image drop, condition picker, undo, hierarchy resize, object properties and device preview');
} finally {
  await studio.close();
}
