// Optimize module, the pure part (no DOM, no editor: node tests import this file). Everything here turns the report of the real exporter
// (exportPlayable().report, the same one the Publish panel measures) into what the panel shows:
//   buildRows(report)          -> one row per file of THIS build, with its bytes inside the finished html (packed bytes x the base64 / base85 factor)
//   categoryTotals(report)     -> code / models / textures / audio / vfx / map / ui / other, summing exactly to the html bytes
//   budgetState(bytes, ...)    -> OK / near / over against 5,000,000 bytes (AGENTS.md 2.2) and each network's own limit
//   presets, presetPatches     -> the shared asset settings a preset writes (one undo step), presetState reads them back
//   estimateTotal, rowSaving   -> bytes saved by a change, computed from the measured numbers (labelled "estimate" in the UI)
// The only hard size rule is the final build (BUDGET_BYTES); every per-asset number below is a hint, never a gate.

export const BUDGET_BYTES = 5000000;          // AGENTS.md 2.2: the final playable build must stay below 5,000,000 bytes (decimal)
export const NEAR_RATIO = 0.9;                // 'near' = within 10 % of a limit
export const KINDS = Object.freeze(['models', 'textures', 'audio', 'vfx', 'map', 'ui', 'other']);
export const CATEGORIES = Object.freeze(['code', ...KINDS]);

const AUDIO_EXT = /\.(mp3|ogg|wav|m4a|opus|aac)$/i;
const IMAGE_EXT = /\.(webp|png|jpe?g|gif|avif)$/i;
const MESH_EXT = /\.(zmesh|glb|gltf|fbx|obj|bin)$/i;

/** the lossless tier is never rewritten (neither on disk nor in the build): rows of it offer no re-encode */
export const LOSSLESS_TIER = 'original';
/** tier folder of a bank path (unity/lite/textures/x.webp -> 'lite'); '' for files outside the tiers */
export function tierOf(path) {
  const m = /(?:^|\/)(original|production|lite|ad)\//.exec(String(path));
  return m ? m[1] : '';
}
export const baseName = (path) => String(path).split('/').pop();

/** kind + sub-kind of a bank path, by where the file lives and its type (game agnostic: the folder names of the Unity conversion and the usual extensions) */
export function kindOf(path) {
  const p = String(path);
  if (p === 'level.json') return { kind: 'other', sub: 'level' };
  if (AUDIO_EXT.test(p)) return { kind: 'audio', sub: 'clip' };
  if (/(^|\/)audio\.json$/.test(p)) return { kind: 'audio', sub: 'index' };
  if (/(^|\/)vfx\//.test(p)) return { kind: 'vfx', sub: IMAGE_EXT.test(p) ? 'image' : 'doc' };
  if (/(^|\/)scenes\//.test(p)) return { kind: 'map', sub: 'scene' };
  if (/(^|\/)lightmaps\//.test(p)) return { kind: 'map', sub: 'lightmap' };
  if (/(^|\/)(fxui|ui|sprites)\//.test(p) || /(^|\/)fxui\.json$/.test(p)) return { kind: 'ui', sub: IMAGE_EXT.test(p) ? 'image' : 'doc' };
  if (/\.woff2?$/i.test(p)) return { kind: 'ui', sub: 'font' };
  if (/(^|\/)clips\//.test(p)) return { kind: 'models', sub: 'clip' };
  if (/(^|\/)meshes\//.test(p) || MESH_EXT.test(p)) return { kind: 'models', sub: 'mesh' };
  if (/(^|\/)models\/[^/]*\.json$/.test(p)) return { kind: 'models', sub: 'doc' };
  if (IMAGE_EXT.test(p)) return { kind: 'textures', sub: 'image' };
  return { kind: 'other', sub: 'data' };
}

/** build bytes of a stored byte -> the html carries the zip as base64 (x4/3) or base85 (x5/4): measured from the breakdown, not assumed */
export function packFactor(report) {
  const pack = report && report.breakdown && report.breakdown[2];
  return pack && pack.raw > 0 && pack.bytes > 0 ? pack.bytes / pack.raw : 1;
}

/**
 * One row per file of the build: { path, name, kind, sub, tier, raw, packed, bytes, share }.
 * `packed` = bytes inside the zip, `bytes` = what it adds to the finished file (packed x factor), `share` = bytes / the build's total.
 * `complete` is false when the report listed fewer files than it counted (the report was made with a small `reportTop`).
 */
export function buildRows(report) {
  const top = (report && report.assets && report.assets.top) || [];
  const f = packFactor(report), total = totalOf(report) || 1;
  const rows = top.map((a) => {
    const k = kindOf(a.path), packed = a.packed ?? a.bytes ?? 0, bytes = Math.round(packed * f);
    return { path: a.path, name: baseName(a.path), kind: k.kind, sub: k.sub, tier: tierOf(a.path), raw: a.bytes ?? 0, packed, bytes, share: bytes / total };
  });
  rows.complete = !report || !report.assets || !(report.assets.count > top.length);
  return rows;
}

/** the html bytes: the sum of the breakdown parts (shell + config + asset pack + runtime [+ tracking / profiler]) */
export function totalOf(report) {
  const b = (report && report.breakdown) || [];
  return b.length ? b.reduce((n, x) => n + (x.bytes || 0), 0) : (report && (report.htmlBytes || report.totalBytes)) || 0;
}

/**
 * Bytes of the finished html per category. `code` = everything that is not the asset pack (shell, config, runtime, tracking), the asset categories are the
 * rows' bytes, and `other` also takes what the zip adds around the files (headers, the base64 wrapper), so the categories add up to `total` exactly.
 */
export function categoryTotals(report, rows = buildRows(report)) {
  const b = (report && report.breakdown) || [];
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  b.forEach((x, i) => { if (i !== 2) out.code += x.bytes || 0; });
  let assets = 0;
  for (const r of rows) { out[r.kind] += r.bytes; assets += r.bytes; }
  const pack = b[2] ? b[2].bytes || 0 : 0;
  out.other += Math.max(0, pack - assets);          // zip headers + wrapper; never negative
  const total = Object.values(out).reduce((n, v) => n + v, 0);
  return { ...out, total, count: rows.length, byKind: kindStats(rows) };
}
/** per kind: file count and bytes (also the sub-kinds), for the "why is it big" lines */
export function kindStats(rows) {
  const o = {};
  for (const r of rows) { const e = o[r.kind] || (o[r.kind] = { count: 0, bytes: 0, subs: {} }); e.count++; e.bytes += r.bytes; const s = e.subs[r.sub] || (e.subs[r.sub] = { count: 0, bytes: 0 }); s.count++; s.bytes += r.bytes; }
  return o;
}

/** 'ok' | 'near' | 'over'. The hard rule is strict: a build of exactly `limit` bytes is already over ("< 5 MB"). */
export function levelOf(bytes, limit) {
  if (!(limit > 0)) return 'ok';
  return bytes >= limit ? 'over' : bytes >= limit * NEAR_RATIO ? 'near' : 'ok';
}
/**
 * Budget against the universal 5,000,000 bytes and every network's own limit.
 * @param bytes   measured size of the build (the single html of the generic profile)
 * @param o.networks  report.js networkRows() rows ({ id, name, limit, basis, warnBytes }) or profile summaries ({ maxBytes, limitBasis })
 * @param o.measured  { [networkId]: bytes } for the networks the Publish panel already measured on their own basis (exact); the rest are estimated from `bytes`
 */
export function budgetState(bytes, { limit = BUDGET_BYTES, networks = [], measured = {} } = {}) {
  const state = levelOf(bytes, limit);
  const lim = (n) => (n.maxBytes ?? n.limit ?? 0);                     // networkRows() rows say `limit` / `basis`, the profiles `maxBytes` / `limitBasis`
  const nets = networks.filter((n) => n && lim(n) > 0).map((n) => {
    const exact = Number.isFinite(measured[n.id]), v = exact ? measured[n.id] : bytes;
    return { id: n.id, name: n.name || n.id, limit: lim(n), basis: n.limitBasis || n.basis || 'file', bytes: v, exact, state: levelOf(v, lim(n)), advisory: n.warnBytes > 0 && v > n.warnBytes ? n.warnBytes : 0 };
  });
  return { bytes, limit, state, over: state === 'over', ratio: limit ? bytes / limit : 0, remaining: limit - bytes, mustSave: Math.max(0, bytes - limit + 1), networks: nets, networksOver: nets.filter((n) => n.state === 'over').length };
}

// ------------------------------------------------------------------------------------------------------------------------------------ table
export const SORT_KEYS = Object.freeze(['name', 'kind', 'tier', 'bytes', 'share']);
/** filter by kind ('all' | a kind) and a search text (substring of the path, case-insensitive) */
export function filterRows(rows, { kind = 'all', q = '' } = {}) {
  const s = String(q || '').trim().toLowerCase();
  return rows.filter((r) => (kind === 'all' || r.kind === kind) && (!s || r.path.toLowerCase().includes(s)));
}
/** sorted copy; ties fall back to the path so the order is stable */
export function sortRows(rows, key = 'bytes', dir = 'desc') {
  const k = SORT_KEYS.includes(key) ? key : 'bytes', sign = dir === 'asc' ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const x = k === 'share' ? a.bytes : a[k], y = k === 'share' ? b.bytes : b[k];
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y));
    return c ? c * sign : a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });
}

// ------------------------------------------------------------------------------------------------------------------------------------ presets
/**
 * The three presets of the panel, built from the Assets module's own tables (`images` = IMAGE_PRESETS, `audio` = AUDIO_PRESETS of assets/fx.js) so a preset written here
 * reads as "Balanced / Tiny" in the Assets panel too. A preset writes settings.assetGlobal (image + audio), settings.quality.assetTier and, for 'quality', clears the model detail (own entries and the global setting).
 * `price` = the i18n key of what the player pays.
 */
export function buildPresets(images, audio) {
  return [
    { id: 'quality', tier: 'ad', image: images.orig ?? null, audio: audio.orig ?? null, clearDetail: true, price: 'opt.preset.quality.price' },
    { id: 'balanced', tier: 'ad', image: images.balanced, audio: audio.balanced, clearDetail: false, price: 'opt.preset.balanced.price' },
    { id: 'smallest', tier: 'lite', image: images.tiny, audio: audio.tiny, clearDetail: false, price: 'opt.preset.smallest.price' },
  ];
}
/** the tier the module assumes when a game says nothing; a game whose default tier is another one passes it as `def` (GameAdapter.defaultSettings().quality.assetTier) */
export const DEFAULT_TIER = 'ad';
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const tierOfSettings = (settings, def = DEFAULT_TIER) => (settings && settings.quality && settings.quality.assetTier) || def;
/** the tier a preset stands for: 'quality' / 'balanced' keep the game's default tier (`def`), 'smallest' is lite */
export const presetTier = (preset, def = DEFAULT_TIER) => (preset.tier === DEFAULT_TIER ? def : preset.tier);
/** the value of settings.quality.assetTier for a tier (undefined = the key is left out, only when both the tier and the game's default are the module's default) */
export const tierValue = (tier, def = DEFAULT_TIER) => (tier === DEFAULT_TIER && def === DEFAULT_TIER ? undefined : tier);
/** which preset the settings match exactly ('custom' when none; 'none' = nothing set at all and the default tier) */
export function presetState(settings, presets, def = DEFAULT_TIER) {
  const g = (settings && settings.assetGlobal) || {}, tier = tierOfSettings(settings, def);
  const hit = presets.find((p) => presetTier(p, def) === tier && same(g.image, p.image) && same(g.audio, p.audio) && (!p.clearDetail || !(settings && (settings.modelDetail || settings.modelGlobal))));
  if (hit) return hit.id;
  return !g.image && !g.audio && tier === def ? 'quality' : 'custom';
}
/** the settings paths a preset writes: [{ path, value }] (value undefined = remove the key); only what differs from `settings` */
export function presetPatches(settings, preset, def = DEFAULT_TIER) {
  const s = settings || {}, ops = [], g = { ...(s.assetGlobal || {}) };
  if (preset.image) g.image = preset.image; else delete g.image;
  if (preset.audio) g.audio = preset.audio; else delete g.audio;
  const gv = Object.keys(g).length ? g : undefined;
  if (!same(s.assetGlobal, gv)) ops.push({ path: 'assetGlobal', value: gv });
  const tv = tierValue(presetTier(preset, def), def);
  if (!same(s.quality && s.quality.assetTier, tv)) ops.push({ path: 'quality.assetTier', value: tv });
  if (preset.clearDetail && s.modelDetail && Object.keys(s.modelDetail).length) ops.push({ path: 'modelDetail', value: undefined });
  if (preset.clearDetail && s.modelGlobal) ops.push({ path: 'modelGlobal', value: undefined });
  return ops;
}
/** apply patches to a plain settings object (node tests; the studio goes through editor.patch). Returns a new object. */
export function applyPatches(settings, ops) {
  const out = JSON.parse(JSON.stringify(settings || {}));
  for (const { path, value } of ops) {
    const keys = path.split('.');
    let o = out;
    for (let i = 0; i < keys.length - 1; i++) { if (value === undefined && !o[keys[i]]) { o = null; break; } o = o[keys[i]] = o[keys[i]] || {}; }
    if (!o) continue;
    const last = keys[keys.length - 1];
    if (value === undefined) delete o[last]; else o[last] = JSON.parse(JSON.stringify(value));
  }
  if (out.quality && !Object.keys(out.quality).length) delete out.quality;
  return out;
}

// ------------------------------------------------------------------------------------------------------------------------------------ savings
/** zip bytes a file costs besides its data: local header 30 + central entry 46 + the name twice */
export const zipEntryOverhead = (path) => 76 + 2 * String(path).length;

/** bytes saved (positive) or added (negative) in the finished build when a row's packed size changes to `newPacked` */
export function rowSaving(row, newPacked, factor = 1) {
  return Math.round((row.packed - newPacked) * factor);
}
/**
 * Estimated size of the build after a change set, from the measured numbers:
 *   resized  { [path]: newPacked }   files that stay with another stored size (re-encoded, reduced)
 *   removed  [path]                  files that leave the build
 *   added    { [path]: packed }      files that join it (another tier)
 * Returns { bytes, saved } (saved > 0 = smaller). Every stored byte costs `factor` bytes in the html; added / removed files also move their zip entry.
 */
export function estimateTotal({ total, rows, factor = 1, resized = {}, removed = [], added = {} }) {
  const byPath = new Map(rows.map((r) => [r.path, r]));
  let d = 0;
  for (const [p, np] of Object.entries(resized)) { const r = byPath.get(p); if (r) d += (np - r.packed) * factor; }
  for (const p of removed) { const r = byPath.get(p); if (r) d -= (r.packed + zipEntryOverhead(p)) * factor; }
  for (const [p, np] of Object.entries(added)) if (!byPath.has(p)) d += (np + zipEntryOverhead(p)) * factor;
  const bytes = Math.round(total + d);
  return { bytes, saved: total - bytes };
}

/** what the budget needs, as lines for the "why is it big" view: the biggest categories (not code) and files, with their share */
export function whyBig(report, rows = buildRows(report), n = 5) {
  const cat = categoryTotals(report, rows), total = cat.total || 1;
  const kinds = CATEGORIES.map((c) => ({ id: c, bytes: cat[c], share: cat[c] / total })).filter((x) => x.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  const files = sortRows(rows, 'bytes', 'desc').slice(0, n);
  return { total: cat.total, kinds, files, topKind: kinds[0] || null };
}

// ------------------------------------------------------------------------------------------------------------------------------------ row actions
export const IMAGE_QUICK = Object.freeze([{ id: 'q80', pref: { q: 80, scale: 1 } }, { id: 'q65', pref: { q: 65, scale: 1 } }, { id: 'half', pref: { q: 80, scale: 0.5 } }]);
export const AUDIO_QUICK = Object.freeze([{ id: 'mono48', pref: { gain: 1, mono: true, kbps: 48 } }, { id: 'mono24', pref: { gain: 1, mono: true, kbps: 24 } }, { id: 'mono12', pref: { gain: 1, mono: true, kbps: 12 } }]);
export const DETAIL_QUICK = Object.freeze([0.75, 0.5, 0.25]);

/**
 * What the dev can do with one row. `ctx` = { prefs: settings.assetPrefs, detail: settings.modelDetail, modelId (when Model Lab can reduce this mesh), isData(path), opus }
 * -> [{ id, kind: 'image' | 'audio' | 'detail', disabled?: reasonKey }]
 */
export function actionsFor(row, ctx = {}) {
  const out = [];
  if (ctx.mapDetail) return [{ id: 'mapDetail', kind: 'none', disabled: 'opt.why.mapDetail' }];
  if (ctx.fullQuality) return [{ id: 'fullQuality', kind: 'none', disabled: 'opt.why.zombieFull' }];
  if (row.tier === LOSSLESS_TIER) return [{ id: 'lossless', kind: 'none', disabled: 'opt.why.lossless' }];
  if (row.kind === 'textures' || row.kind === 'ui' && row.sub === 'image') {
    if (/\.(webp|png|jpe?g)$/i.test(row.path)) out.push({ id: 'image', kind: 'image', disabled: ctx.isData && ctx.isData(row.path) ? 'opt.why.dataImage' : undefined });
  } else if (row.kind === 'audio' && row.sub === 'clip') {
    out.push({ id: 'audio', kind: 'audio', disabled: ctx.opus === false ? 'opt.why.noOpus' : undefined });
  } else if (row.kind === 'models' && row.sub === 'mesh' && ctx.modelId) {
    out.push({ id: 'detail', kind: 'detail' });
  }
  return out;
}
/** has this row an edit of its own that a reset would remove */
export function hasOwnEdit(row, ctx = {}) {
  return !!((ctx.prefs && ctx.prefs[row.path]) || (ctx.modelId && ctx.detail && ctx.detail[ctx.modelId] != null));
}

// ------------------------------------------------------------------------------------------------------------------------------------ "exclude from build"
/**
 * Leaving files out is only safe when a setting the designer already owns makes the scenario not need them (music off, sound off). The set of files that really leaves the
 * build is MEASURED by asking the game's manifest again with that setting (before / after path lists): nothing is guessed from names, and a setting the game does not honour
 * yields an empty `dropped` (the UI says so). Required files are never offered for removal.
 * @returns {{ dropped: Row[], bytes: number, kept: number }}
 */
export function exclusionEffect(rows, afterFiles, factor = 1) {
  const keep = new Set(afterFiles);
  const dropped = rows.filter((r) => r.path !== 'level.json' && !keep.has(r.path));
  const bytes = Math.round(dropped.reduce((n, r) => n + r.packed + zipEntryOverhead(r.path), 0) * factor);
  return { dropped, bytes, kept: rows.length - dropped.length };
}
/** the settings an exclusion writes (each is an existing, undoable setting of Properties / Publish) */
export const EXCLUSIONS = Object.freeze([
  { id: 'bgm', path: 'audio.bgm', value: false, off: true },
  { id: 'sound', path: 'audio.enabled', value: false, off: true },
]);
/** settings object with an exclusion applied (copy), to hand to the game's assetManifest */
export function withExclusion(settings, ex) { return applyPatches(settings, [{ path: ex.path, value: ex.value }]); }

/** files that cannot be left out and why: [{ path, reason, dependents }] for the dependency list of a row */
export function requiredBy(path, { reasons = {}, refs = new Map() } = {}) {
  return { path, reason: reasons[path] || '', dependents: [...(refs.get(path) || [])] };
}
