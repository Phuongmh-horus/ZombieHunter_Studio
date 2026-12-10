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
//   settings.modelGlobal ({ detail } | { fit: 'budget' }) covers every listed model without an own entry: planDetail(), fitDetail(), globalDetail() below.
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
const cache = new Map();     // fnv(bytes)|detail|ALGO|codec -> result, at most 256 entries (oldest dropped)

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
  if (cache.size > 256) cache.delete(cache.keys().next().value);
  return res;
}

/** resolve(bank, id) -> bank path of a model, from an index json `{ models: { [id]: { file } } }` (the StudioCore `models/*.bin` convention) */
export const modelsJsonResolver = (indexPath = 'models/models.json', dir = 'models/') => async (bank, id) => {
  const index = await bank.json(indexPath);
  const m = index && index.models && index.models[id];
  return m ? dir + m.file : null;
};

// ------------------------------------------------------------------------------------------------------------------------------------ global setting + fit to budget
// settings.modelGlobal = { detail: 0.05..1 } | { fit: 'budget' }: ONE setting for every listed model that has no entry of its own in settings.modelDetail.
//   { detail }          the same share of triangles for every model
//   { fit: 'budget' }   per model the smallest reduction that brings it under the TRIANGLE budget of its kind (modelOptimize.budgets[kind].tris); a model already in budget stays
//                       untouched, a model whose kind has no budget stays untouched, the floor is FIT_FLOOR (a model still over budget there is reported, not destroyed)
export const FIT_FLOOR = 0.1;
export const FIT_STEPS = 4;                                  // corrections after the first guess
export const GLOBAL_PRESETS = { orig: null, balanced: { detail: 0.75 }, small: { detail: 0.5 }, tiny: { detail: 0.25 }, budget: { fit: 'budget' } };
/** normalise a stored value: null (= nothing) | { detail } (< 1) | { fit: 'budget' } */
export function cleanGlobal(g) {
  if (!g || typeof g !== 'object') return null;
  if (g.fit === 'budget') return { fit: 'budget' };
  const d = clampDetail(g.detail);
  return d < 1 ? { detail: d } : null;
}
export const sameGlobal = (a, b) => JSON.stringify(cleanGlobal(a)) === JSON.stringify(cleanGlobal(b));
/** what to write under settings.modelDetail[id] for a model the user set to `d`: a reduction, or an explicit 1 while a global setting would otherwise reduce it ("this one stays at full detail"), else nothing */
export const detailEntry = (d, settings) => { const c = clampDetail(d); return c < 1 ? c : settings && cleanGlobal(settings.modelGlobal) ? 1 : undefined; };

const fitCache = new Map();  // fnv(bytes)|target|floor|ALGO|codec -> result, at most 256 entries
const round3 = (x) => Math.round(x * 1000) / 1000;
/**
 * the largest detail (smallest reduction) that brings a model to `targetTris` triangles or fewer.  The plain ratio target / triangles is the first guess; the measured result
 * corrects it (at most FIT_STEPS times: down while over, up / bisect while far under).  Deterministic, built on simplifyModel (the same bytes the export packs).
 * @returns {{ detail:number, tris:number, over:boolean, steps:number, result:object }} over = still above the target at the floor (or no WASM)
 */
export function fitDetail(codec, buf, targetTris, { floor = FIT_FLOOR } = {}) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const key = `${fnv(u8)}|${targetTris}|${floor}|${ALGO}|${codec.id}`;
  if (fitCache.has(key)) return fitCache.get(key);
  const full = simplifyModel(codec, u8, 1), n = full.stats.trisBefore;
  let res;
  if (!(targetTris > 0) || n <= targetTris) res = { detail: 1, tris: n, over: false, steps: 0, result: full };
  else if (!supported()) res = { detail: 1, tris: n, over: true, steps: 0, result: full };
  else {
    const lowest = Math.max(MIN_DETAIL, floor), seen = new Set();
    let d = Math.min(1, Math.max(lowest, round3(targetTris / n))), pass = null, fail = null, steps = 0;
    for (let i = 0; i <= FIT_STEPS && !seen.has(d); i++) {
      seen.add(d); steps = i;
      const r = simplifyModel(codec, u8, d), tris = r.stats.trisAfter;
      if (tris <= targetTris) { if (!pass || d > pass.d) pass = { d, tris, r }; if (tris >= targetTris * 0.92) break; }
      else { if (!fail || d < fail.d) fail = { d, tris }; if (d <= lowest) break; }
      let next;
      if (pass && fail) { if (fail.d - pass.d < 0.01) break; next = (pass.d + fail.d) / 2; }
      else if (pass) next = d * targetTris / Math.max(1, tris);                  // far under the target: try more detail
      else next = d * targetTris / tris * 0.97;                                  // over: the ratio of what is left, with a margin
      d = Math.min(1, Math.max(lowest, round3(next)));
    }
    if (pass) res = { detail: pass.d, tris: pass.tris, over: false, steps, result: pass.r };
    else { const r = simplifyModel(codec, u8, lowest); res = { detail: lowest, tris: r.stats.trisAfter, over: r.stats.trisAfter > targetTris, steps, result: r }; }
  }
  fitCache.set(key, res);
  if (fitCache.size > 256) fitCache.delete(fitCache.keys().next().value);
  return res;
}

/** the detail the global setting gives one model (`M` = GameAdapter.modelOptimize, `kind` = the model's kind); 1 = untouched */
export function globalDetail(M, g, buf, kind) {
  const c = cleanGlobal(g);
  if (!c) return 1;
  if (c.detail) return c.detail;
  const b = M.budgets && kind && M.budgets[kind];
  return b && b.tris > 0 ? fitDetail(M.codec, buf, b.tris).detail : 1;
}

/** the listed models ([{id, kind?, label?}]); a game without models() or a throwing hook lists none (then a global setting has nothing to apply to) */
export function listModels(M, bank) {
  try { return (M && typeof M.models === 'function' && M.models({ assets: { bank } })) || []; } catch (e) { console.warn('modelOptimize.models', e); return []; }
}

const resolverOf = (M) => M.resolve || modelsJsonResolver();
const inBank = (bank, p) => !!p && (typeof bank.has !== 'function' || bank.has(p));

/**
 * file -> { id, detail() } of the models the settings reduce: an own entry (modelDetail[id], 1 included) wins over the global setting.
 * `detail()` is lazy: a fit to budget needs the bytes, so it is only worked out for a file that is really asked for.
 */
async function fileTable(M, bank, settings) {
  const own = (settings && settings.modelDetail) || {}, g = cleanGlobal(settings && settings.modelGlobal), resolve = resolverOf(M), out = new Map();
  for (const [id, v] of Object.entries(own)) {
    if (M.locked?.(id)) continue;
    const d = clampDetail(v), p = await resolve(bank, id);
    if (d < 1 && inBank(bank, p)) out.set(p, { id, detail: async () => d });
  }
  if (g) {
    for (const m of listModels(M, bank)) {
      if (M.locked?.(m.id) || Object.prototype.hasOwnProperty.call(own, m.id)) continue;           // own entry (even 1) wins
      const p = await resolve(bank, m.id);
      if (!inBank(bank, p)) continue;
      out.set(p, { id: m.id, detail: async () => globalDetail(M, g, await bank.bytes(p), m.kind) });
    }
  }
  return out;
}

/** { [modelId]: detail } for the models the settings reduce (< 1 only): own entries + the global setting over the listed models */
export async function planDetail(M, bank, settings) {
  const table = await fileTable(M, bank, settings), plan = {};
  if (table.size) await ready;
  for (const [, e] of table) { const d = await e.detail(); if (d < 1) plan[e.id] = d; }
  return plan;
}

const copyBank = (bank) => new bank.constructor(new Map(bank.files), bank.baseUrl, { urlMode: bank.urlMode, index: bank.index });
const settingsOf = (detail, global) => ({ modelDetail: detail, modelGlobal: global });

/**
 * AssetBank copy for the export: the file of every model with detail < 1 holds the reduced bytes.
 * @param bank AssetBank   @param detail { [modelId]: number } (settings.modelDetail)
 * @param opts { codec, resolve(bank, id) -> path|null, global?: settings.modelGlobal, models?, budgets? (= GameAdapter.modelOptimize) }
 * @returns {Promise<{bank, applied:[{id, stats}]}>}
 */
export async function optimizedBank(bank, detail, opts) {
  const table = await fileTable(opts, bank, settingsOf(detail, opts.global));
  if (!table.size) return { bank, applied: [] };
  await ready;
  const out = copyBank(bank), applied = [];
  for (const [p, e] of table) {
    const d = await e.detail();
    if (d >= 1) continue;
    const r = simplifyModel(opts.codec, await bank.bytes(p), d);
    out.files.set(p, r.bytes);
    applied.push({ id: e.id, stats: r.stats });
  }
  return applied.length ? { bank: out, applied } : { bank, applied };
}

/** same as optimizedBank() but synchronous: the reduced bytes are made when the runtime asks for a model (bank.bytes(), the playtest path) */
export function lazyOptimizedBank(bank, detail, opts) {
  const s = settingsOf(detail, opts.global);
  if (!wantsAny(s)) return bank;
  const out = copyBank(bank), plain = out.bytes.bind(out);
  let table = null;
  out.bytes = async (p) => {
    if (!table) table = await fileTable(opts, bank, s);
    const e = table.get(p);
    if (!e) return plain(p);
    await ready;
    const d = await e.detail();
    return d < 1 ? simplifyModel(opts.codec, await bank.bytes(p), d).bytes : plain(p);
  };
  return out;
}
const wantsAny = (s) => !!cleanGlobal(s.modelGlobal) || Object.values(s.modelDetail || {}).some((v) => clampDetail(v) < 1);

// ------------------------------------------------------------------------------------------------------------------------------------ host glue
// GameAdapter.modelOptimize = { codec, resolve?(bank, id) (default modelsJsonResolver()), models(editor) -> [{id, kind?, label?}], budgets?: {kind: {tris, bytes}} }
const optsOf = (M, global) => ({ codec: M.codec, resolve: resolverOf(M), models: M.models, locked: M.locked, budgets: M.budgets, global });
/** the bank an export should pack: reduced models when the game supports it and settings.modelDetail / modelGlobal ask for it, else `bank` itself */
export async function bankForExport(adapter, bank, settings) {
  const M = adapter && adapter.modelOptimize, s = settings || {};
  return M && bank && wantsAny(s) ? (await optimizedBank(bank, s.modelDetail, optsOf(M, s.modelGlobal))).bank : bank;
}
/** same for the editor playtest (synchronous, reduced on first use) */
export function bankForPlaytest(adapter, bank, settings) {
  const M = adapter && adapter.modelOptimize, s = settings || {};
  return M && bank && wantsAny(s) ? lazyOptimizedBank(bank, s.modelDetail, optsOf(M, s.modelGlobal)) : bank;
}
