// Publish studio UI test (feature 011): picker, preflight explain, measured size, Ad tab, length presets, real preview in a sandboxed iframe, export one / export all.
//   node tools/publish_ui_test.mjs [outDir=scratch/a5/ui] [--game real|mock]     (default: the MOCK game, built into scratch/a5/dev_<game>.html: the UI does not need the real sim)
// Exit code 1 on any failed check or console error. Screenshots are written to outDir (look at them: they are the evidence for the layout).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { openStudio } from './studio_test.mjs';

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = args.find((a) => !a.startsWith('--') && a !== flag('--game')) || 'scratch/a5/ui';
const game = flag('--game', 'mock');
const file = `scratch/a5/dev_${game}.html`;
fs.mkdirSync(path.dirname(file), { recursive: true });
// only the publish module is built in (the other modules are stubs): this test does not depend on what the other agents are editing right now
execFileSync('node', ['build/build.mjs', '--fast', '--quiet', '--modules', 'publish', '--out', file, ...(game === 'mock' ? ['--game', 'src/game-mock/index.js'] : [])], { stdio: 'inherit' });

let nOk = 0, nAll = 0;
const ok = (c, m) => { nAll++; if (c) nOk++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const s = await openStudio({ file, lang: 'vi', level: '1' });
const { page } = s;
const tab = async (id) => { await page.locator('.pb-main .tab').nth(['network', 'ad', 'preview', 'export'].indexOf(id)).click(); await s.settle(250); };
const waitMeasured = async (netId, ms = 60000) => page.waitForFunction((id) => { const e = window.__studio.service('publish').state.results.get(id); return e && e.status !== 'running' && e.row; }, netId, { timeout: ms });
await s.settle(500);

// ---------------------------------------------------------------- open + picker
ok(await s.ev(() => !!__studio.service('publish') && !!__studio.registry.commands.get('publish.open')), 'publish service + commands registered');
await s.ev(() => { __studio.run('publish.open'); });
await page.waitForSelector('.pb-studio', { timeout: 10000 });
ok(await page.locator('.pb-net').count() === 15, '15 network profiles listed');
ok(await page.locator('.pb-ghead').count() >= 3, 'networks are grouped');
ok(await page.locator('.pb-net .pb-tag').count() >= 15, 'every network shows a confidence badge');
await waitMeasured('generic');
await s.settle(300);
ok(await page.locator('[data-pb=size] .pb-bar .seg').count() === 4, 'limit bar has the 4 parts (shell, config, pack, runtime)');
ok(await page.locator('[data-pb=size] .pb-legend span').count() === 4, 'legend lists the 4 parts');
const sizeText = await page.locator('[data-pb=size] .pb-size .big').innerText();
ok(/\d/.test(sizeText) && /(KB|MB)/.test(sizeText), `measured size shown (${sizeText})`);
ok(await page.locator('[data-pb=tests]').innerText().then((x) => /mock|mô phỏng/i.test(x)), 'honesty note: tested against mocks only');
await s.shot(`${out}_1_network.png`);

// click to explain
const firstFind = page.locator('.pb-find > button').first();
if (await firstFind.count()) {
  const code = await page.locator('.pb-find').first().getAttribute('data-code');
  await firstFind.click(); await s.settle(150);
  const ex = await page.locator('.pb-find .ex').first().innerText();
  ok(ex.length > 40 && !/pub\.code\./.test(ex), `finding ${code} explains itself in plain words (${ex.length} chars)`);
  await s.shot(`${out}_1b_explain.png`);
} else ok(false, 'at least one finding (iOS placeholder) expected');
ok(await page.locator('.pb-find[data-code=AD_IOS_PLACEHOLDER]').count() === 1, 'iOS placeholder is flagged in the preflight');

// pick other networks
for (const id of ['applovin', 'facebook', 'tiktok', 'vungle']) {
  await page.locator(`.pb-net[data-net=${id}]`).click();
  await waitMeasured(id); await s.settle(200);
  const nm = await s.ev(() => __studio.network);
  ok(nm === id, `selected ${id}`);
}
await s.shot(`${out}_1c_tiktok.png`);
await page.locator('.pb-net[data-net=applovin]').click(); await waitMeasured('applovin'); await s.settle(300);

// ---------------------------------------------------------------- ad tab
await tab('ad'); await s.settle(300);
ok(await page.locator('[data-pb=ios-flag]').count() === 1, 'iOS placeholder flagged red in the Ad tab');
const android = await page.locator('[data-pb=url-android] input').inputValue();
ok(android === 'https://play.google.com/store/apps/details?id=com.example.templateproject', 'android store link pre-filled');
ok(await page.locator('[data-pb=auto-cta] input').first().isDisabled(), 'auto-CTA is disabled on a network that forbids automatic redirects (applovin)');
await s.shot(`${out}_2_ad.png`);
await page.locator('[data-pb=url-ios] input').fill('https://apps.apple.com/app/template-project/id1234567890');
await page.locator('[data-pb=url-ios] input').blur(); await s.settle(300);
ok(await s.ev(() => __studio.ad.storeUrls.ios) === 'https://apps.apple.com/app/template-project/id1234567890', 'ios link written to editor.ad (undoable)');
ok(await page.locator('[data-pb=ios-flag]').count() === 0, 'red flag disappears once the real iOS link is set');
await s.ev(() => __studio.undo && __studio.undo()); await s.settle(200);
ok(await s.ev(() => __studio.ad.storeUrls.ios) === '', 'ctrl+z restores the (default placeholder) value');
// tracking card (ad.tracking): off by default; the switch shows endpoint / app id / creative id and the selected network's request policy
ok(await page.locator('[data-pb=tracking] input').count() === 0, 'tracking is off by default (no fields)');
await page.locator('[data-pb=tracking] [role=switch]').first().click(); await s.settle(250);
ok(await page.locator('[data-pb=tracking] input').count() === 3 && await s.ev(() => __studio.ad.tracking.enabled === true && /^https:/.test(__studio.ad.tracking.endpoint)), 'switch on: 3 fields, endpoint pre-filled');
ok(/không ghi rõ/.test(await page.locator('[data-pb=tracking-policy]').innerText()), 'applovin: "discouraged" policy shown');
await page.locator('[data-pb=tracking] input').nth(1).fill('studio_ui'); await page.locator('[data-pb=tracking] input').nth(1).blur(); await s.settle(200);
ok(await s.ev(() => __studio.ad.tracking.appId) === 'studio_ui', 'app id written to editor.ad.tracking');
await page.locator('[data-pb=tracking] [role=switch]').first().click(); await s.settle(250);
ok(await s.ev(() => __studio.ad.tracking.enabled) === false && await page.locator('[data-pb=tracking] input').count() === 0, 'switch off hides the fields again');
// end-card text (vi)
const cta = page.locator('[data-lang=vi] input').first();
await cta.fill('TẢI NGAY'); await cta.blur(); await s.settle(250);
ok(await s.ev(() => (__studio.ad.texts && __studio.ad.texts.vi && __studio.ad.texts.vi.cta) || '') === 'TẢI NGAY', 'end-card text vi stored in ad.texts');
// time cap (feature 022): the field writes editor.ad.endCardAfterSeconds (undoable), 0 = off
ok(await page.locator('[data-pb=timecap] input').count() === 1 && await s.ev(() => __studio.ad.endCardAfterSeconds || 0) === 0, 'time cap field exists and is off (0) by default');
await page.locator('[data-pb=timecap] input').fill('30'); await page.locator('[data-pb=timecap] input').blur(); await s.settle(300);
ok(await s.ev(() => __studio.ad.endCardAfterSeconds) === 30, 'typing 30 writes editor.ad.endCardAfterSeconds');
await s.ev(() => __studio.undo && __studio.undo()); await s.settle(200);
ok((await s.ev(() => __studio.ad.endCardAfterSeconds)) === 0 || (await s.ev(() => __studio.ad.endCardAfterSeconds)) === undefined, 'ctrl+z restores the time cap');
ok(await page.locator('[data-lang=vi] [data-key=timeUp], [data-lang=vi] input').count() >= 6, 'the end-card text list has the time-up row (6 text fields per language)');
// length preset (autoTune service when present, else the estimate)
await s.ev(() => { __studio.patch('settings', 'game', {}, { label: 't' }); });
await page.locator('.pb-len[data-len=short]').click();
await page.waitForFunction(() => { const i = window.__studio.service('publish').state.lenInfo; return i && !i.running; }, null, { timeout: 120000 });
await s.settle(300);
const gShort = await s.ev(() => ({ ...__studio.settings.game }));
ok(Object.keys(gShort).length > 0 && gShort.cashMult > 0, `short preset wrote settings.game (${JSON.stringify(gShort).slice(0, 90)})`);
ok(await s.ev(() => __studio.ad.endCardAfterSeconds) === 20, 'the 20 s button also sets the time cap to 20');
ok(await page.locator('[data-pb=timecap] input').inputValue() === '20', 'the time cap field shows 20');
await s.ev(() => __studio.undo && __studio.undo()); await s.settle(250);
ok(await s.ev(() => Object.keys(__studio.settings.game).length === 0 && !(__studio.ad.endCardAfterSeconds > 0)), 'ONE undo step takes back the balance preset and the time cap together');
await s.ev(() => __studio.redo && __studio.redo()); await s.settle(250);
ok(await s.ev(() => __studio.ad.endCardAfterSeconds === 20 && __studio.settings.game.cashMult > 0), 'redo brings both back');
await page.locator('.pb-len[data-len=long]').click();
await page.waitForFunction(() => { const i = window.__studio.service('publish').state.lenInfo; return i && !i.running && i.id === 'long'; }, null, { timeout: 120000 });
const gLong = await s.ev(() => ({ ...__studio.settings.game }));
ok(gLong.cashMult !== gShort.cashMult || JSON.stringify(gLong) !== JSON.stringify(gShort), 'long preset differs from short');
ok(await s.ev(() => __studio.ad.endCardAfterSeconds) === 60, 'the 60 s button sets the time cap to 60');
// the note under the buttons tells what a measured completion longer than the cap means (a measured row = the real game's table; here the state is set by hand)
await s.ev(() => { const st = __studio.service('publish').state; st.lenInfo = { id: 'standard', measured: true, seconds: 80, tier: 'regular' }; __studio.patch('ad', 'endCardAfterSeconds', 35, { label: 'cap' }); });
await s.settle(300);
ok(await page.locator('[data-pb=cap-note][data-kind=late]').count() === 1 && /80/.test(await page.locator('[data-pb=cap-note]').innerText()) && /35/.test(await page.locator('[data-pb=cap-note]').innerText()), 'measured 80 s > cap 35: the note says the ad ends with the time-up end card');
await s.ev(() => { __studio.patch('ad', 'endCardAfterSeconds', 0, { label: 'cap' }); }); await s.settle(300);
ok(await page.locator('[data-pb=cap-note][data-kind=off]').count() === 1, 'cap 0 with a measured length: the note says there is no time cap');
await s.ev(() => { __studio.patch('ad', 'endCardAfterSeconds', 120, { label: 'cap' }); }); await s.settle(300);
ok(await page.locator('[data-pb=cap-note]').count() === 0, 'cap longer than the measured completion: no note');
// a game that has no use for the balance knobs (adapter.adKnobs = false) gets no such block; the time cap field stays
ok(await page.locator('[data-pb=knobs]').count() === 1, 'a game without adKnobs = false shows the balance block');
await s.ev(() => { __studio.adapter.adKnobs = false; }); await tab('network'); await tab('ad');
ok(await page.locator('[data-pb=knobs]').count() === 0 && await page.locator('.pb-len').count() === 0 && await page.locator('[data-pb=timecap]').count() === 1, 'adapter.adKnobs = false hides the balance block and the length buttons, not the time cap');
await s.ev(() => { delete __studio.adapter.adKnobs; }); await tab('network'); await tab('ad');
await s.shot(`${out}_2b_ad_knobs.png`);

// ---------------------------------------------------------------- preview
await page.locator('.pb-net[data-net=generic]').click();
await tab('preview');
await page.waitForSelector('iframe[data-pb=frame]', { timeout: 60000 });
const sandbox = await page.locator('iframe[data-pb=frame]').getAttribute('sandbox');
ok(/allow-scripts/.test(sandbox) && !/allow-top-navigation|allow-popups/.test(sandbox), `preview iframe is sandboxed (${sandbox})`);
await page.waitForFunction(() => { try { const w = document.querySelector('iframe[data-pb=frame]').contentWindow; return w.__playable && w.__playable.status === 'ready'; } catch (e) { return false; } }, null, { timeout: 60000 }).catch(() => {});
await s.settle(800);
const status = await page.locator('[data-pb=status]').innerText();
ok(/ready/i.test(status), `preview ad reports ready (${status})`);
await s.shot(`${out}_3_preview_portrait.png`);
await page.locator('.pb-pane .seg button').nth(1).click(); await s.settle(600);
ok(await page.locator('.pb-device').getAttribute('data-frame') === 'phone-l', 'landscape frame selected');
await s.shot(`${out}_3b_preview_landscape.png`);
await page.locator('.pb-pane .seg button').nth(0).click(); await s.settle(300);
await s.ev(() => { document.querySelector('iframe[data-pb=frame]').contentWindow.__pbMark = 1; });
await page.locator('button:has-text("Tải lại")').click(); await s.settle(800);
ok(await s.ev(() => !document.querySelector('iframe[data-pb=frame]').contentWindow.__pbMark), 'reload makes a new frame');
const lbl0 = await page.locator('[data-pb=mute]').innerText();
await page.locator('[data-pb=mute]').click(); await s.settle(200);
ok(lbl0 !== await page.locator('[data-pb=mute]').innerText(), 'mute button toggles');
// tracking in the preview: off by default (the file carries it, the frame does not run it), the Ad-tab switch ad.tracking.preview turns it on
const frameTracking = () => s.ev(() => { const w = document.querySelector('iframe[data-pb=frame]').contentWindow; return w.__playable && w.__playable.status === 'ready' ? !!w.__playable.tracking.sessionId : null; });   // the no-op stub has no session
const waitTracking = async () => { for (let i = 0; i < 60; i++) { const v = await frameTracking(); if (v !== null) return v; await s.settle(250); } return null; };
await s.ev(() => { __studio.patch('ad', 'tracking', { enabled: true, endpoint: 'https://track.invalid/v1/batches', appId: 'ui_test' }, { label: 'tracking' }); }); await s.settle(800);
ok(await waitTracking() === false && /tắt/.test(await page.locator('[data-pb=prev-tracking]').innerText()), 'tracking in the build, not run in the preview by default');
await s.ev(() => { __studio.patch('ad', 'tracking.preview', true, { label: 'tracking preview' }); }); await s.settle(800);
ok(await waitTracking() === true && /đang gửi/.test(await page.locator('[data-pb=prev-tracking]').innerText()), 'ad.tracking.preview on: the preview runs it');
const cid = await s.ev(() => document.querySelector('iframe[data-pb=frame]').contentWindow.__PLAYABLE_TRACKING__.creativeId);
ok(/_preview$/.test(cid), `preview events carry a _preview creative id (${cid})`);
await s.ev(() => { __studio.patch('ad', 'tracking', undefined, { label: 'tracking off' }); }); await s.settle(800);
ok(await page.locator('[data-pb=prev-tracking]').count() === 0, 'tracking off: no preview note');
// poster capture from the running preview
await page.locator('button:has-text("Chụp poster")').click(); await s.settle(500);
const poster = await s.ev(() => __studio.ad.poster || '');
console.log(`info poster: ${poster ? poster.length + ' chars' : 'none (the game exposes no canvas/gl on __playable.game yet)'}`);
if (poster) ok(/^data:image\/jpeg;base64,/.test(poster) && poster.length < 200000, `poster captured as jpeg data URL (${(poster.length / 1024).toFixed(0)} KB)`);

// ---------------------------------------------------------------- export tab
await tab('export'); await s.settle(300);
ok(await page.locator('[data-pb=compress-warn]').count() === 0, 'no compress warning by default');
const [dl1] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-pb=export-now]').click()]);
const f1 = path.resolve(`${out}_export_one.bin`); await dl1.saveAs(f1);
const head = fs.readFileSync(f1, 'utf8').slice(0, 40);
ok(/\.html$/.test(dl1.suggestedFilename()) && /<!doctype html/i.test(head), `export one -> ${dl1.suggestedFilename()} (${(fs.statSync(f1).size / 1000).toFixed(0)} KB)`);
const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 300000 }), page.locator('[data-pb=export-all-btn]').click()]);
const f2 = path.resolve(`${out}_all.zip`); await dl2.saveAs(f2);
const z = unzipSync(new Uint8Array(fs.readFileSync(f2)));
const names = Object.keys(z);
const folders = new Set(names.filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
ok(folders.size === 15, `export-all zip has 15 network folders (${folders.size})`);
ok(['sizes.csv', 'sizes.md', 'README.txt'].every((n) => names.includes(n)), 'zip carries sizes.csv, sizes.md, README.txt');
const csvLines = Buffer.from(z['sizes.csv']).toString('utf8').trim().split('\n');
ok(csvLines.length === 16, `sizes.csv: header + 15 rows (${csvLines.length})`);
await s.settle(400);
ok(await page.locator('[data-pb=table] tr[data-net]').count() === 15, 'size table shows 15 rows');
await s.shot(`${out}_4_export.png`);
await page.locator('.seg button:has-text("base85")').click(); await s.settle(200);
await page.locator('.pb-studio .toggle').first().click(); await s.settle(200);
ok(await page.locator('[data-pb=compress-warn]').count() === 1, 'compress-runtime warns that some networks may reject it');
await page.locator('.pb-studio .toggle').first().click(); await s.settle(100);
await page.locator('.seg button:has-text("base64")').click(); await s.settle(100);

// ---------------------------------------------------------------- dock summary + close
await page.locator('[data-pb=close]').click(); await s.settle(300);
ok(await page.locator('.pb-studio').count() === 0, 'studio closes');
await s.ev(() => __studio.setUi({ dockOpen: true, dockTab: 'publish' })); await s.settle(1500);
ok(await page.locator('[data-pb=dock]').count() === 1, 'dock summary renders');
await s.shot(`${out}_5_dock.png`);

// English UI
await page.click('.topbar >> text=EN').catch(() => {}); await s.settle(300);
await s.ev(() => { __studio.run('publish.open'); }); await page.waitForSelector('.pb-studio'); await s.settle(1200);
ok(/Publish playable ad/.test(await page.locator('.pb-head h2').innerText()), 'english strings load');
await s.shot(`${out}_6_en.png`);
await page.locator('[data-pb=close]').click();

ok(s.errors.length === 0, `zero console errors (${s.errors.length})`);
for (const e of s.errors.slice(0, 8)) console.log('  ', e.slice(0, 300));
console.log(`\npublish_ui_test ${nOk}/${nAll}`);
await s.close();
process.exit(process.exitCode || 0);
