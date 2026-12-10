// Runtime loaders for data/unity (pipeline/unity): models (node tree, skinned/static parts, Unity bind poses),
// clips (Animator + legacy Animation), scenes (static objects with lightmaps, cameras, fog, skybox).
// Pure three.js; DOM is only used to decode images (THREE.TextureLoader) unless a custom loadTexture is given.
//
// Coordinates: everything stays in UNITY space under a mirror root (createUnityRoot: scale z = -1), which is exactly
// three.z = -unity.z for positions, meshes, bones and clips. Cameras/lights placed directly in three space use
// unityPoseToThree (position z negated, quaternion (-x,-y,z,w)).
import * as THREE from 'three';
import { decodeZMesh } from './mesh-codec.js';
import { createUnityMaterial } from './unity-materials.js';

/** Group that maps Unity space into three space (z mirrored); add all Unity-space content under it. */
export function createUnityRoot() {
  const g = new THREE.Group();
  g.name = 'unity-root';
  g.scale.set(1, 1, -1);
  return g;
}

/** Unity world pose -> three world pose (for objects NOT under the unity root, e.g. cameras). */
export function unityPoseToThree(pos, rot) {
  return { position: new THREE.Vector3(pos[0], pos[1], -pos[2]), quaternion: new THREE.Quaternion(-rot[0], -rot[1], rot[2], rot[3]) };
}

/** Configure a PerspectiveCamera from a scene camera record ({pos, rot, fov, near, far}); Unity fov is vertical. */
export function applyUnityCamera(camera, cam) {
  const p = unityPoseToThree(cam.pos, cam.rot);
  camera.position.copy(p.position);
  camera.quaternion.copy(p.quaternion);
  camera.fov = cam.fov;
  camera.near = cam.near;
  camera.far = cam.far;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** The PLA Unity project renders in Gamma colour space: no output encoding, textures/colours used as stored. */
export function setupUnityRenderer(renderer) {
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  THREE.ColorManagement.enabled = false;
}

const WRAP = { 0: THREE.RepeatWrapping, 1: THREE.ClampToEdgeWrapping, 2: THREE.MirroredRepeatWrapping, 3: THREE.MirroredRepeatWrapping };

/** Fetches and caches tier files. tier: 'original' | 'production' | 'lite'. */
export class UnityAssets {
  constructor({ baseUrl = 'data/unity/', tier = 'production', texTier = null, fetchBuffer, fetchJson, loadTexture } = {}) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    this.tier = tier;
    this.texTier = texTier || tier;   // textures + lightmaps may use another tier (the 'ad' mix: production geometry, Luna 512 px textures)
    this.fetchBuffer = fetchBuffer || ((p) => fetch(this.baseUrl + p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); }));
    this.fetchJson = fetchJson || ((p) => fetch(this.baseUrl + p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); }));
    this.loadTextureUrl = loadTexture || ((p) => new THREE.TextureLoader().loadAsync(this.baseUrl + p));
    this.cache = new Map();
  }
  once(key, fn) {
    if (!this.cache.has(key)) this.cache.set(key, fn());
    return this.cache.get(key);
  }
  model(id) { return this.once(`model:${id}`, () => this.fetchJson(`models/${id}.json`)); }
  scene(id) { return this.once(`scene:${id}`, () => this.fetchJson(`scenes/${id}.json`)); }
  clip(id) { return this.once(`clip:${this.tier}:${id}`, () => this.fetchJson(`${this.tier}/clips/${id}.json`)); }
  /** Geometry of a mesh id (shared between instances). */
  geometry(id) {
    return this.once(`mesh:${this.tier}:${id}`, async () => toGeometry(decodeZMesh(await this.fetchBuffer(`${this.tier}/meshes/${id}.zmesh`))));
  }
  /** Texture by id with its importer settings (wrap, mipmaps). */
  texture(id, info) {
    return this.once(`tex:${this.texTier}:${id}`, async () => {
      const t = await this.loadTextureUrl(info.tiers[this.texTier].file);
      t.wrapS = t.wrapT = WRAP[info.wrap] ?? THREE.RepeatWrapping;
      t.generateMipmaps = info.mipmaps !== false;
      t.minFilter = info.mipmaps === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
      t.colorSpace = THREE.NoColorSpace; // gamma pipeline, see setupUnityRenderer
      t.name = id;
      return t;
    });
  }
}

export function toGeometry(dec) {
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

async function materialsFor(assets, json, ids, opts = {}) {
  return Promise.all(ids.map(async (id) => {
    const desc = json.materials[id];
    if (!desc) return { material: new THREE.MeshBasicMaterial({ color: 0xff00ff }), shadow: null };
    const textures = await Promise.all(Object.entries(desc.textures).map(async ([prop, t]) => {
      const info = json.textures[t.tex];
      return [prop, info ? await assets.texture(t.tex, info) : null];
    }));
    const tex = Object.fromEntries(textures);
    return createUnityMaterial(desc, (p) => tex[p] || null, opts);
  }));
}

/**
 * Instantiate a model. Returns UnityModel { json, root, nodes, parts, animator, legacy }.
 * root holds the prefab root with its Unity local TRS; place it under a unity root (or another Unity-space parent).
 */
export async function createUnityModel(assets, id, { shadows = true } = {}) {
  const json = typeof id === 'string' ? await assets.model(id) : id;
  const nodes = json.nodes.map((n, i) => {
    const isBone = json.parts.some((p) => p.skin?.bones.includes(i));
    const o = isBone ? new THREE.Bone() : new THREE.Object3D();
    o.name = `n${i}`;
    o.userData.unityName = n.n;
    o.position.fromArray(n.t);
    o.quaternion.fromArray(n.r);
    o.scale.fromArray(n.s);
    o.visible = !n.off;
    return o;
  });
  json.nodes.forEach((n, i) => { if (n.p >= 0) nodes[n.p].add(nodes[i]); });
  const root = nodes[0];
  root.userData.unityModel = json.id;
  // Several prefabs are saved with an inactive root (pooled; activated by game code after Instantiate).
  root.userData.inactiveInPrefab = !!json.nodes[0].off;
  root.visible = true;
  const parts = [];
  for (const part of json.parts) {
    if (!part.id) continue; // primitives / missing meshes are listed in json.warnings
    const geometry = await assets.geometry(part.id);
    const mats = await materialsFor(assets, json, part.mats);
    const host = nodes[part.node];
    const groupsMats = mats.map((m) => m.material);
    let mesh;
    // Unity uses SkinnedMeshRenderer for blendshape-only meshes, including BloodBlobBullet.
    const skinned = part.skin?.bones.length > 0 && geometry.hasAttribute('skinIndex') && geometry.hasAttribute('skinWeight');
    if (skinned) {
      mesh = new THREE.SkinnedMesh(geometry, groupsMats.length > 1 ? groupsMats : groupsMats[0]);
      const meshInfo = json.meshes[part.id];
      const bones = part.skin.bones.map((b) => (b >= 0 ? nodes[b] : host));
      const inverses = meshInfo.bindposes.map((m) => new THREE.Matrix4().fromArray(m));
      mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
      // Unity skins straight to world space (bone world * bindpose); identity bind matrix + attached mode gives the same.
      mesh.frustumCulled = false;
    } else {
      mesh = new THREE.Mesh(geometry, groupsMats.length > 1 ? groupsMats : groupsMats[0]);
    }
    mesh.name = `${json.nodes[part.node].n}#mesh`;
    mesh.visible = part.enabled !== false;
    mesh.renderOrder = queueOrder(mesh.material);
    host.add(mesh);
    const entry = { part, mesh, shadow: null };
    const shadowMat = mats.find((m) => m.shadow)?.shadow;
    if (shadows && shadowMat) {
      const s = skinned ? new THREE.SkinnedMesh(geometry, shadowMat) : new THREE.Mesh(geometry, shadowMat);
      if (skinned) s.bind(mesh.skeleton, new THREE.Matrix4());
      s.frustumCulled = false;
      s.renderOrder = 1;
      s.name = `${mesh.name}#shadow`;
      s.visible = mesh.visible;
      host.add(s);
      entry.shadow = s;
    }
    parts.push(entry);
  }
  const model = { json, root, nodes, parts, animator: null, legacy: null };
  if (json.animators?.length) model.animator = new UnityAnimator(assets, model, json.animators[0]);
  if (json.legacyAnimation?.length) model.legacy = new UnityAnimator(assets, model, { node: json.legacyAnimation[0].node, legacy: json.legacyAnimation[0] });
  return model;
}

/** The two dog jump clips carry a baked +7 m on the `root` bone (jump_start holds 7, jump_onair falls 7 -> 0 in 1 s): the original game puts the dog at the landing spot and lets
 *  the clip fake the drop from the roof. The studio sim already flies the dog from the jump node to the landing node (terrain.mjs jumpPoint), so keeping the offset lifts the dog
 *  up to 7 m above its own position when the jump starts (it seems to snap back to a high node whatever height the author gave the node). The sim owns the height: drop it. */
const LIFTED_ROOT_CLIPS = /^bot_zom_dog_jump_(start|onair)_Fixed$/;

/** Plays Unity clips on a model: by clip id, by Animator state name, or legacy Animation clip name. */
export class UnityAnimator {
  constructor(assets, model, desc) {
    this.assets = assets;
    this.model = model;
    this.desc = desc;
    this.node = model.nodes[desc.node];
    this.mixer = new THREE.AnimationMixer(model.root);

    this.current = null;
    // Unity binding path (relative to the Animator/Animation GameObject) -> node.
    this.paths = new Map([['', this.node]]);
    const walk = (o, prefix) => {
      for (const c of o.children) {
        if (c.userData.unityName === undefined) continue;
        const p = prefix ? `${prefix}/${c.userData.unityName}` : c.userData.unityName;
        if (!this.paths.has(p)) this.paths.set(p, c);
        walk(c, p);
      }
    };
    walk(this.node, '');
  }

  get states() {
    return this.desc.controller?.layers?.[0]?.states || [];
  }

  /** THREE.AnimationClip for a clip id (bound to this model). `inPlace` drops the clip's own travel: the position tracks of the animator node and of its first bone
   *  (`root`), where an animation bakes a fall from height (the fall zombie's "Nhay": +5 m on `root`, +1.3 m on the node, both 0 at the landing). A caller that already
   *  moves the model along the fall (the sim's jump leg) asks for this; the arrival state, where the clip IS the fall, does not. */
  async clip(id, inPlace = false) {
    // Model instances share binding names (n0, n1, ...); each mixer still owns its actions.
    return this.assets.once(`animation:${this.model.json.id}:${this.desc.node}:${id}${inPlace ? ':inplace' : ''}`, async () => {
      const c = await this.assets.clip(id);
      const tracks = [];
      const missing = [];
      for (const t of c.tracks) {
        if (inPlace && t.prop === 'position' && t.path.split('/').length <= 1) continue;
        if (t.prop === 'position' && t.path === 'root' && LIFTED_ROOT_CLIPS.test(c.name)) continue;
        const node = this.paths.get(t.path);
        if (!node) { missing.push(t.path); continue; }
        const Track = t.prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        tracks.push(new Track(`${node.name}.${t.prop}`, t.times, t.values));
      }
      const clip = new THREE.AnimationClip(c.name, c.duration, tracks);
      clip.userData = { id, loop: c.loop, events: c.events, legacy: c.legacy, wrapMode: c.wrapMode, missingPaths: [...new Set(missing)] };
      return clip;
    });
  }

  /** Play a clip id. opts: { loop (default from clip), speed, fade (s), startTime }. Returns the AnimationAction. */
  async play(id, { loop, speed = 1, fade = 0, startTime = 0, inPlace = false } = {}) {
    const clip = await this.clip(id, inPlace);
    const action = this.mixer.clipAction(clip);
    const doLoop = loop ?? clip.userData.loop;
    action.setLoop(doLoop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !doLoop;
    action.timeScale = speed;
    action.reset();
    action.time = startTime;
    action.play();
    if (this.current && this.current !== action && fade > 0) this.current.crossFadeTo(action, fade, false);
    else if (this.current && this.current !== action) this.current.stop();
    this.current = action;
    return action;
  }

  /** Play an Animator state by name (motion + state speed; 1D blend trees use `blend` to pick the nearest child). */
  async playState(name, { fade = 0, blend = 0, inPlace = false } = {}) {
    const s = this.states.find((x) => x.name === name);
    if (!s) throw new Error(`state ${name} not in controller`);
    let motion = s.motion;
    if (motion && typeof motion === 'object' && motion.children) {
      motion = motion.children.reduce((a, b) => (Math.abs(b.threshold - blend) < Math.abs(a.threshold - blend) ? b : a)).motion;
    }
    if (!motion) return null;
    return this.play(motion, { speed: s.speed, fade, inPlace });
  }

  /** Legacy Animation: clip by name (Fire, Idle, Reload_In ...). */
  async playLegacy(nameOrId, opts = {}) {
    const ids = [this.desc.legacy?.defaultClip, ...(this.desc.legacy?.clips || [])].filter(Boolean);
    const json = this.model.json;
    const named = this.desc.legacy?.named || {};
    const id = named[nameOrId] || ids.find((x) => x === nameOrId || json.clips[x]?.name === nameOrId || json.clips[x]?.name.endsWith(`_${nameOrId}`));
    if (opts.speed === undefined && this.desc.legacy?.speeds?.[nameOrId]) opts = { ...opts, speed: this.desc.legacy.speeds[nameOrId] };
    if (!id) throw new Error(`legacy clip ${nameOrId} not found`);
    // Legacy wrapMode: 0 Default(clip), 1 Once, 2 Loop, 4 PingPong, 8 ClampForever.
    const wm = json.clips[id].wrapMode || this.desc.legacy.wrapMode;
    return this.play(id, { loop: opts.loop ?? wm === 2, ...opts });
  }

  update(dt) {
    this.mixer.update(dt);
  }
}

/**
 * Static scene: returns { root (unity root with all objects), objects, cameras, fog }.
 * opts.lightmaps: true to apply baked lightmaps (production/lite 8-bit, original EXR via opts.exrLoader).
 */
export async function createUnityScene(assets, id, { lightmaps = true, exrLoader = null, cullingMask = null } = {}) {
  const json = typeof id === 'string' ? await assets.scene(id) : id;
  const r = json.render;
  const root = createUnityRoot();
  const lm = lightmaps
    ? await Promise.all((r.lightmaps || []).map(async (l) => {
      const t = l.tiers?.[assets.texTier || assets.tier];
      if (!t) return null;
      if (assets.tier === 'original') {
        if (!exrLoader) return null;
        const tex = await exrLoader(assets.baseUrl + t.file);
        // Gamma project: Unity feeds the shader gamma-encoded lightmap values (sRGB transfer of the linear bake).
        const d = tex.image.data;
        for (let i = 0; i < d.length; i++) if ((i & 3) !== 3) d[i] = d[i] <= 0.0031308 ? d[i] * 12.92 : 1.055 * d[i] ** (1 / 2.4) - 0.055;
        tex.needsUpdate = true;
        tex.channel = 1;
        return { tex, intensity: 1 };
      }
      const tex = await assets.loadTextureUrl(t.file);
      tex.colorSpace = THREE.NoColorSpace;
      tex.channel = 1;
      return { tex, intensity: r.lightmapScale };
    }))
    : [];
  const ctx = { json: r, materials: r.materials, textures: r.textures, meshes: r.meshes };
  const visible = r.objects.filter((o) => o.id && (cullingMask == null || ((cullingMask >>> (o.layer || 0)) & 1) === 1));
  const objects = [], sceneMaterials = new Map();
  function sceneMaterialsFor(ids, lmi, index) {
    const key = JSON.stringify([lmi ? index : null, ids]);
    if (!sceneMaterials.has(key)) {
      const opts = lmi ? { lightMap: lmi.tex, lightMapIntensity: lmi.intensity } : {};
      const pending = materialsFor(assets, ctx, ids, opts).then((mats) => mats.map((entry) => entry.material));
      sceneMaterials.set(key, pending);
    }
    return sceneMaterials.get(key);
  }
  // Bound simultaneous loads and add meshes in Unity order for transparent render ties.
  for (let i = 0; i < visible.length; i += 32) {
    const batch = await Promise.all(visible.slice(i, i + 32).map(async (o) => {
      const lmi = o.lightmap && lm[o.lightmap.index];
      const [geometry, mats] = await Promise.all([
        assets.geometry(o.id),
        sceneMaterialsFor(o.mats, lmi, o.lightmap?.index),
      ]);
      return { o, geometry, mats, lmi };
    }));
    for (const loaded of batch) {
      const { o, mats, lmi } = loaded;
      let { geometry } = loaded;
      if (lmi && geometry.attributes.uv1) {
        // The lightmap transform differs per instance. Share the other vertex buffers.
        const shared = geometry;
        const a = shared.attributes.uv1.clone();
        geometry = new THREE.BufferGeometry();
        geometry.setIndex(shared.index);
        geometry.attributes = { ...shared.attributes, uv1: a };
        geometry.groups = shared.groups;
        geometry.boundingBox = shared.boundingBox;
        geometry.boundingSphere = shared.boundingSphere;
        const [sx, sy, ox, oy] = o.lightmap.st;
        for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * sx + ox, a.getY(i) * sy + oy);
      }
      const mesh = new THREE.Mesh(geometry, mats.length > 1 ? mats : mats[0]);
      mesh.name = o.path;
      mesh.userData.layer = o.layer;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(o.matrix);
      mesh.renderOrder = queueOrder(mesh.material);
      root.add(mesh);
      objects.push(mesh);
    }
  }
  return { json, root, objects, cameras: r.cameras, fog: unityFog(r.fog) };
}

// Unity fog is Linear clamp((d - start) / (end - start)), Exponential 1 - exp(-density d), ExponentialSquared 1 - exp(-(density d)^2). three draws its linear fog
// as a smoothstep and has no plain exponential, so the one chunk is patched (every three material and the Unity shader materials include it):
// a FogExp2 with a NEGATIVE density stands for Exponential.
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment
  .replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', 'float fogFactor = fogDensity < 0.0 ? 1.0 - exp( fogDensity * vFogDepth ) : 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );')
  .replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );', 'float fogFactor = clamp( ( vFogDepth - fogNear ) / max( fogFar - fogNear, 1e-4 ), 0.0, 1.0 );');
if (!/fogDensity < 0\.0/.test(THREE.ShaderChunk.fog_fragment)) console.warn('unity fog: three fog_fragment changed, Unity fog modes not applied');

/** Unity render queue -> three renderOrder (transparent objects sort by it first): queue 2550 draws before the Transparent queue 3000 */
const queueOrder = (mat) => { const q = [].concat(mat).reduce((a, m) => Math.min(a, (m && m.userData.queue) || 3000), 3000); return (q - 3000) / 1000; };

/** RenderSettings fog (mode 1 Linear, 2 Exponential, 3 ExponentialSquared) -> three fog for the patched chunk; null when off */
export function unityFog(f) {
  if (!f || !f.enabled) return null;
  const c = new THREE.Color(f.color[0], f.color[1], f.color[2]);
  return f.mode === 2 ? new THREE.FogExp2(c, -f.density) : f.mode === 3 ? new THREE.FogExp2(c, f.density) : new THREE.Fog(c, f.start, f.end);
}

/** Hide objects whose Unity layer is not in a camera's culling mask (MainCamera 4087 excludes the weapon layer 3). */
export function applyCullingMask(objects, mask) {
  for (const o of objects) o.visible = ((mask >>> (o.userData.layer || 0)) & 1) === 1;
}

/** Skybox/Panoramic (latitude-longitude) as a camera-centred sphere: tex * _Tint * 2 (gamma colour-space double) * _Exposure. */
export async function createUnitySkybox(assets, sceneJson) {
  const r = sceneJson.render;
  const desc = r.materials[r.skyboxMaterialId];
  if (!desc || desc.shader?.name !== 'Skybox/Panoramic') return null;
  const info = r.textures[desc.textures._MainTex?.tex];
  const tex = info ? await assets.texture(desc.textures._MainTex.tex, info) : null;
  const tint = desc.colors._Tint || [0.5, 0.5, 0.5, 0.5];
  const m = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) }, uExposure: { value: Number(desc.floats._Exposure ?? 1) }, uRot: { value: (Number(desc.floats._Rotation || 0) * Math.PI) / 180 } },
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D uTex; uniform vec3 uTint; uniform float uExposure, uRot; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); d.z = -d.z; // back to Unity space
        float s = sin(uRot), c = cos(uRot); d.xz = vec2(c*d.x - s*d.z, s*d.x + c*d.z);
        vec2 uv = vec2(0.5 + atan(d.x, d.z) / 6.2831853, 0.5 + asin(clamp(d.y,-1.0,1.0)) / 3.1415927);
        gl_FragColor = vec4(texture2D(uTex, uv).rgb * uTint * 2.0 * uExposure, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m);
  sky.renderOrder = -1000;
  sky.frustumCulled = false;
  sky.onBeforeRender = (renderer, scene, camera) => { sky.position.copy(camera.position); sky.updateMatrixWorld(); };
  sky.userData.approx = 'Panoramic mapping/rotation sign checked visually only';
  return sky;
}
