// Data pack of the studio: which files of data/ ship inside dist/StudioCore.html, grouped into categories with a manifest.
//   collectDataFiles(dir)  -> { files, excluded }       (sorted, POSIX paths relative to data/)
//   buildDataPack(dir)     -> { zip, manifest, files }  zip = fflate zip read at run time by AssetBank.fromZip (contains pack.manifest.json)
// The manifest (also printed by build.mjs and written to dist/build_report.json) gives bytes / packed bytes per category, so a size regression is visible per area.
// Anything under data/ that is not excluded ships, so a new data folder (e.g. data/textures) is picked up automatically and reported under its own category.
import { packAssets, zipEntryStats } from './pack.mjs';
import fs from 'node:fs';
import path from 'node:path';

/** category order = report order; `match` is tested against the data-relative path */
export const CATEGORIES = [
  { id: 'levels', match: /^levels\/[^/]+\.json$/, about: 'the shipped stage JSONs' },
  { id: 'rules', match: /^rules\.json$/, about: 'game rules / numbers' },
  { id: 'models', match: /^models\//, about: '3D models' },
  { id: 'sprites', match: /^sprites\//, about: '2D sprites' },
  { id: 'ui', match: /^ui\//, about: 'UI pieces' },
  { id: 'audio', match: /^audio\//, about: 'sfx / music' },
  { id: 'fonts', match: /^fonts\//, about: 'fonts' },
  { id: 'vfx', match: /^vfx\//, about: 'vfx definitions + textures' },
];
/** test oracles, hashes and sidecars never ship (they are inputs of node tests, not of the studio; adpreset.json = the ad length table, imported straight into the studio code by src/game/studio.js, feature 019); EXCEPT oracle/walltiles/ = the wall tile meshes the renderer draws (A3 data, R1 loads them from the bank) */
export const EXCLUDE = [/^oracle\//, /^unity\/original\//, /^gameplay\//, /\.sha256$/, /(^|\/)\./, /\.(md|txt|log|map)$/i, /^pack\.manifest\.json$/, /^adpreset\.json$/];

const walk = (dir, base = dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, base, out); else out.push(path.relative(base, f).split(path.sep).join('/'));
  }
  return out.sort();
};

export const categoryOf = (p) => (CATEGORIES.find((c) => c.match.test(p)) || { id: 'other:' + (p.includes('/') ? p.split('/')[0] : p) }).id;

export function collectDataFiles(dir) {
  const all = walk(dir);
  // optional data/studio-pack.json { includeOnly: { '<prefix>': [paths] } }: under a listed prefix only the listed files ship (a game's generated allow-list)
  let only = {};
  try { only = JSON.parse(fs.readFileSync(path.join(dir, 'studio-pack.json'), 'utf8')).includeOnly || {}; } catch { /* no allow-list */ }
  const sets = Object.entries(only).map(([pre, list]) => [pre, new Set(list)]);
  const out = (p) => EXCLUDE.some((r) => r.test(p)) || p === 'studio-pack.json' || sets.some(([pre, set]) => p.startsWith(pre) && !set.has(p));
  return { files: all.filter((p) => !out(p)), excluded: all.filter(out) };
}

export async function buildDataPack(dir) {
  const { files, excluded } = collectDataFiles(dir);
  const first = await packAssets(dir, files);
  const packed = new Map(zipEntryStats(first).map((s) => [s.name, s.packed]));
  const categories = {};
  for (const p of files) {
    const id = categoryOf(p), c = categories[id] || (categories[id] = { files: 0, bytes: 0, packed: 0 });
    c.files++; c.bytes += fs.statSync(path.join(dir, p)).size; c.packed += packed.get(p) ?? 0;
  }
  const order = [...CATEGORIES.map((c) => c.id), ...Object.keys(categories).filter((k) => !CATEGORIES.some((c) => c.id === k)).sort()];
  const sorted = Object.fromEntries(order.filter((k) => categories[k]).map((k) => [k, categories[k]]));
  const manifest = { format: 'sc-datapack', version: 1, files: files.length, bytes: Object.values(sorted).reduce((n, c) => n + c.bytes, 0), categories: sorted, excluded: excluded.length };
  const zip = await packAssets(dir, files, { extra: { 'pack.manifest.json': new TextEncoder().encode(JSON.stringify(manifest)) } });
  manifest.zipBytes = zip.length;
  return { zip, manifest, files };
}

/** plain-text table for the build log */
export function formatManifest(m) {
  const kb = (n) => (n / 1024).toFixed(1).padStart(8) + ' KB';
  const rows = Object.entries(m.categories).map(([id, c]) => `  ${id.padEnd(14)} ${String(c.files).padStart(4)} files ${kb(c.bytes)} raw ${kb(c.packed)} zipped`);
  return `data pack by category:\n${rows.join('\n')}\n  ${'TOTAL'.padEnd(14)} ${String(m.files).padStart(4)} files ${kb(m.bytes)} raw ${kb(m.zipBytes)} zipped (${m.excluded} files excluded: oracle, hashes, sidecars)`;
}
