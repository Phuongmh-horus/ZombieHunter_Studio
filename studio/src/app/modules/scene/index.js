// Scene Editor module (docs/SCENE.md): a 2D (Front / Top / Side planes) and 3D view of the level over the Core viewport, with Unity-style navigation, selection, move / rotate /
// scale gizmos, snapping, shading modes, a Hierarchy, the game camera frustum, a link between the game camera and the 3D view, and drops from the asset library.
// It needs the optional adapter seam `scene` (src/shared/game-adapter.mjs); without it nothing shows. Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
// Keys: Q W E R = hand / move / rotate / scale and F = frame, only while the Scene shows (commands of order 1 win over the Core's `w` = fit width and `f` = fit level: the first command
// whose `when` is true runs). 1 / 2 / 3 stay with the Core and the game (a game's Spawn Mode registers its own commands).
import { registerHud, registerCommand } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './scene.css';
import { S, setS, sceneOn, sceneAvailable, cams } from './store.js';
import { SceneMount, sceneView, whenView } from './SceneUI.jsx';
import { applyViewToCamera } from './camlink.js';
import { PLANE_IDS } from './scene_math.mjs';

const ROLES = ['ve', 'dev'];
const avail = () => sceneAvailable();
const hasCam = () => sceneAvailable() && !!editor.adapter.camera;
const canSetCam = () => hasCam() && !editor.adapter.camera.readOnly;   // readOnly: look through the game camera only
const flying = () => { const v = sceneView(); return !!(v && v.flying); };

/** "look through the game camera": the 3D view at the game camera (opens the 3D view first when it is not showing) */
function align() {
  cams.fitted = true;                                  // the first sync must not frame the whole level over it
  if (S.mode !== '3d' || S.iso) setS({ mode: '3d', iso: false });
  whenView((v) => v.alignGameCamera());
  return true;
}

export function register() {
  registerHud({ id: 'scene', anchor: 'tr', order: 1, component: SceneMount });
  const C = (def) => registerCommand({ group: 'view', order: 1, roles: ROLES, ...def });   // order 1: before the Core's w / f (see above)
  for (const m of ['flat', '2d', '3d']) C({ id: 'scene.mode.' + m, label: 'scn.cmd.' + m, icon: m === 'flat' ? 'frame' : m === '2d' ? 'grid' : 'cube', when: () => avail() && S.mode !== m, run: () => setS({ mode: m }) });
  for (const p of PLANE_IDS) C({ id: 'scene.plane.' + p, label: 'scn.cmd.plane.' + p, icon: 'grid', when: () => avail() && S.mode === '2d' && S.plane !== p, run: () => setS({ plane: p }) });
  for (const [id, k, icon] of [['hand', 'q', 'hand'], ['move', 'w', 'move'], ['rotate', 'e', 'rotate'], ['scale', 'r', 'crop']]) {
    // while the right button is held Q / W / E go to the camera (fly): the command stays "on" so the Core's `w` does not run, and does nothing
    C({ id: 'scene.tool.' + id, roles: id === 'scale' ? ['dev'] : ROLES, label: 'scn.tool.' + id, icon, shortcut: k, when: sceneOn, run: () => { if (!flying()) setS({ tool: id }); } });
  }
  C({ id: 'scene.fly', label: 'scn.k.fly', icon: 'move', shortcut: 'a|s|d', when: flying, run: () => {} });
  C({ id: 'scene.frame', label: 'scn.frame', icon: 'target', shortcut: 'f', when: () => sceneOn() && !!sceneView(), run: () => sceneView().frame() });
  C({ id: 'scene.help', roles: ['dev'], label: 'scn.help', icon: 'keyboard', when: sceneOn, run: () => editor.emit('scene.help') });
  C({ id: 'scene.hier', roles: ['dev'], label: 'scn.cmd.hier', icon: 'menu', when: avail, run: () => setS({ hierarchy: !S.hierarchy }) });
  C({ id: 'scene.align', label: 'scn.align', icon: 'camera', when: hasCam, run: align });
  C({ id: 'scene.setCamera', roles: ['dev'], label: 'scn.cam.set', icon: 'frame', when: () => canSetCam() && S.mode === '3d' && !S.iso && !!sceneView(), run: () => { applyViewToCamera(sceneView()); } });
  C({ id: 'scene.link', roles: ['dev'], label: 'scn.cmd.link', icon: 'link', when: canSetCam, run: () => setS({ link: !S.link }) });
  editor.provide('scene', {
    view: sceneView, state: S, set: setS,
    frame: (items) => { const v = sceneView(); if (v) v.frame(items); },
    /** the 3D perspective view as a Cam ({ projection, position, rotation, fov, orthSize, near, far }); null outside it */
    viewAsGameCamera: () => { const v = sceneView(); return v ? v.viewAsGameCamera() : null; },
    /** the 3D view looks through the game camera (opens it when needed) */
    alignGameCamera: align,
    /** write the 3D view into the game camera: ONE undo step; false outside the 3D perspective view */
    setGameCamera: () => { const v = sceneView(); return v ? applyViewToCamera(v) : false; },
  });
}
