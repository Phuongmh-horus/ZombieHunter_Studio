// test_all: timeout=300 browser
// Optimize module on the real game build (docs/OPTIMIZE.md): the tab is in the bottom dock, the budget header measures the open scenario with the real exporter, the table lists
// the files of THIS build only (and sorts / filters / searches), presets change the measured size and one undo restores it, a per-file change is one undo step, leaving music or sound
// out drops files the setting really drops, an over-budget build is shown and never trimmed behind the user's back, roles (UA: budget + presets + why; Dev: everything), vi + en
// without raw keys, no console errors.     node tools/optimize_ui_test.mjs [dist/dev.html]
import { openStudio } from './studio_test.mjs';

const FILE = process.argv[2] || 'dist/dev.html';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };

const s = await openStudio({ file: FILE, w: 1700, h: 1000, lang: 'vi', role: 'dev' });
const { page } = s;
const OP = () => s.ev(() => __studio.service('optimize').probe());
const waitDone = async (label, ms = 90000) => {
  await page.waitForFunction(() => { const p = window.__studio.service('optimize').probe(); return p.status === 'done' && !p.stale && !p.busy; }, null, { timeout: ms }).catch(() => {});
  const p = await OP(); if (p.status !== 'done' || p.stale) console.log(`  (waiting for ${label}: status=${p.status} stale=${p.stale})`);
  return p;
};
const waitEst = async (ms = 120000) => {
  await page.waitForFunction(() => { const e = window.__studio.service('optimize').probe().est; return ['quality', 'balanced', 'smallest'].every((k) => e[k] && (e[k].state === 'done' || e[k].state === 'na')); }, null, { timeout: ms }).catch(() => {});
  return (await OP()).est;
};
const undoSteps = () => s.ev(() => __studio.history.undoStack.length);
// the core leaves emptied objects / undefined keys behind after an undo ({ quality: {} }): compare settings by meaning
const cleanSettings = () => s.ev(() => { const c = (v) => { if (Array.isArray(v)) return v.map(c); if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) { const y = c(x); if (y !== undefined && !(y && typeof y === 'object' && !Array.isArray(y) && !Object.keys(y).length)) o[k] = y; } return o; } return v; }; return JSON.stringify(c(__studio.settings)); });
const near = (a, b, tol = 40) => Math.abs(a - b) <= tol;      // an undone patch can leave `"quality":{}` (12 bytes) in the config
const num = (sel, attr) => page.locator(sel).first().getAttribute(attr).then((v) => (v === null || v === '' ? NaN : +v));

try {
  await s.settle(1500);
  // ---- registration + the tab in the bottom dock
  const reg = await s.ev(() => { const p = __studio.registry.panels.get('optimize'); return p && { slot: p.slot, roles: p.roles, group: p.group, order: p.order, hasCmd: !!__studio.registry.commands.get('module.optimize.open') }; });
  ok(reg && reg.slot === 'dock' && JSON.stringify(reg.roles) === '["ua","dev"]' && reg.hasCmd, `registered: a dock panel for ua + dev with an open command ${JSON.stringify(reg)}`);
  const lay = await s.ev(() => __layout.get().zones.bottom.tabs.slice());
  ok(lay.includes('optimize') && lay.includes('publish') && lay.includes('assets'), `the Optimize tab is in the bottom dock next to Publish and Assets (${lay.join(', ')})`);
  await s.ev(() => __studio.setUi({ dockOpen: true, dockTab: 'optimize' })); await s.settle(400);
  ok(await page.locator('.dz [data-tab=optimize]').count() === 1, 'the tab button is shown');
  const tabText = await page.locator('.dz [data-tab=optimize]').first().innerText();
  ok(/Tối ưu/.test(tabText) && !/panel\./.test(tabText), `vi tab label: "${tabText.trim()}"`);
  await page.waitForSelector('[data-op=panel]');

  // ---- budget header: measured with the real exporter
  let p = await waitDone('the first measurement');
  ok(p.status === 'done' && p.total > 1e6 && p.total < 2e7, `measured: ${p.total} bytes, ${p.rows.length} files`);
  ok(await page.locator('[data-op=state]').count() === 1 && ['ok', 'near', 'over'].includes(await page.locator('[data-op=budget]').getAttribute('data-state')), 'the header shows OK / near / over');
  const total = await num('[data-op=total]', 'data-bytes');
  ok(total === p.total, 'the header number is the measured one');
  const cats = await page.locator('[data-op^=cat-]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-op'), +e.getAttribute('data-bytes')]));
  const names = cats.map((c) => c[0].replace('cat-', ''));
  ok(names.includes('code') && names.includes('models') && names.includes('textures') && names.includes('audio') && names.includes('map'), `categories listed: ${names.join(', ')}`);
  ok(cats.reduce((n, c) => n + c[1], 0) === total, `the categories add up to the build (${cats.reduce((n, c) => n + c[1], 0)} = ${total})`);
  await page.locator('[data-op=nets-toggle]').click(); await s.settle(150);
  ok(await page.locator('[data-op=nets] [data-net]').count() >= 10 && await page.locator('[data-op=nets] [data-net=facebook_html]').count() === 1, 'the per-network limits are listed');
  await page.locator('[data-op=nets-toggle]').click();

  // ---- the open scenario's files only
  await page.locator('[data-op=tab-assets]').click(); await page.waitForSelector('[data-op=row]');
  const shown = await page.locator('[data-op=row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-path')));
  const man = await s.ev(async () => { const e = __studio; const m = await e.adapter.assetManifest(e.compiled, e.settings || {}, { bank: e.assets.bank }); return { files: m.files, bank: e.assets.bank.paths().length }; });
  ok(shown.length === p.rows.length && new Set(shown).size === shown.length, `the table lists every file of the build once (${shown.length})`);
  ok(man.files.every((f) => shown.includes(f)), `every file the scenario's manifest names is in the table (${man.files.length})`);
  ok(shown.filter((f) => !man.files.includes(f)).every((f) => f === 'level.json' || /^unity\/ui\//.test(f)), 'the rest is level.json and the HUD document images');
  ok(man.bank > shown.length + 20 && !shown.some((f) => /\/original\//.test(f)), `the studio holds ${man.bank} files, only ${shown.length} are in this build; none of the lossless tier`);
  ok(await page.locator('[data-op=count]').innerText().then((x) => x.includes(String(shown.length))), 'the count line');

  // ---- filter by kind, search, sort
  await page.locator('[data-op=kind-audio]').click(); await s.settle(150);
  const aud = await page.locator('[data-op=row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')));
  ok(aud.length > 5 && aud.every((k) => k === 'audio') && aud.length === p.rows.filter((r) => r.kind === 'audio').length, `kind filter: ${aud.length} audio rows`);
  await page.locator('[data-op=kind-all]').click();
  await page.locator('[data-op=search]').fill('Background'); await s.settle(200);
  const found = await page.locator('[data-op=row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-path')));
  ok(found.length >= 1 && found.every((f) => /background/i.test(f)), `search "Background": ${found.length} row(s)`);
  await page.locator('[data-op=search]').fill(''); await page.locator('[data-op=search]').blur(); await s.settle(200);
  const bytesCol = () => page.locator('[data-op=row]').evaluateAll((els) => els.map((e) => +e.getAttribute('data-bytes')));
  let col = await bytesCol();
  ok(col.every((v, i) => i === 0 || col[i - 1] >= v), 'default sort: bytes, biggest first');
  await page.locator('[data-op=sort-bytes]').click(); await s.settle(150); col = await bytesCol();
  ok(col.every((v, i) => i === 0 || col[i - 1] <= v), 'click the column again: smallest first');
  await page.locator('[data-op=sort-name]').click(); await s.settle(150);
  const nm = await page.locator('[data-op=row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-path').split('/').pop().toLowerCase()));
  ok(nm.slice(0, 20).every((v, i) => i === 0 || nm[i - 1].localeCompare(v) <= 0), 'sort by name');
  await page.locator('[data-op=sort-bytes]').click(); await page.locator('[data-op=sort-bytes]').click(); await s.settle(150);

  // ---- a row: why it is here, who needs it, and a file the scenario needs cannot be left out
  await page.locator('[data-op=row]').first().click(); await page.waitForSelector('[data-op=detail]');
  ok(await page.locator('[data-op=deps]').count() === 1 && await page.locator('[data-op=detail] [data-op=exclude]').count() === 1, 'a row opens its detail: size, who needs it, exclusion');
  ok(await page.locator('[data-op=exclude]').getAttribute('data-can') === '0', 'the biggest file is required by the scenario: it cannot be excluded');
  await page.locator('[data-op=row]').first().click();

  // ---- presets: estimates, apply, measured size follows, one undo step restores
  await page.locator('[data-op=tab-overview]').click();
  p = await waitDone('the settled measurement');
  // the studio starts at its default levels (src/app/core/studio-defaults.json); this section measures from "quality" (no shared level), as it always did
  if (await page.locator('[data-op=apply-quality]').count() === 1 && await page.locator('[data-op=apply-quality]').isEnabled()) { await page.locator('[data-op=apply-quality]').click(); p = await waitDone('quality'); }
  const est = await waitEst();
  ok(['quality', 'balanced', 'smallest'].every((k) => est[k] && est[k].state === 'done'), `estimates for the three presets: ${['quality', 'balanced', 'smallest'].map((k) => est[k] && est[k].bytes).join(' / ')}`);
  ok(est.smallest.bytes < est.balanced.bytes && est.balanced.bytes <= p.total + 4000 && est.smallest.bytes < p.total, 'smallest < balanced <= now');
  ok(await page.locator('[data-op=est-smallest]').getAttribute('data-bytes') === String(est.smallest.bytes) && /\S/.test(await page.locator('[data-op=preset-smallest] .op-price').innerText()), 'each preset shows its estimated bytes and the price');
  let t0 = p.total; const n0 = await undoSteps(), s0 = await cleanSettings();
  await page.locator('[data-op=apply-smallest]').click();
  ok(await undoSteps() === n0 + 1, 'a preset is ONE undo step');
  const g = await s.ev(() => ({ g: __studio.settings.assetGlobal, t: __studio.settings.quality && __studio.settings.quality.assetTier }));
  ok(g.g && g.g.image && g.g.audio && g.t === 'lite', `settings written: ${JSON.stringify(g)}`);
  await s.settle(400);
  ok(await page.locator('[data-op=preset-smallest]').getAttribute('data-on') === '1', 'the preset reads back as the one in use');
  p = await waitDone('after the preset');
  ok(p.total < t0 - 100000, `the measured build shrank: ${t0} -> ${p.total}`);
  ok(Math.abs(p.total - est.smallest.bytes) / est.smallest.bytes < 0.04, `the estimate was close: ${est.smallest.bytes} vs measured ${p.total} (${(((p.total - est.smallest.bytes) / est.smallest.bytes) * 100).toFixed(2)}%)`);
  ok(p.rows.some((r) => r.tier === 'lite') && p.rows.every((r) => r.tier !== 'original'), 'the build now ships the lite tier');
  await s.ev(() => __studio.undo());
  p = await waitDone('after undo');
  ok(await cleanSettings() === s0, 'undo puts every setting back');
  ok(near(p.total, t0), `undo restores the size: ${p.total} = ${t0}`);
  t0 = p.total;
  const e2 = await waitEst();
  ok(e2.quality.state === 'done' && Math.abs(e2.quality.bytes - p.total) <= 200, `the "quality" level equals the default build (${e2.quality.bytes} vs ${p.total})`);
  const bal = est.balanced.bytes;
  await page.locator('[data-op=apply-balanced]').click(); p = await waitDone('balanced');
  ok(p.total < t0 && Math.abs(p.total - bal) / bal < 0.04, `balanced: estimate ${bal}, measured ${p.total}`);
  await s.ev(() => __studio.undo()); p = await waitDone('balanced undo');
  ok(near(p.total, t0), 'balanced undone'); t0 = p.total;

  // ---- why is it big
  ok(await page.locator('[data-op=why] [data-op^=why-]').count() >= 4 && await page.locator('[data-op=advice]').count() === 1, 'why is it big: categories, files and advice');
  ok(await page.locator('[data-op=why-file]').count() === 5, 'the five biggest files');

  // ---- per-file change: image
  await page.locator('[data-op=tab-assets]').click(); await page.locator('[data-op=kind-textures]').click(); await s.settle(200);
  // the zombie skins follow the asset tier (a locked row has no quick options): take the first texture row that can be edited on its own
  let img = null, rowIdx = 0;
  for (const n = await page.locator('[data-op=row]').count(); rowIdx < Math.min(n, 60); rowIdx++) {
    await page.locator('[data-op=row]').nth(rowIdx).click(); await s.settle(250);
    if (await page.locator('[data-op=q-half]').count()) { img = await page.locator('[data-op=row]').nth(rowIdx).getAttribute('data-path'); break; }
  }
  ok(!!img, `an editable texture row exists (${img})`);
  await page.waitForSelector('[data-op=q-half]');
  await page.waitForFunction(() => /−|\+/.test(document.querySelector('[data-op=q-half]').textContent), null, { timeout: 30000 }).catch(() => {});
  const label = await page.locator('[data-op=q-half]').innerText();
  ok(/[−+]\d/.test(label), `the quick option shows the bytes it saves before you click: "${label.trim()}"`);
  const rowBefore = +(await page.locator('[data-op=row]').nth(rowIdx).getAttribute('data-bytes')), nI = await undoSteps();
  await page.locator('[data-op=q-half]').click();
  ok(await undoSteps() === nI + 1 && await s.ev((pth) => !!(__studio.settings.assetPrefs || {})[pth], img), 'the image edit is one undo step and lives in settings.assetPrefs');
  await page.waitForSelector('[data-op=ledger]', { timeout: 8000 }).catch(() => {});
  p = await waitDone('after the image edit');
  const after = p.rows.find((r) => r.path === img);
  ok(after && after.bytes < rowBefore, `the row shrank in the measured build: ${rowBefore} -> ${after && after.bytes}`);
  ok(p.total < t0, `and so did the total (${t0} -> ${p.total})`);
  await s.ev(() => __studio.undo()); p = await waitDone('image undo');
  ok(near(p.total, t0, 2) && await s.ev((pth) => !(__studio.settings.assetPrefs || {})[pth], img), `undo restores the file and the size (${p.total} = ${t0})`);

  // ---- per-file change: audio, mesh detail
  await page.locator('[data-op=kind-audio]').click(); await s.settle(200);
  let au = null;
  for (let i = 0, n = await page.locator('[data-op=row]').count(); i < Math.min(n, 40); i++) {
    await page.locator('[data-op=row]').nth(i).click(); await s.settle(250);
    if (await page.locator('[data-op=q-mono24]').count()) { au = await page.locator('[data-op=row]').nth(i).getAttribute('data-path'); break; }
  }
  ok(!!au, `an editable audio row exists (${au})`);
  await page.waitForSelector('[data-op=q-mono24]');
  const nA = await undoSteps();
  await page.locator('[data-op=q-mono24]').click(); await s.settle(300);
  ok(await undoSteps() === nA + 1 && await page.locator('[data-op=row-reset]').count() === 1, 'an audio edit is one undo step (audio edits are studio-wide now: the row shows its own reset)');
  await page.locator('[data-op=row-reset]').click(); await s.settle(300);
  ok(await page.locator('[data-op=row-reset]').count() === 0, 'the per-row reset removes the edit');
  await s.ev(() => __studio.undo()); await s.ev(() => __studio.undo()); p = await waitDone('audio undo');
  await page.locator('[data-op=kind-models]').click(); await s.settle(200);
  const meshRow = page.locator('[data-op=row][data-path$=".zmesh"]');
  if (await meshRow.count()) {
    const mp = await meshRow.first().getAttribute('data-path');
    await meshRow.first().click(); await s.settle(300);
    if (await page.locator('[data-op=q-0\\.5]').count()) {
      await page.waitForFunction(() => /−|\+/.test(document.querySelector('[data-op="q-0.5"]').textContent), null, { timeout: 30000 }).catch(() => {});
      const nM = await undoSteps();
      await page.locator('[data-op=q-0\\.5]').click(); await s.settle(400);
      const md = await s.ev(() => JSON.stringify(__studio.settings.modelDetail || {}));
      ok(await undoSteps() === nM + 1 && /0\.5/.test(md), `a mesh detail change goes through the Model Lab setting (${md}) as one undo step`);
      await page.locator('[data-op=row-reset]').click(); await s.settle(300);
      ok(await s.ev(() => !Object.values(__studio.settings.modelDetail || {}).some((v) => v !== undefined)), 'mesh reset');
    } else ok(true, `mesh ${mp}: not reducible by the Model Lab in this build (skipped)`);
  } else ok(true, 'no mesh row (skipped)');
  p = await waitDone('after the per-file edits');

  // ---- leave out: only what a setting really drops
  await page.locator('[data-op=tab-overview]').click(); await s.settle(300);
  const ex = (await OP()).excl;
  ok(ex.bgm && ex.bgm.state === 'ok' && ex.bgm.n >= 1 && ex.sound && ex.sound.state === 'ok' && ex.sound.n > ex.bgm.n, `leave-out: music drops ${ex.bgm && ex.bgm.n} file(s), all sound drops ${ex.sound && ex.sound.n}`);
  ok(await page.locator('[data-op=excl-bgm] .op-warn').count() === 1, 'a clear warning with the setting that is written');
  const tS = p.total, nE = await undoSteps();
  await page.locator('[data-op=excl-apply-sound]').click();
  ok(await undoSteps() === nE + 1 && await s.ev(() => __studio.settings.audio && __studio.settings.audio.enabled === false), 'sound off: one undo step on settings.audio.enabled');
  p = await waitDone('sound off');
  ok(p.rows.every((r) => r.kind !== 'audio'), 'no sound file is left in the build');
  ok(Math.abs((tS - p.total) - ex.sound.bytes) / ex.sound.bytes < 0.03, `the saving was predicted: ${ex.sound.bytes} vs measured ${tS - p.total}`);
  await s.ev(() => __studio.undo()); p = await waitDone('sound undo');
  ok(near(p.total, tS) && p.rows.some((r) => r.kind === 'audio'), `undo brings the sound back (${p.total} = ${tS})`);

  // ---- over budget: shown, never trimmed behind the user's back
  const pad = Math.max(300000, 5100000 - p.total);
  await s.ev((n) => __studio.patch('settings', 'audio.bgmData', 'data:audio/mpeg;base64,' + 'A'.repeat(n), { label: 'test pad' }), pad);
  p = await waitDone('the padded build');
  ok(p.total >= 5000000 && p.level === 'over', `a padded build is over budget: ${p.total} bytes`);
  await page.waitForSelector('[data-op=over]');
  ok(await page.locator('[data-op=budget]').getAttribute('data-state') === 'over' && /VƯỢT/.test(await page.locator('[data-op=state]').innerText()), 'the header says it');
  ok(/\d/.test(await page.locator('[data-op=over]').innerText()), 'the banner says how many bytes to save');
  await s.settle(1500);
  const guard = JSON.parse(await cleanSettings());
  ok(JSON.stringify(guard.assetGlobal) === JSON.stringify(JSON.parse(s0).assetGlobal) && JSON.stringify(guard.quality) === JSON.stringify(JSON.parse(s0).quality) && !guard.assetPrefs && !guard.modelDetail && !(guard.audio && (guard.audio.bgm !== undefined || guard.audio.enabled !== undefined)), 'nothing was changed automatically (no level, no deleting; the studio-wide defaults stay as they were)');
  await s.ev(() => __studio.patch('settings', 'audio.bgm', false, { label: 'test music off' }));
  p = await waitDone('music off drops the uploaded BGM');
  ok(p.total < 5000000 && p.level !== 'over', `music off also leaves the uploaded BGM out of the config: ${p.total}`);
  await s.ev(() => { __studio.undo(); __studio.undo(); }); p = await waitDone('pad undone');
  ok(near(p.total, tS), `back to the measured size: ${p.total} = ${tS}`);
  await s.shot('scratch/logs/optimize_dev.png').catch(() => {});

  // ---- runtime hints (dev)
  await page.locator('[data-op=tab-runtime]').click(); await page.waitForSelector('[data-op=runtime]');
  const hints = await page.locator('[data-op^=hint-]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-op'), e.querySelector('b').textContent]));
  ok(hints.length === 6 && hints.every((h) => h[1] && h[1] !== '0' && h[1] !== 'NaN'), `six runtime hints: ${hints.map((h) => h.join('=')).join(' ')}`);
  ok(/Ước lượng|ước lượng/.test(await page.locator('[data-op=runtime]').innerText()), 'labelled as estimates');

  // ---- vi: no raw keys; the Assets / Model Lab hand-over
  const raw = (txt) => (txt.match(/\b(?:opt|panel|pub|al|ml)\.[A-Za-z][A-Za-z0-9_.]*/g) || []);
  for (const tab of ['overview', 'assets', 'runtime']) {
    await page.locator(`[data-op=tab-${tab}]`).click(); await s.settle(300);
    if (tab === 'assets') { await page.locator('[data-op=row]').first().click(); await s.settle(200); }
    const r = raw(await page.locator('[data-op=panel]').innerText());
    ok(r.length === 0, `vi / ${tab}: no raw keys ${r.slice(0, 4).join(', ')}`);
  }
  await page.locator('[data-op=tab-assets]').click(); await page.locator('[data-op=kind-textures]').click(); await s.settle(200);
  await page.locator('[data-op=row]').first().click(); await page.locator('[data-op=open-assets]').click(); await s.settle(800);
  ok(await s.ev(() => __studio.ui.dockTab === 'assets') && await page.locator('[data-fs=asset-image]').count() === 1, 'a texture row opens that file in the Assets panel');
  ok(await s.ev(() => __studio.ui.dockTab === 'assets'), 'the dock switched to the Assets tab');
  ok(s.errors.length === 0, 'no console errors (dev, vi): ' + JSON.stringify(s.errors).slice(0, 400));
  await s.close();

  // ---- UA: budget + presets + why, nothing else
  const ua = await openStudio({ file: FILE, w: 1700, h: 1000, lang: 'vi', role: 'ua', uimode: 'basic' });
  await ua.settle(1500);
  await ua.ev(() => __studio.setUi({ dockOpen: true, dockTab: 'optimize' })); await ua.page.waitForSelector('[data-op=panel]');
  await ua.page.waitForFunction(() => window.__studio.service('optimize').probe().status === 'done', null, { timeout: 90000 }).catch(() => {});
  await ua.settle(800);
  const uq = (sel) => ua.page.locator(sel).count();
  ok(await uq('[data-op=budget]') === 1 && await uq('[data-op=presets]') === 1 && await uq('[data-op=why]') === 1, 'UA: budget, presets and why-is-it-big');
  ok(await uq('[data-op=tabs]') === 0 && await uq('[data-op=assets]') === 0 && await uq('[data-op=leaveout]') === 0 && await uq('[data-op=audit]') === 0 && await uq('[data-op=runtime]') === 0, 'UA: no table, no leave-out, no audit, no runtime tab');
  ok(await uq('[data-op=apply-balanced]') === 1, 'UA can apply a preset');
  ok(ua.errors.length === 0, 'no console errors (ua): ' + JSON.stringify(ua.errors).slice(0, 300));
  await ua.close();

  // ---- en
  const en = await openStudio({ file: FILE, w: 1700, h: 1000, lang: 'en', role: 'dev' });
  await en.settle(1500);
  await en.ev(() => __studio.setUi({ dockOpen: true, dockTab: 'optimize' })); await en.page.waitForSelector('[data-op=panel]');
  await en.page.waitForFunction(() => { const e = window.__studio.service('optimize').probe(); return e.status === 'done' && e.est.smallest && e.est.smallest.state === 'done'; }, null, { timeout: 120000 }).catch(() => {});
  const etab = await en.page.locator('.dz [data-tab=optimize]').first().innerText();
  ok(/Optimize/.test(etab), `en tab label: "${etab.trim()}"`);
  for (const tab of ['overview', 'assets', 'runtime']) {
    await en.page.locator(`[data-op=tab-${tab}]`).click(); await en.settle(300);
    if (tab === 'assets') { await en.page.locator('[data-op=row]').first().click(); await en.settle(200); }
    const r = raw(await en.page.locator('[data-op=panel]').innerText());
    ok(r.length === 0, `en / ${tab}: no raw keys ${r.slice(0, 4).join(', ')}`);
  }
  await en.page.locator('[data-op=tab-overview]').click(); await en.settle(200);
  ok(/Balanced/.test(await en.page.locator('[data-op=preset-balanced]').innerText()) && /\bbytes\b/.test(await en.page.locator('[data-op=exact]').innerText()), 'en texts');
  ok(en.errors.length === 0, 'no console errors (en): ' + JSON.stringify(en.errors).slice(0, 300));
  await en.close();
} catch (e) {
  fail++; console.log('FAIL exception: ' + (e && e.stack || e));
  try { await s.close(); } catch { /* closed */ }
}
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
