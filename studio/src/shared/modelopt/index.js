// Game-agnostic model detail reduction (extracted from DieLoop Model Lab, src/shared/modelopt).  Pure JS + the meshoptimizer WASM
// (editor / node only: the ad runtime never imports this).  The model byte format is a codec injected by the game (see codecs/dlm1.js):
//
//   codec = { id, decode(u8) -> mesh, encode(srcU8, tris: Int32Array, partCounts: number[]) -> u8 }
//   mesh  = { nTri, nVert, position: Float32Array (xyz), index, parts: [{tri0, triCount}], uv?: Float32Array (2/vert),
//             skinIndex?, skinWeight?: Uint8Array (4/vert, weights sum 255) }
//
//   await ready
//   const r = simplifyModel(codec, bytes, 0.5)    // -> { bytes, reduced, stats }
//   const { bank: b2 } = await optimizedBank(bank, settings.modelDetail, { codec, resolve: modelsJsonResolver() })
//
// detail = share of the triangles to keep (1 = the input bytes, unchanged).  Per part: meshopt simplifyWithAttributes (uv [3,3],
// skin weights [1,1,1,1], error 0.02, LockBorder; a part that stays above 1.1x its target is redone in Permissive mode), vertices where the
// dominant bone changes are locked, parts <= 24 triangles are kept, bigger ones keep >= 12.
import { MeshoptSimplifier } from 'meshoptimizer';
import { deflateSync } from 'fflate';

export const ALGO = 'simplify-1';
export const ready = MeshoptSimplifier.ready;
export const supported = () => !!MeshoptSimplifier.supported;
export const MIN_DETAIL = 0.05;
export const DETAIL_PRESETS = [1, 0.75, 0.5, 0.25, 0.1];
export const clampDetail = (d) => (Number.isFinite(+d) ? Math.min(1, Math.max(MIN_DETAIL, +d)) : 1);
/** 'ok' | 'warn' | 'over' of a measured value against a budget (budgets per model kind are game data, see README) */
export const budgetStatus = (v, max) => (!(max > 0) || v <= max ? 'ok' : v <= max * 1.5 ? 'warn' : 'over');

const deflated = (b) => deflateSync(b, { level: 9 }).length;
const fnv = (u8) => { let x = 0x811c9dc5; for (let i = 0; i < u8.length; i++) { x ^= u8[i]; x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36) + ':' + u8.length; };
const cache = new Map();     // fnv(bytes)|detail|ALGO|codec -> result, at most 96 entries (oldest dropped)

/** reduce a model to `detail` of its triangles.  detail >= 1 (or no WASM) returns the input bytes; stats.reason says why. */
export function simplifyModel(codec, buf, detail) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const d = clampDetail(detail);
  const key = `${fnv(u8)}|${d}|${ALGO}|${codec.id}`;
  if (cache.has(key)) return cache.get(key);
  const a = codec.decode(u8);
  const base = { trisBefore: a.nTri, vertsBefore: a.nVert, bytesBefore: u8.length, detail: d };
  let res;
  if (d >= 1 || !supported()) {
    res = { bytes: u8, reduced: false, stats: { ...base, trisAfter: a.nTri, vertsAfter: a.nVert, bytesAfter: u8.length, deflatedBefore: null, deflatedAfter: null, error: 0, reason: d >= 1 ? 'detail 1' : 'meshoptimizer not supported' } };
  } else {
    const nV = a.nVert;
    const attrs = new Float32Array(nV * 6), lock = new Uint8Array(nV), dom = new Int16Array(nV).fill(-1);
    for (let v = 0; v < nV; v++) {
      if (a.uv) { attrs[v * 6] = a.uv[v * 2]; attrs[v * 6 + 1] = a.uv[v * 2 + 1]; }
      if (a.skinWeight) {
        let best = -1, bw = -1;
        for (let k = 0; k < 4; k++) { const w = a.skinWeight[v * 4 + k]; attrs[v * 6 + 2 + k] = w / 255; if (w > bw) { bw = w; best = a.skinIndex[v * 4 + k]; } }
        dom[v] = best;
      }
    }
    if (a.skinWeight) for (let t = 0; t < a.index.length; t += 3) {
      const i0 = a.index[t], i1 = a.index[t + 1], i2 = a.index[t + 2];
      if (dom[i0] !== dom[i1] || dom[i1] !== dom[i2]) { lock[i0] = lock[i1] = lock[i2] = 1; }
    }
    const tris = [], counts = [];
    let err = 0, permissive = 0;
    for (const p of a.parts) {
      const src = Uint32Array.from(a.index.subarray(p.tri0 * 3, (p.tri0 + p.triCount) * 3));
      if (p.triCount <= 24) { tris.push(...src); counts.push(p.triCount); continue; }
      const target = Math.min(src.length, Math.max(12, Math.round(p.triCount * d)) * 3);
      const run = (flags) => MeshoptSimplifier.simplifyWithAttributes(src, a.position, 3, attrs, 6, [3, 3, 1, 1, 1, 1], lock, target, 0.02, flags);
      let [out, e] = run(['LockBorder']);
      // strict keeps every uv / palette seam; when that stops well above the target, allow collapses across seams (same error bound)
      if (out.length > target * 1.1) { const r = run(['LockBorder', 'Permissive']); if (r[0].length < out.length) { [out, e] = r; permissive++; } }
      tris.push(...out); counts.push(out.length / 3); err = Math.max(err, e);
    }
    const bytes = codec.encode(u8, Int32Array.from(tris), counts);
    const b = codec.decode(bytes);                        // the runtime decoder must read it
    res = { bytes, reduced: b.nTri < a.nTri, stats: { ...base, trisAfter: b.nTri, vertsAfter: b.nVert, bytesAfter: bytes.length, deflatedBefore: deflated(u8), deflatedAfter: deflated(bytes), error: +err.toFixed(5), mode: permissive ? 'permissive' : 'strict', permissiveParts: permissive, reason: b.nTri < a.nTri ? '' : 'no triangle could be removed within the error bound' } };
  }
  cache.set(key, res);
  if (cache.size > 96) cache.delete(cache.keys().next().value);
  return res;
}

/** resolve(bank, id) -> bank path of a model, from an index json `{ models: { [id]: { file } } }` (the StudioCore `models/*.bin` convention) */
export const modelsJsonResolver = (indexPath = 'models/models.json', dir = 'models/') => async (bank, id) => {
  const index = await bank.json(indexPath);
  const m = index && index.models && index.models[id];
  return m ? dir + m.file : null;
};

const wanted = (detail) => Object.entries(detail || {}).filter(([, v]) => clampDetail(v) < 1);
const copyBank = (bank) => new bank.constructor(new Map(bank.files), bank.baseUrl, { urlMode: bank.urlMode, index: bank.index });

/**
 * AssetBank copy for the export: the file of every model with detail < 1 holds the reduced bytes.
 * @param bank AssetBank   @param detail { [modelId]: number } (settings.modelDetail)   @param opts { codec, resolve(bank, id) -> path|null }
 * @returns {Promise<{bank, applied:[{id, stats}]}>}
 */
export async function optimizedBank(bank, detail, { codec, resolve }) {
  const ids = wanted(detail);
  if (!ids.length) return { bank, applied: [] };
  await ready;
  const out = copyBank(bank);
  const applied = [];
  for (const [id, v] of ids) {
    const p = await resolve(bank, id);
    if (!p) continue;
    const r = simplifyModel(codec, await bank.bytes(p), v);
    out.files.set(p, r.bytes);
    applied.push({ id, stats: r.stats });
  }
  return { bank: out, applied };
}

/** same as optimizedBank() but synchronous: the reduced bytes are made when the runtime asks for a model (bank.bytes(), the playtest path) */
export function lazyOptimizedBank(bank, detail, { codec, resolve }) {
  const want = wanted(detail);
  if (!want.length) return bank;
  const out = copyBank(bank);
  const plain = out.bytes.bind(out);
  let byFile = null;
  out.bytes = async (p) => {
    if (!byFile) {
      byFile = new Map();
      for (const [id, v] of want) { const f = await resolve(bank, id); if (f) byFile.set(f, v); }
    }
    if (!byFile.has(p)) return plain(p);
    await ready;
    return simplifyModel(codec, await bank.bytes(p), byFile.get(p)).bytes;
  };
  return out;
}

// ------------------------------------------------------------------------------------------------------------------------------------ host glue
// GameAdapter.modelOptimize = { codec, resolve?(bank, id) (default modelsJsonResolver()), models(editor) -> [{id, kind?, label?}], budgets?: {kind: {tris, bytes}} }
const optsOf = (M) => ({ codec: M.codec, resolve: M.resolve || modelsJsonResolver() });
/** the bank an export should pack: reduced models when the game supports it and settings.modelDetail asks for it, else `bank` itself */
export async function bankForExport(adapter, bank, settings) {
  const M = adapter && adapter.modelOptimize, d = settings && settings.modelDetail;
  return M && d ? (await optimizedBank(bank, d, optsOf(M))).bank : bank;
}
/** same for the editor playtest (synchronous, reduced on first use) */
export function bankForPlaytest(adapter, bank, settings) {
  const M = adapter && adapter.modelOptimize, d = settings && settings.modelDetail;
  return M && d && bank ? lazyOptimizedBank(bank, d, optsOf(M)) : bank;
}
