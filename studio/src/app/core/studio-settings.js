// Studio-wide settings: the asset / model levers that every scenario and every Optimize preset share. They are not part of a scenario document:
//   assetGlobal   { image?: { q, scale }, imageRules?: [{ path, pref }], audio? }   the image level for every file, rules by folder (pref null = keep the original bytes)
//   modelGlobal   { detail } | { fit: 'budget' }                                       the mesh detail of every model without an own entry
//   tier          asset tier ('lite'), absent = the game's default tier
// The editor lays these values over every document it opens (loadLevel is wrapped here, so no core file changes) and a change writes them to the studio, not to the document.
// Defaults: studio-defaults.json (next to this file), bundled into the build. On the local studio every change is also written to that file (/api/studio-settings, tools/studio-server.mjs),
// so the next build keeps it. localStorage keeps the last edit in this browser, but only while its version matches the defaults file.
import { editor } from './editor.js';
import studioConfig from '../../../studio.config.json';
import DEFAULTS from './studio-defaults.json';

const KEY = studioConfig.flat + '.studioSettings';
const API = '/api/studio-settings';
const FIELDS = ['assetGlobal', 'modelGlobal', 'tier'];
const clone = (v) => JSON.parse(JSON.stringify(v));
const pick = (v) => { const out = {}; for (const k of FIELDS) if (v && v[k] != null) out[k] = clone(v[k]); return out; };

function initial() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.version === DEFAULTS.version) return pick(s);
  } catch { /* no storage (private mode) or an old value: the defaults file */ }
  return pick(DEFAULTS);
}
let current = initial();
let writes = Promise.resolve();

/** true for the paths that live in the studio, not in the document ('assetGlobal', 'modelGlobal', 'quality.assetTier') */
export const isStudioPath = (path) => path === 'assetGlobal' || path === 'modelGlobal' || path === 'quality.assetTier';
const keyOf = (path) => (path === 'quality.assetTier' ? 'tier' : path);

/** lay the studio values over a settings object, in place: what a document gets on open and after every studio change */
function overlay(s) {
  for (const k of ['assetGlobal', 'modelGlobal']) { if (current[k]) s[k] = clone(current[k]); else delete s[k]; }
  if (current.tier) s.quality = { ...(s.quality || {}), assetTier: current.tier };
  else if (s.quality) { delete s.quality.assetTier; if (!Object.keys(s.quality).length) delete s.quality; }
  return s;
}

/** write the whole studio value: localStorage now, the defaults file on the local studio (a static build has no such route: the write is skipped) */
function save() {
  const body = JSON.stringify({ version: DEFAULTS.version, ...current }, null, 2) + '\n';
  try { localStorage.setItem(KEY, body); } catch { /* private mode: this session only */ }
  if (!/^https?:$/.test(location.protocol)) return;   // a built file opened from disk: there is no local studio server to write to
  writes = writes.then(async () => {
    const res = await fetch(API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body }).catch(() => null);   // no network: a built file, nothing to write
    if (res && !res.ok && res.status !== 404 && res.status !== 405) {   // 404 / 405: a static server without the route
      console.warn('studio settings: not written to the defaults file', res.status);
      editor.toast?.('Không ghi được file giá trị mặc định (studio-defaults.json)', { kind: 'warning' });
    }
  });
}

/**
 * set one studio value (undefined / null = remove it, back to the game's default). One undo step (label), but the value outlives the scenario: undoing it
 * restores the studio value, not the document. Returns false when nothing changed.
 */
export function setStudio(path, value, label = path) {
  const key = keyOf(path);
  if (!FIELDS.includes(key)) throw new Error('not a studio setting: ' + path);
  const next = value == null ? undefined : clone(value), prev = current[key] === undefined ? undefined : clone(current[key]);
  if (JSON.stringify(prev ?? null) === JSON.stringify(next ?? null)) return false;
  const write = (v) => {
    if (v === undefined) delete current[key]; else current[key] = clone(v);
    overlay(editor.settings);
    save();
    editor.emit('settings', { kind: 'patch', path });
  };
  editor.exec(label, () => write(next), () => write(prev));
  return true;
}

// every document the editor opens gets the studio values (the settings it was saved with are replaced, the document keeps the rest)
const loadLevel = editor.loadLevel.bind(editor);
editor.loadLevel = (src, opts = {}) => {
  if (opts.settings === undefined) return loadLevel(src, opts);
  const base = opts.settings || (editor.adapter?.defaultSettings?.() ?? {});
  return loadLevel(src, { ...opts, settings: overlay(clone(base)) });
};
overlay(editor.settings);
