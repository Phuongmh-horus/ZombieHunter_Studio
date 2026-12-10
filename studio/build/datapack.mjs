// Data pack of the studio: which files of data/ ship inside dist/StudioCore.html, grouped into categories with a manifest.
//   collectDataFiles(dir)  -> { files, excluded }       (sorted, POSIX paths relative to data/)
//   buildDataPack(dir)     -> { zip, manifest, files }  zip = fflate zip read at run time by AssetBank.fromZip (contains pack.manifest.json)
// The manifest (also printed by build.mjs and written to dist/build_report.json) gives bytes / packed bytes per category, so a size regression is visible per area.
// Anything under data/ that is not excluded ships, so a new data folder (e.g. data/textures) is picked up automatically and reported under its own category.
import { packFiles, zipEntryStats } from './pack.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { studioAudioCatalog } from '../src/game/engine/audio.js';
import { imageSourcePath, isRasterAsset } from '../src/shared/image-source.mjs';
import { mapMeshTargets, optimizeStudioAsset, protectedZombieAssets } from '../pipeline/pack/optimized-assets.mjs';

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

export function collectDataFiles(dir, { snapshot = false } = {}) {
  const all = walk(dir);
  // optional data/studio-pack.json { includeOnly: { '<prefix>': [paths] } }: under a listed prefix only the listed files ship (a game's generated allow-list)
  let only = {};
  try { only = JSON.parse(fs.readFileSync(path.join(dir, 'studio-pack.json'), 'utf8')).includeOnly || {}; } catch { /* no allow-list */ }
  const sets = Object.entries(only).map(([pre, list]) => [pre, new Set(list)]);
  const out = (p) => p === 'studio-pack.json' || sets.some(([pre, set]) => p.startsWith(pre) && !set.has(p)) ||
    (snapshot ? /^unity\/original\//.test(p) || /(^|\/)\./.test(p) : EXCLUDE.some((r) => r.test(p)));
  return { files: all.filter((p) => !out(p)), excluded: all.filter(out) };
}

export async function buildDataPack(dir, options) {
  const { files, excluded } = collectDataFiles(dir, options);
  const compactUiPng = options?.snapshot && !options.optimizeAssets ? (await import('../pipeline/pack/ui-png.mjs')).compactUiPng : null;
  const zombieAssets = options?.optimizeAssets ? protectedZombieAssets(dir) : new Set();
  const mapTargets = options?.optimizeAssets ? mapMeshTargets(dir) : new Map();
  const payload = new Map(), aliases = new Map(), byHash = new Map();
  const shipped = [...files];
  for (const p of files) {
    let bytes = fs.readFileSync(path.join(dir, p));
    if (options?.optimizeAssets && p === 'unity/audio.json') bytes = Buffer.from(JSON.stringify(studioAudioCatalog(JSON.parse(bytes))));
    else if (options?.optimizeAssets) {
      const input = bytes;
      bytes = await optimizeStudioAsset(mapTargets, zombieAssets, p, bytes);
      if (!zombieAssets.has(p) && isRasterAsset(p) && !input.equals(bytes)) {
        const source = imageSourcePath(p);
        const hash = createHash('sha256').update(input).digest('hex');
        const canonical = byHash.get(hash);
        if (canonical && input.equals(payload.get(canonical))) aliases.set(source, canonical);
        else { byHash.set(hash, source); payload.set(source, input); }
        shipped.push(source);
      }
    }
    else if (compactUiPng && /^unity\/ui\/original\/[^/]+\.png$/i.test(p) && bytes.length >= 16384) bytes = await compactUiPng(bytes);
    if (options?.snapshot && p.startsWith('unity/') && bytes.length >= 1024) {
      const hash = createHash('sha256').update(bytes).digest('hex');
      const canonical = byHash.get(hash);
      if (canonical && bytes.equals(payload.get(canonical))) { aliases.set(p, canonical); continue; }
      byHash.set(hash, p);
    }
    payload.set(p, bytes);
  }
  const first = packFiles(payload);
  const packed = new Map(zipEntryStats(first).map((s) => [s.name, s.packed]));
  const categories = {};
  for (const p of shipped) {
    const id = p.endsWith('.image-source') ? 'image-sources' : categoryOf(p), c = categories[id] || (categories[id] = { files: 0, bytes: 0, packed: 0 });
    c.files++; c.bytes += payload.get(aliases.get(p) ?? p).byteLength; c.packed += packed.get(p) ?? 0;
  }
  const order = [...CATEGORIES.map((c) => c.id), ...Object.keys(categories).filter((k) => !CATEGORIES.some((c) => c.id === k)).sort()];
  const sorted = Object.fromEntries(order.filter((k) => categories[k]).map((k) => [k, categories[k]]));
  const manifest = { format: 'sc-datapack', version: 1, files: shipped.length, bytes: Object.values(sorted).reduce((n, c) => n + c.bytes, 0), categories: sorted, excluded: excluded.length };
  payload.set('pack.manifest.json', JSON.stringify(aliases.size ? { ...manifest, aliases: Object.fromEntries(aliases) } : manifest));
  const zip = packFiles(payload);
  manifest.zipBytes = zip.length;
  return { zip, manifest, files };
}

/** plain-text table for the build log */
export function formatManifest(m) {
  const kb = (n) => (n / 1024).toFixed(1).padStart(8) + ' KB';
  const rows = Object.entries(m.categories).map(([id, c]) => `  ${id.padEnd(14)} ${String(c.files).padStart(4)} files ${kb(c.bytes)} raw ${kb(c.packed)} zipped`);
  return `data pack by category:\n${rows.join('\n')}\n  ${'TOTAL'.padEnd(14)} ${String(m.files).padStart(4)} files ${kb(m.bytes)} raw ${kb(m.zipBytes)} zipped (${m.excluded} files excluded: oracle, hashes, sidecars)`;
}
