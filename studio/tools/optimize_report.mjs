// Measures the optimize tab on the shipped scenarios: how big the build of ONE scenario is, how many of the studio's files it holds, what each preset does and what leaving
// the sound out does. Numbers are the exporter's own (the "generic" single-file build), read through the same probe the tab uses (docs/OPTIMIZE.md).
//   CHROME_PATH=/usr/bin/google-chrome node tools/optimize_report.mjs [dist/dev.html] [levels=2,3,6]  ->  scratch/optimize_report.json + a table on stdout
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const FILE = process.argv[2] || 'dist/dev.html';
const LEVELS = (process.argv[3] || '1,2,3,4,5,6').split(',');
const out = [];

const s = await openStudio({ file: FILE, w: 1700, h: 1000, lang: 'en', role: 'dev' });
const wait = (ms = 120000) => s.page.waitForFunction(() => { const p = window.__studio.service('optimize').probe(); return p.status === 'done' && !p.stale && !p.busy; }, null, { timeout: ms });
const probe = () => s.ev(() => window.__studio.service('optimize').probe());
const bankSize = () => s.ev(() => window.__studio.assets.bank.paths().length);
try {
  await s.settle(1500);
  await s.ev(() => window.__studio.setUi({ dockOpen: true, dockTab: 'optimize' }));
  for (const id of LEVELS) {
    await s.ev((l) => window.__studio.openTemplate(l), id);
    await s.settle(800);
    await wait();
    const base = await probe(), row = { level: id, files: base.rows.length, bank: await bankSize(), total: base.total, byKind: {} };
    for (const r of base.rows) row.byKind[r.kind] = (row.byKind[r.kind] || 0) + r.bytes;
    // a preset: apply, measure, undo
    for (const preset of ['balanced', 'smallest']) {
      await s.ev((p) => window.__studio.service('optimize').applyPreset(p), preset).catch(() => {});
      await s.settle(300); await wait();
      row[preset] = (await probe()).total;
      await s.ev(() => window.__studio.undo()); await s.settle(300); await wait();
    }
    // all sound off (a setting, written and undone)
    await s.ev(() => window.__studio.patch('settings', 'audio.enabled', false, { label: 'report: sound off' }));
    await s.settle(300); await wait();
    row.soundOff = (await probe()).total;
    await s.ev(() => window.__studio.undo()); await s.settle(300); await wait();
    row.back = (await probe()).total;
    out.push(row);
    console.log(JSON.stringify(row));
  }
  fs.mkdirSync('scratch', { recursive: true });
  fs.writeFileSync('scratch/optimize_report.json', JSON.stringify(out, null, 1));
  console.log('\n| level | files in build / in studio | build B | balanced | smallest | sound off |\n|---|---|---|---|---|---|');
  for (const r of out) console.log(`| ${r.level} | ${r.files} / ${r.bank} | ${r.total} | ${r.balanced} | ${r.smallest} | ${r.soundOff} |`);
  console.log('errors:', s.errors.length);
} finally { await s.close(); }
