// Prefabs -> data/unity/models/<id>.json (+ meshes/textures/clips in original|production|lite).
// Node transforms, renderers, skin (bones + Unity bind poses), materials, colliders, animator controller + clips,
// legacy Animation, behaviour fields (refs resolved to node indices). UNITY space; runtime converts axes.
// Usage: node pipeline/unity/convert-models.mjs [id ...]
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { ctx, OUT, Manifest, writeJson } from './lib/context.mjs';
import { computeWorld, decompose, allNodes, r6a } from './lib/xform.mjs';
import { localTRS, isActive, num, idOf } from './lib/prefab.mjs';
import { AssetRegistry } from './lib/assets.mjs';
import { readController } from './lib/controller.mjs';
import { ready } from './lib/mesh-tiers.mjs';
import { parseFbx } from './lib/play-fbx.mjs';

export const MODELS = [
  { id: 'bot_zombie_nor_nurse', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_nurse.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_bikini_Fall', tag: 'PLA', prefab: 'Assets/NAMHP/Prefab/bot/bot_zombie_nor_bikini_Fall.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_crawl_bikini', tag: 'PLA', prefab: 'Assets/NAMHP/Prefab/bot/bot_zombie_nor_crawl_bikini.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_woman_mixTestClim', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_woman_mixTestClim.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_nurse_eat', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_nurse_eat.prefab', role: 'zombie', lite: 0.5 },
  // walkers that have a route sample in the PLA scenes (zombieNorsuit / zombieNornursemix ...) and the remaining variants
  { id: 'bot_zombie_nor_suit', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_suit.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_nurse_mix', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_nurse_mix.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_woman_mix', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_woman_mix.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_bikini', tag: 'PLA', prefab: 'Assets/NAMHP/Prefab/bot/bot_zombie_nor_bikini.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zombie_nor_woman_eat', tag: 'PLA', prefab: 'Assets/ManhGV/Bot/bot_zombie_nor_woman_eat.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zom_dog_suicide', tag: 'PLA', prefab: 'Assets/_Game/Resources/Bot/bot_zom_dog_suicide.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zom_bomber', tag: 'PLA', prefab: 'Assets/_Game/Resources/Bot/bot_zom_bomber.prefab', role: 'zombie', lite: 0.5 },
  { id: 'bot_zom_bighand', tag: 'PLA', prefab: 'Assets/_Game/Resources/Bot/bot_zom_bighand.prefab', role: 'zombie', lite: 0.5 },
  { id: 'BloodBlobBullet', tag: 'PLA', prefab: 'Assets/NAMHP/Zombie/Boss_Zom_Ogre/Prefabs/BloodBob/BloodBlobBullet.prefab', role: 'projectile', lite: 1 },
  { id: 'Big_Hand_Arm', tag: 'PLA', prefab: 'Assets/_Game/MDuc/Bot/Zombie/Bot_BigHand/Zombie_BigHand/Big_Hand_Arm.prefab', role: 'zombie-part', lite: 0.5 },
  { id: 'Weapon50', tag: 'PLA', prefab: 'Assets/Resources/Gun/Weapon50.prefab', role: 'weapon', lite: 0.6 },
  { id: 'Weapon87', tag: 'PLA', prefab: 'Assets/Resources/Gun/Weapon87.prefab', role: 'weapon', lite: 0.6 },
  { id: 'Weapon114', tag: 'PLA', prefab: 'Assets/NAMHP/Weapon 114/Weapon114.prefab', role: 'weapon', lite: 0.6 },
  { id: 'powerup_reward_hitable', tag: 'PLA', prefab: 'Assets/Resources/RewardPrefab/powerup_reward_hitable.prefab', role: 'pickup', lite: 0.5 },
  { id: 'Powerup_Lazer', tag: 'PLA', prefab: 'Assets/Resources/RewardPrefab/Powerup_Lazer.prefab', role: 'pickup', lite: 0.5 },
  // Bullet trails referenced by BulletAndEffect (mesh renderers, not particles).
  { id: 'Projectile_Bullet_Norman', tag: 'PLA', prefab: 'Assets/ManhGV/BulletEletric/Prefabs/Battle/Effects/BulletEffect/Projectile_Bullet_Norman.prefab', role: 'projectile', lite: 1 },
  { id: 'Projectile_Bullet_E', tag: 'PLA', prefab: 'Assets/ManhGV/BulletEletric/Prefabs/Battle/Effects/BulletEffect/Projectile_Bullet_E.prefab', role: 'projectile', lite: 1 },
];

// walkers that also get the WWZ jump clips (terrain jump routes: sim state 'jump' / 'land'); the others fall back to their Move clip (the bikini rig has other bone names: the take would bind no track)
const JUMP_WALKERS = ['bot_zombie_nor_suit', 'bot_zombie_nor_nurse_mix', 'bot_zombie_nor_woman_mix'];
const COLLIDER = { 65: 'box', 135: 'sphere', 136: 'capsule', 64: 'mesh' };
const KEEP_CLASS = { 82: 'AudioSource', 198: 'ParticleSystem', 199: 'ParticleSystemRenderer', 96: 'TrailRenderer', 120: 'LineRenderer', 108: 'Light', 212: 'SpriteRenderer', 54: 'Rigidbody' };

export function convertModel(def, reg) {
  const c = reg.c;
  const abs = path.join(c.root, def.prefab);
  const tree = c.loader.load(abs);
  // Spawn frame: Instantiate(prefab, pos, rot) replaces the root position/rotation, keeps its scale.
  const rootScale = localTRS(tree.root).scl;
  computeWorld(tree.root, new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
  const rootInv = new THREE.Matrix4().compose(new THREE.Vector3(...localTRS(tree.root).pos), new THREE.Quaternion(...localTRS(tree.root).rot), new THREE.Vector3(1, 1, 1)).invert();
  const spawnSpace = (n) => decompose(rootInv.clone().multiply(n.world));
  const list = allNodes(tree.root);
  const indexOf = new Map(list.map((n, i) => [n, i]));
  const nodeIdx = (ref) => {
    if (!ref || idOf(ref) === '0') return -2; // null in Unity data
    const t = tree.index.get(idOf(ref));
    return t?.node && indexOf.has(t.node) ? indexOf.get(t.node) : -1;
  };
  const nodes = list.map((n) => {
    const { pos, rot, scl } = localTRS(n);
    const e = { n: n.name, p: n.parentRef ? indexOf.get(n.parentRef) : -1, t: r6a(pos), r: r6a(rot), s: r6a(scl) };
    if (!isActive(n)) e.off = 1;
    if (num(n.go?.m_Layer)) e.layer = num(n.go.m_Layer);
    if (n.go?.m_TagString && n.go.m_TagString !== 'Untagged') e.tag = n.go.m_TagString;
    return e;
  });
  const parts = [];
  const colliders = [];
  const behaviours = [];
  const components = [];
  const animators = [];
  const legacy = [];
  const warnings = [];
  for (const n of list) {
    const ni = indexOf.get(n);
    const mf = n.comps.find((x) => x.classId === 33);
    for (const comp of n.comps) {
      const b = comp.body;
      if (comp.classId === 23 || comp.classId === 137) {
        const meshRef = comp.classId === 137 ? b.m_Mesh : mf?.body.m_Mesh;
        const mesh = reg.mesh(meshRef, def.lite, n.name);
        if (!mesh) continue;
        if (mesh.missing) warnings.push(`mesh missing ${mesh.missing} @${n.path}`);
        const part = { node: ni, enabled: num(b.m_Enabled, 1) === 1, ...mesh, mats: (b.m_Materials || []).map((m) => reg.material(m)), castShadows: num(b.m_CastShadows), receiveShadows: num(b.m_ReceiveShadows) };
        if (comp.classId === 137) {
          part.skin = { bones: (b.m_Bones || []).map(nodeIdx), rootBone: nodeIdx(b.m_RootBone), quality: num(b.m_Quality), updateWhenOffscreen: num(b.m_UpdateWhenOffscreen) };
          if (b.m_AABB) part.skin.aabb = { center: r6a([b.m_AABB.m_Center.x, b.m_AABB.m_Center.y, b.m_AABB.m_Center.z].map(Number)), extent: r6a([b.m_AABB.m_Extent.x, b.m_AABB.m_Extent.y, b.m_AABB.m_Extent.z].map(Number)) };
          if (part.skin.bones.includes(-1)) warnings.push(`skin bone unresolved @${n.path}`);
          if (part.skin.bones.includes(-2)) part.skin.nullBones = part.skin.bones.filter((x) => x === -2).length;
          if ((b.m_BlendShapeWeights || []).length) part.blendShapeWeights = b.m_BlendShapeWeights.map(Number);
        }
        parts.push(part);
      } else if (COLLIDER[comp.classId]) {
        const col = { node: ni, path: n.path, type: COLLIDER[comp.classId], enabled: num(b.m_Enabled, 1) === 1, active: n.activeInHierarchy, isTrigger: num(b.m_IsTrigger) === 1, layer: num(n.go?.m_Layer), center: r6a([num(b.m_Center?.x), num(b.m_Center?.y), num(b.m_Center?.z)]), spawnSpace: spawnSpace(n) };
        if (col.type === 'box') col.size = r6a([num(b.m_Size?.x, 1), num(b.m_Size?.y, 1), num(b.m_Size?.z, 1)]);
        if (col.type === 'sphere') col.radius = num(b.m_Radius, 0.5);
        if (col.type === 'capsule') Object.assign(col, { radius: num(b.m_Radius, 0.5), height: num(b.m_Height, 2), direction: num(b.m_Direction, 1) });
        if (col.type === 'mesh') Object.assign(col, { mesh: reg.mesh(b.m_Mesh, 1), convex: num(b.m_Convex) === 1 });
        colliders.push(col);
      } else if (comp.classId === 95) {
        const ctlPath = b.m_Controller?.guid ? c.project.pathOf(b.m_Controller.guid) : null;
        let controller = null;
        if (ctlPath && ctlPath.endsWith('.controller')) controller = readController(c.project, ctlPath, (ref) => reg.clip(ref));
        else if (ctlPath) warnings.push(`animator controller type not handled: ${c.project.rel(ctlPath)}`);
        animators.push({ node: ni, enabled: num(b.m_Enabled, 1) === 1, controllerPath: ctlPath ? c.project.rel(ctlPath) : null, avatar: idOf(b.m_Avatar) !== '0' ? (b.m_Avatar.guid ? c.project.rel(c.project.pathOf(b.m_Avatar.guid) || '') : 'local') : null, applyRootMotion: num(b.m_ApplyRootMotion) === 1, cullingMode: num(b.m_CullingMode), updateMode: num(b.m_UpdateMode), speed: 1, controller });
      } else if (comp.classId === 111) {
        legacy.push({ node: ni, enabled: num(b.m_Enabled, 1) === 1, defaultClip: reg.clip(b.m_Animation), clips: (b.m_Animations || []).map((x) => reg.clip(x)), wrapMode: num(b.m_WrapMode), playAutomatically: num(b.m_PlayAutomatically) === 1, cullingType: num(b.m_CullingType) });
      } else if (comp.classId === 114) {
        behaviours.push({ node: ni, script: comp.script, enabled: num(b.m_Enabled, 1) === 1, fields: resolveRefs(stripBody(b), tree, indexOf, c) });
      } else if (KEEP_CLASS[comp.classId]) {
        components.push({ node: ni, type: KEEP_CLASS[comp.classId], enabled: num(b.m_Enabled, 1) === 1, summary: summarize(comp.classId, b, c) });
      }
    }
  }
  // WeaponController.AssignAnimationClips(): Animation.AddClip(weaponInfo.Fire/Idle/_reloadAnimIn/On/Out) at runtime;
  // Fire is played with speed 2.0 (WeaponController.cs line ~314).
  for (const comp of list.flatMap((n) => n.comps.filter((x) => x.script === 'WeaponController'))) {
    const infoPath = comp.body.weaponInfo?.guid ? c.project.pathOf(comp.body.weaponInfo.guid) : null;
    if (!infoPath) continue;
    const info = c.project.readScriptable(infoPath);
    const named = {};
    for (const [name, field] of [['Fire', 'Fire'], ['FireR', 'FireR'], ['Idle', 'Idle'], ['ReloadIn', '_reloadAnimIn'], ['ReloadOn', '_reloadAnimOn'], ['ReloadOut', '_reloadAnimOut']]) {
      const id = info[field]?.guid ? reg.clip(info[field]) : null;
      if (id) named[name] = id;
    }
    const anim = legacy[0] || (legacy[0] = { node: 0, enabled: true, defaultClip: null, clips: [], wrapMode: 0, playAutomatically: true });
    anim.named = named;
    anim.clips = [...new Set([...anim.clips, ...Object.values(named)])];
    anim.speeds = { Fire: 2.0 };
    anim.weaponInfo = c.project.rel(infoPath);
  }
  // Anchors the sim needs, in spawn space (root at origin, identity rotation, prefab root scale kept).
  const anchors = {};
  // Every Transform field of every behaviour (single or list), e.g. BotNetwork._fireAssistCheckPos[i].
  for (const bh of behaviours) {
    for (const [k, v] of Object.entries(bh.fields)) {
      const refs = Array.isArray(v) ? v : [v];
      refs.forEach((x, i) => {
        if (x && typeof x === 'object' && x.node !== undefined && x.kind === 'transform' && x.node !== 0) anchors[`${bh.script}.${k}${Array.isArray(v) ? `[${i}]` : ''}`] = { node: x.node, path: list[x.node]?.path, ...spawnSpace(list[x.node]) };
      });
    }
  }
  for (const n of list) if (/FireAssistCheckPos|posCenter|Head$|Muzzle|WeakPoint/i.test(n.name)) anchors[`node:${n.path}`] = { node: indexOf.get(n), layer: num(n.go?.m_Layer), ...spawnSpace(n) };
  const out = {
    format: 'zh-unity-model', version: 1, id: def.id, role: def.role, source: Manifest.source(c, abs),
    coords: 'unity local TRS (left-handed, Y up); quaternions xyzw; runtime converts three.z = -unity.z',
    spawnFrame: { note: 'colliders/anchors spawnSpace = root at origin, identity rotation, root scale kept', rootScale },
    nodes, parts, colliders, anchors, animators, legacyAnimation: legacy, behaviours, components,
    warnings,
  };
  return out;
}

function stripBody(b) {
  const o = { ...b };
  for (const k of ['m_ObjectHideFlags', 'm_CorrespondingSourceObject', 'm_PrefabInstance', 'm_PrefabAsset', 'm_GameObject', 'm_EditorHideFlags', 'm_EditorClassIdentifier', 'm_Script', 'm_Name']) delete o[k];
  return o;
}

/** Replace object refs: in-tree -> {node, kind}; assets -> {asset: path}. */
function resolveRefs(v, tree, indexOf, c) {
  if (Array.isArray(v)) return v.map((x) => resolveRefs(x, tree, indexOf, c));
  if (v && typeof v === 'object') {
    if ('fileID' in v && Object.keys(v).every((k) => ['fileID', 'guid', 'type'].includes(k))) {
      if (String(v.fileID) === '0') return null;
      if (v.guid) return { asset: c.project.pathOf(v.guid) ? c.project.rel(c.project.pathOf(v.guid)) : `guid:${v.guid}`, fileID: String(v.fileID) };
      const t = tree.index.get(String(v.fileID));
      return t?.node && indexOf.has(t.node) ? { node: indexOf.get(t.node), kind: t.kind, ...(t.comp ? { comp: t.comp.script || t.comp.classId } : {}) } : { unresolved: String(v.fileID) };
    }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveRefs(x, tree, indexOf, c)]));
  }
  return v;
}

function summarize(cls, b, c) {
  const asset = (r) => (r?.guid ? c.project.rel(c.project.pathOf(r.guid) || r.guid) : null);
  if (cls === 82) return { clip: asset(b.m_audioClip), volume: num(b.m_Volume, 1), pitch: num(b.m_Pitch, 1), loop: num(b.Loop) === 1, playOnAwake: num(b.m_PlayOnAwake) === 1, spatialBlend: num(b.panLevelCustomCurve?.m_Curve?.[0]?.value), minDistance: num(b.MinDistance), maxDistance: num(b.MaxDistance) };
  if (cls === 199) return { materials: (b.m_Materials || []).map(asset), renderMode: num(b.m_RenderMode), mesh: asset(b.m_Mesh) };
  if (cls === 198) return { duration: num(b.lengthInSec), looping: num(b.looping) === 1, playOnAwake: num(b.playOnAwake) === 1 };
  if (cls === 108) return { type: num(b.m_Type), color: [num(b.m_Color?.r), num(b.m_Color?.g), num(b.m_Color?.b)], intensity: num(b.m_Intensity), range: num(b.m_Range) };
  return {};
}

// WorldWarZ ZombieNormal_Jump.fbx importer ranges at 30 fps. The sim owns root translation.
function addNurseJump(out, manifest, tag = '') {
  const wwz = ctx('WWZ'), reg = new AssetRegistry(wwz, manifest);
  const file = path.join(wwz.root, 'Assets/_Game/AnimatorAndClip/Bots/Zombie/AnimZombie_Normal/ZombieNormal_Jump.fbx');
  const { root } = parseFbx(file);
  const [take] = root.animations;
  const animator = out.animators[0];
  const paths = out.nodes.map(({ n, p }, i) => {
    const parts = [n];
    for (let j = p; j >= 0 && j !== animator.node; j = out.nodes[j].p) parts.unshift(out.nodes[j].n);
    return i === animator.node ? '' : parts.join('/');
  });
  for (const [name, first, last] of [['JumpLoop_1', 29, 61], ['JumpLoop_2', 120, 155], ['JumpEnd_2', 156, 188]]) {
    const duration = (last - first) / 30;
    const times = Array.from({ length: last - first + 1 }, (_, i) => i / 30);
    const tracks = take.tracks.filter((t) => t.name.endsWith('.quaternion')).flatMap((t) => {
      const bone = t.name.split('.')[0];
      const binding = paths.find((p) => p.endsWith('/' + bone));
      if (!binding) return [];
      const interp = t.createInterpolant();
      const values = times.flatMap((t) => {
        const [x, y, z, w] = interp.evaluate(first / 30 + t);
        return [x, -y, -z, w];
      });
      return [{ path: binding, prop: 'quaternion', times, values }];
    });
    const id = reg.storeClip(`wwz-${tag}${name}`, file, { name, duration, loop: name.includes('Loop'), sampleRate: 30, events: [] }, { tracks, maxBakeError: 0 });
    animator.controller.layers[0].states.push({ name, motion: id, speed: 1 });
  }
  Object.assign(out.clips, reg.clips);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await ready;
  const want = process.argv.slice(2);
  const manifest = new Manifest('models');
  const reg = new AssetRegistry(ctx('PLA'), manifest);
  const outs = [];
  for (const def of MODELS.filter((m) => !want.length || want.includes(m.id))) {
    const t = Date.now();
    const out = convertModel(def, reg);
    outs.push(out);
    console.log(`${def.id}: ${out.nodes.length} nodes, ${out.parts.length} parts, ${out.colliders.length} colliders, ${out.animators.length} animators, ${out.legacyAnimation.length} legacy (${Date.now() - t} ms)${out.warnings.length ? ' WARN ' + out.warnings.join('; ') : ''}`);
  }
  const textures = await reg.finish();
  for (const out of outs) {
    const used = (ids) => Object.fromEntries(ids.filter(Boolean).map((id) => [id, reg.materials[id]]));
    out.materials = used([...new Set(out.parts.flatMap((p) => p.mats))]);
    const texIds = new Set(Object.values(out.materials).flatMap((m) => Object.values(m.textures).map((t) => t.tex)));
    out.textures = Object.fromEntries([...texIds].map((id) => [id, textures[id]]));
    const meshIds = new Set([...out.parts.map((p) => p.id), ...out.colliders.map((c) => c.mesh?.id)].filter(Boolean));
    out.meshes = Object.fromEntries([...meshIds].map((id) => [id, reg.meshes[id]]));
    const clipIds = new Set([...out.animators.flatMap((a) => clipsOfController(a.controller)), ...out.legacyAnimation.flatMap((l) => [l.defaultClip, ...l.clips])].filter((x) => typeof x === 'string'));
    out.clips = Object.fromEntries([...clipIds].map((id) => [id, reg.clips[id]]));
    if (out.id === 'bot_zombie_nor_nurse') addNurseJump(out, manifest);
    else if (JUMP_WALKERS.includes(out.id)) addNurseJump(out, manifest, `${out.id}-`);   // same WWZ ZombieNormal_Jump take, retargeted by bone name to each rig
    const file = writeJson(path.join(OUT, 'models', `${out.id}.json`), out);
    manifest.add(file, { tier: 'data', kind: 'model', id: out.id, source: out.source, verts: Object.values(out.meshes).reduce((s, m) => s + m.verts, 0), tris: Object.values(out.meshes).reduce((s, m) => s + m.tris, 0), bones: Math.max(0, ...out.parts.map((p) => p.skin?.bones.length || 0)), clips: Object.keys(out.clips).length });
  }
  manifest.save();
  for (const [k, v] of ctx('PLA').loader.warnings) console.log('warn', k, v.count, v.samples.slice(0, 2).join(' | '));
}

export function clipsOfController(ctl) {
  const ids = [];
  const visit = (m) => {
    if (!m) return;
    if (typeof m === 'string') ids.push(m);
    else if (m.children) m.children.forEach((ch) => visit(ch.motion));
  };
  for (const l of ctl?.layers || []) for (const s of l.states) visit(s.motion);
  return ids;
}
