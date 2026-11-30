// PlayTest instances: the panel `playtest` is the first one; "Duplicate" makes more (`playtest@2`, `playtest@3` ...), each a panel of its own that can be docked or floated
// and shows its own video-editor camera, so several cameras play side by side. Kept in localStorage (zombie_hunter.playtest.v1) = { cams: { <id>: camId }, huds: { <id>: false }, insts: [id] }.
// ONE game: the first instance plays it; a copy has no game of its own, it draws that game from its own camera (viewer.js) and mirrors its HUD
// while the copy's HUD switch is on (and the video editor's Hide UI is off). So a copy is silent. A copy closed in the layout is dropped here (its panel is unregistered).
import { registerPanel, registry } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { layout } from '../../shell/layout/store.js';

export const ROOT = 'playtest';
export const MAX_INSTS = 4;                 // each one is a WebGL context: browsers allow ~16, a game needs several
const KEY = 'zombie_hunter.playtest.v1';
const state = { cams: {}, huds: {}, insts: [] };
let make = null;                            // (id) => panel definition, set by startInsts()

try {
  const j = JSON.parse(globalThis.localStorage.getItem(KEY) || 'null');
  if (j && typeof j === 'object') {
    if (j.cams && typeof j.cams === 'object') for (const [k, v] of Object.entries(j.cams)) if (typeof v === 'string') state.cams[k] = v;
    if (j.huds && typeof j.huds === 'object') for (const [k, v] of Object.entries(j.huds)) if (v === false) state.huds[k] = false;
    if (Array.isArray(j.insts)) state.insts = j.insts.filter((x) => typeof x === 'string' && /^playtest@\d{1,3}$/.test(x)).slice(0, MAX_INSTS - 1);
  }
} catch (e) { /* a broken value: start clean */ }
const save = () => { try { globalThis.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } };

export const instIds = () => [ROOT, ...state.insts];
export const isCopy = (id) => id !== ROOT;
export const camOf = (id) => state.cams[id] || 'c1';
export function setCam(id, camId) { state.cams[id] = camId; save(); }
export const hudOf = (id) => state.huds[id] !== false;
export function setHud(id, on) { if (on) delete state.huds[id]; else state.huds[id] = false; save(); }
const label = (id) => (isCopy(id) ? `PlayTest ${id.split('@')[1]}` : null);
const put = (id) => registerPanel({ ...make(id), id, titleOf: () => label(id) });

/** called by register(): `mk(id)` builds the panel definition; copies of the last session come back before the layout is restored */
export function startInsts(mk) {
  make = mk;
  for (const id of state.insts) put(id);
  editor.on('layout', () => {
    const st = layout.get();
    if (!st) return;
    const placed = (id) => st.floats.some((f) => f.id === id) || Object.values(st.zones).some((z) => z.tabs.includes(id));
    for (const id of [...state.insts]) if (!placed(id)) dropInst(id);
  });
}
/** a new instance with the camera of `from`; its panel floats and is shown. null at MAX_INSTS */
export function cloneInst(from) {
  if (state.insts.length >= MAX_INSTS - 1) return null;
  let n = 2; while (state.insts.includes('playtest@' + n)) n++;
  const id = 'playtest@' + n;
  state.insts.push(id); state.cams[id] = camOf(from); save();
  put(id);
  layout.float(id, { x: 260 + (n % 4) * 30, y: 110 + (n % 4) * 30, w: 340, h: 620 });
  return id;
}
export function dropInst(id) {
  if (!isCopy(id)) return;
  state.insts = state.insts.filter((x) => x !== id); delete state.cams[id]; delete state.huds[id]; save();
  registry.remove('panels', id);
}
