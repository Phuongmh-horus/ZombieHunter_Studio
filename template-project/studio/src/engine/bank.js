// AssetBank — a tiny virtual file system for game data. Paths are relative to /data (e.g. 'sprites/x.webp', 'models/MC_char_map1.bin').
// Backed by (a) a zip pack (export + editor build; fflate), (b) a base URL (dev server) or (c) an in-memory Map / plain object (tests, Node).
// Node-only helpers (AssetBank.fromDir) live in ./bank-node.js so that the browser bundle stays free of `fs`.
import { unzipSync } from 'fflate';

const MIME = {
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  json: 'application/json', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', bin: 'application/octet-stream',
};
const ext = (p) => p.slice(p.lastIndexOf('.') + 1).toLowerCase();
export const mimeOf = (p) => MIME[ext(p)] || 'application/octet-stream';

export function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}

const toU8 = (v) => {
  if (v instanceof Uint8Array) return v;
  if (typeof v === 'string') return new TextEncoder().encode(v);
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  throw new Error('AssetBank: unsupported file value (expected Uint8Array | ArrayBuffer | string)');
};

export class AssetBank {
  /**
   * @param {Map<string,Uint8Array>} files
   * @param {string|null} baseUrl  when set, missing files are fetched from `baseUrl + path` (dev server)
   * @param {{urlMode?:'blob'|'data'}} [opts]  urlMode: what `url()` returns. 'blob' (default) = object URLs, 'data' = data: URLs
   *   (for webviews that block blob:). `url()` falls back to data: URLs on its own when object URLs are unavailable.
   */
  constructor(files = new Map(), baseUrl = null, opts = {}) {
    this.files = files;
    this.baseUrl = baseUrl;
    this.urlMode = opts.urlMode === 'data' ? 'data' : 'blob';
    /** server mode: Map<path, size> of the files the base URL serves (not loaded yet); has/list/paths/size see them */
    this.index = opts.index instanceof Map ? opts.index : null;
    /** when a Set: every path asked for through bytes()/bytesSync()/json()/blob()/url() is added (recording banks for tests / the exporter) */
    this.requested = null;
    /** paths that were asked for and are not in the bank (always collected: a non-empty Set after a run means a packaging bug) */
    this.missing = new Set();
    this._json = new Map();
    this._urls = new Map();
    this._pending = new Map();
  }
  static fromZip(u8, opts) {
    const o = unzipSync(u8);
    const m = new Map();
    for (const k of Object.keys(o)) if (!k.endsWith('/')) m.set(k, o[k]);
    return new AssetBank(m, null, opts);
  }
  static fromBase64Zip(b64, opts) { return AssetBank.fromZip(b64ToBytes(b64), opts); }
  /** server mode: base URL + { path: size } index of every served file */
  static fromServer(baseUrl, index, opts = {}) { return AssetBank.fromUrl(baseUrl, { ...opts, index: new Map(Object.entries(index || {})) }); }
  static fromUrl(baseUrl, opts) { return new AssetBank(new Map(), baseUrl.endsWith('/') ? baseUrl : baseUrl + '/', opts); }
  /** from a Map<path, bytes> or a plain object { path: Uint8Array | ArrayBuffer | string } (strings are UTF-8 encoded) */
  static fromFiles(src, opts) {
    const m = new Map();
    const entries = src instanceof Map ? src.entries() : Object.entries(src || {});
    for (const [k, v] of entries) m.set(String(k).replace(/^\/+/, ''), toU8(v));
    return new AssetBank(m, null, opts);
  }

  has(path) { return this.files.has(path) || !!(this.index && this.index.has(path)); }
  _keys() { return this.index ? [...new Set([...this.files.keys(), ...this.index.keys()])] : [...this.files.keys()]; }
  list(prefix = '') { return this._keys().filter((k) => k.startsWith(prefix)); }
  paths() { return this._keys().sort(); }
  size(path) { const f = this.files.get(path); return f ? f.length : this.index && this.index.has(path) ? this.index.get(path) : -1; }
  set(path, bytes) {
    this.files.set(path, toU8(bytes)); this._json.delete(path);
    const u = this._urls.get(path);
    if (u) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); this._urls.delete(path); }
  }
  delete(path) { this.files.delete(path); this._json.delete(path); const u = this._urls.get(path); if (u && u.startsWith('blob:')) URL.revokeObjectURL(u); this._urls.delete(path); }
  /** new in-memory bank holding only `paths` (missing paths are ignored); shares the byte arrays */
  subset(paths) {
    const m = new Map();
    for (const p of paths) { const f = this.files.get(p); if (f) m.set(p, f); }
    return new AssetBank(m, null, { urlMode: this.urlMode });
  }
  /** start / stop recording the requested paths (returns the Set) */
  record(on = true) { this.requested = on ? new Set() : null; return this.requested; }

  async bytes(path) {
    if (this.requested) this.requested.add(path);
    const f = this.files.get(path);
    if (f) return f;
    if (this.baseUrl) {
      let p = this._pending.get(path);
      if (!p) {
        p = fetch(this.baseUrl + path).then((r) => { if (!r.ok) throw new Error(`AssetBank: ${path} → HTTP ${r.status}`); return r.arrayBuffer(); })
          .then((ab) => { const u8 = new Uint8Array(ab); this.files.set(path, u8); this._pending.delete(path); return u8; });
        this._pending.set(path, p);
      }
      return p;
    }
    this.missing.add(path);
    throw new Error('AssetBank: missing ' + path);
  }
  bytesSync(path) {
    if (this.requested) this.requested.add(path);
    const f = this.files.get(path);
    if (!f) { this.missing.add(path); throw new Error('AssetBank: not loaded ' + path); }
    return f;
  }
  async json(path) {
    if (this._json.has(path)) return this._json.get(path);
    const u8 = await this.bytes(path);
    const j = JSON.parse(new TextDecoder().decode(u8));
    this._json.set(path, j);
    return j;
  }
  async blob(path, mime) { return new Blob([await this.bytes(path)], { type: mime || mimeOf(path) }); }
  /** URL usable in <img src> / CSS url(): an object URL ('blob' mode) or a data: URL ('data' mode, or when object URLs are unavailable) */
  async url(path, mime) {
    let u = this._urls.get(path);
    if (u) return u;
    const type = mime || mimeOf(path);
    if (this.urlMode !== 'data' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try { u = URL.createObjectURL(await this.blob(path, type)); } catch (e) { u = null; }
    }
    if (!u) u = `data:${type};base64,${bytesToB64(await this.bytes(path))}`;
    this._urls.set(path, u);
    return u;
  }
  totalBytes() { let n = 0; for (const v of this.files.values()) n += v.length; return n; }
}
