// The cameras the Scene Editor draws as frustums: in the VE role every camera of the video editor's list (service 've.camApi', one per PlayTest
// tab), else the project (game) camera. A list camera without its own values follows the project camera. The list cameras are moved and
// turned with the gizmo (SceneView: click the camera's label); their values go back to the video editor (local, like the rest of its state).
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { getRole } from '../../core/role.js';
import { normalizeCam } from '../properties/camera.mjs';
import { gameCam } from './camlink.js';

const own = (c) => !!(c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length);
const originOf = () => { const h = editor.adapter.camera; return (h && typeof h.sceneOrigin === 'function' && h.sceneOrigin(editor.level)) || [0, 0, 0]; };
const api = () => (getRole() === 've' && editor.adapter.camera ? editor.service('ve.camApi') : null);

/** [{ id (null = the project camera, not editable here), name, cam (scene space) }] */
export function sceneCams(view) {
  const proj = gameCam(view), A = api();
  if (!A) return proj ? [{ id: null, name: t('scn.gameCam'), cam: proj }] : [];
  const o = originOf();
  return A.list().map((c) => {
    if (!own(c.cam)) return { id: c.id, name: c.name, cam: proj };
    const n = normalizeCam(c.cam, proj || undefined);
    return { id: c.id, name: c.name, cam: { ...n, position: n.position.map((v, i) => v + o[i]) } };
  }).filter((c) => c.cam);
}
/** a list camera moved in the scene (scene space): stored without the scene origin, as the video editor keeps it */
export function setSceneCam(id, cam) {
  const A = api(); if (!A || id == null) return;
  const o = originOf();
  A.set(id, normalizeCam({ ...cam, position: cam.position.map((v, i) => v - o[i]) }));
}
export const selectSceneCam = (id) => { const A = api(); if (A && id != null) A.select(id); };
