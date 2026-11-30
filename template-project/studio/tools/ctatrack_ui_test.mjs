// test_all: timeout=240 browser
// CTA & Tracking panel (panel `ctatrack`, module publish, mock game): docked right for the roles UA and Dev, hidden for VE; its two cards and the Ad tab of the
// Publish studio edit the same editor.ad fields (open both at once); one undo step per edit; the network policy gates the auto-CTA fields; no console errors.
//   node tools/ctatrack_ui_test.mjs [outPrefix=scratch/logs/ctatrack_ui]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/logs/ctatrack_ui';
const FILE = 'scratch/dev_mock_ctatrack.html';
fs.mkdirSync(path.dirname(FILE), { recursive: true });
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--modules', 'publish', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };

const s = await openStudio({ file: FILE, lang: 'vi', level: '1' });
const { page } = s;
const count = (sel) => page.locator(sel).count();
const ad = (fn) => s.ev(fn);
const sw = (sel) => page.locator(`${sel} [role=switch]`).first();
try {
  await s.settle(600);
  ok(await ad(() => __studio.registry.panels.get('ctatrack') && JSON.stringify(__studio.registry.panels.get('ctatrack').roles) === '["ua","dev"]' && __studio.registry.panels.get('ctatrack').slot === 'inspector'), 'the panel is registered for ua + dev, slot inspector');
  ok(await count('[data-pb=ctatrack]') === 1 && await ad(() => __layout.get().zones.right.tabs.includes('ctatrack')), 'Dev: the panel is in the right zone');
  ok(await count('[data-pb=ct-tracking] input') === 0 && await count('[data-pb=ct-auto-cta] input') === 2 && await count('[data-pb=ctatrack] [data-pb=store]') === 0, 'the panel has the two cards only (tracking off: no fields; auto-CTA: seconds + taps)');
  await s.shot(`${prefix}_1_panel.png`);

  // ---- tracking card in the panel: one undo step for "on" (switch + endpoint)
  await sw('[data-pb=ct-tracking]').click(); await s.settle(250);
  ok(await ad(() => __studio.ad.tracking.enabled === true && /^https:/.test(__studio.ad.tracking.endpoint)) && await count('[data-pb=ct-tracking] input') === 3, 'switch on: enabled, endpoint pre-filled, 3 fields');
  await ad(() => __studio.undo()); await s.settle(250);
  ok(await ad(() => !(__studio.ad.tracking && (__studio.ad.tracking.enabled || __studio.ad.tracking.endpoint))) && await count('[data-pb=ct-tracking] input') === 0, 'ONE undo takes back both the switch and the endpoint');
  await ad(() => __studio.redo()); await s.settle(250);
  ok(await ad(() => __studio.ad.tracking.enabled === true), 'redo brings it back');
  const appId = page.locator('[data-pb=ct-tracking] input').nth(1);
  await appId.fill('panel_app'); await appId.blur(); await s.settle(250);
  ok(await ad(() => __studio.ad.tracking.appId) === 'panel_app', 'app id typed in the panel is written to editor.ad.tracking');
  await ad(() => __studio.undo()); await s.settle(250);
  ok(await ad(() => !__studio.ad.tracking.appId && __studio.ad.tracking.enabled === true), 'ONE undo takes back the app id only');
  await ad(() => __studio.redo()); await s.settle(250);

  // ---- both surfaces at once: the studio's Ad tab shows and edits the same settings
  await ad(() => { __studio.run('publish.open'); });
  await page.waitForSelector('.pb-studio', { timeout: 10000 });
  await page.locator('.pb-main .tab').nth(1).click(); await s.settle(300);
  ok(await count('[data-pb=tracking] input') === 3 && await page.locator('[data-pb=tracking] input').nth(1).inputValue() === 'panel_app', 'Ad tab: the tracking card shows what the panel wrote');
  const studioApp = page.locator('[data-pb=tracking] input').nth(1);
  await studioApp.fill('studio_app'); await studioApp.blur(); await s.settle(300);
  ok(await ad(() => __studio.ad.tracking.appId) === 'studio_app' && await page.locator('[data-pb=ct-tracking] input').nth(1).inputValue() === 'studio_app', 'an edit in the Ad tab shows up in the panel');
  await ad(() => __studio.undo()); await s.settle(250);
  ok(await ad(() => __studio.ad.tracking.appId) === 'panel_app', 'ONE undo takes back the Ad-tab edit');
  await s.shot(`${prefix}_2_both.png`);

  // ---- CTA card: the network gates the fields (generic only), the Ad tab and the panel agree
  await ad(() => __studio.service('publish').selectNetwork('applovin')); await s.settle(300);
  ok(await page.locator('[data-pb=ct-auto-cta] input').first().isDisabled() && await page.locator('[data-pb=auto-cta] input').first().isDisabled(), 'applovin: auto-CTA is disabled in the panel and in the Ad tab');
  await ad(() => __studio.service('publish').selectNetwork('generic')); await s.settle(300);
  ok(!(await page.locator('[data-pb=ct-auto-cta] input').first().isDisabled()) && !(await page.locator('[data-pb=auto-cta] input').first().isDisabled()), 'generic: auto-CTA is enabled in both');
  const secs = page.locator('[data-pb=ct-auto-cta] input').first();
  await secs.fill('7'); await secs.blur(); await s.settle(300);
  ok(await ad(() => __studio.ad.autoCtaAfterSeconds) === 7 && await page.locator('[data-pb=auto-cta] input').first().inputValue() === '7', 'seconds typed in the panel: written to editor.ad and shown in the Ad tab');
  await sw('[data-pb=ct-auto-cta]').dispatchEvent('click'); await s.settle(250);   // the studio modal covers the panel: no pointer hit
  ok(await ad(() => __studio.ad.ctaOnFirstEnd) === true, 'first-end-card switch in the panel writes ctaOnFirstEnd');
  await ad(() => __studio.undo()); await s.settle(250);
  ok(await ad(() => !__studio.ad.ctaOnFirstEnd && __studio.ad.autoCtaAfterSeconds === 7), 'ONE undo takes back the switch only');
  await ad(() => __studio.undo()); await s.settle(250);
  ok(await ad(() => !(__studio.ad.autoCtaAfterSeconds > 0)), 'ONE more undo takes back the seconds');
  await page.keyboard.press('Escape'); await page.waitForSelector('.pb-studio', { state: 'detached', timeout: 5000 });

  // ---- roles
  await page.click('[data-role-opt="ve"]'); await s.settle(400);
  ok(await count('[data-pb=ctatrack]') === 0, 'VE: the panel is hidden');
  await page.click('[data-role-opt="ua"]'); await s.settle(400);
  ok(await count('[data-pb=ctatrack]') === 1, 'UA: the panel is shown');
  await page.click('[data-role-opt="dev"]'); await s.settle(400);
  ok(await count('[data-pb=ctatrack]') === 1, 'Dev: the panel is shown again');

  // ---- English
  await ad(() => __studio.setLang && __studio.setLang('en')); await s.settle(300);
  ok(/CTA & Tracking/.test(await page.locator('.dz [data-tab=ctatrack]').first().innerText().catch(() => '')) || await count('[data-pb=ctatrack]') === 1, 'English: still renders');
  ok(s.errors.length === 0, 'no console errors' + (s.errors.length ? ': ' + s.errors.slice(0, 3).join(' | ') : ''));
} finally { await s.close(); }
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} ctatrack ui checks`);
process.exit(n === all ? 0 : 1);
