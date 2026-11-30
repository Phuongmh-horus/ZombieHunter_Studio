// Asset pack writer (Node): `packAssets(bank | dir, paths) -> Uint8Array(zip)`.
//   * the zip is the one the exporter embeds into the HTML (see src/export/exporter.js) and `AssetBank.fromZip` reads back
//   * already compressed media (webp / png-that-does-not-shrink / mp3 / woff2 ...) is stored (level 0), everything else deflated at level 9
//   * entries are sorted and carry a fixed mtime, so identical inputs give byte-identical zips (reproducible builds, stable diffs)
import { AssetBank } from '../src/engine/bank.js';
import { bankFromDir } from '../src/engine/bank-node.js';
import { packFiles, zipEntryStats } from '../src/export/pack.js';

/**
 * @param {AssetBank|string} source  an AssetBank or the path of a directory (the project's `data/`)
 * @param {string[]} paths           data-relative file paths (e.g. the `paths` of collectAssets())
 * @param {{level?:number, extra?:Object<string,Uint8Array|string>}} [opts]  `extra` adds in-memory files (e.g. a pruned rules.json)
 * @returns {Promise<Uint8Array>}
 */
export async function packAssets(source, paths, opts = {}) {
  const bank = typeof source === 'string' ? bankFromDir(source) : source;
  if (!(bank instanceof AssetBank) && !(bank && typeof bank.bytes === 'function')) throw new Error('packAssets: first argument must be an AssetBank or a directory path');
  const files = new Map();
  for (const p of paths) {
    if (opts.extra && p in opts.extra) continue;
    if (typeof bank.has === 'function' && !bank.has(p) && !bank.baseUrl) throw new Error(`packAssets: '${p}' is not in the bank`);
    files.set(p, await bank.bytes(p));
  }
  for (const [p, v] of Object.entries(opts.extra || {})) files.set(p, v);
  return packFiles(files, { level: opts.level });
}

export { packFiles, zipEntryStats };
