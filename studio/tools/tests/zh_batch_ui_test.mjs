// test_all: timeout=240 browser
// Batch export in the studio: Publish > Export "many maps x many networks" (one zip <map>/<network>/<file> + a size matrix) and the Optimize tab section that measures the generic build
// of every ticked map against 5,000,000 bytes.   node tools/tests/zh_batch_ui_test.mjs [dist/dev.html | server url]   (the one-file build knows one map, the server build all 17)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unzipSync } from 'fflate';
import { openStudio } from '../studio_test.mjs';

const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = s;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
try {
  await s.settle(600);
  await ev(() => localStorage.removeItem('zombie_hunter.batchSelection.v1'));
  // ---- Publish > Export
  await ev(() => __studio.run('publish.open'));
  await page.waitForSelector('.pb-studio', { timeout: 10000 });
  await page.locator('.pb-main .tab').nth(3).click(); await s.settle(300);
  await page.waitForSelector('[data-bx=card]');
  const allMaps = await page.locator('[data-bx=maps] [data-bx-map]').count();
  assert.ok(allMaps >= 1, `${allMaps} maps listed`);
  await page.locator('[data-bx=maps-all]').click(); await s.settle(150);
  assert.equal(await page.locator('[data-bx=map-count]').innerText(), String(allMaps), 'All = every map ticked');
  const pickMaps = Math.min(allMaps, 2);
  if (allMaps > pickMaps) {   // server build: keep two maps
    const ids = await page.locator('[data-bx=maps] [data-bx-map]').evaluateAll((els) => els.map((e) => e.getAttribute('data-bx-map')));
    await ev((l) => localStorage.setItem('zombie_hunter.batchSelection.v1', JSON.stringify({ maps: l })), ids.slice(0, pickMaps));
    await page.reload(); await page.waitForFunction(() => window.__studio && window.__studio.ready); await ev(() => __studio.openTemplate('2')); await s.settle(600);
    await ev(() => __studio.run('publish.open')); await page.waitForSelector('.pb-studio'); await page.locator('.pb-main .tab').nth(3).click(); await s.settle(300);
  }
  assert.equal(await page.locator('[data-bx=map-count]').innerText(), String(pickMaps), `${pickMaps} maps ticked`);
  await page.locator('[data-bx=nets-none]').click(); await s.settle(100);
  assert.equal(await page.locator('[data-bx=export]').isDisabled(), true, 'no network ticked: the button is off');
  await page.locator('[data-bx-net=generic]').click(); await page.locator('[data-bx-net=mintegral]').click(); await s.settle(150);
  assert.equal(await page.locator('[data-bx=net-count]').innerText(), '2', 'two networks ticked');
  const label = await page.locator('[data-bx=export]').innerText();
  assert.ok(new RegExp(`${pickMaps} map.*2.*${pickMaps * 2}`).test(label), `the button states the matrix: ${label}`);
  const before = await ev(() => JSON.stringify(__studio.level));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 230000 }), page.locator('[data-bx=export]').click()]);
  await page.waitForSelector('[data-bx=done]', { timeout: 30000 });
  const f = 'scratch/logs/batch_export.zip'; fs.mkdirSync('scratch/logs', { recursive: true }); await dl.saveAs(f);
  const z = unzipSync(new Uint8Array(fs.readFileSync(f))), names = Object.keys(z);
  const folders = new Set(names.filter((x) => x.includes('/')).map((x) => x.split('/')[0]));
  assert.equal(folders.size, pickMaps, `a folder per map: ${[...folders]}`);
  for (const m of folders) for (const net of ['generic', 'mintegral']) assert.ok(names.some((x) => x.startsWith(`${m}/${net}/`) && /\.(html|zip)$/.test(x)), `${m}/${net} has its file`);
  assert.ok(names.includes('sizes.md'), 'matrix sizes.md');
  const md = Buffer.from(z['sizes.md']).toString('utf8');
  assert.ok(/\| map \| generic \| mintegral \|/.test(md), 'matrix header');
  assert.equal(await ev(() => JSON.stringify(__studio.level)), before, 'the open scenario is untouched');
  ok(`batch zip: ${pickMaps} map folders x 2 networks, ${(fs.statSync(f).size / 1e6).toFixed(1)} MB`);
  await page.keyboard.press('Escape');

  // ---- Optimize tab section
  await ev(() => __studio.setUi({ dockOpen: true, dockTab: 'optimize' })); await s.settle(800);
  await page.waitForSelector('[data-bx=measure]', { timeout: 20000 });
  assert.equal(await page.locator('[data-bx=map-count]').first().innerText(), String(pickMaps), 'the Optimize section shares the selection');
  await page.waitForFunction(() => document.querySelector('[data-op=total]') && +document.querySelector('[data-op=total]').dataset.bytes > 0, null, { timeout: 120000 });
  await page.locator('[data-bx=measure]').click();
  await page.waitForFunction((k) => document.querySelectorAll('[data-bx-row][data-bytes]:not([data-bytes=""])').length >= k, pickMaps, { timeout: 200000 });
  const rows = await page.locator('[data-bx-row]').evaluateAll((els) => els.map((e) => +e.getAttribute('data-bytes')));
  assert.ok(rows.length === pickMaps && rows.every((b) => b > 1e6 && b < 9e6), `generic size per map: ${rows}`);
  ok(`Optimize measures each ticked map: ${rows.map((b) => (b / 1e6).toFixed(2) + ' MB').join(', ')}`);
  assert.deepEqual(s.errors, [], 'no console errors: ' + JSON.stringify(s.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); await s.shot('scratch/logs/batch_fail.png').catch(() => {}); process.exitCode = 1;
} finally { await s.close(); }
