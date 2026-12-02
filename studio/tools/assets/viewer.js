// Unity asset viewer: loads data/unity through the runtime loaders (src/game/engine/unity-model.js).
// Query: ?model=<id>&view=front|side|back&clip=<clipId|state:Name|legacy:Name>&t=<sec>|&f=<0..1>&tier=production
//        ?fps=<weaponId>&clip=legacy:Fire&f=0.5&scene=1      (first-person: WeaponCamera from wwz02 + optional map)
//        ?scene=wwz02_section1&cam=main&paths=1              (scene from Unity main-camera transform)
import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { UnityAssets, createUnityModel, createUnityRoot, createUnityScene, createUnitySkybox, applyUnityCamera, setupUnityRenderer, applyCullingMask } from '../../src/game/engine/unity-model.js';

const q = new URLSearchParams(location.search);
const W = Number(q.get('w') || innerWidth), H = Number(q.get('h') || innerHeight);
const hud = document.getElementById('hud');
const state = (window.__VIEWER = { ready: false, errors: [], info: {} });
window.__THREE = {};
addEventListener('error', (e) => state.errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => state.errors.push(String(e.reason?.stack || e.reason)));

const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
setupUnityRenderer(renderer);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3a3d44);
const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 2000);
const assets = new UnityAssets({ baseUrl: '/data/unity/', tier: q.get('tier') || 'production' });
const unityRoot = createUnityRoot();
scene.add(unityRoot);
// WeaponCamera (depth 1, clear depth only, culling mask = weapon layer) is emulated with a second scene.
let weaponScene = null;

async function poseClip(model, spec) {
  if (!spec) return null;
  const anim = model.animator || model.legacy;
  if (!anim) throw new Error('model has no Animator/Animation');
  let action;
  if (spec.startsWith('state:')) action = await anim.playState(spec.slice(6));
  else if (spec.startsWith('legacy:')) action = await anim.playLegacy(spec.slice(7));
  else action = await anim.play(spec);
  if (!action) return null;
  const dur = action.getClip().duration;
  const t = q.has('f') ? Number(q.get('f')) * dur : Number(q.get('t') || 0);
  action.time = Math.min(t, dur);
  anim.mixer.update(0);
  state.info.clip = { name: action.getClip().name, duration: dur, time: action.time, missingPaths: action.getClip().userData.missingPaths };
  return action;
}

function frame(box, view) {
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y, s.z) * 0.5 + 0.05;
  const d = (r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.25;
  // Unity +Z (model forward) is three -Z under the unity root.
  const dir = { front: [0, 0, -1], back: [0, 0, 1], side: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, -0.001] }[view] || [0, 0, -1];
  camera.position.set(c.x + dir[0] * d, c.y + dir[1] * d + r * 0.15, c.z + dir[2] * d);
  camera.lookAt(c);
  camera.near = d / 50;
  camera.far = d * 10;
  camera.updateProjectionMatrix();
}

async function main() {
  if (q.get('model')) {
    const model = await createUnityModel(assets, q.get('model'));
    unityRoot.add(model.root);
    // Spawn frame: root at origin with identity rotation (Instantiate replaces pos/rot), prefab scale kept.
    model.root.position.set(0, 0, 0);
    model.root.quaternion.identity();
    await poseClip(model, q.get('clip'));
    const grid = new THREE.GridHelper(10, 10, 0x9aa0a6, 0x60656c);
    unityRoot.add(grid);
    unityRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const p of model.parts) if (p.mesh.visible) box.expandByObject(p.mesh, true);
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 2, 1));
    frame(box, q.get('view'));
    state.info.box = { min: box.min.toArray(), max: box.max.toArray() };
    state.info.model = { id: model.json.id, parts: model.parts.length, nodes: model.nodes.length, approx: [...new Set(model.parts.flatMap((p) => [].concat(p.mesh.material).map((m) => m.userData.approx).filter(Boolean)))] };
    hud.textContent = `${model.json.id}  ${q.get('view') || 'front'}  ${q.get('clip') || 'bind pose'} ${state.info.clip ? `${state.info.clip.time.toFixed(2)}/${state.info.clip.duration.toFixed(2)}s` : ''}  tier=${assets.tier}  grid 1 m`;
  } else if (q.get('fps')) {
    const sj = await assets.scene('wwz02_section1');
    const g = sj.gameplay;
    const wcam = sj.render.cameras.find((c) => /WeaponCamera/.test(c.node));
    applyUnityCamera(camera, wcam);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    if (q.get('scene') === '1') {
      const s = await createUnityScene(assets, sj, { lightmaps: true });
      applyCullingMask(s.objects, sj.render.cameras.find((c) => /MainCamera/.test(c.node)).cullingMask);
      scene.add(s.root);
      scene.fog = s.fog;
      const sky = await createUnitySkybox(assets, sj);
      if (sky) scene.add(sky);
    }
    const id = q.get('fps');
    const model = await createUnityModel(assets, id);
    const w = g.weapons.find((x) => x.node.endsWith(`/${id}`)) || g.weapons[0];
    const wpose = w.node.endsWith(`/${id}`) ? w : null;
    if (wpose) {
      model.root.position.fromArray(wpose.pos);
      model.root.quaternion.fromArray(wpose.rot);
    } else {
      // Weapon not in wwz02 (e.g. Weapon114 swapped in by booster): placed at the active weapon slot with its own local TRS.
      const slot = g.player.weaponTrans;
      model.root.position.fromArray(slot.pos).add(new THREE.Vector3(...model.json.nodes[0].t));
    }
    weaponScene = new THREE.Scene();
    const wroot = createUnityRoot();
    weaponScene.add(wroot);
    wroot.add(model.root);
    await poseClip(model, q.get('clip'));
    hud.textContent = `FPS ${id}  ${q.get('clip') || 'bind pose'} ${state.info.clip ? `${state.info.clip.time.toFixed(2)}/${state.info.clip.duration.toFixed(2)}s` : ''}  WeaponCamera fov ${wcam.fov} near ${wcam.near}`;
  } else if (q.get('scene')) {
    const s = await createUnityScene(assets, q.get('scene'), { lightmaps: q.get('lm') !== '0', exrLoader: (url) => new EXRLoader().setDataType(THREE.FloatType).loadAsync(url) });
    scene.add(s.root);
    scene.fog = s.fog;
    const sky = await createUnitySkybox(assets, s.json);
    if (sky) scene.add(sky);
    const cam = s.cameras.find((c) => (q.get('cam') === 'weapon' ? /WeaponCamera/ : /MainCamera/).test(c.node));
    if (cam) {
      applyUnityCamera(camera, cam);
      applyCullingMask(s.objects, cam.cullingMask);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    } else {
      // Prefab sets (no camera): orbit view framing the bounds; view=front|side|back|top.
      s.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(s.root);
      camera.fov = 45;
      camera.aspect = W / H;
      frame(box, q.get('view') || 'top');
      scene.add(new THREE.AmbientLight(0xffffff, 1.0), new THREE.DirectionalLight(0xffffff, 1.5));
    }
    if (q.get('paths') === '1') {
      const colors = [0xff4444, 0x44ff44, 0x4488ff, 0xffff44, 0xff44ff, 0x44ffff, 0xffffff, 0xff8800];
      s.json.gameplay.paths.forEach((p, i) => p.wayPoints.forEach((wp) => {
        const pts = wp.points.filter(Boolean).map((v) => new THREE.Vector3(...v));
        if (pts.length > 1) unityRoot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: colors[i % 8], depthTest: false })));
      }));
    }
    state.info.scene = { objects: s.objects.length, camera: cam };
    hud.textContent = `${q.get('scene')}  camera=${cam ? cam.node.split('/').pop() + ' fov ' + cam.fov : 'framed ' + (q.get('view') || 'top')}  tier=${assets.tier}  lightmaps=${q.get('lm') !== '0'}`;
  }
  // Two frames: the first one compiles programs and uploads skinning bone textures.
  const draw = () => {
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (weaponScene) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(weaponScene, camera);
    }
  };
  draw();
  draw();
  Object.assign(window.__THREE, { renderer, scene, camera, THREE });
  state.info.drawCalls = renderer.info.render.calls;
  state.ready = true;
}
main().catch((e) => {
  state.errors.push(String(e.stack || e));
  hud.textContent = String(e);
  state.ready = true;
});
