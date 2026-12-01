// User scenario presets: kept in this browser (localStorage, every access guarded) and exported / imported as JSON files to share or back up.
import studioConfig from '../../../../studio.config.json';
const STUDIO_FLAT = studioConfig.flat;   // per-product storage prefix (docs/STUDIO_IDENTITY.md)

const KEY = `${STUDIO_FLAT}.scenarioPresets.v1`;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };

export const loadPresets = () => read();
export function savePreset(name, doc) {
  const list = read().filter((p) => p.name !== name);
  list.unshift({ id: `p${Date.now().toString(36)}`, name, doc, savedAt: new Date().toISOString() });
  return write(list);
}
export const deletePreset = (id) => write(read().filter((p) => p.id !== id));
const edit = (id, fn) => write(read().map((p) => (p.id === id ? { ...fn(p), savedAt: new Date().toISOString() } : p)));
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
  const copy = { id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: freeName(src.name || name || 'preset'), doc: JSON.parse(JSON.stringify(src.doc || doc)), savedAt: new Date().toISOString() };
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
