// Zip packing for the exporter (browser + Node): deterministic fflate zips that store already-compressed media and deflate the rest.
//   packFiles(files)            -> Uint8Array (the asset pack embedded into the HTML)
//   buildZip(files, opts)       -> Uint8Array (the deliverable zip of zip-type networks; same engine)
//   zipEntryStats(zipBytes)     -> [{ name, size, packed, method }]  (parsed from the central directory; drives the size report)
import { zipSync, deflateSync } from 'fflate';

/** formats whose payload is already entropy coded: stored (level 0) */
const STORE = /\.(webp|mp3|woff2|woff|ogg|m4a|jpe?g|gif|mp4|zip|gz|br)$/i;
/** fixed DOS timestamp (1980-01-01 is the zip epoch; 2000-01-01 keeps the output reproducible and readable by every tool) */
export const ZIP_MTIME = new Date(2000, 0, 1, 0, 0, 0);

const te = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const toU8 = (v) => (typeof v === 'string' ? te.encode(v) : v instanceof Uint8Array ? v : new Uint8Array(v.buffer ? v.buffer : v));

/**
 * @param {Map<string,Uint8Array|string>|Object} files
 * @param {{level?:number, order?:string[]}} [opts]  deflate level for compressible files (default 9). Entries are written in sorted order.
 */
export function buildZip(files, opts = {}) {
  const level = opts.level ?? 9;
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files);
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const tree = {};
  for (const [name, v] of entries) {
    const data = toU8(v);
    let lv = level;
    if (data.length < 64 || STORE.test(name)) lv = 0;
    else if (/\.png$/i.test(name)) {
      // PNG is deflate already, but the encoders in the data pipeline are not always optimal: keep the smaller of both
      lv = deflateSync(data, { level: 9 }).length < data.length * 0.97 ? level : 0;
    }
    tree[name] = [data, { level: lv, mtime: ZIP_MTIME }];
  }
  return zipSync(tree, { level, mtime: ZIP_MTIME });
}

/** the asset pack embedded into the HTML (same writer) */
export const packFiles = (files, opts) => buildZip(files, opts);

/** parse the central directory of a zip (no zip64) */
export function zipEntryStats(zip) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let e = zip.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zipEntryStats: not a zip');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out = [];
  const td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zipEntryStats: bad central directory');
    const method = dv.getUint16(p + 10, true), packed = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    out.push({ name: td.decode(zip.subarray(p + 46, p + 46 + nl)), size, packed, method });
    p += 46 + nl + xl + cl;
  }
  return out;
}
