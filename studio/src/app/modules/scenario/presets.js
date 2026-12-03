// User scenario presets: kept in this browser (localStorage, every access guarded) and exported / imported as JSON files to share or back up.
import studioConfig from '../../../../studio.config.json';
const STUDIO_FLAT = studioConfig.flat;   // per-product storage prefix (docs/STUDIO_IDENTITY.md)

const KEY = `${STUDIO_FLAT}.scenarioPresets.v1`;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

export const loadPresets = () => read();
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
  const copy = { id: newId(), name: freeName(src.name || name || 'preset'), doc: JSON.parse(JSON.stringify(src.doc || doc)), savedAt: new Date().toISOString() };
  list.splice(i >= 0 ? i + 1 : 0, 0, copy);
  return write(list) ? copy : null;
}
export function downloadJson(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  a.download = name.replace(/[^\w.\-À-ỹ ]+/g, '_'); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function readJsonFile(file) { try { return JSON.parse(await file.text()); } catch { return null; } }

// ---------------------------------------------------------------------------------------------------------------- sample overrides
// The shipped sample scenarios (data/levels, "Màn chơi") are read-only. "Save changes to the sample" keeps the user's edited CONTENT of a sample here, per sample id; the studio
// then opens that version (src/game/studio.js wraps assets.templateJson) until "Restore the original sample" removes it. Same guarded localStorage access as the presets.
const SKEY = `${STUDIO_FLAT}.sampleOverrides.v1`;
const sread = () => { try { const v = JSON.parse(localStorage.getItem(SKEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const swrite = (o) => { try { if (Object.keys(o).length) localStorage.setItem(SKEY, JSON.stringify(o)); else localStorage.removeItem(SKEY); return true; } catch { return false; } };
/** content keys of a scenario document (what a preset / a sample override holds; identity keys such as StageId / DraftName stay the sample's) */
export const SCENARIO_KEYS = ['map', 'weapons', 'rewardStats', 'zombieStats', 'lighting', 'player', 'rounds', 'mechanics', 'tutorial', 'fx', 'objective', 'camera', 'endcard', 'layout', 'weaponView'];
export const sampleOverrides = () => sread();
export const hasSampleOverride = (id) => !!sread()[String(id)];
export function saveSampleOverride(id, content) { const o = sread(); o[String(id)] = { content, savedAt: new Date().toISOString() }; return swrite(o); }
export function clearSampleOverride(id) { const o = sread(); delete o[String(id)]; return swrite(o); }
/** the sample as the studio opens it: its identity, with the content the user saved over it (no override = the document untouched) */
export function withSampleOverride(id, doc) {
  const ov = sread()[String(id)];
  if (!ov || !ov.content || !doc) return doc;
  const out = { ...doc };
  for (const k of SCENARIO_KEYS) delete out[k];
  return Object.assign(out, JSON.parse(JSON.stringify(ov.content)));
}
