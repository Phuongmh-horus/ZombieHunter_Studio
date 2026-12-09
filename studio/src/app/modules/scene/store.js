// Scene Editor view state: mode (flat | 2d | 3d), 2D plane, tool, shading, gizmo toggles, snapping, pivot / space, camera link, and the view-only hidden entries.
// Persisted in localStorage (own key: the Core UI prefs have a fixed key list); a change is announced on the editor topic 'scene'.
import { getLang, t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { camFromSettings, camToSettings } from '../properties/camera.mjs';
import { setPath } from '../../core/util.js';
import { DEFAULT_S2, DEFAULT_S3 } from './scene_math.mjs';

const KEY = 'zombie_hunter.scene.v1';
const DEFAULTS = {
  mode: 'flat',            // 'flat' (the Core viewport) | '2d' | '3d'
  plane: 'top',            // 2D plane: 'front' (XY) | 'top' (XZ, seen from above) | 'side' (ZY)
  tool: 'move',            // 'hand' | 'move' | 'rotate' | 'scale'
  shading: 'shaded',       // 'shaded' | 'wire' | 'both'
  iso: false,              // 3D: orthographic (Iso) instead of perspective
  pivot: 'center',         // 'pivot' | 'center'
  space: 'global',         // 'global' | 'local'
  snapMove: 0.5, snapRot: 15, snapAlways: false,
  gizmos: { grid: true, frustum: true },   // built-ins; the ids of the adapter's gizmos are added as they are toggled
  hierarchy: true,         // the Hierarchy beside the view
  hierW: 248,              // its width in px (drag its right edge)
  camPreview: true,        // the game camera preview box in the corner of the view (click = PlayTest device mode)
  realtime: false,         // isolated Scene gameplay preview
  link: false,             // the game camera follows the 3D view and the other way round (docs/SCENE.md)
};
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return { ...DEFAULTS, ...pick(s, Object.keys(DEFAULTS)), gizmos: { ...DEFAULTS.gizmos, ...(s.gizmos && typeof s.gizmos === 'object' ? s.gizmos : {}) } };
  } catch (e) { /* private mode, or not JSON */ }
  return { ...DEFAULTS, gizmos: { ...DEFAULTS.gizmos } };
}
export const S = load();
/** view-only hidden entries ('prop:3'), never saved into the level */
export const hidden = new Set();
/** the camera of the 3D and the 2D view, kept while the view is closed (flat mode) so it opens where it was */
export const cams = { s3: { ...DEFAULT_S3, pivot: [...DEFAULT_S3.pivot] }, s2: { ...DEFAULT_S2, pivot: [...DEFAULT_S2.pivot] }, fitted: false };

export function setS(patch) {
  const gz = patch.gizmos ? { ...S.gizmos, ...patch.gizmos } : S.gizmos;
  Object.assign(S, patch, { gizmos: gz });
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* quota */ }
  editor.emit('scene', patch);
}
export const sceneHook = () => {
  const s = editor.adapter && editor.adapter.scene, hook = editor.adapter?.camera;
  if (!(s && typeof s.entries === 'function' && typeof s.transformEntry === 'function')) return null;
  return { ...s,
    entries(level) {
      const entries = s.entries(level, getLang());
      if (typeof hook?.sceneOrigin !== 'function') return entries;
      const cam = camFromSettings(editor.settings, hook), origin = hook.sceneOrigin(level);
      return [...entries, { kind: 'camera', id: 'game', label: t('scn.gamecam'), group: t('scn.cameras'), icon: 'camera', color: '#ffffff',
        pos: cam.position.map((v, i) => v + origin[i]), rot: cam.rotation, size: [2, 2, 3], scalable: false }];
    },
    transformEntry(level, key, patch) {
      if (key !== 'camera:game' || typeof hook?.sceneOrigin !== 'function') return s.transformEntry(level, key, patch);
      const cam = camFromSettings(editor.settings, hook), origin = hook.sceneOrigin(level);
      if (patch.pos) cam.position = patch.pos.map((v, i) => v - origin[i]);
      if (patch.rot) cam.rotation = patch.rot.slice();
      const map = camToSettings(cam, hook, editor.settings);
      for (const [path, value] of Object.entries(map)) setPath(editor.settings, path, value);
      editor.emit('settings', { kind: 'live', path: Object.keys(map)[0] });
    },
  };
};
export const sceneAvailable = () => !!sceneHook() && !!editor.level;
/** the Scene view is showing (a 2D / 3D mode, a game with the seam, a level) */
export const sceneOn = () => S.mode !== 'flat' && sceneAvailable();
export const keyOf = (it) => `${it.kind}:${it.id}`;
export function toggleHidden(it) { const k = keyOf(it); if (hidden.has(k)) hidden.delete(k); else hidden.add(k); editor.emit('scene', { hidden: true }); }
/** gizmo toggles: a built-in, or the id of an adapter gizmo (default from its declaration) */
export const gizmoOn = (id, dflt = false) => (id in S.gizmos ? !!S.gizmos[id] : !!dflt);
editor.on('level', (e) => { if (e && (e.kind === 'load' || e.kind === 'replace')) { hidden.clear(); cams.fitted = false; editor.emit('scene', { hidden: true }); } });
