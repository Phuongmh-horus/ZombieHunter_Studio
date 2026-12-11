// Optimize module, the state outside Preact. It measures the OPEN scenario with the real exporter (exportOne, the function the Publish panel runs; no automatic size levers, so an
// over-budget build is shown as it is), turns the report into rows / categories / hints (model.mjs, footprint.mjs, hints.mjs) and writes the existing settings:
//   settings.assetGlobal        shared image / audio quality (assets/fx.js setGlobal)         settings.assetPrefs[path]   one file's image / audio edit (assets/fx.js setPref)
//   settings.modelDetail[id]    mesh detail of the Model Lab, own entry (one undo step)     settings.modelGlobal / settings.quality.assetTier   studio-wide (core/studio-settings.js), not the document
//   settings.audio.{bgm,enabled} what is left out of the build (Properties / Publish)
// Writes to the document are one undo step through editor.patch / editor.group; the studio-wide levels are written by setStudio (no undo). Nothing here is written to disk and the lossless tier is never touched.
import { editor } from '../../core/editor.js';
import { Emitter } from '../../core/events.js';
import { t } from '../../core/i18n.js';
import runtimeJs from 'virtual:playable-runtime';
import trackingJs from 'virtual:playable-tracking';
import { deflateSync } from 'fflate';
import { exportOne } from '../../../export/matrix.js';
import { collectAssets } from '../../../export/game-hooks.js';
import { networkRows, formatBytes, sizeLevers } from '../../../export/report.js';
import { getGameAdapter } from '../../../shared/game-adapter.mjs';
import { bankForExport, ready as meshReady, simplifyModel, clampDetail, cleanGlobal, detailEntry, modelsJsonResolver } from '../../../shared/modelopt/index.js';
import * as PS from '../publish/store.js';
import { fx, make, isImage, isAudio, isDataAsset, originalOf, processImage, decodeAudio, processAudio, opusSupported, setPref, setGlobal, globalImagePref, IMAGE_PRESETS, AUDIO_PRESETS, ownPrefs } from '../assets/fx.js';
import { setStudio, isStudioPath } from '../../core/studio-settings.js';
import * as M from './model.mjs';
import * as F from './footprint.mjs';
import * as H from './hints.mjs';

export const NET = 'generic';                        // the canonical single-file build: its html bytes ARE the build
export const store = new Emitter();
const changed = () => store.emit('change');
export const PRESETS = M.buildPresets(IMAGE_PRESETS, AUDIO_PRESETS);

export const st = {
  key: '', status: 'idle',                           // status: idle | running | done | error
  error: '', report: null, rows: [], cat: null, factor: 1, total: 0, complete: true, ms: 0, at: 0,
  analysis: null,                                    // { hints, audit, packs, refs, owners }
  est: {},                                           // preset id -> { state: 'idle' | 'run' | 'done' | 'na', bytes, saved, done, total }
  excl: {},                                          // exclusion id -> { state, dropped, bytes, apply }
  tiers: {},                                         // tier -> { bytes, saved }
  models: new Map(),                                 // mesh path -> model id (Model Lab can reduce it)
  ledger: new Map(),                                 // path -> { before, after } of the last change (shown until the next measurement lands)
  opus: null,
};

const adapter = () => getGameAdapter();
const bank = () => editor.assets && editor.assets.bank;
export const hasLevel = () => !!editor.level;
export const keyNow = () => `${PS.inputKey(NET)}|opt1|${fx.busy ? 'sync' : ''}`;   // while the Assets module rewrites the bank a measurement would mix old and new bytes
export const isStale = () => st.key !== keyNow();

let seq = 0, running = false, again = false;

/** measure the open scenario once (re-queued when the document changed meanwhile) */
export async function measure(force = false) {
  if (!hasLevel() || fx.busy) return null;
  if (running) { again = true; return null; }
  if (!force && st.status === 'done' && !isStale()) return st.report;
  running = true; st.status = 'running'; changed();
  const mine = ++seq, key = keyNow(), t0 = performance.now();
  try {
    const A = adapter();
    const row = await exportOne({
      level: editor.level, settings: PS.exportSettings(), ad: PS.effectiveAd(), network: NET, bank: await bankForExport(A, bank(), editor.settings), runtimeJs, trackingJs,
      options: { name: 'optimize', encoding: PS.options.encoding, compressRuntime: PS.options.compressRuntime, ...PS.extraOptions(), reportTop: 100000, fit: 'off', validateSim: false },
    });
    row.html = null; row.bytes = null;
    if (!row.report || row.error) throw new Error(row.error || 'export failed');
    const rep = row.report, rows = M.buildRows(rep);
    Object.assign(st, { key, status: 'done', error: '', report: rep, rows, cat: M.categoryTotals(rep, rows), factor: M.packFactor(rep), total: M.totalOf(rep), complete: rows.complete, ms: performance.now() - t0, at: Date.now() });
    st.ledger.clear();
    st.opus = await opusSupported().catch(() => false);
    await modelMap();
    changed();
    if (mine === seq) { analyze(mine); }
  } catch (e) {
    Object.assign(st, { key, status: 'error', error: String((e && e.message) || e) });
  } finally {
    running = false; changed();
    if (again) { again = false; setTimeout(() => measure(), 0); }
  }
  return st.report;
}

/** mesh path -> Model Lab model id (only the meshes the Model Lab can reduce: its resolve() path) */
async function modelMap() {
  st.models = new Map();
  const mo = adapter().modelOptimize;
  if (!mo || !mo.models || !bank()) return;
  const resolve = mo.resolve || modelsJsonResolver();
  try { for (const m of mo.models(editor)) { const p = await resolve(bank(), m.id); if (p) st.models.set(p, m.id); } } catch (e) { console.warn('optimize: model list', e); }
}

const imgCache = new Map();
async function imageSizes(paths) {
  const out = new Map();
  for (const p of paths) {
    if (!/\.(webp|png|jpe?g)$/i.test(p)) continue;
    try { const u8 = await bank().bytes(p), k = `${p}|${u8.length}`; if (!imgCache.has(k)) imgCache.set(k, H.imageSize(u8)); out.set(p, imgCache.get(k)); } catch { /* not readable */ }
  }
  return out;
}

/** dependency graph, owners, audit and the static runtime hints of the build (after every measurement) */
async function analyze(mine) {
  try {
    const files = st.rows.map((r) => r.path), real = files.filter((p) => p !== 'level.json');
    const docs = await F.loadDocs(bank(), real), refs = F.buildRefs(docs, files);
    const col = await collectAssets({ level: editor.level, settings: baseSettings(), bank: bank() });
    // images named by the HUD document / background image of the settings are referenced by the project, not by a bank document
    for (const [p, why] of col.reasons) if (/^(ui document|background image)$/.test(why) && refs.has(p)) refs.get(p).add(`(${why})`);
    const C = editor.compiled;
    const scenario = F.scenarioStrings(editor.level, C ? { player: C.player, zombies: C.zombies, rewards: C.rewards, map: C.map, mech: C.mech } : null);
    const audit = F.auditFootprint({ files: real, docs, refs, rows: st.rows, scenario, has: (p) => bank().has(p) });
    const hints = H.hintsOf({ files: real, docs, level: editor.level, sizes: await imageSizes(real) });
    if (mine !== seq) return;
    st.analysis = { hints, audit, refs, reasons: col.reasons, packs: F.packSizes(st.rows, refs), owners: new Map(files.map((f) => [f, F.ownerOf(f, refs)])) };
    changed();
    estimateAll(mine);
    exclusionsAll(mine);
  } catch (e) { console.warn('optimize: analysis', e); }
}

// ------------------------------------------------------------------------------------------------------------------------------------ estimates
const sizeCache = new Map();                          // `${kind}|${path}|${len}|${pref}` -> stored bytes after the edit
const yieldUi = () => new Promise((r) => setTimeout(r, 0));
/** `fit` = the setting is a global preset (never enlarges a file), as in assets/fx.js `make`, which is what the bank (and so the measured build) really uses */
async function editedSize(path, pref, kind, fit = false) {
  const orig = await originalOf(path), k = `${kind}|${path}|${orig.length}|${JSON.stringify(pref)}|${fit ? 1 : 0}`;
  if (sizeCache.has(k)) return sizeCache.get(k);
  let n = orig.length;
  try {
    if (!pref) n = orig.length;
    else if (kind === 'image') n = (await make(path, orig, pref, fit)).length;
    else { const p = { ...pref }; delete p.trim; n = (await make(path, orig, p, fit)).length; }
  } catch { n = orig.length; }
  sizeCache.set(k, n);
  return n;
}
const deflated = (u8) => deflateSync(u8, { level: 9 }).length;
const baseSettings = () => JSON.parse(JSON.stringify(PS.exportSettings()));
/** the tier the game builds with when settings.quality.assetTier says nothing (its defaultSettings); the module's own default only when the game declares none */
export const defaultTier = () => { try { const d = adapter().defaultSettings && adapter().defaultSettings(); return (d && d.quality && d.quality.assetTier) || M.DEFAULT_TIER; } catch { return M.DEFAULT_TIER; } };
export const tierNow = () => M.tierOfSettings(editor.settings, defaultTier());
const withTier = (s, tier) => M.applyPatches(s, [{ path: 'quality.assetTier', value: M.tierValue(tier, defaultTier()) }]);
const filesOf = async (settings) => (await collectAssets({ level: editor.level, settings, bank: bank() })).paths.filter((p) => p !== 'level.json');
/** stored bytes of a file this build does not hold yet (another tier): media as they are, documents / meshes at the ratio measured on this build */
function guessPacked(path) {
  const k = M.kindOf(path);
  const raw = Math.max(0, bank().size(path)), same = st.rows.filter((r) => r.kind === k.kind && r.sub === k.sub && r.raw > 0);
  if (/\.(webp|png|jpe?g|mp3|ogg|m4a)$/i.test(path)) return raw;
  const ratio = same.length ? same.reduce((n, r) => n + r.packed, 0) / same.reduce((n, r) => n + r.raw, 0) : 0.4;
  return Math.round(raw * ratio);
}

/** estimated build size under one preset: the files of its tier, with its image / audio settings on the files that have no edit of their own */
async function estimatePreset(p, mine) {
  const settings = withTier(baseSettings(), M.presetTier(p, defaultTier())), files = await filesOf(settings), cur = new Map(st.rows.map((r) => [r.path, r])), own = ownPrefs();
  const resized = {}, added = {}, total = files.length;
  st.est[p.id] = { state: 'run', done: 0, total }; changed();
  let n = 0;
  for (const f of files) {
    if (mine !== seq) return null;
    const row = cur.get(f);
    let packed = row ? row.packed : null;
    const locked = !!adapter()?.isFullQualityAsset?.(f);          // a full-quality file keeps its bytes whatever the preset (assets/fx.js effectivePref)
    if (locked) { if (!row) packed = guessPacked(f); }
    else if (isImage(f) && !own[f] && !isDataAsset(f)) packed = await editedSize(f, globalImagePref(f, { ...(editor.settings.assetGlobal || {}), image: p.image }), 'image', true);
    else if (isAudio(f) && !own[f]) packed = st.opus || !p.audio ? await editedSize(f, p.audio, 'audio', true) : (await originalOf(f)).length;
    else if (own[f] && !row) packed = await editedSize(f, own[f], isImage(f) ? 'image' : 'audio');
    else if (p.clearDetail && row && st.models.has(f) && reducedNow(st.models.get(f))) packed = deflated(await bank().bytes(f));
    else if (!row) packed = guessPacked(f);
    if (row) { if (packed !== row.packed) resized[f] = packed; } else added[f] = packed;
    if (++n % 6 === 0) { st.est[p.id] = { state: 'run', done: n, total }; changed(); await yieldUi(); }
  }
  const fileSet = new Set(files), removed = st.rows.filter((r) => r.path !== 'level.json' && !fileSet.has(r.path)).map((r) => r.path);
  const e = M.estimateTotal({ total: st.total, rows: st.rows, factor: st.factor, resized, removed, added });
  return { state: 'done', bytes: e.bytes, saved: e.saved, files: files.length };
}
async function estimateAll(mine) {
  if (!st.report) return;
  for (const p of PRESETS) {
    let r = null;
    try { r = await estimatePreset(p, mine); } catch (e) { console.warn('optimize: estimate', p.id, e); r = { state: 'na' }; }
    if (mine !== seq) return;
    if (r) st.est[p.id] = r;
    changed();
  }
  // the other tier alone (what switching it does to the size)
  const tiers = {};
  for (const tier of tiersOf()) {
    if (tier === tierNow()) continue;
    try {
      const files = await filesOf(withTier(baseSettings(), tier)), set = new Set(files), cur = new Map(st.rows.map((r) => [r.path, r]));
      const added = {}; for (const f of files) if (!cur.has(f)) added[f] = guessPacked(f);
      const e = M.estimateTotal({ total: st.total, rows: st.rows, factor: st.factor, added, removed: st.rows.filter((r) => r.path !== 'level.json' && !set.has(r.path)).map((r) => r.path) });
      tiers[tier] = { bytes: e.bytes, saved: e.saved };
    } catch { /* tier not available */ }
  }
  if (mine === seq) { st.tiers = tiers; changed(); }
}
export const tiersOf = () => (editor.adapter && editor.adapter.studio && editor.adapter.studio.optimizeTiers) || ['ad', 'lite'];

/** what each "leave out" setting really removes: the file list is asked again from the game with that setting on (never guessed from names) */
async function exclusionsAll(mine) {
  const out = {};
  for (const ex of M.EXCLUSIONS) {
    const cur = ((editor.settings.audio || {})[ex.path.split('.')[1]]);
    if (cur === ex.value) { out[ex.id] = { state: 'already', dropped: [], bytes: 0 }; continue; }
    try {
      const files = await filesOf(M.withExclusion(baseSettings(), ex)), eff = M.exclusionEffect(st.rows, files, st.factor);
      out[ex.id] = { state: eff.dropped.length ? 'ok' : 'none', dropped: eff.dropped, bytes: eff.bytes };
    } catch { out[ex.id] = { state: 'none', dropped: [], bytes: 0 }; }
  }
  if (mine === seq) { st.excl = out; changed(); }
}

// ------------------------------------------------------------------------------------------------------------------------------------ writes (one undo step each)
const note = (row, before, after) => { st.ledger.set(row.path, { before, after }); changed(); };
const toast = (saved, extra = '') => editor.toast(`${saved >= 0 ? '-' : '+'}${formatBytes(Math.abs(saved))}${t('opt.estimateTag')}${extra}`, { kind: saved >= 0 ? 'ok' : 'warning' });

export function applyPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) return false;
  const ops = M.presetPatches(editor.settings, p, defaultTier());
  if (!ops.length) return false;
  // one undo step: the shared levels (assetGlobal, modelGlobal, tier) are studio-wide, the model detail is the document's own
  const label = t('opt.undo.preset', { name: t(`opt.preset.${id}`) });
  editor.group(label, () => { for (const o of ops) if (isStudioPath(o.path)) setStudio(o.path, o.value, label); else editor.patch('settings', o.path, o.value); });
  const e = st.est[id];
  if (e && e.state === 'done') toast(e.saved);
  return true;
}
export function setTier(tier) {
  setStudio('quality.assetTier', M.tierValue(tier, defaultTier()), t('opt.undo.tier', { tier }));
}

/** stored bytes a file would have under an image / audio setting (null = the original), before anything is written */
export async function previewPacked(row, pref) {
  return editedSize(row.path, pref, row.kind === 'audio' ? 'audio' : 'image');
}
export async function applyFilePref(row, pref) {
  // the edit (one undo step) is written first; the size it saves is measured afterwards (a decode + re-encode of an audio file can take a while)
  setPref(row.path, pref || undefined, t('opt.undo.file', { name: row.name }));
  const next = await previewPacked(row, pref), saved = M.rowSaving(row, next, st.factor);
  note(row, row.bytes, row.bytes - saved);
  toast(saved);
  return saved;
}
export function resetFile(row) {
  const id = st.models.get(row.path);
  if (id && (editor.settings.modelDetail || {})[id] != null) { editor.patch('settings', `modelDetail.${id}`, undefined, { label: t('opt.undo.reset', { name: row.name }) }); return; }
  if (ownPrefs()[row.path]) setPref(row.path, undefined, t('opt.undo.reset', { name: row.name }));
}
/** a model the settings reduce right now: an own entry below 1, or no own entry and a global setting (the 'quality' preset clears both) */
const reducedNow = (id) => { const own = (editor.settings.modelDetail || {})[id]; return own !== undefined && own !== null ? clampDetail(own) < 1 : !!cleanGlobal(editor.settings.modelGlobal); };
/** the detail of a mesh row: its own entry, else a plain global detail (a global fit to budget differs per model: shown as 1 here, the Model panel has the real value) */
export const detailOf = (row) => { const id = st.models.get(row.path), g = cleanGlobal(editor.settings.modelGlobal); return id ? clampDetail(((editor.settings.modelDetail || {})[id]) ?? (g && g.detail) ?? 1) : 1; };
/** stored (deflated) bytes of a mesh at detail d, before anything is written (the Model Lab's own simplifier) */
export async function previewDetail(row, d) {
  const mo = adapter().modelOptimize;
  await meshReady;
  const u8 = await bank().bytes(row.path), r = simplifyModel(mo.codec, u8, d);
  return d >= 1 ? deflated(u8) : r.stats.deflatedAfter ?? deflated(r.bytes);
}
export async function applyDetail(row, d) {
  const id = st.models.get(row.path), mo = adapter().modelOptimize;
  if (!id || !mo) return 0;
  await meshReady;
  const u8 = await bank().bytes(row.path), r = simplifyModel(mo.codec, u8, d), next = await previewDetail(row, d);
  const saved = M.rowSaving(row, next, st.factor);
  editor.patch('settings', `modelDetail.${id}`, detailEntry(d, editor.settings), { label: t('opt.undo.detail', { name: row.name }), coalesce: `ml:${id}` });
  note(row, row.bytes, row.bytes - saved);
  toast(saved, ` · ${r.stats.trisBefore} -> ${r.stats.trisAfter} tris`);
  return saved;
}
export function applyExclusion(id) {
  const ex = M.EXCLUSIONS.find((x) => x.id === id), eff = st.excl[id];
  if (!ex || !eff || eff.state !== 'ok') return false;
  editor.patch('settings', ex.path, ex.value, { label: t(`opt.excl.${id}`) });
  toast(eff.bytes);
  return true;
}
export function applyLever(l) { PS.applyLever(l); }

// ------------------------------------------------------------------------------------------------------------------------------------ derived values for the UI
export const budget = () => {
  const measured = {};
  for (const n of networkRows()) { const e = PS.entryOf(n.id); if (n.id !== NET && e && e.status === 'done' && PS.isFresh(e, n.id) && e.row && Number.isFinite(e.row.measured)) measured[n.id] = e.row.measured; }
  measured[NET] = st.report ? st.report.measuredBytes ?? st.total : undefined;
  if (measured[NET] === undefined) delete measured[NET];
  return M.budgetState(st.report ? (st.report.measuredBytes ?? st.total) : 0, { networks: networkRows(), measured });
};
export const levers = () => (st.report ? sizeLevers(st.report, { settings: PS.exportSettings(), options: PS.options }).filter((l) => l.id === 'encoding' || l.id === 'compress') : []);
export const presetNow = () => M.presetState(editor.settings, PRESETS, defaultTier());
export const ownOf = (row) => ({ prefs: ownPrefs(), fullQuality: adapter()?.isFullQualityAsset?.(row.path), mapDetail: adapter()?.modelOptimize?.mapDetail?.(st.models.get(row.path)), detail: editor.settings.modelDetail || {}, modelId: st.models.get(row.path), opus: st.opus !== false, isData: isDataAsset });
export const refsOf = (path) => (st.analysis ? [...(st.analysis.refs.get(path) || [])].sort() : []);
export const reasonOf = (path) => (st.analysis && st.analysis.reasons && st.analysis.reasons.get(path)) || '';
export const ownerLabel = (path) => (st.analysis && st.analysis.owners.get(path)) || '';
export const reset = () => { Object.assign(st, { key: '', status: 'idle', error: '', report: null, rows: [], cat: null, analysis: null, est: {}, excl: {}, tiers: {}, models: new Map() }); st.ledger.clear(); changed(); };

/** test probes (docs/OPTIMIZE.md): the panel and the UI test read the same numbers */
export const probe = () => ({ status: st.status, stale: isStale(), busy: running, total: st.total, limit: M.BUDGET_BYTES, level: budget().state, rows: st.rows.map((r) => ({ path: r.path, kind: r.kind, tier: r.tier, bytes: r.bytes })), est: st.est, excl: Object.fromEntries(Object.entries(st.excl).map(([k, v]) => [k, { state: v.state, n: v.dropped.length, bytes: v.bytes }])), preset: presetNow(), complete: st.complete });
