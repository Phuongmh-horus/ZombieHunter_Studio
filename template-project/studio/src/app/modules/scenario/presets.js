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
export function downloadJson(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  a.download = name.replace(/[^\w.\-À-ỹ ]+/g, '_'); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function readJsonFile(file) { try { return JSON.parse(await file.text()); } catch { return null; } }
