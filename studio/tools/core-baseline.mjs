// Core drift guard for a checkout WITHOUT the upstream StudioCore_source (unreachable on 2026-11-30).
//   node tools/core-baseline.mjs --write   record sha256 of every core file (run only at bootstrap or when deviations.json is updated on purpose)
//   node tools/core-baseline.mjs           compare and print the report; exit 1 on an unexplained change
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = path.join(ROOT, 'core-baseline.json');
export const DEVIATIONS = path.join(ROOT, 'core-deviations.json');
export const CORE_DIRS = ['build', 'src/app/core', 'src/app/shell', 'src/app/ui', 'src/app/viewport', 'src/export', 'src/playable', 'src/engine', 'src/shared'];
const SKIP = new Set(['node_modules', '.cache', 'dist', 'scratch']);

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
}

export function hashCore() {
  const files = [];
  for (const d of CORE_DIRS) walk(path.join(ROOT, d), files);
  const map = {};
  for (const f of files.sort()) map[path.relative(ROOT, f).split(path.sep).join('/')] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  return map;
}

export function compare() {
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')).files;
  const dev = fs.existsSync(DEVIATIONS) ? JSON.parse(fs.readFileSync(DEVIATIONS, 'utf8')) : {};
  const now = hashCore();
  const r = { same: 0, changed: [], removed: [], added: [], unexplained: [], stale: [] };
  for (const [f, h] of Object.entries(base)) {
    if (!(f in now)) r.removed.push(f);
    else if (now[f] === h) r.same++;
    else r.changed.push(f);
  }
  for (const f of Object.keys(now)) if (!(f in base)) r.added.push(f);
  const touched = new Set([...r.changed, ...r.removed]);
  for (const f of touched) if (!dev[f] || !String(dev[f]).trim()) r.unexplained.push(f);
  for (const f of Object.keys(dev)) if (!touched.has(f)) r.stale.push(f);
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) {
    const files = hashCore();
    fs.writeFileSync(BASELINE, JSON.stringify({ note: 'sha256 of the core files at bootstrap (after init:studio). See docs/CORE_BASELINE.md.', dirs: CORE_DIRS, files }, null, 1) + '\n');
    console.log(`baseline written: ${Object.keys(files).length} files`);
  } else {
    const r = compare();
    console.log(`same ${r.same} | changed ${r.changed.length} | removed ${r.removed.length} | added ${r.added.length} | unexplained ${r.unexplained.length} | stale deviations ${r.stale.length}`);
    for (const f of r.unexplained) console.log('UNEXPLAINED', f);
    process.exitCode = r.unexplained.length ? 1 : 0;
  }
}
