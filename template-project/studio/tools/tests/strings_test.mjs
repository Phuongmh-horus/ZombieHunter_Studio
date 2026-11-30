// i18n audit (node, no browser): vi (primary) and en (fallback) dictionaries must have the same keys, no empty values, every literal key used by src/app exists,
// and no key is dead (dynamic prefixes like 'layer.' + id are honoured).   node tools/tests/strings_test.mjs [--list]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dictOf } from '../../src/app/core/i18n.js';
import '../../src/app/shell/strings.js';
import '../../src/app/shell/layout/strings.js';
import '../../src/app/modules/strings.js';
import '../../src/app/ui/schema-strings.js';
const CORE = new Set(Object.keys(dictOf('vi')));          // keys of the shell + the module skeletons: the dead-key rule is strict for these
// every module registers its own strings file from its index.js: load them all so the audit sees the whole dictionary
for (const m of fs.readdirSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'app', 'modules'), { withFileTypes: true })) {
  if (!m.isDirectory()) continue;
  const f = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'app', 'modules', m.name, 'strings.js');
  if (fs.existsSync(f)) await import(pathToFileURL(f).href);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let n = 0, all = 0; const fails = [];
const ok = (c, m) => { all++; if (c) n++; else { fails.push(m); console.log('FAIL ' + m); } };
const vi = dictOf('vi'), en = dictOf('en');
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f, out); else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(f); } return out; };
const files = walk(path.join(ROOT, 'src', 'app')).filter((f) => !/strings(-[a-z]+)?\.js$/.test(f));
const src = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

ok(Object.keys(vi).length > 50, `vi has ${Object.keys(vi).length} keys`);
for (const k of Object.keys(vi)) if (!(k in en)) ok(false, `key only in vi: ${k}`);
for (const k of Object.keys(en)) if (!(k in vi)) ok(false, `key only in en: ${k}`);
for (const [l, d] of [['vi', vi], ['en', en]]) for (const [k, v] of Object.entries(d)) if (typeof v !== 'string' || !v.trim()) ok(false, `${l}.${k} is empty`);
// literal keys used in the app (t('x'), label: 'x', title: 'x', tip: ...): any dotted lower-case literal whose first segment is a known namespace
const ns = new Set(Object.keys(vi).map((k) => k.split('.')[0]));
const used = new Set();
for (const m of src.matchAll(/['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+)['"`]/g)) if (ns.has(m[1].split('.')[0])) used.add(m[1]);
// keys in a text position (t('x'), label: 'x', title: 'x', tip: 'x' ...): these MUST exist; other dotted literals (command ids ...) only count as 'used'
const textual = new Set([...src.matchAll(/(?:\bt\(\s*|\b(?:label|title|tip|placeholder|subtitle|confirm|alt|what)\s*[:=]\s*)['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+)['"`]/g)].map((m) => m[1]));
const prefixes = [...src.matchAll(/['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*\.)['"`]\s*\+|`([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*\.)\$\{/g)].map((m) => m[1] || m[2]);
for (const k of textual) ok(k in vi && k in en, `key used in src but missing in vi/en: ${k}`);
const SHARED = /^common\./;                              // shared vocabulary for module authors: kept even when the shell does not use it yet
const deadAll = Object.keys(vi).filter((k) => !used.has(k) && !SHARED.test(k) && !prefixes.some((p) => k.startsWith(p)));
const dead = deadAll.filter((k) => CORE.has(k)), deadMods = deadAll.filter((k) => !CORE.has(k));
ok(dead.length === 0, `dead keys (${dead.length}): ${dead.slice(0, 12).join(', ')}${dead.length > 12 ? ' ...' : ''}`);
if (deadMods.length) console.log(`note: ${deadMods.length} unused keys in module strings files (not failing; module owners may prune): ${deadMods.slice(0, 8).join(', ')} ...`);
if (process.argv.includes('--list')) console.log(JSON.stringify({ keys: Object.keys(vi).length, used: used.size, prefixes, dead }, null, 1));
console.log(`${fails.length ? 'FAIL' : 'PASS'} ${n}/${all} checks`);
process.exit(fails.length ? 1 : 0);
