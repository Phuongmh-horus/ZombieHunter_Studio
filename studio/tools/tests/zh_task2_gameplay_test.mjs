// test_all: timeout=20
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { UnityAssets, createUnityModel } from '../../src/game/engine/unity-model.js';
import { compileScenario, registerMap, setExplosivesCount, withMap } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { explosivePoints, OIL_BARREL } from '../../src/game/sim/p2.mjs';
import { particleSettings } from '../../src/game/effects.mjs';

const load = (p) => JSON.parse(readFileSync(new URL('../../data/' + p, import.meta.url)));
const catalog = load('gameplay/maps/catalog.json');
for (const { id } of catalog) registerMap(id, load('gameplay/maps/' + id + '.json'));
const preset = load('levels/3.json');
const ogre = 'boss_zom_ogre_optimize';

test('scenario 2 retains the Ogre on maps without a native Ogre house', () => {
  for (const map of catalog) {
    const C = compileScenario(withMap(preset, map));
    const boss = C.rounds[1].bots[0];
    assert.equal(boss.zombie, ogre, map.id);
    assert.ok(C.geo.paths[boss.botType]?.length, map.id);
    assert.equal(C.zombies[ogre].health, 10000, map.id);   // STUDIO_ZOMBIES default (docs/SCENARIOS.md: Ogre 10000)
    assert.ok(C.props.length > 0, map.id);
  }
});

test('gas cylinders prioritize clustered active routes and preserve manual placement', () => {
  const route = (x, z) => ({ points: [[x, 0, z + 12], [x, 0, z + 6], [x, 0, z], [x, 0, z - 2]] });
  const geo = { eye: [0, 2, 0], forwardYaw: 0, paths: {
    active: [route(-0.8, 16), route(0, 16.2), route(0.8, 15.8), route(9, 23)],
    unused: [route(0, 9)],
  } };
  const cfg = { bots: [{ botType: 'active', quantity: 12 }] };
  const [first] = explosivePoints(geo, 3, cfg);
  assert.ok(Math.abs(first[0]) < 2 && Math.abs(first[2] - 16) < 2);
  assert.deepEqual(explosivePoints(geo, 3, cfg), explosivePoints(geo, 3, cfg));
  const manual = [[2, 0, 10]];
  assert.deepEqual(compileScenario({ ...preset, layout: { explosives: manual } }).props, manual);
  assert.ok(particleSettings(null, 'BomberExplotion_1').scale < 0.5);
});

test('the Unity projectile mesh renders without a skeleton', async () => {
  const bankPath = (file) => new URL('../../data/unity/' + file, import.meta.url);
  const assets = new UnityAssets({
    tier: 'lite',
    fetchJson: async (file) => JSON.parse(readFileSync(bankPath(file))),
    fetchBuffer: async (file) => {
      const bytes = readFileSync(bankPath(file));
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
    loadTexture: async () => new THREE.Texture(),
  });
  const model = await createUnityModel(assets, 'BloodBlobBullet');
  const mesh = model.parts[0].mesh;
  assert.equal(mesh.material.isMeshMatcapMaterial, true);
  assert.equal(!!mesh.isSkinnedMesh, false);
  assert.ok(Number.isFinite(mesh.getVertexPosition(0, new THREE.Vector3()).length()));
});

function bossFight() {
  const doc = structuredClone(preset);
  doc.rounds = [doc.rounds[1]];
  doc.player.weapon = 'play_carbine';
  doc.player.view.init = [0, 0];
  for (const id of ['roundGift', 'reloadTutorial', 'tutorialZombie', 'gasProps', 'missileSupport']) doc.mechanics[id].enabled = false;
  doc.mechanics.bossFight.cutsceneSec = 0;
  const C = compileScenario(doc);
  const boss = C.rounds[0].bots[0];
  boss.startFrac = 0;
  Object.assign(C.geo, { head: [0, 2.5, 0], eye: [0, 2.5, 0], camOffset: [0, 0, 0], pitch0: 0, forwardYaw: 0, occluders: [] });
  C.geo.paths[boss.botType] = [{ points: [[0, 0, 21], [0, 0, 16]], attackPoints: [[0, 0, 12], [2, 0, 12]] }];
  Object.assign(C.weapons.play_carbine, { damage: 200, recoil: 0, inaccuracy: 0 });
  return { C, sim: createZhSim(C) };
}

function until(sim, predicate) {
  for (let i = 0; i < 2500; i++) {
    sim.step(0.02);
    const s = sim.snapshot();
    if (predicate(s)) return s;
  }
  assert.fail('Timed out in the Ogre fight');
}

test('Ogre throws from the attack stop, with a moving detector and an interceptable blob', () => {
  const { C, sim } = bossFight();
  const first = until(sim, (s) => s.zombies[0]?.boss.weak);
  const boss = first.zombies[0];
  assert.ok(Math.abs(boss.pos[2] - 12) < 0.1);
  const second = until(sim, (s) => s.zombies[0].boss.clipTime > 0.7);
  assert.ok(Math.abs(second.zombies[0].boss.weak.pos[1] - boss.boss.weak.pos[1]) > 0.1);
  until(sim, (s) => s.zombies[0].boss.holdingBlob);
  const thrown = until(sim, (s) => s.blobs?.length);
  const blob = thrown.blobs[0];
  assert.ok(Math.abs(blob.pos[0]) > 0.9);
  assert.ok(blob.pos[1] > 3.4);
  assert.equal(blob.pct, 1);
  const airborne = until(sim, (s) => s.blobs?.[0]?.t > 0.3);
  assert.ok(airborne.blobs[0].pos[1] > blob.pos[1]);
  const v = C.player.view;
  const [x, y, z] = airborne.blobs[0].pos.map((value, i) => value - airborne.eye[i]);
  const factor = v.refWidth * v.axis * v.sensitivity, deg = 180 / Math.PI;
  sim.input({ type: 'down', id: 1, x: 0.5, y: 0.5 });
  sim.input({ type: 'move', id: 1, x: 0.5 + Math.atan2(x, z) * deg / factor, y: 0.5 - Math.atan2(y, Math.hypot(x, z)) * deg / factor });
  const stopped = until(sim, (s) => !s.blobs?.length);
  sim.input({ type: 'up', id: 1 });
  const events = sim.drainEvents();
  assert.ok(events.some((e) => e.type === 'shot' && e.hit === 'blob'));
  assert.ok(events.some((e) => e.type === 'ogreBlobEnd' && e.broken));
  assert.equal(stopped.hp, thrown.hp);
});

test('a missed blob deals damage on arrival and the Ogre moves to its second stop', () => {
  const { sim } = bossFight();
  const thrown = until(sim, (s) => s.blobs?.length);
  const impact = until(sim, (s) => s.hp < thrown.hp);
  assert.equal(thrown.hp - impact.hp, 55);
  assert.ok(sim.drainEvents().some((e) => e.type === 'ogreBlobEnd' && !e.broken));
  const swing = until(sim, (s) => s.zombies[0]?.boss.skill === 'swing' && s.zombies[0].boss.phase === 'skill');
  assert.ok(Math.abs(swing.zombies[0].pos[0] - 2) < 0.1);
  assert.equal(swing.zombies[0].boss.weakParts.length, 2);
});

test('a barrel at a route hotspot needs 100 damage and can clear several zombies', () => {
  const doc = structuredClone(preset);
  doc.rounds = [{ bots: [{ zombie: 'bot_zombie_nor_nurse', botType: 'zombieNornurse', quantity: 3 }], rewards: [] }];
  doc.player.weapon = 'play_carbine';
  doc.player.view.init = [0, 0];
  doc.mechanics.terrain.flow = false;
  doc.mechanics.tutorialZombie.enabled = false;
  doc.mechanics.roundGift.enabled = false;
  doc.layout = { explosives: [[15, 0, 9], [0, 0, 7]] };
  const C = compileScenario(doc);
  Object.assign(C.geo, { head: [0, 0.477, 0], eye: [0, 0.477, 0], camOffset: [0, 0, 0], pitch0: 0, forwardYaw: 0, occluders: [] });
  C.geo.paths.zombieNornurse = [{ points: [[0, 0, 9], [0, 0, 8.5], [0, 0, 8]] }];
  Object.assign(C.weapons.play_carbine, { damage: 40, recoil: 0, inaccuracy: 0 });
  const sim = createZhSim(C);
  const spawn = until(sim, (s) => s.zombies.length === 3);
  assert.equal(spawn.props[1].barrel, true);
  sim.input({ type: 'down', id: 1, x: 0.5, y: 0.5 });
  const blast = until(sim, (s) => s.totalKills === 3);
  assert.equal(blast.shots, 3);
  assert.ok(sim.drainEvents().some((e) => e.type === 'propExplode' && e.barrel));
});


test('both scenarios place 2 or 5 safely spaced props across all maps and support zero', () => {
  for (const stage of [load('levels/2.json'), preset]) {
    for (const map of catalog) {
      const doc = withMap(structuredClone(stage), map);
      doc.mechanics.gasProps.enabled = true;
      for (const count of [2, 5, 0]) {
        setExplosivesCount(doc, count);
        const C = compileScenario(doc);
        assert.equal(C.props.length, count, map.id);
        const radius = Math.max(OIL_BARREL.radius, C.mech.gasProps.radius);
        C.props.forEach(([x, , z], i) => {
          for (const [otherX, , otherZ] of C.props.slice(i + 1)) {
            assert.ok(Math.hypot(x - otherX, z - otherZ) > radius, map.id);
          }
        });
      }
    }
  }
});

test('changing the count preserves authored positions and types while the toggle hides the props', () => {
  const doc = withMap(structuredClone(preset), catalog[0]);
  doc.mechanics.gasProps.enabled = true;
  const [first, second, third] = compileScenario(doc).props;
  doc.layout = { ...doc.layout, explosives: [first, second, third], explosiveBarrels: [true, false, true] };
  setExplosivesCount(doc, 2);
  assert.deepEqual(compileScenario(doc).props, [first, second]);
  assert.deepEqual(compileScenario(doc).propBarrels, [true, false]);
  setExplosivesCount(doc, 5);
  assert.equal(compileScenario(doc).props.length, 5);
  assert.deepEqual(compileScenario(doc).props.slice(0, 2), [first, second]);
  doc.mechanics.gasProps.enabled = false;
  assert.equal(compileScenario(doc).props.length, 0);
  doc.mechanics.gasProps.enabled = true;
  assert.equal(compileScenario(doc).props.length, 5);
});

test('the reload tutorial advances immediately and a tap in the green zone grants the perfect bonus', () => {
  const doc = structuredClone(preset);
  doc.mechanics.tutorialZombie.enabled = false;
  const C = compileScenario(doc);
  const sim = createZhSim(C);
  sim.input({ type: 'ui', action: 'fireDown' });
  until(sim, (s) => s.frozen === 'reload');
  sim.input({ type: 'ui', action: 'fireUp' });
  sim.input({ type: 'ui', action: 'reload' });
  const guide = sim.snapshot();
  assert.equal(guide.frozen, null);
  assert.equal(guide.tutorialReload, true);
  assert.equal(guide.reloadFrac, 0);
  const advancing = until(sim, (s) => s.reloadFrac >= 0.15);
  assert.equal(advancing.tutorialReload, true);
  assert.ok(advancing.reloadFrac < advancing.perfectFrac);
  sim.input({ type: 'down', id: 1, x: 0.5, y: 0.7 });
  const loaded = sim.snapshot();
  assert.equal(loaded.frozen, null);
  assert.equal(loaded.reloading, false);
  assert.equal(loaded.ammo, C.weapons[loaded.weapon].mag + C.mech.activeReload.perfectBonus);
});

test('reloading manually before the low-ammo prompt still teaches fast reload', () => {
  const doc = structuredClone(preset);
  doc.mechanics.tutorialZombie.enabled = false;
  const C = compileScenario(doc);
  const sim = createZhSim(C);
  sim.input({ type: 'ui', action: 'fireDown' });
  until(sim, (s) => s.shots >= 1);
  sim.input({ type: 'ui', action: 'fireUp' });
  sim.input({ type: 'ui', action: 'reload' });
  assert.equal(sim.snapshot().tutorialReload, true);
  const late = until(sim, (s) => s.reloadFrac > s.perfectFrac);
  assert.equal(late.tutorialReload, true);
  sim.input({ type: 'down', id: 1, x: 0.5, y: 0.7 });
  assert.equal(sim.snapshot().tutorialReload, false);
  assert.ok(sim.drainEvents().some((e) => e.type === 'reload' && e.phase === 'fast' && !e.perfect));
});
