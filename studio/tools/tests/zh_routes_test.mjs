// Zombie route (waypoint) editing, ADR 0007: layout.routePoints through the Scene seam (move / add / remove a waypoint, reset, duplicate keeps the waypoints),
// an untouched scenario compiles exactly as before, bad data is ignored, the sim walks the edited route.   node tools/tests/zh_routes_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, applyRoutePoints, registerMap, withMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { zhAdapter } from '../../src/game/index.js';
import * as R from '../../src/game/sim/routes.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const S = zhAdapter.scene;
const wps = (lv, type, route) => S.entries(lv).filter((e) => e.kind === 'waypoint' && e.type === type && e.route === route);
const run = (lv, n = 1500) => { const sim = createZhSim(compileScenario(lv), { seed: 3 }); for (let i = 0; i < n && !sim.done; i++) sim.step(STEP); return sim; };

const base = J('data/levels/2.json');
const paths = compileScenario(base).geo.paths;
ok(applyRoutePoints(paths, base.layout) === paths, 'no routePoints: paths returned untouched');
ok(applyRoutePoints(paths, { routePoints: {} }) === paths, 'empty routePoints: paths returned untouched');
ok(run(base).digest() === run(structuredClone(base)).digest(), 'untouched scenario: deterministic digest');

const spawn = S.entries(base).find((e) => e.kind === 'spawn');
const mine = wps(base, spawn.type, spawn.route);
ok(mine.length === compileScenario(base).geo.paths[spawn.type].find((r, i) => (r.src ?? i) === spawn.route).points.length - 1, `entries: one waypoint per point after the spawn point (${mine.length})`);
ok(mine.every((e, i) => e.index === i + 1 && e.count === mine.length), 'waypoint index runs 1..n');

// move
const lv = structuredClone(base), w1 = mine[0];
S.transformEntry(lv, `waypoint:${w1.id}`, { pos: [2.5, 0, 9] });
ok(JSON.stringify(lv.layout.routePoints[`${spawn.type}:${spawn.route}`][0]) === '[2.5,0,9]', 'moving a waypoint writes layout.routePoints "type:src"');
const moved = compileScenario(lv).geo.paths[spawn.type].find((r, i) => (r.src ?? i) === spawn.route);
ok(JSON.stringify(moved.points[1]) === '[2.5,0,9]', 'the compiled route has the moved waypoint');
ok(JSON.stringify(moved.points[0]) === JSON.stringify(spawn.pos), 'the spawn point is untouched');
ok(run(lv).time > 0, 'sim runs with a moved waypoint');

// the zombie really walks through the edited point (and without the edit nobody goes there)
{
  const closest = (lvl, far) => { const sim = createZhSim(compileScenario(lvl), { seed: 3 }); let near = 9e9; for (let i = 0; i < 4000 && !sim.done; i++) { sim.step(STEP); for (const z of sim.snapshot().zombies) near = Math.min(near, Math.hypot(z.pos[0] - far[0], z.pos[2] - far[2])); } return near; };
  const r0 = compileScenario(base).geo.paths[spawn.type].find((r, i) => (r.src ?? i) === spawn.route);
  const far = [r0.points[0][0] + 40, r0.points[0][1], r0.points[0][2]];   // 40 m to the side: no map route goes there
  const t = structuredClone(base); R.setWaypoint(t, spawn.type, spawn.route, 1, far);
  const a = closest(base, far), b = closest(t, far);
  ok(a > 5 && b < 2.5, `a zombie walks through the edited waypoint (closest ${b.toFixed(2)} m; unedited ${a.toFixed(1)} m)`);
}

// add / remove through the seam
const lv2 = structuredClone(base), n0 = wps(lv2, spawn.type, spawn.route).length;
const key = S.duplicate(lv2, `waypoint:${mine[0].id}`);
ok(/^waypoint:\d+$/.test(key || ''), `duplicate on a waypoint adds one after it (${key})`);
ok(wps(lv2, spawn.type, spawn.route).length === n0 + 1, 'one more waypoint');
const inserted = wps(lv2, spawn.type, spawn.route).find((e) => `waypoint:${e.id}` === key);
ok(inserted && inserted.index === 2, 'the new waypoint is number 2 (right after the picked one)');
ok(S.remove(lv2, key) === true && wps(lv2, spawn.type, spawn.route).length === n0, 'remove brings the count back');
// last waypoint is kept
const lv3 = structuredClone(base);
for (let i = 0; i < 6; i++) { const e = wps(lv3, spawn.type, spawn.route)[0]; if (!e || !e.removable) break; S.remove(lv3, `waypoint:${e.id}`); }
ok(wps(lv3, spawn.type, spawn.route).length === R.MIN_WAYPOINTS, 'a route keeps at least one waypoint');
ok(S.remove(lv3, `waypoint:${wps(lv3, spawn.type, spawn.route)[0].id}`) === false, 'removing the last waypoint is refused');
ok(run(lv3).time > 0, 'sim runs with the shortest route');

// reset
ok(R.isEdited(lv3, spawn.type, spawn.route) && R.resetRoute(lv3, spawn.type, spawn.route) === true, 'reset: true');
ok(lv3.layout.routePoints === undefined || !(`${spawn.type}:${spawn.route}` in lv3.layout.routePoints), 'reset drops the override key');
ok(compileScenario(lv3).geo.paths[spawn.type].length === paths[spawn.type].length && JSON.stringify(compileScenario(lv3).geo.paths) === JSON.stringify(paths), 'after the reset the paths equal the map paths');

// duplicate a spawn route whose waypoints were edited: the copy keeps them
const lv4 = structuredClone(base);
R.setWaypoint(lv4, spawn.type, spawn.route, 1, [3, 0, 8]);
const nk = S.duplicate(lv4, `spawn:${spawn.id}`), ne = S.entries(lv4).find((e) => `${e.kind}:${e.id}` === nk);
ok(ne && typeof ne.route === 'string', `duplicate a spawn: new route ${ne && ne.route}`);
ok(JSON.stringify(R.tailOf(lv4, spawn.type, ne.route)[0]) === '[3,0,8]', 'the copy starts with the edited waypoints of its source');

// bad data is ignored
const bad = structuredClone(base); bad.layout = { routePoints: { [`${spawn.type}:${spawn.route}`]: [[1, 2]], 'nope:9': [[1, 2, 3]] } };
ok(JSON.stringify(compileScenario(bad).geo.paths) === JSON.stringify(paths), 'a bad point / unknown route is ignored');
ok(R.setWaypoint(structuredClone(base), spawn.type, spawn.route, 99, [0, 0, 0]) === false, 'setWaypoint out of range: false');

// The hospital corridor preset keeps its authored entrance after the first edit.
{
  const map = J('data/gameplay/maps/catalog.json').find((entry) => entry.id === 'wwz08_s1');
  registerMap(map.id, J(`data/gameplay/maps/${map.id}.json`));
  const level = withMap(base, map);
  const routePool = compileScenario(level).geo.paths;
  const entries = routePool.zombieNornurse.map((route) => ['zombieNornurse', route]);
  const length = (r) => r.points.slice(1).reduce((sum, b, i) => sum + Math.hypot(...b.map((v, k) => v - r.points[i][k])), 0);
  ok(entries.length > 0 && entries.every(([, route]) => route.preset && length(route) <= 29 && route.points.length <= 5),
    'hospital entrances stay within the approach budget without excessive waypoints');
  const [type, route] = entries.find(([, r]) => r.points.length > 2);
  const edited = route.points[1].map((v, i) => i === 0 ? v + 0.2 : v);
  R.setWaypoint(level, type, route.src, 1, edited);
  const saved = R.routeOf(JSON.parse(JSON.stringify(level)), type, route.src);
  ok(JSON.stringify(saved.points[0]) === JSON.stringify(route.points[0]), 'editing a waypoint preserves the optimized spawn after save');
  ok(R.resetRoute(level, type, route.src) && level.layout.routeStarts === undefined, 'reset clears the saved route start');
}

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
