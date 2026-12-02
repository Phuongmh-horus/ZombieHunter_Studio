// Node-only AssetBank helpers (kept out of bank.js so that browser bundles never see `node:fs`).
//   import { AssetBank } from './bank.js';  import { bankFromDir } from './bank-node.js';
//   const bank = bankFromDir('./data');          // or AssetBank.fromDir(...) after importing this module
import fs from 'node:fs';
import path from 'node:path';
import { AssetBank } from './bank.js';

/**
 * Read a directory tree into an in-memory AssetBank (paths are POSIX, relative to `dir`).
 * @param {string} dir
 * @param {{filter?:(relPath:string)=>boolean, prefix?:string, urlMode?:'blob'|'data'}} [opts]  `prefix` is prepended to every path
 */
export function bankFromDir(dir, opts = {}) {
  const root = path.resolve(dir);
  const files = new Map();
  const walk = (abs, rel) => {
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel ? rel + '/' + ent.name : ent.name;
      const a = path.join(abs, ent.name);
      if (ent.isDirectory()) walk(a, r);
      else if (ent.isFile() && (!opts.filter || opts.filter(r))) {
        const b = fs.readFileSync(a);
        files.set((opts.prefix || '') + r, new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      }
    }
  };
  walk(root, '');
  return new AssetBank(files, null, { urlMode: opts.urlMode });
}

/** `AssetBank.fromDir(dir, opts)` convenience (available once this module has been imported) */
AssetBank.fromDir = bankFromDir;

export { AssetBank };
