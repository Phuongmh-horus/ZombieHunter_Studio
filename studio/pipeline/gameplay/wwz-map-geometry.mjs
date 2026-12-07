// WorldWarZ map sections -> data/gameplay/maps/<id>.json (`zh-map-gameplay`, same shape as wwz02.json) + data/gameplay/maps/catalog.json.
// Input: data/unity/scenes/<id>.json written by pipeline/unity/convert-wwz-maps.mjs (MapConfigBehaviour houses, turret camera, colliders).
//   node pipeline/gameplay/wwz-map-geometry.mjs
// Routes: WWZ zombies walk on a NavMesh from a SpawnPoint through one point of each route list to an AttackPoint (BotStats CustomAttributes
// OverrideHouse / OverrideSpawnPoint / OverrideRouteAttackRoute). The sim walks straight lines between points, so each PLA bot type gets one path per
// spawn point of its WWZ house: spawn -> route lists -> attack point, each list point chosen by the same bearing rank as the spawn (left spawn ->
// left destination -> left attack point), which keeps the designer's lanes and avoids lines across the map. See docs/GAMEPLAY.md section 6.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAPS = path.join(STUDIO, 'data/gameplay/maps');
const r4 = (v) => (Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? +v.toFixed(4) : v);

// PLA bot type (sim key) -> WWZ house list + route lists. Source: docs/analysis/data/wwz_gameplay.json zombies[].CustomAttributes
// Each bot type lists WWZ house specs in order of preference; the first one the section has wins, else ZOM (normal zombie route).
const ZOM = { house: 'ZomMapHouse', spawn: 'SpawnPoints(50m)', route: ['BotDestinations', 'AttackPoints'], wwz: 'Normal zombie (StatId 3-5): OverrideHouse ZomMapHouse, OverrideSpawnPoint SpawnPoints(50m)' };
export const HOUSE_OF_BOT = {
  zombieNorsuit: [ZOM],
  zombieNornurse: [ZOM],
  zombieNornursemix: [{ house: 'ZomMapHouse', spawn: 'SpawnPoints', route: ['BotDestinations', 'AttackPoints'], wwz: 'Horde (StatId 1-2): ZomMapHouse SpawnPoints, route BotDestinations;AttackPoints' }],
  zombieNorwormanmixClim: [{ house: 'JumpMapHouse', spawn: 'SpawnPoint', route: ['BotDestinationsWalk', 'BotDestinationsEndJump', 'AttackPoints'], wwz: 'Jump from height (StatId 12): OverrideRouteAttackRoute BotDestinationsWalk;BotDestinationsEndJump;AttackPoints' }],
  zombieNorCrawl: [{ house: 'CrawlMapHouse', spawn: 'SpawnPoint', route: ['BotDestinationsCrawl', 'AttackPoints'], wwz: 'Crawl from under cars (StatId 13): BotDestinationsCrawl;AttackPoints' }],
  ZombieSuicide: [{ house: 'DogMapHouse', spawn: 'SpawnPoint', route: ['AttackPoints'], wwz: 'Dog (StatId 16-17) house of the section' }, { ...ZOM, wwz: 'Dog suicide (StatId 17): BotStats OverrideHouse ZomMapHouse, SpawnPoints(50m)' }],
  BossChainsaw: [{ house: 'BigHandHouse', spawn: 'SpawnPoint', route: ['BotDestination', 'AttackPoints'], chain: 'BotDestination', wwz: 'BigHand (StatId 21): OverrideHouse BigHandHouse; BotDestination holds 3-point chains walked in order (no chainsaw boss in WWZ data)' }],
  BossOgre: [{ house: 'NormalOgreHouse', spawn: 'SpawnPoints', route: ['AttackPoints'], wwz: 'Ogre (StatId 22) house of the section' }, { house: 'StingerMapHouse', spawn: 'SpawnPoints', route: ['AttackPoints'], wwz: 'Ogre (StatId 22): BotStats OverrideHouse StingerMapHouse' }],
};
const FALLBACK = ZOM;
const TERRAIN_HOUSES = {
  eat: { house: 'ZomMapHouse', spawn: 'SpawnPointsEatCorpse1', route: ['BotDestinations', 'AttackPoints'], exact: true },
  dogJump: { house: 'DogMapHouse', spawn: 'SpawnPoint', route: ['StartJump', 'AttackPoints'], jumpTo: 'AttackPoints', exact: true },
  bomber: { house: 'ZomMapHouse', spawn: 'SpawnPointsBomber', route: ['BotDestinations', 'AttackPoints'], exact: true },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** rotate v by the inverse of unit quaternion q = [x, y, z, w] */
export const rotInv = (q, v) => { const u = [-q[0], -q[1], -q[2]], t = cross(u, v).map((c) => 2 * c), s = cross(u, t); return [v[0] + q[3] * t[0] + s[0], v[1] + q[3] * t[1] + s[1], v[2] + q[3] * t[2] + s[2]]; };
const near = (a, b) => Math.hypot(...sub(a, b)) < 0.05;

/** Paths for one bot type from every house of its list; null when the house or a list is missing. */
export function housePaths(houses, spec, eye, yawDeg) {
  const list = houses[spec.house];
  if (!list || !list.length) return null;
  const y = (yawDeg * Math.PI) / 180, right = [Math.cos(y), 0, -Math.sin(y)];   // Unity: +x right of a camera looking down +z at yaw 0
  const lateral = (p) => { const d = sub(p, eye); return d[0] * right[0] + d[2] * right[2]; };
  const out = [];
  for (const h of list) {
    const spawn = h.lists[spec.spawn] || !spec.exact && h.lists[Object.keys(h.lists).find((k) => /^SpawnPoint/.test(k))];
    const route = spec.route.map((k) => h.lists[k] || h.lists[Object.keys(h.lists).find((x) => x.startsWith(k))]);
    if (!spawn || !spawn.length || route.some((r) => !r || !r.length)) continue;
    // spec.chain: that list is a run of ordered chains (each point closer to the player than the last); a new chain starts when the distance grows
    const dist = (p) => Math.hypot(p[0] - eye[0], p[2] - eye[2]);
    const chainify = (l) => l.reduce((acc, p, i) => { if (i && dist(p) < dist(l[i - 1])) acc[acc.length - 1].push(p); else acc.push([p]); return acc; }, []);
    const lists = [spawn, ...route].map((l, k) => (k && spec.chain && spec.route[k - 1] === spec.chain ? chainify(l) : l.map((p) => [p])));
    const sorted = lists.map((l) => [...l].sort((a, b) => lateral(a[0]) - lateral(b[0])));
    const n = sorted[0].length;
    for (let i = 0; i < n; i++) {
      const pts = [sorted[0][i][0]];
      const kinds = [];
      for (const [k, l] of sorted.slice(1).entries()) {
        for (const p of l[n > 1 ? Math.round((i * (l.length - 1)) / (n - 1)) : Math.floor(l.length / 2)]) {
          const dy = p[1] - pts.at(-1)[1];
          if (near(p, pts.at(-1))) continue;
          kinds.push(spec.route[k] === (spec.jumpTo || 'BotDestinationsEndJump') ? 'jump' : Math.abs(dy) > 0.3 ? 'ramp' : 'walk');
          pts.push(p);
        }
      }
      if (pts.length >= 2) {
        const spawn = kinds.includes('jump') ? 'roof' : pts[0][1] < eye[1] - 4 && pts.at(-1)[1] - pts[0][1] > 1.5 ? 'pit' : 'ground';
        out.push({ points: r4(pts), attackPoints: [], kinds, spawn, house: `${spec.house}/${h.name}#${h.index}` });
      }
    }
  }
  return out.length ? out : null;
}

/** Bullet-stopping volumes: prop colliders that do not contain the eye or a path point (ground slabs under the routes are dropped). */
function occluders(cols, eye, paths) {
  const pts = [eye, ...Object.values(paths).flatMap((l) => l.flatMap((p) => p.points))];
  const inside = (v, p) => {
    if (v.k === 'sphere') return Math.hypot(...sub(p, v.c)) <= v.r + 0.3;
    const l = rotInv(v.q, sub(p, v.c));   // box local frame; 0.3 m margin, 1 m below to catch feet
    return Math.abs(l[0]) <= v.h[0] + 0.3 && l[1] <= v.h[1] + 0.3 && l[1] >= -v.h[1] - 1 && Math.abs(l[2]) <= v.h[2] + 0.3;
  };
  const metal = /Car|Metal|Sign|Lamp|Traffic|Fence|Bus|Truck|Container|Barrel/i;
  // quaternions from a world matrix with parent shear come out non-unit: normalise them (rotInv / the sim's rayVolume assume unit length)
  cols = cols.map((v) => (v.k === 'box' ? { ...v, q: r4(v.q.map((x) => x / Math.hypot(...v.q))) } : v));
  return cols.filter((v) => !pts.some((p) => inside(v, p))).map(({ node, ...v }) => ({ ...v, kind: metal.test(node) ? 'metal' : 'concrete', node }));
}

// ---------------- routing around the prop colliders
// WWZ walks these legs on a NavMesh (EnemyNavMesh / NavMeshAgent). The scene's NavMesh.asset is a binary Detour build we do not decode; instead each straight
// leg that would cross a prop collider is replaced by an A* path on a 0.25 m grid of the colliders standing in the leg's height band (inflated by the
// zombie radius 0.35 m), then string-pulled to a few corners. shortcut: grid A* stands in for the NavMesh, decode NavMesh.asset if routes must match exactly.
const CELL = 0.25;
function corners(v) {
  if (v.k === 'sphere') return null;
  const [x, y, z, w] = v.q;
  const rot = (p) => { const u = [x, y, z], t = cross(u, p).map((c) => 2 * c), s = cross(u, t); return [p[0] + w * t[0] + s[0], p[1] + w * t[1] + s[1], p[2] + w * t[2] + s[2]]; };
  const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const r = rot([sx * v.h[0], sy * v.h[1], sz * v.h[2]]); out.push([r[0] + v.c[0], r[1] + v.c[1], r[2] + v.c[2]]); }
  return out;
}
const boundsCache = new WeakMap();
function bounds(v) {
  if (!boundsCache.has(v)) {
    const c = v.k === 'sphere' ? [[v.c[0] - v.r, v.c[1] - v.r, v.c[2] - v.r], [v.c[0] + v.r, v.c[1] + v.r, v.c[2] + v.r]] : corners(v);
    const mn = (k) => Math.min(...c.map((p) => p[k])), mx = (k) => Math.max(...c.map((p) => p[k]));
    boundsCache.set(v, { lo: mn(1), hi: mx(1), fx0: mn(0), fx1: mx(0), fz0: mn(2), fz1: mx(2) });
  }
  return boundsCache.get(v);
}
export function routeLeg(a, b, obstacles, margin = 12, RADIUS = 0.35) {
  const y0 = Math.min(a[1], b[1]) + 0.45, y1 = Math.max(a[1], b[1]) + 1.0;   // NavMesh step height ~0.45 m; tested up to 1 m above the street
  const dx = b[0] - a[0], dz = b[2] - a[2], dd = dx * dx + dz * dz || 1;
  const x0 = Math.min(a[0], b[0]) - margin, z0 = Math.min(a[2], b[2]) - margin;
  const W = Math.ceil((Math.abs(a[0] - b[0]) + 2 * margin) / CELL), H = Math.ceil((Math.abs(a[2] - b[2]) + 2 * margin) / CELL);
  if (W * H > 2e6) return { pts: [], ok: false };   // a leg longer than ~350 m: left straight
  const blocked = new Uint8Array(W * H);
  const cx = (i) => x0 + (i + 0.5) * CELL, cz = (j) => z0 + (j + 0.5) * CELL;
  for (const v of obstacles) {
    const { lo, hi, fx0, fx1, fz0, fz1 } = bounds(v);
    if (hi < y0 || lo > y1 || fx1 + RADIUS < x0 || fz1 + RADIUS < z0 || fx0 - RADIUS > x0 + W * CELL || fz0 - RADIUS > z0 + H * CELL) continue;
    const i0 = Math.max(0, Math.floor((fx0 - RADIUS - x0) / CELL)), i1 = Math.min(W - 1, Math.floor((fx1 + RADIUS - x0) / CELL));
    const j0 = Math.max(0, Math.floor((fz0 - RADIUS - z0) / CELL)), j1 = Math.min(H - 1, Math.floor((fz1 + RADIUS - z0) / CELL));
    // inflate only the local axes that lie flat (a slab is walked over, a wall is walked around)
    const inf = v.k === 'box' ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => RADIUS * (1 - Math.abs(rotInv([-v.q[0], -v.q[1], -v.q[2], v.q[3]], e)[1]))) : null;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (blocked[j * W + i]) continue;
      const x = cx(i), z = cz(j);
      // the street height here: the leg's height at the projection of the cell (legs climb stairs / jump off ledges)
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / dd)), yl = a[1] + (b[1] - a[1]) * t;
      if (v.k === 'sphere') { if (v.c[1] + v.r > yl + 0.45 && v.c[1] - v.r < yl + 1.6 && Math.hypot(x - v.c[0], z - v.c[2]) <= v.r + RADIUS) blocked[j * W + i] = 1; continue; }
      for (const hy of [0.45, 0.75, 1.0]) {   // knee to chest: overhead slabs / lintels above ~1 m are walked under (WWZ spawns stand under them)
        const l = rotInv(v.q, [x - v.c[0], yl + hy - v.c[1], z - v.c[2]]);
        if (Math.abs(l[0]) <= v.h[0] + inf[0] && Math.abs(l[1]) <= v.h[1] + inf[1] && Math.abs(l[2]) <= v.h[2] + inf[2]) { blocked[j * W + i] = 1; break; }
      }
    }
  }
  const cell = (p) => [Math.min(W - 1, Math.max(0, Math.floor((p[0] - x0) / CELL))), Math.min(H - 1, Math.max(0, Math.floor((p[2] - z0) / CELL)))];
  const [si, sj] = cell(a), [gi, gj] = cell(b);
  for (const [ci, cj] of [[si, sj], [gi, gj]]) for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < W && j < H) blocked[j * W + i] = 0; }   // spawn / attack points sit next to props
  const free = (x, z) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL); return i >= 0 && j >= 0 && i < W && j < H && !blocked[j * W + i]; };
  const sight = (p, q) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 0.1); for (let k = 0; k <= n; k++) { const t = n ? k / n : 0; if (!free(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t)) return false; } return true; };
  if (sight(a, b)) return { pts: [], ok: true };
  // A* (8-connected) with a binary heap
  const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H), heap = [];
  const hfun = (i, j) => Math.hypot(i - gi, j - gj);
  const push = (n, f) => { heap.push([f, n]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const s = sj * W + si, goal = gj * W + gi;
  g[s] = 0; push(s, hfun(si, sj));
  while (heap.length) {
    const [, n] = pop();
    if (closed[n]) continue;
    closed[n] = 1;
    if (n === goal) break;
    const i = n % W, j = (n - i) / W;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const m = nj * W + ni;
      if (blocked[m] || (di && dj && (blocked[j * W + ni] || blocked[nj * W + i]))) continue;
      const ng = g[n] + (di && dj ? Math.SQRT2 : 1);
      if (ng < g[m]) { g[m] = ng; from[m] = n; push(m, ng + hfun(ni, nj)); }
    }
  }
  if (from[goal] < 0) return { pts: [], ok: false };
  const cellsPath = [];
  for (let n = goal; n >= 0; n = from[n]) cellsPath.push([cx(n % W), cz(Math.floor(n / W))]);
  cellsPath.reverse();
  cellsPath[0] = [a[0], a[2]]; cellsPath[cellsPath.length - 1] = [b[0], b[2]];
  // string pulling: from each corner jump to the farthest cell still in sight
  const out = [];
  let k = 0;
  const P = (c) => [c[0], 0, c[1]];
  while (k < cellsPath.length - 1) {
    let far = k + 1;
    while (far + 1 < cellsPath.length && sight(P(cellsPath[k]), P(cellsPath[far + 1]))) far++;
    if (far < cellsPath.length - 1) out.push(cellsPath[far]);
    k = far;
  }
  const total = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  return { pts: out.map((c) => { const t = Math.min(1, Math.hypot(c[0] - a[0], c[1] - a[2]) / total); return r4([c[0], a[1] + (b[1] - a[1]) * t, c[1]]); }), ok: true };   // height: linear along the leg (flat streets)
}
function routePath(points, obstacles, stats, kinds) {
  const out = [points[0]], legs = [];
  for (let k = 1; k < points.length; k++) {
    const kind = kinds?.[k - 1] || 'walk';
    if (kind === 'jump') {
      out.push(points[k]); legs.push(kind);
      continue;
    }
    // wider search area, then a thinner zombie (gaps in barrier rows the NavMesh lets through)
    let r = routeLeg(points[k - 1], points[k], obstacles);
    if (!r.ok) r = routeLeg(points[k - 1], points[k], obstacles, 30);
    if (!r.ok) r = routeLeg(points[k - 1], points[k], obstacles, 30, 0.12);
    if (!r.ok) stats.unroutable++; else if (r.pts.length) stats.rerouted++;
    out.push(...r.pts, points[k]);
    legs.push(...Array(r.pts.length + 1).fill(kind));
  }
  return { points: out, kinds: legs };
}

/** Reward points: WWZ drops boosters at turret.RandomPointForBooster / MapHouseConfig.DropPositions (runtime, not in the scene); studio derives them. */
function rewardPoints(paths, eye, yawDeg) {
  const dests = (paths.zombieNornurse || Object.values(paths)[0]).map((p) => p.points[Math.min(1, p.points.length - 1)]);
  const y = (yawDeg * Math.PI) / 180, fwd = [Math.sin(y), 0, Math.cos(y)], right = [Math.cos(y), 0, -Math.sin(y)];
  const lat = (p) => sub(p, eye)[0] * right[0] + sub(p, eye)[2] * right[2];
  const sorted = [...dests].sort((a, b) => lat(a) - lat(b));
  const at = (p, f) => { const d = sub(p, eye); const flat = Math.hypot(d[0], d[2]) || 1; const t = Math.min(f, 14 / flat); return r4([eye[0] + d[0] * t, p[1] + 1.2, eye[2] + d[2] * t]); };
  const mid = sorted[Math.floor(sorted.length / 2)] || [eye[0] + fwd[0] * 14, eye[1] - 1, eye[2] + fwd[2] * 14];
  return { RapidFire: [[at(sorted[Math.floor(sorted.length * 0.3)] || mid, 0.55)]], ChangeMachineGun: [[at(sorted[Math.floor(sorted.length * 0.7)] || mid, 0.45)]], ChangeRocket: [[at(mid, 0.5)]] };
}

export function buildMap(scene) {
  const g = scene.gameplay, cam = g.playerCamera;
  const eye = cam.pos;
  const yaw0 = cam.euler[1] > 180 ? cam.euler[1] - 360 : cam.euler[1];
  const pitch0 = -(cam.euler[0] > 180 ? cam.euler[0] - 360 : cam.euler[0]);
  const houses = (g.mapConfig && g.mapConfig.houses) || {};
  const paths = {}, pathSource = {};
  for (const [bot, specs] of Object.entries(HOUSE_OF_BOT)) {
    let list = null, used = null;
    for (const s of [...specs, FALLBACK]) { list = housePaths(houses, s, eye, yaw0); used = s; if (list) break; }
    const spec = specs[0];
    if (!list) throw new Error(`${scene.id}: no house for ${bot}`);
    paths[bot] = list.map(({ house, ...p }) => p);
    pathSource[bot] = { house: used.house, spawn: used.spawn, route: used.route, fallback: used !== spec ? `${spec.house} missing -> ${used.house}` : null, houses: [...new Set(list.map((p) => p.house))], paths: list.length, wwz: used.wwz };
  }
  const all = occluders((g.colliders && g.colliders.list) || [], eye, paths);
  const rp = rewardPoints(paths, eye, yaw0);   // from the WWZ destinations, before routing adds corners
  const routing = { legs: 0, rerouted: 0, unroutable: 0 };
  for (const list of Object.values(paths)) for (const p of list) {
    routing.legs += p.points.length - 1;
    const legacy = routePath(p.points, all, routing);
    if (p.kinds.some((k) => k !== 'walk')) {
      p.terrain = routePath(p.points, all, { rerouted: 0, unroutable: 0 }, p.kinds);
    }
    p.points = legacy.points;
    delete p.kinds;
  }
  for (const [key, spec] of Object.entries(TERRAIN_HOUSES)) {
    const list = housePaths(houses, spec, eye, yaw0);
    if (list) paths[key] = list.map(({ house, ...p }) => ({ ...p, ...routePath(p.points, all, { rerouted: 0, unroutable: 0 }, p.kinds) }));
  }
  const jump = ![3, 4].includes(scene.mapNo) && paths.zombieNorwormanmixClim.some((p) => p.terrain?.kinds.includes('jump'));
  const flow = {
    opening: paths.eat && ![2, 6, 7, 8].includes(scene.mapNo) ? { botType: 'eat', zombie: 'bot_zombie_nor_nurse_eat' } : { startFrac: scene.mapNo === 6 ? 0.5 : 0.3, lane: 'center' },
    feature: jump ? { botType: 'zombieNorwormanmixClim' } : { lane: 'left', startFrac: 0.3 },
    pressure: paths.bomber && [3, 8].includes(scene.mapNo) ? { botType: 'bomber', zombie: 'bot_zom_bomber' }
      : paths.dogJump ? { botType: 'dogJump', zombie: 'bot_zom_dog_suicide' } : houses.DogMapHouse?.length ? { botType: 'ZombieSuicide', zombie: 'bot_zom_dog_suicide', lane: scene.mapNo === 2 ? 'left' : undefined } : { lane: 'right' },
    ogre: houses.NormalOgreHouse?.length ? 'BossOgre' : null,
    bossStartFrac: scene.mapNo === 6 ? 0.6 : 0.45,
    lightmap: scene.mapNo === 8 ? 2 : 1.5,
    viewYaw: scene.mapNo === 8 && scene.section === 3 ? [-46, 46] : undefined,
    jump: { freeFallAbove: scene.mapNo === 7 ? 8 : 0 },
  };
  // the sim casts every bullet against the occluders: keep the ones that can stand between the eye and a zombie (in front, within 80 m, above the street)
  const yr = (yaw0 * Math.PI) / 180, fwd = [Math.sin(yr), Math.cos(yr)];
  const occ = all.filter((v) => {
    const d = [v.c[0] - eye[0], v.c[2] - eye[2]], l = Math.hypot(...d), ext = v.k === 'sphere' ? v.r : Math.hypot(...v.h);
    if (l - ext > 80) return false;
    if (l > ext && (d[0] * fwd[0] + d[1] * fwd[1]) / l < Math.cos((80 * Math.PI) / 180)) return false;
    const top = v.k === 'sphere' ? v.c[1] + v.r : Math.max(...corners(v).map((p) => p[1]));
    return top > eye[1] - 2.184 + 0.25;   // turret base level + 25 cm: road slabs and kerbs never hide a zombie
  });
  flow.closing = flow.feature;
  return {
    format: 'zh-map-gameplay', version: 1, map: scene.id, source: scene.source,
    head: r4(eye), camOffset: [0, 0, 0], camPitch0: r4(pitch0), camYaw0: r4(yaw0), fov: cam.fov,
    paths, pathSource, flow,
    rewardPoints: rp, rewardPointsSource: { derived: true, rule: 'WWZ drops boosters at runtime points (turret.RandomPointForBooster / MapHouseConfig.DropPositions), none stored in the scene: studio points 45-55 % of the way to the walker destinations (max 14 m), 1.2 m above the route' },
    spawnCount: Object.fromEntries(Object.entries(paths).map(([k, v]) => [k, 1])),
    gasTanks: [],
    occluders: occ,
    occluderSource: { from: 'active non-trigger Box/Sphere colliders on layer Default of the map props (mesh colliders not used), in front of the turret within 80 m and taller than the street', count: occ.length, routingColliders: all.length, skipped: g.colliders && g.colliders.skipped },
    routing,
    camera: { source: cam.source, turret: g.turret.turretPrefab, turretNode: g.turret.node, near: cam.near, far: cam.far },
  };
}

// ---------------- catalog
const WORLDS = (() => { try { return JSON.parse(fs.readFileSync(path.resolve(STUDIO, '../docs/analysis/data/wwz_gameplay.json'), 'utf8')); } catch { return null; } })();
function worldInfo(sceneFile) {
  if (!WORLDS) return null;
  const name = path.basename(sceneFile, '.unity').toLowerCase();
  const weapons = new Set(), stats = new Set();
  for (const w of WORLDS.worlds) for (const l of w.levels || []) {
    if (String(l.map || '').toLowerCase() !== name) continue;
    for (const id of l.weaponRequires || []) weapons.add(id);
    for (const r of l.rounds || []) for (const s of r.spawns || []) stats.add(s.statId);
  }
  const wn = (id) => (WORLDS.weapons.find((w) => w.id === id) || {}).name || `#${id}`;
  const zn = (id) => (WORLDS.zombies.find((z) => z.Id === id) || {}).BotName || `#${id}`;
  return { weapons: [...weapons].sort((a, b) => a - b).map((id) => ({ id, name: wn(id) })), zombies: [...stats].sort((a, b) => a - b).map((id) => ({ statId: id, name: zn(id) })), source: 'docs/analysis/data/wwz_gameplay.json (FightLevel.WeaponRequires, FightRounds[].BotStatConfig)' };
}

function lighting(scene) {
  const r = scene.render;
  return {
    fog: r.fog && r.fog.enabled ? { mode: r.fog.modeName, color: r.fog.color, start: r.fog.start, end: r.fog.end, density: r.fog.density } : null,
    ambient: r.ambient ? `${r.ambient.modeName} x${r.ambient.intensity}` : null,
    lightmaps: (r.lightmaps || []).length, skybox: r.skyboxMaterial || null,
  };
}

async function sceneBytes(id) {
  const { unityFilesFor } = await import('../../src/game/engine/provider.js');
  const root = path.join(STUDIO, 'data');
  const bank = { has: (p) => fs.existsSync(path.join(root, p)), json: async (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) };
  const out = {};
  for (const tier of ['ad', 'lite']) out[tier] = (await unityFilesFor(bank, id, tier, [], [])).reduce((s, p) => s + fs.statSync(path.join(root, p)).size, 0);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const scenes = fs.readdirSync(path.join(STUDIO, 'data/unity/scenes')).filter((f) => /^wwz0\d_s\d\.json$/.test(f)).sort();
  const wwz02 = JSON.parse(fs.readFileSync(path.join(MAPS, 'wwz02.json'), 'utf8'));
  const w02scene = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/unity/scenes/wwz02_section1.json'), 'utf8'));
  const mainCam = w02scene.render.cameras.find((c) => /MainCamera/.test(c.node));
  const catalog = [{
    id: 'wwz02', mapNo: 2, section: 1, name: 'PLA · Ga ngầm (wwz02)', nameEn: 'PLA · Subway (wwz02)', scene: 'wwz02_section1', thumb: 'gameplay/maps/thumbs/wwz02.webp',
    source: { project: 'PLA', path: wwz02.source.path }, camera: { fov: mainCam.fov, pitch0: wwz02.camPitch0, yaw0: wwz02.camYaw0 },
    lighting: lighting(w02scene), world: { weapons: [{ id: 50, name: 'Usurper' }], zombies: [], source: 'PLA_ZombieHunter playable (BotConfigGameZombie 1)' }, bytes: await sceneBytes('wwz02'),
  }];
  for (const f of scenes) {
    const scene = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/unity/scenes', f), 'utf8'));
    const map = buildMap(scene);
    fs.writeFileSync(path.join(MAPS, `${scene.id}.json`), JSON.stringify(map) + '\n');
    catalog.push({
      id: scene.id, mapNo: scene.mapNo, section: scene.section, name: `Map ${scene.mapNo} · Khu ${scene.section}`, nameEn: `Map ${scene.mapNo} · Section ${scene.section}`,
      scene: scene.id, thumb: `gameplay/maps/thumbs/${scene.id}.webp`, source: { project: 'WWZ', path: scene.source.path },
      camera: { fov: map.fov, pitch0: map.camPitch0, yaw0: map.camYaw0 }, lighting: lighting(scene), world: worldInfo(scene.source.path), bytes: await sceneBytes(scene.id),
    });
    const pc = Object.fromEntries(Object.entries(map.pathSource).map(([k, v]) => [k, `${v.paths}${v.fallback ? '*' : ''}`]));
    console.log(`${scene.id}: eye ${map.head} yaw ${map.camYaw0} fov ${map.fov}; paths ${JSON.stringify(pc)}; occluders ${map.occluders.length}/${map.occluderSource.routingColliders}; routing ${JSON.stringify(map.routing)}`);
  }
  fs.writeFileSync(path.join(MAPS, 'catalog.json'), JSON.stringify(catalog, null, 1) + '\n');
  console.log(`catalog: ${catalog.length} maps`);
}
