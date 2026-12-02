// WorldWarZ map sections (8 maps x sections 1 and 3) -> data/unity/scenes/wwz0N_sK.json (+ mesh / texture / lightmap tiers), project = WWZ.
// Render part = convert-scene.mjs (same exporter as wwz02); gameplay part = the raw MapConfigBehaviour house lists, the turret spawn point and the
// player camera built from the turret prefab + LocalPlayer prefab. pipeline/gameplay/wwz-map-geometry.mjs turns that into data/gameplay/maps/<id>.json.
// Usage: node pipeline/unity/convert-wwz-maps.mjs [wwz01_s1 ...] [--only gameplay]
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { ctx, OUT, Manifest, writeJson } from './lib/context.mjs';
import { ready } from './lib/mesh-tiers.mjs';
import { computeWorld, allNodes, decompose, worldPos, r6a } from './lib/xform.mjs';
import { convertScene } from './convert-scene.mjs';

// WWZ world (PVEConfig.BeachHeadConfigs) whose levels run on map N: turret prefab of that world (docs/analysis/01_WWZ_GAMEPLAY.md section 12)
export const MAP_TURRET = { 1: 5, 2: 3, 3: 11, 4: 5, 5: 1, 6: 2, 7: 1, 8: 1 };

export function sectionDefs() {
  const c = ctx('WWZ');
  const out = [];
  for (let m = 1; m <= 8; m++) {
    const dir = path.join(c.root, `Assets/Map/Map WWZombie${m}/Scene`);
    for (const s of [1, 3]) {
      const f = fs.readdirSync(dir).find((n) => n.toLowerCase() === `scene_wwz0${m}-section${s}.unity`);
      if (f) out.push({ id: `wwz0${m}_s${s}`, mapNo: m, section: s, tag: 'WWZ', file: path.relative(c.root, path.join(dir, f)).split(path.sep).join('/') });
    }
  }
  return out;
}

const turretCache = new Map();
/** GunSpawnPoint pose in turret-prefab space (BaseTurret.GunSpawnPoint; the LocalPlayer is parented there at zero offset). */
function gunSpawn(c, turretId) {
  if (!turretCache.has(turretId)) {
    const t = c.loader.load(path.join(c.root, `Assets/_Game/Resources/Turrets/FP/Turret${turretId}.prefab`));
    computeWorld(t.root, new THREE.Matrix4());
    const n = allNodes(t.root).find((x) => x.name === 'GunSpawnPoint');
    turretCache.set(turretId, n ? n.world.clone() : new THREE.Matrix4().makeTranslation(0, 2.184, 0));
  }
  return turretCache.get(turretId);
}

/** LocalPlayer prefab: head/FPCamera/Anim camera (fov, near, far, culling mask); its local offset from the player root is zero. */
function playerCamera(c) {
  const t = c.loader.load(path.join(c.root, 'Assets/_Game/Resources/Player/LocalPlayer.prefab'));
  computeWorld(t.root, new THREE.Matrix4());
  for (const n of allNodes(t.root)) {
    const cam = n.comps.find((x) => x.classId === 20);
    if (cam && /FPCamera\/Anim$/.test(n.path)) return { local: n.world.clone(), fov: +cam.body['field of view'], near: +cam.body['near clip plane'], far: +cam.body['far clip plane'], cullingMask: +cam.body.m_CullingMask.m_Bits, source: 'Assets/_Game/Resources/Player/LocalPlayer.prefab:head/FPCamera/Anim' };
  }
  throw new Error('LocalPlayer camera not found');
}

/** MapConfigBehaviour children: AllPoints, AllPointLists, AllHouses/<list>/<house>/{Points,ListPoints/<list>} (only active ones, as ValidateAll* does). */
function mapConfig(nodes) {
  const mc = nodes.find((n) => n.comps.some((x) => x.script === 'MapConfigBehaviour'));
  if (!mc) return null;
  const kid = (n, name) => n && n.children.find((k) => k.name === name);
  const P = (n) => worldPos(n).map((v) => +v.toFixed(4));
  const active = (n) => n.activeInHierarchy;
  const allPoints = (kid(mc, 'AllPoints')?.children || []).filter(active).map((n) => ({ name: n.name, pos: P(n) }));
  const allPointLists = (kid(mc, 'AllPointLists')?.children || []).filter(active).map((n) => ({ name: n.name, points: n.children.map(P) }));
  const houses = {};
  for (const list of (kid(mc, 'AllHouses')?.children || []).filter(active)) {
    houses[list.name] = list.children.map((h, index) => ({
      index, name: h.name,
      points: Object.fromEntries((kid(h, 'Points')?.children || []).map((p) => [p.name, P(p)])),
      lists: Object.fromEntries((kid(h, 'ListPoints')?.children || []).map((l) => [l.name, l.children.map(P)])),
    }));
  }
  return { node: mc.path, allPoints, allPointLists, houses };
}

/** Active, solid box / sphere colliders of the map props (world OBB / sphere, Unity space). Mesh colliders are counted only. */
function staticColliders(nodes, mcPath) {
  const out = [], skipped = { inactive: 0, trigger: 0, mesh: 0, capsule: 0, notMap: 0 };
  const v3 = (o) => new THREE.Vector3(+(o?.x ?? 0), +(o?.y ?? 0), +(o?.z ?? 0));
  const r4 = (a) => a.map((x) => +x.toFixed(4));
  for (const n of nodes) {
    for (const x of n.comps) {
      if (![64, 65, 135, 136].includes(x.classId)) continue;
      if (!n.activeInHierarchy || +(x.body.m_Enabled ?? 1) !== 1) { skipped.inactive++; continue; }
      if (+x.body.m_IsTrigger === 1) { skipped.trigger++; continue; }
      if (+(n.go?.m_Layer ?? 0) !== 0 || (mcPath && n.path.startsWith(mcPath)) || n.comps.some((y) => /^Bot|Network/.test(y.script || ''))) { skipped.notMap++; continue; }
      if (x.classId === 64) { skipped.mesh++; continue; }
      if (x.classId === 136) { skipped.capsule++; continue; }
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      n.world.decompose(p, q, s);
      q.normalize();   // parent shear: decompose can return a non-unit quaternion
      const center = v3(x.body.m_Center).multiply(s).applyQuaternion(q).add(p);
      if (x.classId === 65) out.push({ k: 'box', c: r4(center.toArray()), q: r4([q.x, q.y, q.z, q.w]), h: r4(v3(x.body.m_Size).multiply(s).multiplyScalar(0.5).toArray().map(Math.abs)), node: n.path });
      else out.push({ k: 'sphere', c: r4(center.toArray()), r: +(+x.body.m_Radius * Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z))).toFixed(4), node: n.path });
    }
  }
  return { list: out, skipped };
}

// The turret only turns: yaw <= 45 deg (PlayerRotate, studio scenarios 37) + half the horizontal fov (60 deg vertical fov at 16:9 -> 46 deg) = 91 deg.
// Objects whose every bounding-box corner lies more than KEEP_DEG off the turret's forward and that are farther than KEEP_NEAR are never on screen:
// they are left out of render.objects (their meshes / textures are then not shipped; counts.culledBehindTurret records them).
const KEEP_DEG = 115, KEEP_NEAR = 8;
function cullBehindTurret(render, camWorld) {
  const eye = new THREE.Vector3().setFromMatrixPosition(camWorld);
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(camWorld).setY(0).normalize();
  const cosKeep = Math.cos((KEEP_DEG * Math.PI) / 180);
  const keep = (o) => {
    const m = o.id && render.meshes[o.id];
    if (!m || !m.aabbDecoded) return true;
    const M = new THREE.Matrix4().fromArray(o.matrix), { center: c, extent: e } = m.aabbDecoded;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.Vector3(c[0] + sx * e[0], c[1] + sy * e[1], c[2] + sz * e[2]).applyMatrix4(M).sub(eye).setY(0);
      const l = p.length();
      if (l < KEEP_NEAR || p.dot(fwd) / l > cosKeep) return true;
    }
    return false;
  };
  const before = render.objects.length;
  render.objects = render.objects.filter((o) => o.missing || keep(o));
  render.counts.culledBehindTurret = before - render.objects.length;
  render.counts.cullRule = `every bbox corner > ${KEEP_DEG} deg off the turret forward and > ${KEEP_NEAR} m away`;
}

/** The PLA gun rig: WeaponController poses + the MainCamera they are children of (scene wwz02_section1); the runtime keeps the gun at the same pose
 *  relative to the camera on any map (provider.js weaponView). */
function plaWeaponRig() {
  const s = JSON.parse(fs.readFileSync(path.join(OUT, 'scenes', 'wwz02_section1.json'), 'utf8'));
  const cam = s.render.cameras.find((c) => /MainCamera/.test(c.node));
  return { source: 'data/unity/scenes/wwz02_section1.json (PLA)', camera: { node: cam.node, pos: cam.pos, rot: cam.rot }, weapons: s.gameplay.weapons };
}

export async function convertWwzSection(def, { only, manifest } = {}) {
  const c = ctx('WWZ');
  let mcPath = null;
  const skip = (n) => mcPath && (n.path === mcPath || n.path.startsWith(`${mcPath}/`));   // MapConfigBehaviour.Start disables every renderer under it (gizmo spheres)
  // locate the MapConfig node before the render export
  const scene = c.loader.load(path.join(c.root, def.file));
  computeWorld(scene.root);
  const nodes = allNodes(scene.root);
  const mc = mapConfig(nodes);
  mcPath = mc && mc.node;
  const { out } = await convertScene({ ...def, skip }, { only, manifest });
  // turret: TurretSpawnPointObject ordered by sibling index, FightLevel.TurretIndex = 0 in every level of the data
  const spawns = nodes.filter((n) => n.comps.some((x) => x.script === 'TurretSpawnPointObject'));
  const sib = (n) => (n.parentRef ? n.parentRef.children.indexOf(n) : 0);
  spawns.sort((a, b) => sib(a) - sib(b));
  const ts = spawns[0];
  const turretId = MAP_TURRET[def.mapNo];
  const pc = playerCamera(c);
  const camWorld = ts.world.clone().multiply(gunSpawn(c, turretId)).multiply(pc.local);
  const cam = decompose(camWorld);
  const rotOffset = ts.comps.find((x) => x.script === 'TurretRotationOffset');
  out.gameplay = {
    project: 'WWZ',
    mapConfig: mc,
    colliders: staticColliders(nodes, mcPath),
    weaponRig: plaWeaponRig(),
    turret: { node: ts.path, index: 0, count: spawns.length, turretPrefab: `Assets/_Game/Resources/Turrets/FP/Turret${turretId}.prefab`, ...decompose(ts.world), rotationOffset: rotOffset ? rotOffset.body : null, gunSpawnLocal: r6a(new THREE.Vector3().setFromMatrixPosition(gunSpawn(c, turretId)).toArray()) },
    playerCamera: { ...cam, fov: pc.fov, near: pc.near, far: pc.far, cullingMask: pc.cullingMask, source: pc.source },
  };
  // the runtime looks for a camera named MainCamera (culling mask, pose): the player camera on the turret stands in for it
  out.render.cameras.unshift({ node: 'MainCamera (LocalPlayer FPCamera on turret spawn 0)', active: true, enabled: 1, ...cam, fov: pc.fov, near: pc.near, far: pc.far, depth: -1, clearFlags: 1, background: null, cullingMask: pc.cullingMask, orthographic: 0, synthesized: true });
  cullBehindTurret(out.render, camWorld);
  out.mapNo = def.mapNo; out.section = def.section; out.project = 'WWZ';
  const file = writeJson(path.join(OUT, 'scenes', `${def.id}.json`), out, true);
  return { file, out, c };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  const want = process.argv.slice(2).filter((a) => /^wwz0\d_s\d$/.test(a));
  await ready;
  const defs = sectionDefs().filter((d) => !want.length || want.includes(d.id));
  for (const def of defs) {
    const t = Date.now();
    const manifest = new Manifest(`wwz-map-${def.id}`);
    const { file, out, c } = await convertWwzSection(def, { only, manifest });
    manifest.add(file, { tier: 'data', kind: 'scene', id: def.id, source: out.source });
    if (only !== 'gameplay') manifest.save();
    const r = out.render;
    console.log(`${def.id} (${def.file}): ${(r.objects || []).length} objects, ${Object.keys(r.meshes || {}).length} meshes, ${Object.keys(r.textures || {}).length} textures, ${(r.lightmaps || []).length} lightmaps, culled ${r.counts.culledBehindTurret}, houses ${Object.keys(out.gameplay.mapConfig?.houses || {}).join(',')} (${Date.now() - t} ms)`);
  }
  for (const [k, v] of ctx('WWZ').loader.warnings) console.log('warn', k, v.count, v.samples[0]);
}
