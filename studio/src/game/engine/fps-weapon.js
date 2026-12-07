// First-person weapon of the WWZ "Playable" packs (play_carbine, play_lmg, play_minigun: skinned arms + gun parts, Unity-baked Idle / Fire / Reload),
// converted by pipeline/unity/convert-playable-guns.mjs into data/unity/models/<id>.json + <tier>/{meshes,textures,clips}. See docs/PLAYABLE_GUNS.md.
//
//   const w = createFpsWeapon({ THREE, bank, id: 'play_carbine', tier: 'ad' });
//   weaponRoot.add(w.object);                 // child of the camera, like assets.js weaponView(id).object
//   w.update(dt, snap);                       // snap = sim snapshot ({ firing, reloading }), or drive it by hand: w.play('Fire'), w.setFireHeld(true)
//   await w.ready;                            // geometry/textures arrive async, the object is usable (empty) at once
//
// No DOM and no import of three here: THREE and the AssetBank (paths under unity/, relative to /data) are passed in, so the same code runs in the
// editor, the exported ad and the Node smoke test (tools/tests/zh_fps_weapon_test.mjs, which injects `loadTexture`).
// Space: everything is built in UNITY space under a z-mirrored group (three.z = -unity.z, same as engine/unity-model.js createUnityRoot), posed
// relative to the weapon camera by json.view (camera at the origin looking +Z). Materials are unlit-with-fixed-light shaders (no scene lights needed):
// the weapon layer is drawn in three's transparent pass after the depth clear (view.js), so meshes are `transparent` with NoBlending like the other guns.
import { decodeZMesh } from './mesh-codec.js';

export const FPS_WEAPON_IDS = ['play_carbine', 'play_lmg', 'play_minigun'];
// [geometry + clip tier, texture tier] per asset tier name, as engine/provider.js TIERS
const TIERS = { production: ['production', 'production'], ad: ['production', 'lite'], lite: ['lite', 'lite'] };
// WWZ gun rig nodes and receiver openings. The packs contain the gun parts but no emitter anchor.
const SHELL_PORTS = {
  play_carbine: { node: 'carbine', pos: [0.024, 0.095, 0.14] },
  play_lmg: { node: 'base', pos: [0.027, 0.027, -0.025] },
  play_minigun: { node: 'MINIGUN', pos: [-0.12, 0.12, 0.14] },
};
const ORDER = 1000;   // renderOrder of the gun (view.js: depth clear is 900, the shot flash 1001)

const VERT_NORMAL = '#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )';

/** gamma-space (Unity Gamma project) shading from the packed maps: R ao, G roughness, B metallic; optional tangent-space normal map */
function pbrMaterial(THREE, desc, tex, light) {
  const m = new THREE.MeshBasicMaterial({ map: tex.color || null, fog: false });
  m.transparent = true; m.blending = THREE.NoBlending; m.depthWrite = true;   // drawn after the depth clear, opaque look
  const hasNormal = !!tex.normal, hasOrm = !!tex.orm;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOrm = { value: tex.orm || null };
    sh.uniforms.uNrm = { value: tex.normal || null };
    sh.uniforms.uLightDir = { value: new THREE.Vector3(...light.dir).normalize() };
    sh.uniforms.uLight = { value: new THREE.Vector3(...light.color) };
    sh.uniforms.uSky = { value: new THREE.Vector3(...light.sky) };
    sh.uniforms.uGround = { value: new THREE.Vector3(...light.ground) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vZhN; varying vec3 vZhP;')
      .replace(VERT_NORMAL, '#if 1')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvZhN = normalize(transformedNormal); vZhP = mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
        uniform sampler2D uOrm; uniform sampler2D uNrm; uniform vec3 uLightDir; uniform vec3 uLight; uniform vec3 uSky; uniform vec3 uGround;
        varying vec3 vZhN; varying vec3 vZhP;
        vec3 zhPerturb(vec3 N, vec3 p, vec2 uv, vec3 mapN) {
          vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
          vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
          vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
          float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
          return normalize(T * (mapN.x * sc) + B * (mapN.y * sc) + N * (mapN.z * sc));
        }
        vec3 zhShade(vec3 albedo) {
          vec3 N = normalize(vZhN);
          ${hasNormal ? 'N = zhPerturb(N, vZhP, vMapUv, texture2D(uNrm, vMapUv).xyz * 2.0 - 1.0);' : ''}
          vec3 orm = ${hasOrm ? 'texture2D(uOrm, vMapUv).rgb' : 'vec3(1.0, 0.6, 0.0)'};
          float ao = orm.r, rough = orm.g, metal = orm.b;
          vec3 L = normalize(uLightDir), V = normalize(-vZhP), H = normalize(L + V);
          float ndl = max(dot(N, L), 0.0);
          vec3 amb = mix(uGround, uSky, N.y * 0.5 + 0.5);
          vec3 diffc = albedo * (1.0 - 0.8 * metal);
          vec3 F0 = mix(vec3(0.04), albedo, metal);
          float shin = mix(120.0, 6.0, rough);
          float spec = pow(max(dot(N, H), 0.0), shin) * (shin + 8.0) / 25.1 * ndl;
          vec3 env = F0 * mix(uGround, uSky, clamp(reflect(-V, N).y * 0.5 + 0.5, 0.0, 1.0)) * (1.0 - rough) * 1.2;
          return diffc * (amb * ao + uLight * ndl) + (F0 * spec * uLight + env) * mix(1.0, ao, 0.7);
        }`)
      .replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', 'vec3 outgoingLight = zhShade(diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => `zh-fps-pbr${hasNormal ? 'n' : ''}${hasOrm ? 'o' : ''}`;
  m.name = desc.name;
  return m;
}

/** textured glass: alpha blended over the gun (red dot reticle) */
function lensMaterial(THREE, desc, tex) {
  const m = new THREE.MeshBasicMaterial({ map: tex.color || null, transparent: true, depthWrite: false, fog: false });
  m.name = desc.name;
  return m;
}

function toGeometry(THREE, dec) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(dec.attrs)) {
    if (name === 'tangent') continue;
    g.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(dec.indices, 1));
  for (const gr of dec.groups) g.addGroup(gr.start, gr.count, gr.mat ?? 0);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Fetch + decode everything the gun needs (no THREE objects except geometries): usable by the Node test. */
export async function loadFpsWeaponData({ bank, id, tier = 'ad' }) {
  const [geoTier, texTier] = TIERS[tier] || TIERS.ad;
  const json = await bank.json(`unity/models/${id}.json`);
  if (json.role !== 'weapon-fps') throw new Error(`${id}: not a first-person weapon model`);
  const meshes = {}, clips = {};
  for (const [mid, m] of Object.entries(json.meshes)) meshes[mid] = decodeZMesh(await bank.bytes(`unity/${m.tiers[geoTier].file}`));
  for (const [name, cid] of Object.entries(json.named)) clips[name] = await bank.json(`unity/${json.clips[cid].tiers[geoTier].file}`);
  return { json, geoTier, texTier, meshes, clips };
}

export function createFpsWeapon({ THREE, bank, id, tier = 'ad', loadTexture = null, light = null, mount = null }) {
  const L = { dir: [-0.35, 0.65, 0.7], color: [0.62, 0.6, 0.56], sky: [0.5, 0.52, 0.56], ground: [0.26, 0.24, 0.22], ...(light || {}) };   // view-space light: from above-left-front of the camera
  const object = new THREE.Group(); object.name = `fps-weapon:${id}`;
  const mirror = new THREE.Group(); mirror.name = 'unity-root'; mirror.scale.set(1, 1, -1);   // three.z = -unity.z
  const mountG = new THREE.Group(); mountG.name = 'mount';
  object.add(mirror); mirror.add(mountG);
  const muzzle = new THREE.Object3D(); muzzle.name = 'muzzle';
  const shellPort = new THREE.Object3D(); shellPort.name = 'shell-port';

  const api = {
    id, object, ready: null, rig: null, muzzle, mount: mountG,
    state: { current: null, held: false, reloading: false },
    fxParent: () => (api.rig ? muzzle : null),
    shellParent: () => (shellPort.parent ? shellPort : null),
    play() { return false; }, update() {}, setFireHeld() {}, dispose() {},
  };
  const disposables = [];
  let disposed = false, realDispose = null;

  api.ready = (async () => {
    const data = await loadFpsWeaponData({ bank, id, tier });
    if (disposed) return api;
    const { json } = data;
    const textureOf = async (tid) => {
      const info = json.textures[tid];
      const file = info.tiers[data.texTier].file;
      const t = loadTexture ? await loadTexture(file, info) : await new THREE.TextureLoader().loadAsync(await bank.url(`unity/${file}`));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.NoColorSpace;   // Gamma project: values used as stored (engine/unity-model.js setupUnityRenderer)
      t.name = tid;
      disposables.push(t);
      return t;
    };
    const mats = {};
    for (const [mid, desc] of Object.entries(json.materials)) {
      const tex = {};
      for (const [role, ref] of Object.entries(desc.textures)) tex[role] = await textureOf(ref.tex);
      mats[mid] = desc.shader.name === 'zh/fps-lens' ? lensMaterial(THREE, desc, tex) : pbrMaterial(THREE, desc, tex, L);
      disposables.push(mats[mid]);
    }
    // node tree (Unity local TRS)
    const nodes = json.nodes.map((n, i) => {
      const isBone = json.parts.some((p) => p.skin && p.skin.bones.includes(i));
      const o = isBone ? new THREE.Bone() : new THREE.Object3D();
      o.name = `n${i}`; o.userData.unityName = n.n;
      o.position.fromArray(n.t); o.quaternion.fromArray(n.r); o.scale.fromArray(n.s);
      return o;
    });
    json.nodes.forEach((n, i) => { if (n.p >= 0) nodes[n.p].add(nodes[i]); });
    const root = nodes[0];
    const meshes = [], skeletons = [];
    json.parts.forEach((part, pi) => {
      const g = toGeometry(THREE, data.meshes[part.id]);
      disposables.push(g);
      const lens = json.materials[part.mats[0]].shader.name === 'zh/fps-lens';
      const mat = mats[part.mats[0]];
      let mesh;
      if (part.skin) {
        mesh = new THREE.SkinnedMesh(g, mat);
        const bones = part.skin.bones.map((b) => nodes[b]);
        const inv = json.meshes[part.id].bindposes.map((m) => new THREE.Matrix4().fromArray(m));
        const sk = new THREE.Skeleton(bones, inv);
        mesh.bind(sk, new THREE.Matrix4());   // identity bind + attached mode == Unity (bone world * bindpose), as engine/unity-model.js
        skeletons.push(sk); disposables.push(sk);
      } else mesh = new THREE.Mesh(g, mat);
      mesh.name = `m${pi}:${json.meshes[part.id].name}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = lens ? ORDER + 1 : ORDER;
      nodes[part.node].add(mesh);
      meshes.push(mesh);
    });
    // clips -> THREE.AnimationClip on node names n<i>
    const clips = {};
    for (const [name, c] of Object.entries(data.clips)) {
      const tracks = c.tracks.map(([n, p, t, v]) => {
        const Track = p === 'q' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        return new Track(`n${n}.${p === 'q' ? 'quaternion' : p === 'p' ? 'position' : 'scale'}`, t, v);
      });
      const clip = new THREE.AnimationClip(name, c.duration, tracks);
      clip.userData = { loop: c.loop, id: c.id, loopSeam: c.loopSeam || 0 };
      clips[name] = clip;
    }
    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    for (const [name, clip] of Object.entries(clips)) actions[name] = mixer.clipAction(clip);
    mountG.add(root);
    // pose in the weapon layer (json.view, Unity camera-local); `mount` option overrides it: { pos, eulerDeg, scale }
    const view = { ...json.view, ...(mount || {}) };
    mountG.position.fromArray(view.pos);
    mountG.quaternion.setFromEuler(new THREE.Euler(view.eulerDeg[0] * Math.PI / 180, view.eulerDeg[1] * Math.PI / 180, view.eulerDeg[2] * Math.PI / 180, 'YXZ'));
    mountG.scale.setScalar(view.scale ?? 1);
    // Place the flash at the barrel tip in the converted rig, above the receiver centre line.
    const barrel = json.parts.find((p) => json.nodes[p.node].n === (id === 'play_minigun' ? 'barrels' : 'base'));
    if (barrel) {
      const a = json.meshes[barrel.id].aabb;
      const height = { play_carbine: 0.085, play_lmg: 0.08, play_minigun: 0 }[id];
      muzzle.position.set((a.min[0] + a.max[0]) / 2, height, a.max[2]);
      nodes[barrel.node].add(muzzle);
    }
    const port = SHELL_PORTS[id];
    const receiver = nodes.find((node) => node.userData.unityName === port?.node);
    if (receiver) {
      shellPort.position.fromArray(port.pos);
      shellPort.rotation.set(0, Math.PI / 4, -0.2);   // PLA DropShells kicks left, then gravity drops the case out of frame.
      receiver.add(shellPort);
    }
    api.rig = { json, nodes, meshes, skeletons, clips, actions, mixer, root, data };

    // ---- playback
    const st = api.state;
    const once = (name) => name !== 'Idle' && !(name === 'Fire' && st.held);
    const start = (name, { loop, speed = 1, duration = 0, fade = 0.05 } = {}) => {
      const a = actions[name];
      if (!a) return false;
      const looping = loop ?? !once(name);
      a.reset();
      // Idle whose first and last pose differ by more than ~3 degrees (play_lmg: finger curl, 15 degrees) would pop on every wrap: ping-pong it instead
      a.setLoop(looping ? (clips[name].userData.loopSeam > 0.05 && name === 'Idle' ? THREE.LoopPingPong : THREE.LoopRepeat) : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = false;
      a.timeScale = duration > 0 ? clips[name].duration / duration : speed;
      a.setEffectiveWeight(1);
      if (st.current && st.current !== name && actions[st.current]) { a.play(); actions[st.current].crossFadeTo(a, fade, false); } else a.play();
      st.current = name;
      return true;
    };
    mixer.addEventListener('finished', (e) => {
      const name = e.action.getClip().name;
      if (name === 'Reload') st.reloading = false;
      if (name !== st.current) return;
      if (name === 'Fire' && st.held) { start('Fire', { loop: true }); return; }
      start('Idle', { loop: true, fade: 0.08 });
    });
    api.play = (name, opts = {}) => {
      if (st.reloading && name !== 'Reload' && name !== 'Idle') return false;   // a reload is not interrupted by a shot
      if (name === 'Idle' && st.current === 'Idle') return true;
      if (name === 'Reload') st.reloading = true;
      if (name === 'Fire' && st.current === 'Fire' && st.held && opts.loop !== false) return true;   // held fire already loops
      return start(name, opts);
    };
    api.setFireHeld = (held) => {
      held = !!held;
      if (held === st.held) return;
      st.held = held;
      if (st.reloading) return;
      if (held) start('Fire', { loop: true });
      else if (st.current === 'Fire') { actions.Fire.setLoop(THREE.LoopOnce, Infinity); }   // finish the cycle, then 'finished' goes back to Idle
    };
    let lastSeq = 0;
    api.update = (dt, snap) => {
      if (snap) {
        // sim snapshot: reloading wins, then the trigger; one 'shot' event restarts the Fire clip when the trigger is not simply held
        // the Reload clip follows the sim's own reload progress (snap.reloadFrac): the sim reloads in slow motion (active reload) or jumps ahead (fast reload), a clip timed in real
        // seconds would end early, restart (a second mag swap) and drift from the reload sounds, which the sim fires at its own thirds
        if (snap.reloading) {
          if (!st.reloading) { api.play('Reload', { duration: snap.reloadDuration || 0 }); st.synced = true; }
          const a = actions.Reload, d = clips.Reload && clips.Reload.duration;
          if (st.synced && st.current === 'Reload' && a && d) { a.timeScale = 0; a.time = Math.min(d - 1e-3, Math.max(0, (snap.reloadFrac || 0) * d)); }
        } else if (st.synced) { st.synced = false; st.reloading = false; start('Idle', { loop: true, fade: 0.08 }); }
        else {
          api.setFireHeld(!!snap.firing);
          for (const e of snap.events || []) if (e.type === 'shot' && e.seq > lastSeq && !st.held) api.play('Fire');
          if (!st.current) api.play('Idle');
        }
        if (snap.events && snap.events.length) lastSeq = Math.max(lastSeq, snap.events[snap.events.length - 1].seq);
      }
      mixer.update(dt);
    };
    realDispose = () => {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      for (const d of disposables) d.dispose && d.dispose();
      if (object.parent) object.parent.remove(object);
    };
    if (disposed) realDispose(); else api.play('Idle');
    return api;
  })();
  api.dispose = () => { disposed = true; if (realDispose) realDispose(); };
  return api;
}
