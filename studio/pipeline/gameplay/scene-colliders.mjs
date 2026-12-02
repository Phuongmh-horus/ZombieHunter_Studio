// Static colliders of the map that stop bullets in PLA (WeaponController raycast mask: concrete layer 9, "tank" layer 8; static objects there have no
// ITakeDamage, so a hit only plays an impact). Writes `occluders` into data/gameplay/maps/wwz02.json (Unity space, world OBBs / spheres).
//   node pipeline/gameplay/scene-colliders.mjs           (reads the Unity scene through pipeline/unity, read-only)
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';
import { ctx } from '../unity/lib/context.mjs';
import { computeWorld, allNodes } from '../unity/lib/xform.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAP = path.join(STUDIO, 'data/gameplay/maps/wwz02.json');
const LAYERS = { 8: 'metal', 9: 'concrete' };   // BulletAndEffect.EffectBullet[1] (MetalImpact) / [2] (ConcreteImpact)
const num = (v, d = 0) => (v == null ? d : Number(v));
const v3 = (o) => new THREE.Vector3(num(o && o.x), num(o && o.y), num(o && o.z));
const r4 = (a) => a.map((x) => +x.toFixed(4));

const c = ctx('PLA');
const scene = c.loader.load(path.join(c.root, 'Assets/GameplayScenes/scene_wwz02_section1.unity'));
computeWorld(scene.root);
const out = [], skipped = { inactive: 0, disabled: 0, trigger: 0, mesh: 0 };
for (const n of allNodes(scene.root)) {
  const layer = num(n.go && n.go.m_Layer);
  if (!(layer in LAYERS)) continue;
  for (const x of n.comps) {
    if (![65, 135, 136, 64].includes(x.classId)) continue;
    const b = x.body;
    if (!n.activeInHierarchy) { skipped.inactive++; continue; }
    if (num(b.m_Enabled, 1) !== 1) { skipped.disabled++; continue; }
    if (num(b.m_IsTrigger) === 1) { skipped.trigger++; continue; }   // queriesHitTriggers = 1 would hit these too; none exist on these layers today
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    n.world.decompose(p, q, s);
    if (x.classId === 65) {
      const center = v3(b.m_Center).multiply(s).applyQuaternion(q).add(p);
      const h = v3(b.m_Size).multiply(s).multiplyScalar(0.5).toArray().map(Math.abs);
      out.push({ k: 'box', kind: LAYERS[layer], c: r4(center.toArray()), q: r4([q.x, q.y, q.z, q.w]), h: r4(h), node: n.path });
    } else if (x.classId === 135) {
      const center = v3(b.m_Center).multiply(s).applyQuaternion(q).add(p);
      out.push({ k: 'sphere', kind: LAYERS[layer], c: r4(center.toArray()), r: +(num(b.m_Radius) * Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z))).toFixed(4), node: n.path });
    } else skipped.mesh++;   // shortcut: mesh / capsule colliders are not on these layers in wwz02 (counted); add them if a map has some
  }
}
const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
map.occluders = out;
fs.writeFileSync(MAP, JSON.stringify(map) + '\n');
console.log(`occluders: ${out.length} (${out.filter((o) => o.kind === 'concrete').length} concrete, ${out.filter((o) => o.kind === 'metal').length} metal); skipped ${JSON.stringify(skipped)}`);
