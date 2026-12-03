// Everything the exporter needs from the game, routed through the GameAdapter (src/shared/game-adapter.mjs). exporter.js imports ONLY from here.
//   parseLevel / validateLevel   level text|object -> plain JSON object; findings { errors:[{code,message,path?}], warnings:[...] }
//   docPaths()                   bank documents the game wants checked / pruned (adapter.docPaths)
//   createSmokeSim(json, s)      builds the sim through the adapter and steps it 40 x 0.02 s (catches a level that cannot run before the file is written)
//   collectAssets(...)           adapter.assetManifest -> { paths, docs (replacement content), reasons, missing, warnings, used, variants (path -> lite variant path), lite (what the lite profiles save) }
import { getGameAdapter } from '../shared/game-adapter.mjs';
import { resolveUiDoc, docAssetPaths } from '../shared/ui/doc.mjs';

export function parseLevel(src) {
  const A = getGameAdapter();
  if (A.parseLevel) return A.parseLevel(src);
  return typeof src === 'string' ? JSON.parse(src) : JSON.parse(JSON.stringify(src));
}
export function validateLevel(json, opts) {
  const A = getGameAdapter();
  const r = A.validateLevel ? A.validateLevel(json, opts) : { ok: true, errors: [], warnings: [] };
  return { errors: r.errors || [], warnings: r.warnings || [] };
}
export const docPaths = () => getGameAdapter().docPaths || [];
/** extra settings keys the game accepts (same format as SETTINGS_SCHEMA in validate.js), merged into the generic schema */
export const settingsSchema = () => getGameAdapter().settingsSchema || null;
/** id used in file names / the report: the adapter's `levelId(json)`, else `stage_<StageId>`, else json.id */
export function levelId(json) {
  const A = getGameAdapter();
  if (A.levelId) return String(A.levelId(json));
  return json && json.StageId != null ? `stage_${json.StageId}` : String((json && json.id) || 'level');
}
export function levelTitle(json) {
  const A = getGameAdapter();
  return (A.levelName ? A.levelName(json) : json && (json.DraftName || json.name)) || levelId(json);
}
/** adapter.exportLevel(json, { bank }): last change to the level written into the ad (Zombie Hunter: its map geometry inline as `mapGeo`) */
export async function prepareExportLevel(json, bank) {
  const A = getGameAdapter();
  return A.exportLevel ? (await A.exportLevel(json, { bank })) || json : json;
}
export function createSmokeSim(json, settings = {}) {
  const A = getGameAdapter();
  const sim = A.createSim(A.compileLevel(json), { seed: 1, options: { smoke: true, settings } });
  for (let i = 0; i < 40; i++) sim.step(0.02);
  return sim;
}
/** async: the adapter may read documents of the bank to decide what the level needs. */
export async function collectAssets({ level, settings, bank, prune = true }) {
  const A = getGameAdapter();
  const m = (await A.assetManifest(A.compileLevel(level), settings, { bank, prune })) || {};
  const docs = { ...(m.replace || {}) };
  // the UI document's bank images / fonts and the background image (settings.uiDoc / backgroundImage, GameAdapter.ui) ship with the level's files
  const ui = new Map();
  const doc = resolveUiDoc(A, settings, level);
  if (doc) for (const p of docAssetPaths(doc)) ui.set(p, 'ui document');
  const bg = settings && settings.backgroundImage;
  if (typeof bg === 'string' && bg && !/^(data:|blob:|https?:)/.test(bg)) ui.set(bg, 'background image');
  const missing = [...(m.missing || [])];
  for (const p of ui.keys()) if (bank && bank.has && !bank.has(p)) { ui.delete(p); missing.push({ kind: 'ui', id: p, why: 'UI asset not in the bank', fatal: false }); }
  let paths = [...new Set([...(m.files || []), ...Object.keys(docs), ...ui.keys()])].sort();
  // settings.audio.enabled === false promises "no sound is shipped" (exporter.js SETTINGS_ADJUSTED): sound files and the audio index leave the pack whatever the game's manifest says
  // (a game keeps working: without its audio index it plays nothing). Music only (audio.bgm === false) stays the game's own decision.
  if (settings && settings.audio && settings.audio.enabled === false) {
    const gone = (p) => /\.(mp3|ogg|wav|m4a|opus|aac)$/i.test(p) || /(^|\/)audio\.json$/.test(p);
    for (const p of paths) if (gone(p)) delete docs[p];
    paths = paths.filter((p) => !gone(p));
  }
  const reasons = new Map(paths.map((p) => [p, (m.reasons && m.reasons[p]) || ui.get(p) || 'asset manifest']));
  return { paths, docs, reasons, missing, warnings: m.warnings || [], used: m.used || {}, variants: m.variants || {}, lite: m.lite || null };
}
