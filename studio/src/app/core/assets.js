// Data pack of the studio: the asset bank (embedded zip in the single-file build, or a URL in dev). Game documents (models, sprites, audio ...) are read from
// `assets.bank`; the shipped stages are `levels/<id>.json`. Game specific catalogues (item catalogue, rules) are loaded by the game modules from the same bank.
import { AssetBank } from '../../engine/bank.js';
import { deepClone } from './util.js';

export class Assets {
  constructor(bank, levelIds) {
    this.bank = bank;
    this.levelIds = levelIds;            // ['1', '2', ... '75'] sorted numerically
    this.manifest = null;                // data pack manifest (build/datapack.mjs): { categories: { id: { files, bytes, packed } }, ... }
    this._levelJson = new Map();
  }
  /** shipped stages: [{ id, name, file }] */
  templates() { return this.levelIds.map((id) => ({ id, name: `Stage ${id}`, file: `levels/${id}.json` })); }
  /** raw JSON of a shipped stage (a fresh deep copy each call) */
  async templateJson(id) {
    const path = `levels/${id}.json`;
    if (!this._levelJson.has(path)) this._levelJson.set(path, await this.bank.json(path));
    return deepClone(this._levelJson.get(path));
  }
  /** URL usable in <img src> / fetch for any bank path (object URL, cached by the bank) */
  url(path) { return this.bank.url(path); }
  has(path) { return this.bank.has(path); }
}

const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const numeric = (a, b) => (+a - +b) || String(a).localeCompare(String(b));

/**
 * Loads the data pack.
 * - single-file build: `<script id="sc-data" type="text/plain">base64 zip</script>`
 * - dev: `?data=/data` (or window.__GG_DATA_URL__) -> files are fetched on demand from that base URL (needs `levels/index.json` = ["1","2",...])
 */
export async function loadAssets({ onProgress = () => {} } = {}) {
  let bank;
  const el = typeof document !== 'undefined' && document.getElementById('sc-data');
  const url = (typeof window !== 'undefined' && (window.__GG_DATA_URL__ || new URLSearchParams(location.search).get('data'))) || null;
  onProgress(0.05, 'unzip');
  if (el && el.textContent.trim()) {
    const u8 = b64(el.textContent.trim());
    el.textContent = '';                       // free the big string
    await new Promise((r) => setTimeout(r, 0));
    bank = AssetBank.fromZip(u8);
  } else if (url) {
    // server mode (tools/studio-server.mjs): the index lists every served file so has()/paths() work before the bytes are fetched
    const base = url.endsWith('/') ? url : url + '/';
    let index = null;
    try { const r = await fetch(base + 'bank-index.json'); if (r.ok) index = await r.json(); } catch (e) { /* plain dev server: no index */ }
    bank = index ? AssetBank.fromServer(base, index) : AssetBank.fromUrl(base);
  }
  else throw new Error('No data pack: the page has neither #sc-data nor ?data=<url>');
  onProgress(0.5, 'docs');
  let ids = bank.paths().map((p) => /^levels\/([^/]+)\.json$/.exec(p)).filter(Boolean).map((m) => m[1]).filter((x) => x !== 'index');
  if (!ids.length) { try { ids = await bank.json('levels/index.json'); } catch (e) { ids = []; } }
  const A = new Assets(bank, ids.sort(numeric));
  if (!bank.index || bank.has('pack.manifest.json')) try { A.manifest = await bank.json('pack.manifest.json'); } catch (e) { /* dev bank without a manifest */ }
  // Offline packs can store identical Unity assets once while preserving every library path.
  for (const [alias, canonical] of Object.entries(A.manifest?.aliases || {})) {
    if (!bank.has(alias) && bank.files.has(canonical)) bank.files.set(alias, bank.files.get(canonical));
  }
  onProgress(1, 'ready');
  return A;
}
