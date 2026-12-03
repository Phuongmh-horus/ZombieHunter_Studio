// Bridge from the game renderer (src/game/render/assets.js) to the Unity conversions of pipeline/unity, read through the studio / ad AssetBank
// (paths under unity/), so the editor, the playtest and every export draw exactly the same bytes. Tier: settings.quality.assetTier ('ad' default | 'lite' | 'production').
import * as THREE from 'three';
import { createVfxLibrary } from './particles.js';
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };
import { createFpsWeapon, FPS_WEAPON_IDS } from './fps-weapon.js';
import { UnityAssets, createUnityModel, createUnityScene, createUnityRoot, createUnitySkybox, applyCullingMask } from './unity-model.js';

const ZOMBIE_STATES = {   // sim state -> Animator state of the prefab's controller (data/unity/models/<id>.json animators[0])
  bot_zombie_nor_nurse: { move: 'Move', attack: 'Shoot', reload: 'Reload', dead: 'Dead', start: 'idle', frozen: 'idle' },
  bot_zom_dog_suicide: { move: 'Run', attack: 'ExplosionDie', dead: 'GunDie', start: 'bot_zom_dog_idle', frozen: 'bot_zom_dog_idle' },
  bot_zom_bomber: { move: 'walk', attack: 'deadExplose', dead: 'dead', start: 'walk', frozen: 'walk' },
  bot_zom_bighand: { move: 'MoveStyle', attack: 'Shoot', reload: 'Reload', dead: 'DeathBlendTree', start: 'zom_nhayxuong', frozen: 'Reload', stun: 'Reload' },   // stun: the idle with a shake (BigHand has no stun clip: the reference boss's stun animation is not in WWZ / PLA, ADR 0013)
};
export const GAS_MODEL = 'Oxygen_tanks_02';
const WEAPON_MODEL = { w50: 'Weapon50', w87: 'Weapon87', w114: 'Weapon114' };
// Effects the renderer plays from PLA prefabs. vfxFor restricts exports to the effects a scenario can trigger.
const PICKUP_VFX = ['powerup_reward_hitable', 'Powerup_Lazer', 'Powerup_MachineGun'];
export const VFX_USED = ['BloodEffectZom', 'MetalImpact', 'ConcreteImpact', 'BomberExplotion_1', 'Weapon50', 'Electric', 'BloodExplotionHead', 'BigExplosion_Rocket', ...PICKUP_VFX];
export const UNITY_PREFABS = ['bot_zombie_nor_nurse', 'bot_zom_dog_suicide', 'bot_zom_bomber', 'bot_zom_bighand', 'powerup_reward_hitable', 'Powerup_Lazer', 'Weapon50', 'Weapon87', GAS_MODEL, ...FPS_WEAPON_IDS];
const SCENE_OF_MAP = { wwz02: 'wwz02_section1' };   // rule for every other map: map id = scene id (wwz0N_sK, pipeline/unity/convert-wwz-maps.mjs, data/gameplay/maps/catalog.json)

// asset tiers of an export / preview: geometry + clips tier and texture tier
export const TIERS = { production: ['production', 'production'], ad: ['production', 'lite'], lite: ['lite', 'lite'] };
export const DEFAULT_TIER = 'ad';   // production geometry and clips, textures/lightmaps at the 512 px cap Luna used for the shipped PLA ad (luna.json)

export async function createUnityAssets({ bank, map, mode, tier = DEFAULT_TIER }) {
  const [geoTier, texTier] = TIERS[tier] || TIERS[DEFAULT_TIER];
  if (!bank || !bank.has(`unity/scenes/${SCENE_OF_MAP[map] || map}.json`)) return null;
  const A = new UnityAssets({
    baseUrl: 'unity/', tier: geoTier, texTier,
    fetchBuffer: async (p) => { const u = await bank.bytes(`unity/${p}`); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); },
    fetchJson: (p) => bank.json(`unity/${p}`),
    loadTexture: async (p) => new THREE.TextureLoader().loadAsync(await bank.url(`unity/${p}`)),
  });
  const sceneJson = await A.scene(SCENE_OF_MAP[map] || map);
  const mainCam0 = sceneJson.render.cameras.find((c) => /MainCamera/.test(c.node)) || sceneJson.render.cameras[0];
  const sc = await createUnityScene(A, SCENE_OF_MAP[map] || map, { cullingMask: mainCam0.cullingMask });
  const world = sc.root; world.name = `unity:${map}`;   // already a Unity-space root (scale.z = -1)
  const mainCam = sceneJson.render.cameras.find((c) => /MainCamera/.test(c.node)) || sceneJson.render.cameras[0];
  applyCullingMask(sc.objects, mainCam.cullingMask);   // MainCamera 4087 skips layer 3 (weapon layer objects of the scene)
  let sky = null; try { sky = await createUnitySkybox(A, sceneJson); } catch { sky = null; }
  // PLA renders in Gamma: no sRGB encode on output (docs/ASSETS_UNITY.md). The host owns the WebGLRenderer, so set it on the first draw of the world.
  const gammaHook = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  gammaHook.frustumCulled = false;
  gammaHook.onBeforeRender = (r) => { if (r.outputColorSpace !== THREE.LinearSRGBColorSpace) r.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false; };
  world.add(gammaHook);
  const fog = sc.fog;
  const rig = sceneJson.gameplay.weaponRig;   // WWZ maps: the PLA gun rig (weapons + the MainCamera they hang under) copied from wwz02_section1
  const camPose = rig ? rig.camera : mainCam, weapons = rig ? rig.weapons : sceneJson.gameplay.weapons;
  await Promise.all(UNITY_PREFABS.map((id) => A.model(id).catch(() => null)));   // warm the json cache (geometry and textures load on first instance)

  /** an object that fills itself when the model is ready (instantiation is async; the sim never waits for visuals) */
  function holder(id, init) {
    const outer = new THREE.Group(), inner = createUnityRoot(); outer.add(inner);
    const h = { object: outer, model: null, ready: createUnityModel(A, id).then((m) => { m.root.position.set(0, 0, 0); m.root.quaternion.identity(); inner.add(m.root); h.model = m; init && init(m); return m; }) };
    return h;
  }

  function zombie(key) {
    const S = ZOMBIE_STATES[key];
    if (!S) return null;
    const h = holder(key);
    let cur = null;
    const play = (name, opts) => { if (h.model && h.model.animator && cur !== name) { cur = name; try { h.model.animator.playState(name, opts); } catch { /* missing state */ } } };
    return {
      object: h.object,
      update(dt, s) {
        if (!h.model) return;
        let want = s.frozen ? S.frozen : s.state === 'start' ? S.start : s.state === 'move' ? S.move : s.state === 'dead' ? S.dead : S.move;
        if (s.state === 'attack') {
          want = s.reloading && S.reload ? S.reload : S.attack;   // AttackRoutine sets isReload for timeReload after each hit
        }
        const B = s.boss;   // playable 2 boss: idle between skills, the attack clip while a skill runs (slowed to 0.2 in its slow window), a shaking idle while stunned
        if (B && s.state !== 'dead') { if (B.phase === 'stun') want = S.stun || S.frozen; else if (B.phase === 'cool') want = S.reload || want; else if (B.phase === 'skill') want = S.attack; }
        play(want);
        const inner = h.object.children[0]; if (inner) inner.rotation.z = B && B.phase === 'stun' ? Math.sin(s.t * 38) * 0.05 : 0;
        h.model.animator && h.model.animator.update(B && B.slow ? dt * 0.2 : dt);
      },
      dispose() {},
    };
  }

  function reward(key) {
    if (!UNITY_PREFABS.includes(key)) return null;
    return { object: holder(key).object };
  }

  /** playable 2: a gas cylinder (PLA ManhGV/BinhGa Oxygen_tanks_02) */
  function prop() { return UNITY_PREFABS.includes(GAS_MODEL) ? { object: holder(GAS_MODEL).object } : null; }

  /** KICHBAN first-person packs (hands + gun, skinned, Idle / Fire / Reload clips from Unity): data/unity/models/play_*.json, engine/fps-weapon.js.
   *  Swap (WeaponEvent): the old gun lowers over transitionTime (snap.swapping), the new one rises the same way. */
  function fpsView(id, mount) {
    const w = createFpsWeapon({ THREE, bank, id, tier, mount: mount || null }), ev = PLA.scene.weaponEvent || { transitionTime: 0.25 }, DROP = 0.35;   // lowered by 0.35 m at the bottom of the swap
    let riseT = 0;
    w.object.position.y = -DROP;
    return {
      id, object: w.object,
      update(dt, s) {
        riseT = Math.min(ev.transitionTime, riseT + dt);
        w.object.position.y = s.swapping ? -DROP * (1 - s.swapT / ev.transitionTime) : -DROP * (1 - riseT / ev.transitionTime);
        w.update(dt, s);
      },
      fxParent: () => w.fxParent(),
    };
  }

  function weaponView(id, pose) {
    if (FPS_WEAPON_IDS.includes(id)) return fpsView(id, pose);
    const mid = WEAPON_MODEL[id];
    const W = weapons.find((w) => (w.weaponInfo || '').endsWith(`Weapon${id.slice(1)}.asset`));
    if (!mid || !W) return null;
    // weapon pose relative to the Unity MainCamera (both children of Head/WeaponRoot/gunSpring): constant while the head turns
    const cam = new THREE.Matrix4().compose(new THREE.Vector3(...camPose.pos), new THREE.Quaternion(...camPose.rot), new THREE.Vector3(1, 1, 1));
    const wpn = new THREE.Matrix4().compose(new THREE.Vector3(...W.pos), new THREE.Quaternion(...W.rot), new THREE.Vector3(...W.scl));
    const rel = cam.clone().invert().multiply(wpn);
    const outer = new THREE.Group(), mirror = createUnityRoot(), mount = new THREE.Group();
    rel.decompose(mount.position, mount.quaternion, mount.scale);
    outer.add(mirror); mirror.add(mount);
    let model = null, legacy = null, cur = null, barrels = [];
    const muzzle = new THREE.Object3D();
    createUnityModel(A, mid, { shadows: false }).then((m) => {
      m.root.position.set(0, 0, 0); m.root.quaternion.identity();
      mount.add(m.root); model = m; legacy = m.legacy;
      m.root.traverse((o) => { if (o.isMesh) { o.renderOrder = 1000; o.frustumCulled = false; for (const mt of [].concat(o.material)) if (!mt.transparent) { mt.transparent = true; mt.blending = THREE.NoBlending; } } });   // NoBlending: drawn like an opaque gun, but after the depth clear (view.js)
      const names = (W.gunBarrels || []).map((b) => String(b.node || '').split('/').pop());
      barrels = m.nodes.filter((n) => names.includes(n.userData.unityName));
      if (W.muzzle && W.muzzle.pos) { const inv = wpn.clone().invert(), p = new THREE.Vector3(...W.muzzle.pos).applyMatrix4(inv); muzzle.position.copy(p); m.root.add(muzzle); }
    });
    // WeaponEvent.OnChangeWeapon (scene values): the default gun slides back to local z PosWeaponDefaultEnd, then Weapon87 rises from its scene y to
    // PosWeaponChangeEnd, each over transitionTime (parent gunSpring is unrotated, so the local deltas are world / camera-rig deltas along y and z)
    const ev = PLA.scene.weaponEvent || { posWeaponDefaultEnd: -0.306, posWeaponChangeEnd: -0.24, transitionTime: 0.25 };
    const base = mount.position.clone(), riseY = id === 'w87' ? ev.posWeaponChangeEnd - W.local.pos[1] : 0, backZ = ev.posWeaponDefaultEnd - W.local.pos[2];
    const camQ = new THREE.Quaternion(...camPose.rot).invert();
    const toCam = (v) => new THREE.Vector3(...v).applyQuaternion(camQ);
    let riseT = 0;
    let spinA = 0;
    const play = (name) => { if (legacy && cur !== name) { cur = name; try { legacy.playLegacy(name); } catch { /* clip absent */ } } };
    return {
      id, object: outer,
      update(dt, s) {
        if (!model) return;
        play(s.reloading ? (s.reloadPhase === 0 ? 'ReloadIn' : s.reloadPhase === 1 ? 'ReloadOn' : 'ReloadOut') : s.firing ? 'Fire' : 'Idle');
        legacy && legacy.update(dt * (cur === 'Fire' ? 2 : 1));   // WeaponController.Shoot: _animation["Fire"].speed = 2
        spinA += (s.spin || 0) * dt; for (const b of barrels) b.rotation.z = spinA * Math.PI / 180;   // RotateGunbarrels: local Z, deg/s
        riseT = Math.min(ev.transitionTime, riseT + dt);
        const up = id === 'w87' ? toCam([0, riseY * (riseT / ev.transitionTime), 0]) : new THREE.Vector3();
        const back = s.swapping && id !== 'w87' ? toCam([0, 0, backZ * (1 - s.swapT / ev.transitionTime)]) : new THREE.Vector3();
        mount.position.copy(base).add(up).add(back);
      },
      fxParent: () => (model ? model.root : null),
    };
  }

  const vfx = createVfxLibrary({ bank, assets: A });
  for (const id of VFX_USED) vfx.load(id);   // warm: the first hit should not wait for a fetch
  // WWZ maps: every light is baked; the few renderers without a lightmap (grass cards, glass, far backdrops) are lit by Unity's ambient only.
  // shortcut: ambient = sky colour x intensity (Unity's Skybox ambient uses SH of the skybox); wwz02 keeps its exact PLA look (no ambient added)
  const amb = sceneJson.project === 'WWZ' && sceneJson.render.ambient;
  const ambient = amb && amb.sky ? new THREE.AmbientLight(new THREE.Color(amb.sky[0], amb.sky[1], amb.sky[2]), (amb.intensity || 1) * Math.PI) : null;
  return { world, fog, lights: [sky, ambient].filter(Boolean), zombie, reward, prop, weaponView, vfx, dispose() {} };
}

/** Every bank file a map + the playable prefabs need at one tier (scene / model JSON + the tier files they reference). */
const WEAPON_PREFAB = { w50: 'Weapon50', w87: 'Weapon87', w114: 'Weapon114', play_carbine: 'play_carbine', play_lmg: 'play_lmg', play_minigun: 'play_minigun' };
/** prefabs a compiled scenario needs: its zombies and pickups, the start weapon, Weapon87 when a pickup or the soft-lose gift can switch to it */
export function prefabsFor(C) {
  const w = new Set([C.player.weapon]);
  if (Object.values(C.rewards).some((r) => r.type === 'ChangeMachineGun' && !(C.mech.roundGift && C.mech.roundGift.enabled && r.key === C.mech.roundGift.reward))) w.add('w87');   // a plain pickup switches to Weapon87; the gift pickup to roundGift.weapon
  if (C.mech.softLose && C.mech.softLose.enabled) w.add(C.mech.softLose.gift);
  if (C.mech.roundGift && C.mech.roundGift.enabled) w.add(C.mech.roundGift.weapon);   // KICHBAN: the gun that drops after a round
  return [...Object.keys(C.zombies), ...Object.keys(C.rewards), ...(C.props && C.props.length ? [GAS_MODEL] : []), ...[...w].map((x) => WEAPON_PREFAB[x])].filter((id) => UNITY_PREFABS.includes(id));
}
/** effects a compiled scenario can play: suicide explosions only with dogs / bombers, pickup impacts only with pickups or metal walls */
export function vfxFor(C) {
  const out = new Set(['BloodEffectZom', 'Weapon50', 'ConcreteImpact', 'MetalImpact']);
  if (!Object.values(C.zombies).some((z) => z.behaviour === 'suicide')) out.delete('BomberExplotion_1'); else out.add('BomberExplotion_1');
  if (C.mech.chainLightning && C.mech.chainLightning.enabled) out.add('Electric');   // canPlayEffectGiatDien: the chain hit effect
  if (Object.values(C.zombies).some((z) => z.weakness)) out.add('BloodExplotionHead');   // bighand WeaknessExplosionController.explosionVFX
  if ((C.mech.missileSupport && C.mech.missileSupport.enabled) || (C.props && C.props.length)) out.add('BigExplosion_Rocket');   // gas cylinders blow up with the same PLA blast (ADR 0013)
  for (const id of PICKUP_VFX) if (C.rewards[id]) out.add(id);
  return VFX_USED.filter((id) => out.has(id));
}
/** prefabs = the subset to ship (default every playable prefab: the studio offers them all); vfx likewise */
export async function unityFilesFor(bank, map, tierName = DEFAULT_TIER, prefabs = UNITY_PREFABS, vfx = VFX_USED) {
  const [tier, texTier] = TIERS[tierName] || TIERS[DEFAULT_TIER];
  const out = new Set(), sceneId = SCENE_OF_MAP[map] || map;
  const add = (p) => { if (bank.has(p)) out.add(p); };
  const kindTier = (v) => (/^[a-z]+\/(textures|lightmaps)\//.test(v) ? texTier : tier);
  const walk = (v) => { if (typeof v === 'string') { if (/^(original|production|lite)\//.test(v) && v.startsWith(`${kindTier(v)}/`)) add(`unity/${v}`); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  const docs = [`unity/scenes/${sceneId}.json`, ...prefabs.map((id) => `unity/models/${id}.json`), ...vfx.map((id) => `unity/vfx/${id}.json`)];
  for (const d of docs) {
    if (!bank.has(d)) continue;
    out.add(d);
    const j = await bank.json(d);
    const { clips, ...rest } = j;
    if (d.startsWith('unity/vfx/')) { for (const t of vfxTextures(j)) walk(t.tiers); continue; }   // only the textures of systems that render
    if (d.startsWith('unity/scenes/')) { sceneFiles(j, walk, add, tier); continue; }                 // only what the MainCamera draws
    walk(rest);
    for (const id of Object.keys(j.meshes || {})) add(`unity/${tier}/meshes/${id}.zmesh`);
    const used = clipsUsed(d, j);
    for (const [id, c] of Object.entries(clips || {})) if (!used || used.has(id)) { walk(c); add(`unity/${tier}/clips/${id}.json`); }
  }
  // PLA screen effects (EffectUI hit sprites, ScreenImpactEffect glass; render/screenfx.js): one size for every tier
  if (bank.has('unity/fxui.json')) { out.add('unity/fxui.json'); for (const f of Object.values((await bank.json('unity/fxui.json')).files)) add(`unity/${f.file}`); }
  return [...out].sort();
}

/** clip ids of the Animator states the game plays (ZOMBIE_STATES); null = keep every clip (weapons: the five legacy clips are all used) */
function clipsUsed(docPath, j) {
  const id = docPath.replace(/^unity\/models\/|\.json$/g, ''), S = ZOMBIE_STATES[id];
  const states = S && j.animators && j.animators[0] && j.animators[0].controller && j.animators[0].controller.layers[0].states;
  if (!states) return null;
  const want = new Set(Object.values(S)), used = new Set();
  const walk = (v) => { if (typeof v === 'string') { if (j.clips[v]) used.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (k !== 'transitions') walk(x); }); };
  for (const st of states) if (want.has(st.name)) walk(st);
  return used;
}

/** textures of the systems engine/particles.js draws (enabled renderer, node not off, not a Mesh renderer) */
function vfxTextures(j) {
  const off = []; j.nodes.forEach((n, i) => { off[i] = !!n.off || (n.p >= 0 && off[n.p]); });
  const out = new Set();
  for (const s of j.systems) {
    if (off[s.node] || !s.renderer || !s.renderer.enabled || s.renderer.renderModeName === 'Mesh') continue;
    const m = j.materials[(s.renderer.materials || [])[0]], t = m && m.textures && m.textures._MainTex;
    if (t && j.textures[t.tex]) out.add(j.textures[t.tex]);
  }
  return [...out];
}

/** scene files the MainCamera can draw: meshes + material textures of objects in its culling mask, lightmaps, skybox */
function sceneFiles(j, walk, add, tier) {
  const r = j.render, cam = r.cameras.find((c) => /MainCamera/.test(c.node)) || r.cameras[0], mask = cam ? cam.cullingMask : -1;
  const mats = new Set([r.skyboxMaterialId].filter(Boolean));
  for (const o of r.objects) {
    if (!o.id || ((mask >>> (o.layer || 0)) & 1) !== 1) continue;
    add(`unity/${tier}/meshes/${o.id}.zmesh`);
    for (const m of o.mats || []) mats.add(m);
  }
  for (const m of mats) { const d = r.materials[m]; if (d) for (const t of Object.values(d.textures || {})) if (r.textures[t.tex]) walk(r.textures[t.tex].tiers); }
  walk(r.lightmaps || []);
}
