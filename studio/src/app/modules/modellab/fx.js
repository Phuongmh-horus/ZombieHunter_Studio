// Model Lab state helpers (no UI): the own setting of a model (settings.modelDetail[id]), the global setting (settings.modelGlobal), what a model really gets, and a
// before / after measurement of the global setting over a set of models (nothing is written).  The bytes of the bank are NOT rewritten (unlike images / audio):
// bankForExport / bankForPlaytest (src/shared/modelopt) reduce at use time from the same settings, so the preview, the export and the Optimize numbers agree.
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { setStudio } from '../../core/studio-settings.js';
import { ready, simplifyModel, clampDetail, cleanGlobal, detailEntry, globalDetail, budgetStatus, modelsJsonResolver } from '../../../shared/modelopt/index.js';

const sleep0 = () => new Promise((r) => setTimeout(r, 0));

/** the Optimize panel asks for one model: kept in `pick.id` until the Model panel mounts / reads it, and announced as the topic 'modellab.pick' */
export const pick = { id: null };
export function selectModel(id) { pick.id = id; editor.emit('modellab.pick', { id }); }

/** the own entry of a model (0.05..1), undefined = none (the model follows the global setting) */
export const ownOf = (id) => { const v = ((editor.settings && editor.settings.modelDetail) || {})[id]; return v === undefined || v === null ? undefined : clampDetail(v); };
/** settings.modelGlobal as { detail } | { fit: 'budget' } | null */
export const globalOf = () => cleanGlobal(editor.settings && editor.settings.modelGlobal);
/** where the detail of a model comes from: 'own' | 'global' | 'none' */
export const sourceOf = (id) => (ownOf(id) !== undefined ? 'own' : globalOf() ? 'global' : 'none');
/** the detail a model really gets, from its bytes: own entry, else the global setting, else 1 */
export function effectiveDetail(mo, m, bytes, g = globalOf()) {
  if (mo.locked?.(m.id)) return 1;
  const own = ownOf(m.id);
  return own !== undefined ? own : g && bytes ? globalDetail(mo, g, bytes, m.kind) : 1;
}
/** 'ok' | 'warn' | 'over' of a reduced model against the budget of its kind (triangles and bytes), null without a budget */
export function worstOf(stats, b) {
  if (!b) return null;
  const v = [budgetStatus(stats.trisAfter, b.tris), budgetStatus(stats.bytesAfter, b.bytes)];
  return v.includes('over') ? 'over' : v.includes('warn') ? 'warn' : 'ok';
}

/** own setting of one model; one undo step per drag (coalesced). Under a global setting a value of 100 % is kept as an explicit 1 ("this one stays at full detail"). */
export function setDetail(id, v) {
  editor.patch('settings', `modelDetail.${id}`, detailEntry(v, editor.settings), { label: t('ml.undo.detail', { name: id }), coalesce: `ml:${id}` });
}
/** drop the own entry: the model follows the global setting (or stays at full detail without one) */
export function resetModel(id) {
  if (ownOf(id) !== undefined) editor.patch('settings', `modelDetail.${id}`, undefined, { label: t('ml.undo.reset', { name: id }) });
}
/** the global setting (null = nothing): studio-wide, kept across scenarios and presets (one undo step) */
export function setGlobal(g, label) {
  setStudio('modelGlobal', cleanGlobal(g) || undefined, label);
}

/** id -> original bytes of the models in `list` (from the bank, before any reduction) */
export async function sourcesOf(mo, bank, list) {
  const resolve = mo.resolve || modelsJsonResolver(), out = {};
  for (const m of list) {
    try { const p = bank && await resolve(bank, m.id); if (p && (!bank.has || bank.has(p))) out[m.id] = await bank.bytes(p); } catch (e) { console.warn('model bytes', m.id, e); }
  }
  return out;
}

let usedCache = { key: '', ids: null };
/** ids of the models the open scenario ships (the files of GameAdapter.assetManifest); null = unknown (no manifest, or it answered nothing): then every model counts */
export async function usedModelIds(mo, bank, list) {
  const A = editor.adapter, c = editor.compiled;
  const key = `${editor.rev}|${JSON.stringify((editor.settings.quality || {}).assetTier || '')}|${editor.level && editor.level.map}|${list.length}`;
  if (usedCache.key === key) return usedCache.ids;
  let files = [];
  if (bank && c && A && typeof A.assetManifest === 'function') { try { files = (await A.assetManifest(c, editor.settings || {}, { bank })).files || []; } catch (e) { console.warn('assetManifest', e); } }
  let ids = null;
  if (files.length) {
    const set = new Set(files), resolve = mo.resolve || modelsJsonResolver();
    ids = new Set();
    for (const m of list) { const p = await resolve(bank, m.id, editor.settings); if (p && set.has(p)) ids.add(m.id); }
    if (!ids.size) ids = null;
  }
  usedCache = { key, ids };
  return ids;
}

/**
 * Before / after of a global setting over `models` (own entries count as they are), nothing written.  `src` = sourcesOf().  Yields to the UI between models.
 * -> { models, reduced, trisBefore, trisAfter, bytesBefore, bytesAfter, overBefore, overAfter, stuck: [ids still over budget] }  (over = warn or over of the budget of its kind)
 */
export async function measureGlobal(mo, models, src, g, onProgress = () => {}) {
  await ready;
  const m0 = { models: 0, reduced: 0, trisBefore: 0, trisAfter: 0, bytesBefore: 0, bytesAfter: 0, overBefore: 0, overAfter: 0, stuck: [] };
  let n = 0;
  for (const m of models) {
    const bytes = src[m.id];
    if (!bytes) continue;
    const b = (mo.budgets && m.kind && mo.budgets[m.kind]) || null, own = ownOf(m.id);
    const d = mo.locked?.(m.id) ? 1 : own !== undefined ? own : globalDetail(mo, g, bytes, m.kind), r = simplifyModel(mo.codec, bytes, d), s = r.stats;
    m0.models++; if (s.trisAfter < s.trisBefore) m0.reduced++;
    m0.trisBefore += s.trisBefore; m0.trisAfter += s.trisAfter; m0.bytesBefore += s.bytesBefore; m0.bytesAfter += s.bytesAfter;
    if (b) {
      if ([budgetStatus(s.trisBefore, b.tris), budgetStatus(s.bytesBefore, b.bytes)].some((x) => x !== 'ok')) m0.overBefore++;
      if (worstOf(s, b) !== 'ok') { m0.overAfter++; m0.stuck.push(m.id); }
    }
    onProgress(++n, models.length);
    if (n % 3 === 0) await sleep0();
  }
  return m0;
}
