// Level edits of the Scene Editor: every one goes through the game's `scene.transformEntry(level, key, patch)` / `scene.drop(...)` (which edit the level IN PLACE) and ends as ONE undo step.
//   EditSession  collects drag patches and records one undo step. Scene previews defer the document writes until end().
//   dropEntry    a palette card dropped on the view: the level before / after is the undo step
import { editor } from '../../core/editor.js';
import { deepClone } from '../../core/util.js';
import { sceneHook } from './store.js';

const FIELDS = ['pos', 'rot', 'scale'];
const pickFields = (e, keys) => Object.fromEntries(keys.filter((k) => e[k]).map((k) => [k, e[k].slice()]));

export class EditSession {
  /** label: the undo step's name; starts: the entries (as the game listed them) the drag will touch */
  constructor(label, starts) {
    this.label = label; this.before = new Map(); this.after = new Map(); this.moved = false;
    for (const e of starts) this.before.set(`${e.kind}:${e.id}`, pickFields({ pos: e.pos, rot: e.rot || [0, 0, 0], scale: e.scale || [1, 1, 1] }, FIELDS));
  }
  /** patches = [{ key, patch:{ pos?, rot?, scale? } }] computed from the START state, so applying them again is idempotent */
  apply(patches, { preview = false } = {}) {
    const A = sceneHook(), L = editor.level; if (!A || !L) return;
    for (const { key, patch } of patches) {
      if (!preview) A.transformEntry(L, key, patch);
      this.after.set(key, { ...(this.after.get(key) || {}), ...pickFields(patch, FIELDS) });
    }
    this.moved = true;
    this.preview = preview;
    if (!preview) editor.changed({ label: this.label });
  }
  /** record the drag as one undo step (nothing when it never moved) */
  end() {
    if (!this.moved) return false;
    const A = sceneHook(), after = new Map(this.after), before = new Map([...after.keys()].map((k) => [k, pickFields(this.before.get(k) || {}, Object.keys(after.get(k)))]));
    const replay = (map) => () => { for (const [key, patch] of map) A.transformEntry(editor.level, key, patch); };
    if (this.preview) { replay(after)(); editor.rev++; }
    editor.commit(this.label, replay(after), replay(before));
    return true;
  }
}

/** replace the content of `into` (the live level object) with a copy of `src`, keeping the reference every module holds */
function restore(into, src) { for (const k of Object.keys(into)) delete into[k]; Object.assign(into, deepClone(src)); }

/** drop a card at a Unity point: the game adds the entry; returns its key or null. ONE undo step (the whole level before / after). */
export function dropEntry(label, data, point, info) {
  const A = sceneHook(), L = editor.level; if (!A || typeof A.drop !== 'function' || !L) return null;
  const before = deepClone(L);
  let key = null;
  try { key = A.drop(L, data, point, info || {}); } catch (e) { console.error('scene.drop', e); }
  if (key == null) { restore(L, before); return null; }
  const after = deepClone(L);
  editor.changed({ label });
  editor.commit(label, () => restore(editor.level, after), () => restore(editor.level, before));
  return key;
}

/** the issues the game flags (scene.hierarchy.issues(level)) as Map(key -> text), cached per revision */
let cache = { rev: -1, level: null, map: new Map() };
export function issuesOf(level) {
  const A = sceneHook(), h = A && A.hierarchy;
  if (!level || !h || typeof h.issues !== 'function') return new Map();
  if (cache.rev !== editor.rev || cache.level !== level) {
    let r = null; try { r = h.issues(level); } catch (e) { console.warn('scene.hierarchy.issues', e); }
    cache = { rev: editor.rev, level, map: r instanceof Map ? r : new Map(Object.entries(r || {})) };
  }
  return cache.map;
}
