#!/usr/bin/env node
// Start a new game project from this Core (or from any project made by this script):
//   node tools/new_game.mjs <id> "<Display Name>" [--out ../my-game] [--link-modules]
// Copies the tree (no node_modules / dist / scratch / release / .git) into --out (default ../<id>) and renames the branding tokens listed in
// studio.config.json: file names (TemplateProject.html), storage keys, project extension (.<flat>proj), package id, titles, top bar text.
// --link-modules symlinks node_modules from this tree instead of running `npm ci` (fast, for trials).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { productIdentity, validateStudioIdentity, IDENTITY_BRANDING_EXEMPT } from './studio-identity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k) => args.includes(k);
const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--out'].includes(args[i - 1])));
const [id, name] = pos;
if (!id || !name || !/^[a-z][a-z0-9-]*$/.test(id)) { console.error('usage: node tools/new_game.mjs <id (kebab-case)> "<Display Name>" [--out dir] [--link-modules]'); process.exit(2); }

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'studio.config.json'), 'utf8'));
let identity;
try {
  identity = flag('--template')
    ? validateStudioIdentity({ ...cfg, identityVersion: 1, kind: 'template', id, name, flat: 'templateproject', pascal: 'TemplateProject', projectExtension: 'templateprojectproj' })
    : productIdentity(id, name);
} catch (e) { console.error(e.message); process.exit(2); }
const { pascal, flat } = identity;
const words = name.toUpperCase().split(/\s+/);
const [top1, top2] = words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [words[0], 'STUDIO'];
const out = path.resolve(val('--out') || path.join(ROOT, '..', id));
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`refusing to write into a non-empty folder: ${out}`); process.exit(1); }

// order matters: longer / more specific tokens first
const old = { top1: 'STUDIO', top2: 'CORE' };
const REPL = [
  ['.templateprojectproj', `.${flat}proj`],                                                                // project file extension
  [`>${old.top1}</b><i>${old.top2}</i>`, `>${top1}</b><i>${top2}</i>`],
  [`${old.top1} <span>${old.top2}</span>`, `${top1} <span>${top2}</span>`],
  [`com.example.${cfg.flat}`, `com.example.${flat}`],
  [new RegExp(String.raw`${cfg.flat}\.([a-z0-9.]+)\.v1`, 'g'), `${flat}.$1.v1`],       // every storage key studiocore.<name>.v1 (ui, layout, role, tour, scene ...)
  [`${cfg.id}-project`, `${id}-project`],
  [cfg.pascal, pascal],
  [cfg.name, name],
  [cfg.id, id],
];

const SKIP_DIR = new Set(['node_modules', 'dist', 'scratch', 'release', '.git']);
const TEXT = /\.(js|mjs|jsx|cjs|json|md|css|html|sh|txt)$/i;
let files = 0, edited = 0;
const copy = (from, to) => {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIR.has(e.name) || (from === ROOT && /\.log$/.test(e.name))) continue;
    const f = path.join(from, e.name), t = path.join(to, e.name);
    if (e.isDirectory()) { fs.mkdirSync(t, { recursive: true }); copy(f, t); continue; }
    if (!e.isFile()) continue;
    files++;
    if (TEXT.test(e.name)) {
      let s = fs.readFileSync(f, 'utf8'), o = s;
      if (!IDENTITY_BRANDING_EXEMPT.has(path.relative(ROOT, f).split(path.sep).join('/')))
        for (const [a, b] of REPL) s = a instanceof RegExp ? s.replace(a, b) : s.split(a).join(b);
      if (s !== o) edited++;
      fs.writeFileSync(t, s);
    } else fs.copyFileSync(f, t);
  }
};
fs.mkdirSync(out, { recursive: true });
copy(ROOT, out);
fs.writeFileSync(path.join(out, 'studio.config.json'), JSON.stringify({ ...identity, note: cfg.note }, null, 2) + '\n');
if (flag('--link-modules') && fs.existsSync(path.join(ROOT, 'node_modules'))) fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(out, 'node_modules'), 'dir');
console.log(`${name} (${id}): ${files} files copied, ${edited} renamed, into ${out}`);
console.log(flag('--link-modules') ? 'next: cd there; node build/build.mjs' : 'next: cd there; npm ci; node build/build.mjs');
console.log('then replace src/game/* and data/ with your game: docs/NEW_GAME.md');
