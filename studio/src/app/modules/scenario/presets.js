// User scenario presets: kept in this browser (localStorage, every access guarded) and exported / imported as JSON files to share or back up.
import studioConfig from '../../../../studio.config.json';
import { SCENARIO_KEYS, applySampleContent } from '../../../shared/sample-overrides.mjs';
const STUDIO_FLAT = studioConfig.flat;   // per-product storage prefix (docs/STUDIO_IDENTITY.md)

const KEY = `${STUDIO_FLAT}.scenarioPresets.v1`;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.map(scenePreset))); return true; } catch { return false; } };

const SCENE_KEYS = ['map', 'lighting', 'camera', 'layout', 'weaponView'];
const LAYOUT_KEYS = ['rewardPoints', 'spawns', 'routesAdd', 'routesOff', 'routePoints', 'routeKinds', 'routeStarts', 'explosives', 'explosiveBarrels'];
const pick = (doc, keys) => Object.fromEntries(keys.filter((k) => doc?.[k] !== undefined).map((k) => [k, doc[k]]));

export function presetContent(doc) {
  const scene = pick(doc, SCENE_KEYS);
  if (scene.layout !== undefined) scene.layout = pick(scene.layout, LAYOUT_KEYS);
  if (doc?.player?.view?.init !== undefined) scene.player = { view: { init: doc.player.view.init } };
  return structuredClone(scene);
}

export function withScenePreset(doc, preset) {
  const next = { ...doc };
  const { player, ...scene } = presetContent(preset);
  for (const k of SCENE_KEYS) delete next[k];
  if (doc.player?.view || player) {
    const view = { ...doc.player?.view };
    delete view.init;
    Object.assign(view, player?.view);
    next.player = { ...doc.player, view };
  }
  return Object.assign(next, scene);
}

const scenePreset = (p) => ({ ...p, doc: presetContent(p.doc) });

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

export const loadPresets = () => read().map(scenePreset);
export function savePreset(name, doc) {
  const list = read(), existing = list.findIndex((p) => p.name === name);
  if (existing >= 0) return updatePreset(list[existing].id, doc);
  list.unshift({ id: newId(), name, doc, savedAt: new Date().toISOString() });
  return write(list);
}
export const deletePreset = (id) => write(read().filter((p) => p.id !== id));
const edit = (id, fn) => {
  const list = read(), index = list.findIndex((p) => p.id === id);
  if (index < 0) return false;
  list[index] = { ...fn(list[index]), savedAt: new Date().toISOString() };
  return write(list);
};
export const renamePreset = (id, name) => edit(id, (p) => ({ ...p, name }));
/** "apply back": the preset takes the open scenario's content, keeps its id and name */
export const updatePreset = (id, doc) => edit(id, (p) => ({ ...p, doc }));
/** a free name: "X (2)", "X (3)" ... */
export function freeName(name) {
  const taken = new Set(read().map((p) => p.name)), base = name.replace(/ \(\d+\)$/, '');
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) if (!taken.has(`${base} (${i})`)) return `${base} (${i})`;
}
/** a copy right after the original (a new id), returns it */
export function duplicatePreset(id, doc, name) {
  const list = read(), i = list.findIndex((p) => p.id === id), src = i >= 0 ? list[i] : { name, doc };
  const copy = { id: newId(), name: freeName(src.name || name || 'preset'), doc: presetContent(src.doc || doc), savedAt: new Date().toISOString() };
  list.splice(i >= 0 ? i + 1 : 0, 0, copy);
  return write(list) ? copy : null;
}
// ---------------------------------------------------------------------------------------------------------------- map default setups
// "Setup mặc định của map": the scene content (lighting, camera, layout...) a preset saved onto a map. Batch export applies it to that map instead of the bare catalog default.
const MKEY = `${STUDIO_FLAT}.mapSetups.v1`;
const mread = () => { try { const v = JSON.parse(localStorage.getItem(MKEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const mwrite = (o) => { try { if (Object.keys(o).length) localStorage.setItem(MKEY, JSON.stringify(o)); else localStorage.removeItem(MKEY); return true; } catch { return false; } };
/** { mapId: { doc, name, savedAt } } */
export const loadMapSetups = () => mread();
export const mapSetupOf = (mapId) => mread()[String(mapId)] || null;
/** the preset's scene content becomes the default setup of its own map (overwrites the previous one); returns the map id or null */
export function saveMapSetup(doc, name) {
  const map = doc?.map || 'wwz02', o = mread();
  o[map] = { doc: presetContent({ ...doc, map }), name: name || map, savedAt: new Date().toISOString() };
  return mwrite(o) ? map : null;
}
export function clearMapSetup(mapId) { const o = mread(); delete o[String(mapId)]; return mwrite(o); }

export function downloadJson(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  a.download = name.replace(/[^\w.\-À-ỹ ]+/g, '_'); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function readJsonFile(file) { try { return JSON.parse(await file.text()); } catch { return null; } }

// ---------------------------------------------------------------------------------------------------------------- sample overrides
// Server mode stores sample content in data/sample-overrides. Standalone builds use browser storage.
const files = new Map();
const fileMode = () => globalThis.__ZH_SAMPLE_FILES__ === true;
const sampleUrl = (id) => '/samples/' + encodeURIComponent(id);
const SKEY = `${STUDIO_FLAT}.sampleOverrides.v1`;
const sread = () => { try { const v = JSON.parse(localStorage.getItem(SKEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const swrite = (o) => { try { if (Object.keys(o).length) localStorage.setItem(SKEY, JSON.stringify(o)); else localStorage.removeItem(SKEY); return true; } catch { return false; } };
/** Full sample override content. Identity keys such as StageId and DraftName stay the sample's. */
export { SCENARIO_KEYS };
export const sampleOverrides = () => sread();
export const hasSampleOverride = (id) => fileMode() ? files.has(String(id)) : sread()[String(id)]?.reset ? false : files.has(String(id)) || !!sread()[String(id)];
export async function saveSampleOverride(id, content) {
  if (fileMode()) {
    try {
      const res = await fetch(sampleUrl(id), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(content) });
      if (!res.ok) return false;
    } catch { return false; }
    files.set(String(id), content);
    return true;
  }
  const o = sread();
  o[String(id)] = { content, savedAt: new Date().toISOString(), version: 2 };
  return swrite(o);
}
export async function clearSampleOverride(id) {
  if (fileMode()) {
    try { if (!(await fetch(sampleUrl(id), { method: 'DELETE' })).ok) return false; }
    catch { return false; }
    files.delete(String(id));
  }
  const o = sread();
  if (!fileMode() && files.has(String(id))) { o[String(id)] = { reset: true }; return swrite(o); }
  if (!(String(id) in o)) return true;
  delete o[String(id)];
  return swrite(o);
}
/** the sample as the studio opens it: its identity, with the content the user saved over it (no override = the document untouched) */
export async function withSampleOverride(id, doc, bank) {
  if (!doc) return doc;
  const key = String(id);
  if (fileMode()) {
    const res = await fetch(sampleUrl(key));
    if (!res.ok) throw new Error('Could not open saved sample ' + key);
    const content = await res.json();
    if (content) files.set(key, content); else files.delete(key);
  } else {
    const path = `sample-overrides/${key}.json`;
    if (!files.has(key) && bank?.has(path)) files.set(key, await bank.json(path));
  }
  const local = fileMode() ? null : sread()[key];
  const saved = files.get(key);
  const content = local?.reset ? null : local?.content || saved;
  if (!content) return doc;
  // Older browser overrides predate the HUD keys and inherit the sample's presentation.
  const replaceKeys = !local || local.version === 2 ? SCENARIO_KEYS : SCENARIO_KEYS.slice(0, SCENARIO_KEYS.indexOf('hud')).filter((k) => k !== 'effects');
  return applySampleContent(doc, content, replaceKeys);
}
