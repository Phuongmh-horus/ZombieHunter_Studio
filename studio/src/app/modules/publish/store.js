// State of the Publish module outside Preact: which network is selected, the measured exports (cached by their inputs), the preview file, export-all runs.
// The exporter runs in the page (it is browser safe); the runtime IIFE comes from the build (`virtual:playable-runtime`), the data bank from the studio's data pack.
// The document stays in `editor` (level, settings, ad): this store never keeps a copy of it, only results keyed by a hash of the inputs.
import { prepareSharedAudio } from '../assets/fx.js';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { registry } from '../../core/registry.js';
import { Emitter } from '../../core/events.js';
import { downloadBlob } from '../../core/util.js';
import runtimeJs from 'virtual:playable-runtime';
import trackingJs from 'virtual:playable-tracking';
import { exportOne, exportAll } from '../../../export/matrix.js';
import { preflightRows, countBySeverity, networkRows } from '../../../export/report.js';
import { applyLength, AD_LENGTHS, fallbackLength, STORE_DEFAULTS, isIosPlaceholder, exportSettingsFor, effectiveAd as effectiveAdOf } from '../../../export/presets.js';
import { getGameAdapter } from '../../../shared/game-adapter.mjs';
import { bankForExport } from '../../../shared/modelopt/index.js';

export const store = new Emitter();             // topic 'change'
const changed = () => store.emit('change');

/** technical export options chosen in the Export tab */
export const options = { encoding: 'b64', compressRuntime: false };
/**
 * Exporter options that extension modules contribute through the data slot `publish.export.options` ({ options() } -> object | null), merged over the
 * technical options for every export, measure and export-all (e.g. the profiler module: { profiler, profilerJs }). A throwing item counts as nothing.
 */
export function extraOptions() {
  const out = {};
  for (const d of registry.slotItems('publish.export.options')) {
    try { Object.assign(out, typeof d.options === 'function' ? d.options() : null); } catch (e) { /* an extension never breaks an export */ }
  }
  return out;
}
const extraKey = () => Object.keys(extraOptions()).sort().join('+');
editor.on('publish.options', () => changed());              // an extension changed what it contributes: results keyed by the old options read as stale
export function setOptions(patch) { Object.assign(options, patch); changed(); }
/** apply a size lever of report.js sizeLevers(): technical options, or a setting (the music) */
export function applyLever(l) {
  if (!l || !l.apply) return;
  if (l.apply.options) setOptions(l.apply.options);
  if (l.apply.settings) editor.patch('settings', l.apply.settings[0], l.apply.settings[1], { label: t('pub.lev.' + l.id) });
}
export const state = {
  results: new Map(),                            // network id -> { key, status:'running'|'done'|'error', row, ms, at }
  html: null,                                    // { network, key, text } the html of the last finished export (preview)
  running: 0, measureAll: null,                  // { n, total } while "measure every network" runs
  oneBusy: null,
  all: null, allBusy: null,                      // last export-all result { rows, zip, csv, md } / { n, total, id }
  previewWin: null,                              // () => iframe window (the Preview tab registers it, poster capture uses it)
  lenInfo: null,                                 // { id, measured, seconds, tier, note } last length preset applied
  lenBusy: false,
};

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const J = (v) => { try { return JSON.stringify(v); } catch (e) { return ''; } };

export const adapter = () => getGameAdapter();
export const hasLevel = () => !!editor.level;
export const selectedNetwork = () => editor.network || 'generic';
export function selectNetwork(id) {
  if (editor.network === id) return;
  editor.network = id;
  editor.emit('ui', { network: id });            // persist.js saves editor.network with the UI prefs
  changed();
}

/** `settings.game` as the ad will run: the game's ad preset (R2 `adPreset`) under the designer's overrides */
export function effectiveGame(settings = editor.settings, compiled = editor.compiled) {
  const A = adapter();
  const preset = (compiled && A.adPreset) ? A.adPreset(compiled, settings && settings.game) : {};
  return { ...preset, ...((settings && settings.game) || {}) };
}
export const adPresetOf = () => { const c = editor.compiled; const A = adapter(); return c && A.adPreset ? A.adPreset(c, editor.settings && editor.settings.game) : {}; };

/** the settings handed to the exporter: game defaults + editor.settings, with `game` = ad preset + overrides (the same function the command line uses) */
export function exportSettings() { return exportSettingsFor({ adapter: adapter(), compiled: editor.compiled, settings: editor.settings }); }
/** the ad config as exported: the designer's `editor.ad` with the default store links filled where empty (the document itself is never touched) */
export const effectiveAd = (ad = editor.ad) => effectiveAdOf(ad);
export { STORE_DEFAULTS, isIosPlaceholder };
let assetRev = 0;
editor.on('assetfx', () => { assetRev++; changed(); });        // the assets module put edited bytes into the bank: results measured before read as stale
export function inputKey(network = selectedNetwork()) {
  return [editor.rev, hash(J(editor.settings)), hash(J(effectiveAd())), network, options.encoding, options.compressRuntime ? 1 : 0, extraKey(), assetRev].join('|');
}
const safeName = (s) => String(s || 'playable').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'playable';
export const exportName = (network = selectedNetwork()) => safeName(`${editor.level ? (adapter().levelId ? adapter().levelId(editor.level) : 'level') : 'level'}_${network}`);

// ------------------------------------------------------------------------------------------------------------------------ measuring (one export at a time)
let chain = Promise.resolve();
const queue = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

/** run (or reuse) the export of `network` for the current inputs; resolves with the cache entry. `keepHtml` keeps the html for the preview. */
export function measure(network = selectedNetwork(), { force = false, keepHtml = false } = {}) {
  if (!hasLevel()) return Promise.resolve(null);
  const key = inputKey(network);
  const cur = state.results.get(network);
  if (!force && cur && cur.key === key && cur.status !== 'error' && (!keepHtml || (state.html && state.html.network === network && state.html.key === key))) return Promise.resolve(cur);
  if (!force && cur && cur.key === key && cur.status === 'running' && cur.promise) return cur.promise;
  const entry = { key, status: 'running', row: cur && cur.row, at: Date.now() };
  const p = queue(async () => {
    state.running++; changed();
    const t0 = performance.now();
    try {
      const row = await exportOne({ level: editor.level, settings: exportSettings(), ad: effectiveAd(), network, bank: await bankForExport(adapter(), editor.assets.bank, editor.settings), runtimeJs, trackingJs, options: { name: exportName(network), encoding: options.encoding, compressRuntime: options.compressRuntime, ...extraOptions() } });
      entry.row = row; entry.status = row.error ? 'error' : 'done'; entry.ms = performance.now() - t0;
      if (row.html && (keepHtml || network === selectedNetwork())) state.html = { network, key, text: new TextDecoder().decode(row.html) };
      if (row.html) row.html = null;              // keep memory small: the bytes of the main file are kept only for the selected network (below)
      if (network !== selectedNetwork() && row.bytes) row.bytes = null;
    } catch (e) { entry.status = 'error'; entry.row = { network, error: String(e && e.message || e), errors: 1, report: null }; }
    state.running--; entry.promise = null; changed();
    return entry;
  });
  entry.promise = p;
  state.results.set(network, entry);
  changed();
  return p;
}

/** measure every profile one after the other (cached entries are reused) */
export async function measureEvery(ids = networkRows().map((n) => n.id)) {
  if (state.measureAll) return;
  state.measureAll = { n: 0, total: ids.length }; changed();
  try {
    for (let i = 0; i < ids.length; i++) { state.measureAll = { n: i, total: ids.length }; changed(); await measure(ids[i]); }
  } finally { state.measureAll = null; changed(); }
}

export const entryOf = (network = selectedNetwork()) => state.results.get(network) || null;
/** rows of the size table: the last export-all run, else whatever was measured so far (in profile order) */
export function tableRows() {
  if (state.all) return state.all.rows;
  return networkRows().map((n) => { const e = state.results.get(n.id); return e && e.row && (e.row.report || e.row.error) ? e.row : null; }).filter(Boolean);
}
export const isFresh = (e, network = selectedNetwork()) => !!e && e.key === inputKey(network);
/** preflight rows of the network's last export (rows of an export that failed before the report: a single synthetic row) */
export function preflightOf(network = selectedNetwork()) {
  const e = entryOf(network);
  if (!e || !e.row) return [];
  if (e.row.report) return preflightRows(e.row.report);
  return e.row.error ? [{ code: 'LEVEL_SIM_FAIL', severity: 'error', message: e.row.error, known: true, english: '' }] : [];
}
export const countsOf = (network = selectedNetwork()) => countBySeverity(preflightOf(network));

// ------------------------------------------------------------------------------------------------------------------------ files
const toBlob = (bytes, mime) => new Blob([bytes], { type: mime || 'application/octet-stream' });
export function saveBytes(bytes, name, mime) { downloadBlob(toBlob(bytes, mime), name); }

/** export the selected network and download it (also when it has errors: the toast says so) */
export async function exportNow(network = selectedNetwork()) {
  if (!hasLevel()) { editor.toast(t('pub.noLevel.hint'), { kind: 'warning' }); return null; }
  if (state.oneBusy || state.allBusy) return null;
  const key = inputKey(network);
  const exportOptions = { name: exportName(network), encoding: options.encoding, compressRuntime: options.compressRuntime, ...extraOptions() };
  state.oneBusy = network;
  changed();
  try {
    await prepareSharedAudio();
    const { level, settings, ad, assetSettings } = structuredClone({
      level: editor.level, settings: exportSettings(), ad: effectiveAd(), assetSettings: editor.settings,
    });
    const assets = editor.assets.bank;
    const game = adapter();
    // Let the disabled action and progress message render before packing.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const bank = await bankForExport(game, assets, assetSettings);
    const row = await exportOne({ level, settings, ad, network, bank, runtimeJs, trackingJs, options: exportOptions });
    if (!row?.bytes || row.error) throw new Error(row?.error || t('pub.exp.fail'));
    saveBytes(row.bytes, row.file, row.mime);
    state.results.set(network, { key, status: 'done', row: { ...row, html: null, bytes: network === selectedNetwork() ? row.bytes : null }, ms: 0, at: Date.now() });
    editor.toast(`${row.file} · ${(row.bytes.length / 1e6).toFixed(2)} MB${row.ok ? '' : ` · ${row.errors} ${t('pub.sev.error').toLowerCase()}`}`, { kind: row.ok ? 'success' : 'warning', duration: 4200 });
    editor.emit('publish.exported', { network, file: row.file, ok: !!row.ok });
    return row;
  } catch (e) {
    const error = String(e?.message || e);
    editor.toast(t('pub.exp.failed', { msg: error.slice(0, 220) }), { kind: 'error', duration: 6000 });
    return { error };
  } finally {
    state.oneBusy = null;
    changed();
  }
}

let cancelFlag = false;
export function cancelExportAll() { cancelFlag = true; }
export async function exportEveryNetwork() {
  if (!hasLevel() || state.oneBusy || state.allBusy) return null;
  cancelFlag = false;
  state.allBusy = { n: 0, total: networkRows().length, id: '' }; changed();
  try {
    await prepareSharedAudio();
    const res = await exportAll({
      level: editor.level, settings: exportSettings(), ad: effectiveAd(), bank: await bankForExport(adapter(), editor.assets.bank, editor.settings), runtimeJs, trackingJs, name: safeName(adapter().levelId ? adapter().levelId(editor.level) : 'playable'),
      options: { encoding: options.encoding, compressRuntime: options.compressRuntime, ...extraOptions() }, cancelled: () => cancelFlag,
      onProgress: (n, total, id) => { state.allBusy = { n, total, id }; changed(); },
    });
    state.all = res;
    for (const r of res.rows) { state.results.set(r.network, { key: inputKey(r.network), status: r.error ? 'error' : 'done', row: { ...r, html: null, bytes: null }, ms: 0, at: Date.now() }); }
    saveBytes(res.zip, `${safeName(adapter().levelId ? adapter().levelId(editor.level) : 'playable')}_all_networks.zip`, 'application/zip');
    editor.emit('publish.exported', { all: true, n: res.rows.length });
    return res;
  } finally { state.allBusy = null; changed(); }
}

// ------------------------------------------------------------------------------------------------------------------------ length presets (analysis.autoTune when present)
export async function applyLengthPreset(id) {
  const def = AD_LENGTHS.find((x) => x.id === id);
  if (!def || !hasLevel() || state.lenBusy) return null;
  state.lenBusy = true; state.lenInfo = { id, running: true }; changed();
  const tune = editor.service('analysis.autoTune');
  const task = editor.task(`${def.seconds} s`, {});
  let res;
  try {
    res = await applyLength({ autoTune: tune, compiled: editor.compiled, targetSeconds: def.seconds, tier: 'regular', preset: adPresetOf(), current: editor.settings.game, onProgress: (p) => task.update(p),
      lookup: adapter().adPresetInfo ? (c, L) => adapter().adPresetInfo(c, editor.settings && editor.settings.game, { length: L }) : null });      // feature 019: the measured table row of a shipped stage first
    // feature 022: the length button also sets the time cap to that length: ONE undo step for the balance preset and the cap
    editor.group(`Ad length ${def.seconds} s`, () => {
      editor.patch('settings', 'game', res.game, { label: t('pub.len') });
      editor.patch('ad', 'endCardAfterSeconds', def.seconds, { label: t('pub.ad.timecap') });
    });
    state.lenInfo = { id, measured: res.measured, seconds: res.seconds, tier: res.tier, note: res.note, error: res.error, ok: res.ok, why: res.why };
  } finally { task.done(); state.lenBusy = false; changed(); }
  return res;
}
export { AD_LENGTHS, fallbackLength };

// ------------------------------------------------------------------------------------------------------------------------ poster
const MAX_POSTER = { w: 360, h: 640 };
/** a data:image URL no bigger than 360x640 (jpeg 0.72 keeps it around 20-40 KB) from any canvas / image */
export function posterFrom(source) {
  const sw = source.width || source.videoWidth || source.naturalWidth, sh = source.height || source.videoHeight || source.naturalHeight;
  if (!sw || !sh) return null;
  const s = Math.min(1, MAX_POSTER.w / sw, MAX_POSTER.h / sh);
  const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(sw * s)); cv.height = Math.max(2, Math.round(sh * s));
  const g = cv.getContext('2d'); g.fillStyle = '#101820'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.72);
}
/** poster from the running preview iframe: re-render the game right before reading the canvas (WebGL clears its buffer after a frame) */
export function capturePoster() {
  try {
    const win = state.previewWin && state.previewWin();
    const g = win && win.__playable && win.__playable.game;
    if (!g || !g.canvas || !g.gl) return null;
    g.gl.render(g.scene, g.camera);
    return posterFrom(g.canvas);
  } catch (e) { return null; }
}
export function setPoster(url) { editor.patch('ad', 'poster', url || null, { label: t(url ? 'pub.ad.poster' : 'pub.ad.poster.clear') }); changed(); }
