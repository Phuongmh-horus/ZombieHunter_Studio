// Game camera <-> 3D view. The Cam is the Properties module's (properties/camera.mjs: settings through adapter.camera, or settings.camera).
//   gameCam(view)         the game camera now (settings first, else the scene renderer's gameCamera())
//   viewAsCam(view)       the 3D perspective view as a Cam (position + rotation from the view, fov of the view, the rest from the game camera)
//   applyViewToCamera     "set the game camera from this view": ONE undo step
//   navigated(view)       link (a): while the user navigates, the game camera follows (throttled; a burst of navigation = ONE undo step)
//   followGameCam(view)   link (b): the view follows the game camera when it changes (Properties, undo ...)
import { editor } from '../../core/editor.js';
import { getRole } from '../../core/role.js';
import { canAuthor } from '../../core/roles.mjs';
import { t } from '../../core/i18n.js';
import { deepClone, getPath, setPath } from '../../core/util.js';
import { normalizeCam, camFromSettings, camToSettings } from '../properties/camera.mjs';
import { S } from './store.js';
import * as M from './scene_math.mjs';

const THROTTLE = 80, IDLE = 350;
let guard = false, burst = null, lastWrite = 0, dirtyNav = false, idle = 0, cur = null;

export function gameCam(view) {
  const hook = editor.adapter.camera;
  let live = null;
  try { const r = view && view.gr; live = r && typeof r.gameCamera === 'function' ? r.gameCamera() : null; } catch (e) { live = null; }
  if (hook) {
    const cam = camFromSettings(editor.settings, hook, live), origin = hook.sceneOrigin?.(editor.level);
    return origin ? { ...cam, position: cam.position.map((v, i) => v + origin[i]) } : cam;
  }
  return live ? normalizeCam(live) : null;
}
export function viewAsCam(view) {
  const base = gameCam(view) || normalizeCam(undefined);
  return normalizeCam({ ...base, ...M.viewToCam(view.s3), fov: view.persp.fov }, base);
}
const settingsMap = (cam, hook) => {
  const origin = hook.sceneOrigin?.(editor.level);
  const stored = origin ? { ...cam, position: cam.position.map((v, i) => v - origin[i]) } : cam;
  return camToSettings(stored, hook, editor.settings);
};
const nearCam = (a, b) => a.position.every((v, i) => Math.abs(v - b.position[i]) < 2e-3) && a.rotation.every((v, i) => Math.abs(M.wrapDeg(v - b.rotation[i])) < 2e-3);
const active = (view) => canAuthor(getRole()) && S.link && !!editor.adapter.camera && !editor.adapter.camera.readOnly && view.is3D() && !S.iso;

/** write the Cam through the adapter's mapping: one undo step (`patchMany` handles one path too) */
export function applyViewToCamera(view) {
  const hook = editor.adapter.camera, cam = view.viewAsGameCamera();
  if (!canAuthor(getRole()) || !hook || !cam) return false;
  guard = true;
  try { editor.patchMany('settings', settingsMap(cam, hook), { label: t('scn.cam.set') }); } finally { guard = false; }
  return true;
}

function write(view) {
  const hook = editor.adapter.camera, map = settingsMap(viewAsCam(view), hook);
  if (!burst) burst = { before: new Map(Object.keys(map).map((p) => [p, deepClone(getPath(editor.settings, p))])), after: map };
  guard = true;
  try { for (const [p, v] of Object.entries(map)) setPath(editor.settings, p, deepClone(v)); editor.emit('settings', { kind: 'live', path: Object.keys(map)[0] }); } finally { guard = false; }
  burst.after = map; lastWrite = performance.now(); dirtyNav = false;
}
/** the burst is over: put the start values back silently, then record the end values as ONE undo step */
function endBurst() {
  const b = burst; burst = null; idle = 0; if (!b) return;
  guard = true;
  try {
    for (const [p, v] of b.before) setPath(editor.settings, p, deepClone(v));
    editor.patchMany('settings', b.after, { label: t('scn.link.undo') });
  } finally { guard = false; }
}
/** the user moved the 3D view (pointer, wheel, fly); `end` = the pointer was released */
export function navigated(view, end = false) {
  if (!active(view)) return;
  cur = view;
  if (performance.now() - lastWrite >= THROTTLE) write(view); else dirtyNav = true;
  clearTimeout(idle);
  idle = setTimeout(() => { if (dirtyNav && cur && active(cur)) write(cur); endBurst(); }, end ? 60 : IDLE);
}
/** the game camera changed (not by us): the view follows it, keeping its own distance */
export function followGameCam(view) {
  if (guard || burst || !active(view)) return;
  const cam = gameCam(view); if (!cam) return;
  const sameFov = cam.projection === 'orthographic' || Math.abs(cam.fov - view.persp.fov) < 1e-3;
  if (sameFov && nearCam(cam, viewAsCam(view))) return;
  if (cam.projection !== 'orthographic') { view.persp.fov = cam.fov; view.persp.updateProjectionMatrix(); }
  Object.assign(view.s3, M.camToView(cam, view.s3.dist)); view.anim = null; view.dirty = 4;
}
