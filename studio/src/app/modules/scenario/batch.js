// Batch export: ONE scenario (the open one, as edited) x the maps and networks the user ticks -> one zip, one click. The scenario is not copied per map: for every map the open
// document is switched with withMap (sim/scenario.mjs: the map's camera FOV, what was placed on the old map dropped) and run through the same exporter the Publish tab uses
// (matrix.js exportAll). The Optimize tab reads the same selection and measures the generic build of each ticked map (docs/OPTIMIZE.md, "Batch").
// Nothing here touches the open document, and a build over 5 MB is reported in the table, never trimmed.
import { prepareSharedAudio } from '../assets/fx.js';
import { editor } from '../../core/editor.js';
import { Emitter } from '../../core/events.js';
import runtimeJs from 'virtual:playable-runtime';
import trackingJs from 'virtual:playable-tracking';
import studioConfig from '../../../../studio.config.json';
import { exportOne, exportAll } from '../../../export/matrix.js';
import { networkRows, formatBytes } from '../../../export/report.js';
import { buildZip } from '../../../export/pack.js';
import { exportSettingsFor } from '../../../export/presets.js';
import { getGameAdapter } from '../../../shared/game-adapter.mjs';
import { bankForExport } from '../../../shared/modelopt/index.js';
import { withMap } from '../../../game/sim/scenario.mjs';
import * as PS from '../publish/store.js';
import { loadCatalog } from './ScenarioPanel.jsx';
import { loadPresets, loadMapSetups, withScenePreset } from './presets.js';

export const store = new Emitter();             // topic 'change'
const changed = () => store.emit('change');
export const BUDGET = 5000000;                  // AGENTS.md 2.2: the one hard limit of a build
const KEY = `${studioConfig.flat}.batchSelection.v1`;
const te = new TextEncoder();
const clone = (v) => JSON.parse(JSON.stringify(v));
const safe = (s) => String(s || 'x').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'x';

const folderOf = (m) => safe(m.isPreset ? `${m.mapId}_${m.name}` : m.id);   // a preset exports into <map>_<preset name>
export const state = {
  busy: null,                                   // { n, total, map, net } while a batch runs
  last: null,                                   // { maps: [{ id, name, rows }], zipBytes, at } of the last batch
  measure: new Map(),                           // map id -> { key, status: 'running' | 'done' | 'error', bytes, ok, errors, error }
  measuring: false,
};

// ------------------------------------------------------------------------------------------------------------------------ selection (kept in this browser)
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode: the selection lasts for this page only */ } };
let sel = read();
const currentMap = () => (editor.level && editor.level.map) || 'wwz02';
/** Keep saved choices. On first use, the two Order templates default to the delivery map list. */
export function selectedMaps() {
  if (Array.isArray(sel.maps)) return sel.maps;
  const id = editor.level?.id;
  return ['kichban-wwz01_s1', 'kichban2-wwz01_s1'].includes(id) ? studioConfig.orderMaps : [currentMap()];
}
/** ticked network ids (nothing stored yet = every network) */
export const selectedNetworks = () => (Array.isArray(sel.networks) ? sel.networks : networkRows().map((n) => n.id));
export function setMaps(ids) { sel = { ...sel, maps: [...new Set(ids)] }; write(sel); changed(); }
export function setNetworks(ids) { sel = { ...sel, networks: [...new Set(ids)] }; write(sel); changed(); }
export const toggle = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

const adapter = () => getGameAdapter();
export const hasLevel = () => !!editor.level && editor.level.format === 'zh-scenario';

/** Everything the batch can export, in picker order: the catalog maps (each with the default setup saved on it, if any), then the user's presets of the Library tab
 *  (`preset:<id>`, one entry per preset: its own map + its own lighting / camera / layout). */
export async function allEntries() {
  const catalog = await loadCatalog(), setups = loadMapSetups();
  const maps = catalog.map((m) => ({ ...m, setup: setups[m.id] ? setups[m.id].doc : null }));
  const presets = loadPresets().map((p) => {
    const mapId = p.doc.map || 'wwz02', cat = catalog.find((m) => m.id === mapId) || {};
    return { ...cat, id: `preset:${p.id}`, mapId, name: p.name, nameEn: p.name, preset: p.doc, isPreset: true };
  });
  return [...maps, ...presets];
}
/** entries of the ticked ids, in picker order (an id nothing knows any more is dropped) */
export async function chosenMaps() {
  const want = new Set(selectedMaps());
  return (await allEntries()).filter((m) => want.has(m.id));
}
/** the open scenario as one entry exports it (a copy): a preset entry = the preset's scene content; a map entry = the map's saved default setup, else the plain map switch */
export function levelOn(m) {
  const fov = m.camera && m.camera.fov, content = m.isPreset ? m.preset : m.setup;
  if (!content) return withMap(clone(editor.level), m);
  const next = withScenePreset(clone(editor.level), { ...content, map: content.map || m.mapId || m.id });
  if (fov && !(next.camera && next.camera.fov)) next.camera = { ...(next.camera || {}), fov };
  return next;
}
const settingsFor = (level) => exportSettingsFor({ adapter: adapter(), compiled: adapter().compileLevel(level, {}), settings: editor.settings });
const exportOptions = () => ({ encoding: PS.options.encoding, compressRuntime: PS.options.compressRuntime, ...PS.extraOptions() });

// ------------------------------------------------------------------------------------------------------------------------ export
let cancelFlag = false;
export const cancel = () => { cancelFlag = true; };

/** the matrix table (maps x networks, MB, "!" = errors / over its limit) as Markdown */
export function matrixMd(entries, nets, title) {
  const head = `| map | ${nets.join(' | ')} |\n|---|${nets.map(() => '---:').join('|')}|`;
  const body = entries.map((e) => `| ${e.name || e.id} | ${nets.map((n) => { const r = e.rows.find((x) => x.network === n); return !r ? '—' : r.error ? 'ERROR' : `${(r.measured / 1e6).toFixed(2)}${r.ok ? '' : ' !'}`; }).join(' | ')} |`);
  return `${title}\n\n${head}\n${body.join('\n')}\n\nMB (10^6 byte) on each network's own basis. "!" = the exporter reported errors (for example over the size limit): that file is in the zip as FAILED_<name>. Mock adapters only: real network acceptance is manual.\n`;
}

/** every ticked map x every ticked network -> one zip <map>/<network>/<file> (+ sizes.md per map and a matrix sizes.md); downloads it */
export async function exportBatch() {
  if (!hasLevel() || state.busy) return null;
  const maps = await chosenMaps(), nets = selectedNetworks();
  if (!maps.length || !nets.length) { editor.toast('no map / network ticked', { kind: 'warning' }); return null; }
  cancelFlag = false;
  const total = maps.length * nets.length;
  state.busy = { n: 0, total, map: '', net: '' }; changed();
  try {
    await prepareSharedAudio();
    const bank = await bankForExport(adapter(), editor.assets.bank, editor.settings);
    const files = {}, entries = [], base = PS.effectiveAd();
    for (let i = 0; i < maps.length && !cancelFlag; i++) {
      const m = maps[i], level = levelOn(m);
      const res = await exportAll({
        level, settings: settingsFor(level), ad: base, bank, runtimeJs, trackingJs, networks: nets, name: `zombie_hunter_${folderOf(m)}`,
        options: exportOptions(), cancelled: () => cancelFlag,
        onProgress: (k, _t, id) => { state.busy = { n: i * nets.length + k, total, map: m.name || m.id, net: id }; changed(); },
      });
      for (const [name, bytes] of Object.entries(res.files)) files[`${folderOf(m)}/${name}`] = bytes;
      entries.push({ id: m.id, name: m.name || m.id, rows: res.rows.map((r) => ({ network: r.network, file: r.file, measured: r.measured, limit: r.limit, ok: r.ok, errors: r.errors, error: r.error })) });
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!entries.length) return null;
    const when = new Date().toISOString().slice(0, 10), title = `# Batch export - ${editor.level.DraftName || editor.level.name || 'scenario'} (${when})`;
    files['sizes.md'] = te.encode(matrixMd(entries, nets, title));
    const zip = buildZip(files, { level: 6 });
    state.last = { maps: entries, nets, zipBytes: zip.length, at: Date.now(), cancelled: cancelFlag };
    PS.saveBytes(zip, `zombie_hunter_${safe(editor.level.DraftName || 'scenario')}_${entries.length}maps_${nets.length}networks.zip`, 'application/zip');
    editor.emit('publish.exported', { batch: true, maps: entries.length, networks: nets.length });
    return state.last;
  } finally { state.busy = null; changed(); }
}

// ------------------------------------------------------------------------------------------------------------------------ measure (Optimize tab)
const keyOf = (m) => `${PS.inputKey('generic')}|${m.id}|${JSON.stringify(m.camera && m.camera.fov)}|${JSON.stringify(m.isPreset ? m.preset : m.setup || null)}`;
export const measureOf = (id) => state.measure.get(id) || null;
export const isFresh = (m) => { const e = state.measure.get(m.id); return !!e && e.key === keyOf(m); };

/** the generic (single file) build of each ticked map, one after the other, with the exporter and no automatic size lever (the same numbers as the Optimize header) */
export async function measureMaps() {
  if (!hasLevel() || state.measuring) return;
  const maps = await chosenMaps();
  state.measuring = true; changed();
  try {
    const bank = await bankForExport(adapter(), editor.assets.bank, editor.settings);
    for (const m of maps) {
      if (isFresh(m) && state.measure.get(m.id).status === 'done') continue;
      const key = keyOf(m), level = levelOn(m);
      state.measure.set(m.id, { key, status: 'running' }); changed();
      try {
        const row = await exportOne({ level, settings: settingsFor(level), ad: PS.effectiveAd(), network: 'generic', bank, runtimeJs, trackingJs, options: { name: 'batch', ...exportOptions(), fit: 'off', validateSim: false } });
        row.html = null; row.bytes = null;
        state.measure.set(m.id, row.error ? { key, status: 'error', error: row.error } : { key, status: 'done', bytes: row.measured, ok: row.ok, errors: row.errors });
      } catch (e) { state.measure.set(m.id, { key, status: 'error', error: String((e && e.message) || e) }); }
      changed();
    }
  } finally { state.measuring = false; changed(); }
}
export { formatBytes };
