// Batch export (Publish > Export "many maps x many networks", Optimize "Bản xuất hàng loạt"): the scenario is switched per map with withMap (pure), the lightmap setting of
// doc.lighting reaches the compiled level and the map's materials.   node tools/tests/zh_batch_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withMap, lightingOf, compileScenario, registerMap } from '../../src/game/sim/scenario.mjs';
import { createLighting } from '../../src/game/render/lighting.js';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
for (const f of fs.readdirSync(path.join(STUDIO, 'data/gameplay/maps'))) if (/^wwz\d+_s\d+\.json$/.test(f)) registerMap(f.replace(/\.json$/, ''), J(`data/gameplay/maps/${f}`));
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
const catalog = J('data/gameplay/maps/catalog.json'), cat = (id) => catalog.find((m) => m.id === id);

// ---- the shipped samples: the PLA original and one KICHBAN
assert.deepEqual(fs.readdirSync(path.join(STUDIO, 'data/levels')).sort(), ['1.json', '2.json', '3.json'], 'three shipped sample levels (3 = KICHBAN 2, ADR 0013)');
const sample = J('data/levels/2.json');
assert.equal(sample.map, 'wwz01_s1');
assert.deepEqual(sample.lighting, { lightmap: 1.5 }, 'KICHBAN raises the lightmap first (user call 2026-12-03), no picture brightness / ambient');
ok('data/levels = 1 (PLA) + 2 (KICHBAN, lightmap 1.5) + 3 (KICHBAN 2)');

// ---- withMap: pure, switches map + FOV, drops what was placed on the old map
const busy = { ...sample, layout: { spawns: { 'a:0': [1, 2, 3] }, routePoints: { 'a:0': [[0, 0, 0]] }, routesAdd: {}, routesOff: ['x'], rewardPoints: { r: [0, 0, 0] }, keep: 7 }, lighting: { lightmap: 1.5, lights: [{ pos: [1, 2, 3] }] } };
const frozen = JSON.stringify(busy);
const moved = withMap(busy, cat('wwz05_s1'));
assert.equal(JSON.stringify(busy), frozen, 'the input is not touched');
assert.equal(moved.map, 'wwz05_s1');
assert.equal(moved.camera.fov, cat('wwz05_s1').camera.fov, 'the new map camera FOV');
assert.deepEqual(moved.layout, { keep: 7 }, 'points / routes of the old map are dropped, other layout keys stay');
assert.deepEqual(moved.lighting, { lightmap: 1.5 }, 'movable lights of the old map are dropped, the grade stays');
const lonely = withMap({ ...sample, lighting: { lights: [{ pos: [1, 2, 3] }] }, layout: { spawns: {} } }, cat('wwz05_s1'));
assert.ok(!('lighting' in lonely) && !('layout' in lonely), 'nothing left over = the keys go');
const same = withMap(busy, { id: busy.map });
assert.deepEqual(same.layout, busy.layout, 'the same map keeps its layout');
for (const m of catalog.filter((x) => x.id !== 'wwz02')) { const L = withMap(sample, m); assert.ok(!compileScenario(L).geo.placeholder, `${m.id} compiles on its real geometry`); }
ok(`withMap on ${catalog.length - 1} maps`);

// ---- lighting.lightmap
assert.equal(lightingOf({}).lightmap, 1);
assert.equal(lightingOf({ lightmap: 99 }).lightmap, 4);
assert.equal(lightingOf({ lightmap: 0 }).lightmap, 0.25);
assert.equal(compileScenario(sample).lighting.lightmap, 1.5, 'reaches the compiled level');
ok('lightmap clamp 0.25..4, compiled');
const THREE = { Vector3: class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } }, ShaderMaterial: class { constructor() { this.uniforms = { uK: { value: 1 } }; } }, Mesh: class { constructor() { this.geometry = { dispose() {} }; } }, PlaneGeometry: class {}, CustomBlending: 1, AddEquation: 1, DstColorFactor: 1, OneFactor: 1, ZeroFactor: 1 };
const basic = { lightMap: {}, lightMapIntensity: 1, userData: {} }, terrain = { uniforms: { uLMScale: { value: 1 } }, userData: {} }, plain = { userData: {}, lightMapIntensity: 1 };
const world = { traverse: (f) => { f({ material: basic }); f({ material: [terrain, plain] }); } };
const lt = createLighting({ THREE, root: { add() {}, remove() {} }, useExposure: false });
lt.apply({ lightmap: 1.5, brightness: 1, ambient: 1, lights: [] }, [], world);
lt.apply({ lightmap: 1.5, brightness: 1, ambient: 1, lights: [] }, [], world);
assert.equal(basic.lightMapIntensity, 1.5, 'MeshBasic lightMapIntensity x1.5, applying twice never compounds');
assert.equal(terrain.uniforms.uLMScale.value, 1.5, 'terrain shader uLMScale x1.5');
assert.equal(plain.lightMapIntensity, 1, 'a material without a lightmap is left alone');
lt.apply(undefined, [], world);
assert.equal(basic.lightMapIntensity, 1, 'no lighting = back to the Unity value');
assert.equal(terrain.uniforms.uLMScale.value, 1);
ok('renderer lightmap scale applied / restored');
console.log(`${n} groups passed`);
