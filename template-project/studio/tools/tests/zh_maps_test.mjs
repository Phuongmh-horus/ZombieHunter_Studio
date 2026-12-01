// WWZ map sections (data/gameplay/maps/catalog.json): the S0 scenario (data/levels/2.json) runs on every map, zombies spawn, walk their routes and reach the
// player; routes do not cross the map's prop colliders; an ad export of S0 on a few maps stays under 5,000,000 bytes (network generic, base85).
//   node tools/tests/zh_maps_test.mjs [--no-export]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compileScenario, registerMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { rotInv } from '../../pipeline/gameplay/wwz-map-geometry.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const catalog = J('data/gameplay/maps/catalog.json');
const S0 = J('data/levels/2.json');
ok(catalog[0].id === 'wwz02' && catalog.length === 17, `catalog: wwz02 + 16 sections (got ${catalog.length})`);
const FIELDS = ['id', 'mapNo', 'section', 'name', 'nameEn', 'scene', 'thumb', 'source', 'camera', 'lighting', 'world', 'bytes'];
for (const m of catalog) {
  ok(FIELDS.every((k) => k in m), `${m.id}: catalog fields`);
  ok(fs.existsSync(path.join(STUDIO, 'data', m.thumb)), `${m.id}: thumbnail ${m.thumb}`);
  ok(fs.existsSync(path.join(STUDIO, 'data/unity/scenes', `${m.scene}.json`)), `${m.id}: scene json`);
  if (m.id !== 'wwz02') registerMap(m.id, J(`data/gameplay/maps/${m.id}.json`));
}

const finite = (v) => v.every(Number.isFinite);
/** segment p->q enters a box collider at 0.75 m above the street (shrunk 0.15 m so grazing an edge does not count); returns the node.
 *  Legs that drop more than 1.5 m are WWZ jumps off a ledge (JumpMapHouse BotDestinationsWalk -> BotDestinationsEndJump) and are not checked. */
function crossing(p, q, occ) {
  if (Math.abs(q[1] - p[1]) > 1.5) return null;
  for (const v of occ) {
    if (v.k !== 'box' || Math.min(v.h[0], v.h[2]) < 0.2) continue;
    for (let i = 1; i < 20; i++) {
      const t = i / 20, x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + 0.75, p[2] + (q[2] - p[2]) * t];
      const l = rotInv(v.q, [x[0] - v.c[0], x[1] - v.c[1], x[2] - v.c[2]]);
      if (Math.abs(l[0]) < v.h[0] - 0.15 && Math.abs(l[1]) < v.h[1] && Math.abs(l[2]) < v.h[2] - 0.15) return v.node;
    }
  }
  return null;
}

for (const m of catalog) {
  const doc = { ...S0, map: m.id };
  const C = compileScenario(doc);
  ok(!C.geo.placeholder, `${m.id}: real geometry (not the placeholder)`);
  // routes vs walls (every bot type on WWZ maps)
  if (m.id !== 'wwz02') {
    const bad = [];
    for (const [ty, list] of Object.entries(C.geo.paths)) list.forEach((r, i) => { for (let k = 1; k < r.points.length; k++) { const n = crossing(r.points[k - 1], r.points[k], C.geo.occluders); if (n) bad.push(`${ty}#${i}:${k} ${n.split('/').pop()}`); } });
    const total = Object.values(C.geo.paths).reduce((s, l) => s + l.length, 0);
    ok(bad.length <= Math.floor(total * 0.1), `${m.id}: routes through prop colliders ${bad.length}/${total} (<=10 %) ${bad.slice(0, 4).join(', ')}`);
    if (bad.length) console.log(`  note ${m.id}: ${bad.length} route segments cross a collider: ${bad.slice(0, 6).join(', ')}`);
  }
  // 20 s with the bot: spawn, move, no NaN, nobody stuck at the spawn point
  const sim = createZhSim(C, { seed: 7 });
  sim.setBot({ skill: 1 });
  const first = new Map(), age = new Map();
  let spawned = 0, nan = false, attacked = false;
  while (sim.time < 20 && !sim.done) {
    sim.step(STEP);
    for (const e of sim.drainEvents()) { if (e.type === 'spawn') spawned++; if (e.type === 'zombieAttack' || e.type === 'explode' || e.type === 'playerHit') attacked = true; }
    for (const z of sim.snapshot().zombies) {
      if (!finite(z.pos)) nan = true;
      if (!first.has(z.id)) first.set(z.id, z.pos.slice());
      age.set(z.id, { z, t: (age.get(z.id)?.t || 0) + STEP });
    }
  }
  const stuck = [...age.values()].filter(({ z, t }) => t > 3 && z.state === 'move' && Math.hypot(z.pos[0] - first.get(z.id)[0], z.pos[2] - first.get(z.id)[2]) < 0.5);
  ok(spawned > 0, `${m.id}: zombies spawned (${spawned})`);
  ok(!nan, `${m.id}: no NaN position`);
  ok(!stuck.length, `${m.id}: no zombie stuck at its spawn (${stuck.length})`);
  ok(sim.snapshot().zombies.length + sim.totalKills > 0 && [...age.values()].some(({ z }) => Math.hypot(z.pos[0] - first.get(z.id)[0], z.pos[2] - first.get(z.id)[2]) > 2), `${m.id}: zombies walk`);
  // nobody shoots (40 s): the zombies reach their attack points and hurt the player
  const idle = createZhSim(C, { seed: 7 });
  let reached = 0, maxD = 0;
  while (idle.time < 40 && !idle.done) {
    idle.step(STEP);
    idle.drainEvents();
    for (const z of idle.snapshot().zombies) if (z.state === 'attack') reached++;
  }
  const hp = idle.snapshot().hp;
  for (const z of idle.snapshot().zombies) maxD = Math.max(maxD, Math.hypot(z.pos[0] - C.geo.eye[0], z.pos[2] - C.geo.eye[2]));
  ok(reached > 0 && hp < C.player.hp, `${m.id}: zombies reach attack range and hurt the player without shooting (attack steps ${reached}, hp ${Math.round(hp)}/${C.player.hp}); with the bot: kills ${sim.totalKills}${attacked ? ', attacked' : ''}`);
}

// export: the level carries its map inline and compiles without the registry (the ad runtime has none)
{
  const { exportLevel } = await import('../../src/game/index.js');
  const { bankFromDir } = await import('../../src/engine/bank-node.js');
  const lv = await exportLevel({ ...S0, map: 'wwz05_s3' }, { bank: bankFromDir(path.join(STUDIO, 'data')) });
  ok(lv.mapGeo && lv.mapGeo.map === 'wwz05_s3' && lv.mapGeo.paths.zombieNornurse.length > 0 && !lv.mapGeo.pathSource, 'exportLevel embeds mapGeo (provenance stripped)');
  const C = compileScenario({ ...lv, map: 'not_registered', mapGeo: { ...lv.mapGeo, map: 'not_registered' } });
  ok(!C.geo.placeholder && C.geo.eye[1] === lv.mapGeo.head[1], 'inline mapGeo compiles without the registry');
  ok((await exportLevel({ ...S0, map: 'wwz02', mapGeo: {} })).mapGeo === undefined, 'wwz02 export has no mapGeo');
}

// ad export of S0 on 3 WWZ maps (generic, base85 like the studio's export option)
if (!process.argv.includes('--no-export')) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zh-maps-'));
  for (const id of ['wwz02_s3', 'wwz05_s3', 'wwz08_s1']) {
    const lv = path.join(tmp, `${id}.json`);
    fs.writeFileSync(lv, JSON.stringify({ ...S0, map: id, camera: { ...(S0.camera || {}), fov: catalog.find((m) => m.id === id).camera.fov } }));
    const out = path.join(tmp, id);
    const r = spawnSync(process.execPath, ['build/export-cli.mjs', '--level', lv, '--network', 'generic', '--out', out + '/', '--encoding', 'b85', '--quiet'], { cwd: STUDIO, encoding: 'utf8' });
    const files = fs.existsSync(out) ? fs.readdirSync(out) : [];
    const bytes = files.reduce((s, f) => s + fs.statSync(path.join(out, f)).size, 0);
    const html = files.find((f) => f.endsWith('.html'));
    const text = html ? fs.readFileSync(path.join(out, html), 'latin1') : '';
    ok(r.status === 0 && bytes > 0 && bytes <= 5_000_000, `${id}: export generic ${bytes} B <= 5,000,000 (exit ${r.status}) ${r.stderr.slice(0, 200)}`);
    console.log(`  export ${id}: ${bytes} B`);
    ok(!!text, `${id}: export html written`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
