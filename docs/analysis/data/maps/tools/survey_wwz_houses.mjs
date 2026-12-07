// Survey of every WorldWarZ map scene (Map WWZombie1..8, sections 1..3): zombie houses, point lists (world coordinates), terrain metrics.
//   node docs/analysis/data/maps/tools/survey_wwz_houses.mjs [--force] [--only wwz01_s1,wwz02_s2] [--md]
// Output: docs/analysis/data/maps/wwz_houses_survey.json (rewritten after every scene; finished scenes are skipped unless --force)
//         docs/analysis/data/maps/wwz_houses_survey.md (tables written by --md from the JSON; the prose around them is edited by hand)
// Reuses the Studio readers (read-only on the Unity project): studio/pipeline/unity/lib/{context,xform}.mjs (YAML + prefab flattening, world transforms)
// and housePaths() of studio/pipeline/gameplay/wwz-map-geometry.mjs (same left-to-right pairing of spawn -> route -> attack points as the Studio uses).
// The Unity project is never written (ZH_WWZ_ROOT may override the default root).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAPS = path.resolve(HERE, '..');
const STUDIO = path.resolve(HERE, '../../../../../studio');
const OUT_JSON = path.join(MAPS, 'wwz_houses_survey.json');
const OUT_MD = path.join(MAPS, 'wwz_houses_survey.md');

const imp = (rel) => import(pathToFileURL(path.join(STUDIO, rel)).href);
const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;

// ---------------------------------------------------------------- numeric helpers
const r2 = (v) => +(+v).toFixed(2);
const P = (p) => p.map(r2);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);       // horizontal distance
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const mm = (a) => (a.length ? { min: r2(Math.min(...a)), mean: r2(mean(a)), max: r2(Math.max(...a)) } : null);

// ---------------------------------------------------------------- thresholds (task definition)
const FALL_M = 3;       // spawn (or a leg start) at least this much higher than its target: falls from a roof
const CLIMB_M = 1.5;    // target at least this much higher than the start: climbs up
const STAIR_M = 1;      // run of >= 3 consecutive points with gradually changing y, total >= 1 m
const STAIR_STEP = 1.2; // a single step bigger than this is a jump, not a stair
const SEWER_BELOW_TURRET = 1.5;   // sewer / pit-like (a guess, no marker in the scene): climbs >= CLIMB_M from a spawn at least this far below the turret floor

// ---------------------------------------------------------------- house kinds
const KIND = {
  ZomMapHouse: 'Zom', ZomMapHouseTut: 'ZomTut', JumpMapHouse: 'Jump', CrawlMapHouse: 'Crawl', DogMapHouse: 'Dog', NormalOgreHouse: 'Ogre',
  StingerMapHouse: 'Stinger', BigHandHouse: 'BigHand', LickerHouse: 'Licker', FloaterMapHouse: 'Floater', KillMeHouse: 'KillMe', HulkHouse: 'Hulk',
  RevenantMapHouse: 'Revenant', ThrowerMapHouse: 'Thrower', ThrowerHouse: 'Thrower', FencesHouse: 'Fences', BarrelStaticHouse: 'BarrelStatic',
};
const kindOf = (name) => KIND[name] || (/^PVEMapHouses/.test(name) ? 'PVE' : 'Other');
const KEYWORDS = /Climb|Fall|Jump|Crawl|Eat|Idle|Ambush|Crash|Jumper|Suicid|Stinger|Static|Ogre|BigHand|Dog|Hide|Fence|Licker|Thrower|Bomb|Floater|KillMe|Hulk|Revenant/i;
const TERRAIN_NODE = /sewer|manhole|ladder|stair|climb|ramp|drain|tunnel|pit\b/i;

const SPAWN_RX = /^SpawnPoint/;
const ATTACK_RX = /^(Attack|FireAttack|SmashAttack|PokeAttack)/;
const SHOW_RX = /show\s*case/i;

// Known zombie routes (WWZ BotStats CustomAttributes OverrideRouteAttackRoute, docs/GAMEPLAY.md section 6). Spawn list -> route lists, in order.
// behaviours: label of the in-game behaviour (BotStats Behaviour / name of the spawn list).
function routesFor(kindList, lists) {
  const has = (k) => lists[k] && lists[k].length;
  const out = [];
  const add = (spawn, route, behaviour, chain) => { if (has(spawn) && route.every(has)) out.push({ id: `${spawn}>${route.join('>')}`, spawn, route, behaviour, chain }); };
  switch (KIND[kindList]) {
    case 'Zom': case 'ZomTut':
      add('SpawnPoints', ['BotDestinations', 'AttackPoints'], 'Walk (horde / normal)');
      add('SpawnPoints(50m)', ['BotDestinations', 'AttackPoints'], 'Walk (normal, 50 m ring)');
      add('SpawnPointsIdle', ['BotDestinations', 'AttackPoints'], 'Idle / IdleWalk / DiLungThung');
      add('SpawnPointsEatCorpse1', ['BotDestinations', 'AttackPoints'], 'Eater (AnXac / XacChet)');
      add('SpawnPointsEatCorpse2', ['BotDestinations', 'AttackPoints'], 'Eater (AnXac / XacChet)');
      add('SpawnPointsBomber', ['BotDestinations', 'AttackPoints'], 'Bomber');
      break;
    case 'Jump':
      add('SpawnPoint', ['BotDestinationsWalk', 'BotDestinationsEndJump', 'AttackPoints'], 'Jump from height (Walk > EndJump > Attack)');
      add('SpawnPointJump', ['BotDestinationsWalk', 'BotDestinationsEndJump', 'AttackPoints'], 'Jump from height (Walk > EndJump > Attack)');
      add('SpawnPointJump', ['BotDestinationsRun', 'BotDestinationsJump', 'AttackPoints'], 'Jump (Run > Jump, assumed order)');
      add('SpawnPointCrawl', ['BotDestinationsCrawl', 'AttackPoints'], 'Crawl (SpawnPointCrawl in a Jump house)');
      break;
    case 'Crawl':
      add('SpawnPoint', ['BotDestinationsCrawl', 'AttackPoints'], 'Crawl from under cars');
      break;
    case 'BigHand':
      add('SpawnPoint', ['BotDestination', 'AttackPoints'], 'BigHand (chains of BotDestination)', 'BotDestination');
      break;
    case 'Dog':
      add('SpawnPoint', ['AttackPoints'], 'Dog (rush)');
      add('SpawnPoint', ['StartJump', 'AttackPoints'], 'Dog with StartJump (assumed order)');
      break;
    case 'Ogre': add('SpawnPoints', ['AttackPoints'], 'Ogre'); break;
    case 'Stinger':
      add('SpawnPoints', ['AttackPoints'], 'Stinger (ranged, MoveType 2)');
      add('SpawnPoints', ['HidePoints', 'JumpKingPoints'], 'Stinger Ambush > JumpKing (assumed order)');
      break;
    case 'Revenant':
      add('SpawnPoints', ['AttackPoints'], 'Revenant');
      add('SpawnPoints', ['HidePoints', 'JumpKingPoints'], 'Revenant Ambush > JumpKing (assumed order)');
      for (const a of ['FireAttackPoints', 'SmashAttackPoints', 'PokeAttackPoints']) add('SpawnPoints', [a], `Revenant special attack ${a}`);
      break;
    case 'Licker':
      add('SpawnPoint', ['BotDestination1', 'BotDestination2', 'AttackPointLick'], 'Licker (BotDestination1 > 2 > AttackPointLick, assumed order)');
      add('SpawnPoint', ['BotDestination1', 'AttackPointJumpClaw', 'AttackJumpPoint'], 'Jumper (jump claw to the turret, assumed order)');
      break;
    case 'Floater':
      add('SpawnPoint', ['BotDestination', 'AttackPoints'], 'Floater / Bomber');
      for (const e of ['EntryRoute_1', 'EntryRoute_2', 'EntryRoute_3']) add(e, ['AttackPoints'], 'Floater EntryRoute (flies in)');
      break;
    case 'Hulk': add('SpawnPoint', ['BotDestinations', 'AttackPoints'], 'Hulk'); break;
    case 'Thrower':
      add('SpawnPoints', ['PunchPoints'], 'Thrower (punch)'); add('SpawnPoints', ['ThrowPoints'], 'Thrower (throw)'); break;
    case 'Fences':
      add('SpawnPoint', ['FenceEnterRun', 'FenceTopClimb', 'FenceExitJump', 'AttackPoints'], 'Fence climb (EnterRun > TopClimb > ExitJump, assumed order)');
      break;
    default: break;
  }
  return out;
}

// ---------------------------------------------------------------- geometry of one list / one path
/** consecutive-point runs (>= 3 points) with a gradually changing y: stairs / slope */
function stairRuns(pts) {
  const runs = [];
  let i = 0;
  while (i < pts.length - 2) {
    const s0 = pts[i + 1][1] - pts[i][1];
    if (Math.abs(s0) < 0.05 || Math.abs(s0) > STAIR_STEP) { i++; continue; }
    const dir = Math.sign(s0);
    let j = i + 1;
    while (j + 1 < pts.length) {
      const s = pts[j + 1][1] - pts[j][1];
      if (Math.sign(s) === dir && Math.abs(s) >= 0.05 && Math.abs(s) <= STAIR_STEP) j++; else break;
    }
    const total = pts[j][1] - pts[i][1];
    if (j - i + 1 >= 3 && Math.abs(total) >= STAIR_M) runs.push({ from: i, to: j, dy: r2(total), a: P(pts[i]), b: P(pts[j]) });
    i = j;
  }
  return runs;
}

function listStats(pts, eye) {
  if (!pts.length) return { n: 0 };
  const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
  const w = Math.max(...xs) - Math.min(...xs), dd = Math.max(...zs) - Math.min(...zs);
  let diag = 0;
  for (const a of pts) for (const b of pts) diag = Math.max(diag, hd(a, b));
  return {
    n: pts.length, y: mm(ys), ySpread: r2(Math.max(...ys) - Math.min(...ys)),
    bboxXZ: { w: r2(w), d: r2(dd), diag: r2(diag) }, centroid: P([mean(xs), mean(ys), mean(zs)]),
    eyeDistH: eye ? mm(pts.map((p) => hd(p, eye))) : null, eyeDist3: eye ? mm(pts.map((p) => d3(p, eye))) : null,
    stairRunsInListOrder: stairRuns(pts),
  };
}

function analysePath(points, eye, ground) {
  const legs = [];
  for (let i = 1; i < points.length; i++) legs.push({ dy: r2(points[i][1] - points[i - 1][1]), dh: r2(hd(points[i], points[i - 1])) });
  const first = points[0], last = points[points.length - 1];
  const drops = legs.filter((l) => l.dy <= -FALL_M).map((l) => l.dy), rises = legs.filter((l) => l.dy >= CLIMB_M).map((l) => l.dy);
  const netDy = last[1] - first[1];
  return {
    points: points.map(P), spawn: P(first), stop: P(last), netDy: r2(netDy), legs,
    spawnToStopH: r2(hd(first, last)), spawnToEyeH: eye ? r2(hd(first, eye)) : null,
    stopToEyeH: eye ? r2(hd(last, eye)) : null, stopToEye3: eye ? r2(d3(last, eye)) : null,
    stopToEyeDy: eye ? r2(last[1] - eye[1]) : null,
    fall: drops.length > 0, maxDrop: drops.length ? Math.min(...drops) : 0, spawnAboveStop: netDy <= -FALL_M,
    // climb = the stop is >= CLIMB_M higher than the spawn (task definition); climbLeg = some leg rises >= CLIMB_M (also after a fall into a pit)
    climb: netDy >= CLIMB_M, climbLeg: rises.length > 0, maxRise: rises.length ? Math.max(...rises) : r2(Math.max(0, netDy)),
    // sewer / pit-like: a rising leg that starts at least SEWER_BELOW_TURRET below the turret floor (guess from heights; the scene has no sewer marker)
    pit: ground != null && legs.some((l, i) => l.dy >= CLIMB_M && points[i][1] <= ground - SEWER_BELOW_TURRET),
    stairs: stairRuns(points),
  };
}

// ---------------------------------------------------------------- Unity side
const yawOf = (e) => (e[1] > 180 ? e[1] - 360 : e[1]);

async function main() {
  const { ctx } = await imp('pipeline/unity/lib/context.mjs');
  const { computeWorld, allNodes, worldPos, decompose } = await imp('pipeline/unity/lib/xform.mjs');
  const { housePaths } = await imp('pipeline/gameplay/wwz-map-geometry.mjs');
  const { MAP_TURRET } = await imp('pipeline/unity/convert-wwz-maps.mjs');
  const c = ctx('WWZ');

  const prefabCache = new Map();
  const loadPrefab = (rel) => { if (!prefabCache.has(rel)) { const t = c.loader.load(path.join(c.root, rel)); computeWorld(t.root); prefabCache.set(rel, t); } return prefabCache.get(rel); };
  const gunSpawn = (id) => { const n = allNodes(loadPrefab(`Assets/_Game/Resources/Turrets/FP/Turret${id}.prefab`).root).find((x) => x.name === 'GunSpawnPoint'); return n ? n.world.clone() : null; };
  const playerCam = () => { for (const n of allNodes(loadPrefab('Assets/_Game/Resources/Player/LocalPlayer.prefab').root)) { const cam = n.comps.find((x) => x.classId === 20); if (cam && /FPCamera\/Anim$/.test(n.path)) return { local: n.world.clone(), fov: +cam.body['field of view'] }; } return null; };

  let doc = { format: 'wwz-houses-survey', version: 1, generated: null, source: c.root, thresholds: { FALL_M, CLIMB_M, STAIR_M, STAIR_STEP, SEWER_BELOW_TURRET }, scenes: {} };
  if (fs.existsSync(OUT_JSON)) { try { doc = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')); } catch { /* start over */ } }
  doc.thresholds = { FALL_M, CLIMB_M, STAIR_M, STAIR_STEP, SEWER_BELOW_TURRET };
  const save = () => { doc.generated = new Date().toISOString(); fs.writeFileSync(OUT_JSON + '.tmp', JSON.stringify(doc)); fs.renameSync(OUT_JSON + '.tmp', OUT_JSON); };

  // all scenes
  const defs = [];
  for (let m = 1; m <= 8; m++) {
    const dir = path.join(c.root, `Assets/Map/Map WWZombie${m}/Scene`);
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.unity')).sort()) {
      const mt = /WWZ0?(\d)-section(\d)/i.exec(f);
      if (mt) defs.push({ id: `wwz0${mt[1]}_s${mt[2]}`, mapNo: +mt[1], section: +mt[2], file: path.join(dir, f), rel: path.relative(c.root, path.join(dir, f)) });
    }
  }

  for (const def of defs) {
    if (ONLY && !ONLY.includes(def.id)) continue;
    if (doc.scenes[def.id] && !FORCE) { console.log(`${def.id}: done earlier, skipped`); continue; }
    const t0 = Date.now();
    const scene = c.loader.load(def.file);
    computeWorld(scene.root);
    const nodes = allNodes(scene.root);
    const mc = nodes.find((n) => n.comps.some((x) => x.script === 'MapConfigBehaviour'));
    const rec = { id: def.id, mapNo: def.mapNo, section: def.section, file: def.rel.split(path.sep).join('/'), nodes: nodes.length };
    if (!mc) { rec.error = 'no MapConfigBehaviour'; doc.scenes[def.id] = rec; save(); continue; }

    // ---- turret / player (TurretIndex 0 = first TurretSpawnPointObject by sibling index, as ModeBeachHeadManager)
    const sib = (n) => (n.parentRef ? n.parentRef.children.indexOf(n) : 0);
    const tps = nodes.filter((n) => n.comps.some((x) => x.script === 'TurretSpawnPointObject')).sort((a, b) => sib(a) - sib(b));
    let eye = null, yaw = 0;
    rec.turrets = tps.map((n, i) => ({ index: i, path: n.path, active: n.activeInHierarchy, pos: P(worldPos(n)), yawDeg: r2(yawOf(decompose(n.world).euler)) }));
    if (tps.length) {
      const g = gunSpawn(MAP_TURRET[def.mapNo]), pc = playerCam();
      const cw = g && pc ? decompose(tps[0].world.clone().multiply(g).multiply(pc.local)) : null;
      if (cw) { eye = cw.pos; yaw = yawOf(cw.euler); rec.player = { source: `TurretSpawnPointObject[0] x Turret${MAP_TURRET[def.mapNo]}.GunSpawnPoint x LocalPlayer FPCamera/Anim`, eye: eye.map((v) => +v.toFixed(3)), yawDeg: r2(yaw), pitchDeg: r2(-(cw.euler[0] > 180 ? cw.euler[0] - 360 : cw.euler[0])), fov: pc.fov, turretBaseY: r2(tps[0].world.elements[13]) }; }
    }

    // ---- MapConfigBehaviour extra config
    const mcBody = mc.comps.find((x) => x.script === 'MapConfigBehaviour').body;
    const kid = (n, name) => n && n.children.find((k) => k.name === name);
    const pointOf = (n) => ({ name: n.name, active: n.activeInHierarchy, pos: P(worldPos(n)) });
    rec.mapConfig = {
      node: mc.path,
      serializedFields: Object.keys(mcBody).filter((k) => !/^m_/.test(k)),
      gizmoFlags: Object.fromEntries(Object.entries(mcBody).filter(([k]) => /^(Draw|Show|PointsA|PointsS)/.test(k))),
      note: 'Scene holds only AllPoints / AllPointLists / AllHouses (+ editor gizmo flags). No minimum point counts, no DropPositions; ValidateAllHouses (Awake) re-reads the hierarchy: house lists with activeSelf=false are dropped, houses / points are taken whatever their own active flag.',
      allPoints: (kid(mc, 'AllPoints')?.children || []).map(pointOf),
      allPointLists: (kid(mc, 'AllPointLists')?.children || []).map((l) => ({ name: l.name, active: l.activeInHierarchy, pts: l.children.map((p) => P(worldPos(p))) })),
    };
    const scripts = {};
    for (const n of nodes) for (const x of n.comps) if (x.script && /Map|House|Point|Zom|Bot|Spawn|Turret|Drop|Wave|Ladder|Climb|Jump/i.test(x.script)) scripts[x.script] = (scripts[x.script] || 0) + 1;
    rec.gameplayScriptsInScene = scripts;

    // scene nodes whose names hint at terrain features (sewer / manhole / ladder / stair / ramp ...)
    const hints = nodes.filter((n) => n.activeInHierarchy && TERRAIN_NODE.test(n.name) && !/Pillar/.test(n.name) && !(n.path || '').startsWith(mc.path)).map((n) => ({ name: n.name, path: n.path, pos: P(worldPos(n)) }));
    rec.terrainNodeHints = { count: hints.length, list: hints.slice(0, 60).map((h) => ({ name: h.name, pos: h.pos, distH: eye ? r2(hd(h.pos, eye)) : null })), byName: Object.entries(hints.reduce((m, h) => { const k = h.name.replace(/[\s_]*\(?\d+\)?$/g, ''); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 15) };

    // ---- houses
    const houses = [];
    const keywordHits = [];
    for (const list of kid(mc, 'AllHouses')?.children || []) {
      const kind = kindOf(list.name);
      list.children.forEach((h, index) => {
        const lp = kid(h, 'ListPoints'), pp = kid(h, 'Points');
        const lists = {}, listInfo = {};
        for (const l of lp?.children || []) {
          const key = lists[l.name] ? `${l.name}#dup${index}` : l.name;
          lists[key] = l.children.map((p) => worldPos(p));
          listInfo[key] = { activeSelf: l.go ? +(l.go.m_IsActive ?? 1) === 1 : true, active: l.activeInHierarchy, inactivePoints: l.children.filter((p) => !p.activeInHierarchy).length };
        }
        const rec2 = {
          list: list.name, listActiveSelf: list.go ? +(list.go.m_IsActive ?? 1) === 1 : true, listActive: list.activeInHierarchy, index, name: h.name,
          houseActiveSelf: h.go ? +(h.go.m_IsActive ?? 1) === 1 : true, active: h.activeInHierarchy, kind,
          usedAtRuntime: list.go ? +(list.go.m_IsActive ?? 1) === 1 : true,   // MapConfigBehaviour.ValidateAllHouses keeps lists with activeSelf only
          housePoints: Object.fromEntries((pp?.children || []).map((p) => [p.name, P(worldPos(p))])),
          lists: {},
        };
        for (const [k, pts] of Object.entries(lists)) {
          rec2.lists[k] = { ...listInfo[k], role: SPAWN_RX.test(k) ? 'spawn' : ATTACK_RX.test(k) ? 'attack' : SHOW_RX.test(k) ? 'showcase' : 'route', ...listStats(pts, eye), pts: pts.map(P) };
        }
        for (const nm of [list.name, h.name, ...Object.keys(lists)]) if (KEYWORDS.test(nm)) keywordHits.push(`${list.name}/${h.name}/${nm}`);

        // routes: each spawn point gets one path (left spawn -> left destination -> left attack point)
        rec2.routes = [];
        const spawnList = Object.keys(lists).filter((k) => SPAWN_RX.test(k));
        const specs = eye ? routesFor(list.name, lists) : [];
        for (const sp of specs) {
          const spec = { house: list.name, spawn: sp.spawn, route: sp.route, chain: sp.chain };
          const paths = housePaths({ [list.name]: [{ name: h.name, index, lists }] }, spec, eye, yaw) || [];
          rec2.routes.push({ id: sp.id, behaviour: sp.behaviour, spawnList: sp.spawn, lists: sp.route, paths: paths.map((p) => analysePath(p.points, eye, rec.player?.turretBaseY)) });
        }
        // pairwise view for every house (also kinds without a known route): first spawn-like list -> each other list, by list centroids / means
        if (spawnList.length && eye) {
          const s0 = rec2.lists[spawnList[0]];
          rec2.pairs = Object.entries(rec2.lists).filter(([k, v]) => !SPAWN_RX.test(k) && v.n).map(([k, v]) => ({
            from: spawnList[0], to: k, dyMean: r2(v.y.mean - s0.y.mean), dyMinMax: [r2(v.y.min - s0.y.max), r2(v.y.max - s0.y.min)], dh: r2(hd(v.centroid, s0.centroid)),
          }));
        }
        houses.push(rec2);
      });
    }
    rec.houses = houses;
    rec.keywordHits = keywordHits;

    // ---- terrain summary per behaviour label (only houses that are used at runtime)
    const sum = {};
    const bump = (label, f) => { const s = (sum[label] ||= { houses: new Set(), paths: 0, spawnPts: 0, flagged: {} }); f(s); };
    for (const h of houses) {
      if (!h.usedAtRuntime) continue;
      for (const r of h.routes) {
        for (const p of r.paths) {
          const flags = [p.fall && 'Fall', p.spawnAboveStop && 'SpawnAboveStop', p.climb && 'Climb', p.pit && 'PitOrSewer?', p.stairs.length && 'Stairs'].filter(Boolean);
          bump(r.behaviour, (s) => { s.houses.add(`${h.list}/${h.name}`); s.paths++; s.spawnPts++; for (const f of flags) s.flagged[f] = (s.flagged[f] || 0) + 1; });
        }
      }
    }
    rec.behaviourSummary = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, { houses: v.houses.size, paths: v.paths, flagged: v.flagged }]));
    rec.ms = Date.now() - t0;
    doc.scenes[def.id] = rec;
    save();
    console.log(`${def.id}: nodes ${nodes.length}, houses ${houses.length} (${houses.filter((h) => h.usedAtRuntime).length} used), eye ${eye ? P(eye) : 'n/a'}, ${rec.ms} ms`);
  }
  for (const [k, v] of c.loader.warnings || []) console.log('warn', k, v.count, v.samples?.[0]);
}

// =====================================================================================================================
// Report (--md): tables computed from the JSON; Vietnamese prose that quotes numbers is generated from the same data.
// =====================================================================================================================
const fx = (v, d = 1) => (v == null || Number.isNaN(v) ? '-' : (+v).toFixed(d).replace(/\.0+$/, ''));
const xyz = (p) => `(${fx(p[0], 2)}, ${fx(p[1], 2)}, ${fx(p[2], 2)})`;
const sceneLabel = (s) => `M${s.mapNo}-K${s.section}`;

/** category of a spawn list in a house kind (inventory of spawn points) */
function spawnCat(h, listName) {
  const k = h.kind;
  if (k === 'Zom' || k === 'ZomTut') return /Idle/.test(listName) ? 'Idle' : /Eat/.test(listName) ? 'Eater' : /Bomber/.test(listName) ? 'Bomber' : /^SpawnPoints/.test(listName) ? 'Walk (Zom)' : null;
  if (k === 'Jump') return /Crawl/.test(listName) ? 'Crawl' : /^SpawnPoint/.test(listName) ? 'Jump (roof/ledge)' : null;
  if (k === 'Crawl') return /^SpawnPoint/.test(listName) ? 'Crawl' : null;
  if (k === 'Floater') return /^SpawnPoint|^EntryRoute/.test(listName) ? 'Floater' : null;
  const map = { Dog: 'Dog', BigHand: 'BigHand', Ogre: 'Ogre', Stinger: 'Stinger', Revenant: 'Revenant', Licker: 'Licker/Jumper', Hulk: 'Hulk', Thrower: 'Thrower', Fences: 'Fence climb', KillMe: 'KillMe', BarrelStatic: 'BarrelStatic' };
  return map[k] && /^SpawnPoint/.test(listName) ? map[k] : null;
}
const CATS = ['Walk (Zom)', 'Idle', 'Eater', 'Bomber', 'Crawl', 'Jump (roof/ledge)', 'Dog', 'BigHand', 'Ogre', 'Stinger', 'Revenant', 'Licker/Jumper', 'Floater', 'Hulk', 'Thrower', 'Fence climb', 'KillMe', 'BarrelStatic'];

/** category of a route (for distance statistics) */
function routeCat(h, r) {
  const b = r.behaviour;
  if (/^Walk|^Idle|^Eater|^Bomber/.test(b)) return /^Idle/.test(b) ? 'Idle' : /^Eater/.test(b) ? 'Eater' : /^Bomber/.test(b) ? 'Bomber' : 'Walk (Zom)';
  if (/^Crawl/.test(b)) return 'Crawl';
  if (/^Jump/.test(b)) return 'Jump (roof/ledge)';
  if (/^Dog/.test(b)) return /StartJump/.test(b) ? 'Dog (StartJump)' : 'Dog';
  if (/^BigHand/.test(b)) return 'BigHand';
  if (/^Ogre/.test(b)) return 'Ogre';
  if (/Ambush/.test(b)) return /^Revenant/.test(b) ? 'Revenant Ambush>JumpKing' : 'Stinger Ambush>JumpKing';
  if (/^Stinger/.test(b)) return 'Stinger';
  if (/^Revenant/.test(b)) return /special/.test(b) ? 'Revenant special' : 'Revenant';
  if (/^Licker/.test(b)) return 'Licker';
  if (/^Jumper/.test(b)) return 'Jumper';
  if (/^Floater/.test(b)) return /EntryRoute/.test(b) ? 'Floater EntryRoute' : 'Floater';
  if (/^Hulk/.test(b)) return 'Hulk';
  if (/^Thrower/.test(b)) return 'Thrower';
  if (/^Fence/.test(b)) return 'Fence climb';
  return b;
}

function writeReport(doc, outFile) {
  const scenes = Object.values(doc.scenes).filter((s) => !s.error).sort((a, b) => a.mapNo - b.mapNo || a.section - b.section);
  const L = [];
  const out = (s = '') => L.push(s);
  const table = (head, rows) => { out(`| ${head.join(' | ')} |`); out(`|${head.map(() => '---').join('|')}|`); for (const r of rows) out(`| ${r.join(' | ')} |`); out(); };

  // ---- flat list of every route path (used houses only), with a key per spawn point so shared spawns are counted once per flag
  const flat = [];
  for (const s of scenes) for (const h of s.houses) {
    if (!h.usedAtRuntime) continue;
    for (const r of h.routes) for (const p of r.paths) flat.push({ s, h, r, p, cat: routeCat(h, r), spawnKey: `${s.id}|${h.list}|${h.name}|${r.spawnList}|${p.spawn.join(',')}` });
  }
  const flags = (p) => ({ Fall: p.fall, Climb: p.climb, Stairs: p.stairs.length > 0, Pit: p.pit });
  const stairsReal = (x) => x.p.stairs.length > 0 && !/assumed/.test(x.r.behaviour);   // chains with a guessed order are not trusted for stairs
  // unique spawn points per scene per flag
  const uniq = (s, f) => { const m = new Map(); for (const x of flat) if (x.s === s && f(x)) m.set(x.spawnKey, x); return [...m.values()]; };
  const worst = (xs, g) => (xs.length ? xs.reduce((a, x) => (Math.abs(g(x)) > Math.abs(a) ? g(x) : a), 0) : 0);

  out('# Khảo sát nhà (house) zombie của WorldWarZ: spawn, đường đi, điểm dừng tấn công, địa hình');
  out();
  out(`Sinh bởi \`docs/analysis/data/maps/tools/survey_wwz_houses.mjs --md\` từ \`wwz_houses_survey.json\` (${doc.generated}). Nguồn: \`${doc.source}\` (chỉ đọc). ${scenes.length} scene: Map WWZombie1..8, khu 1, 2, 3.`);
  out();
  out('## 1. Phương pháp (và giới hạn)');
  out();
  out('- Đọc YAML bằng thư viện của Studio (`pipeline/unity/lib/context.mjs`, `xform.mjs`: flatten prefab, transform thế giới Unity, không đổi trục) và ghép đường bằng `housePaths()` của `wwz-map-geometry.mjs` (điểm spawn trái ghép với đích trái, điểm tấn công trái; cùng quy tắc Studio). Toạ độ trong báo cáo là toạ độ THẾ GIỚI Unity (x phải, y lên, z tới) với người chơi = camera trên turret `TurretIndex0` (sibling đầu tiên của `TurretSpawnPointObject`) + `Turret<N>.GunSpawnPoint` + `LocalPlayer/FPCamera/Anim` (mức "mặt sàn turret" = y gốc turret; mắt cao hơn 2.184 m).');
  out('- Nhà "dùng được lúc chạy" = danh sách nhà (`AllHouses/<list>`) có `activeSelf = true` (đúng `MapConfigBehaviour.ValidateAllHouses`: danh sách nhà inactive bị bỏ; nhà con và điểm KHÔNG bị lọc theo active). `active` của từng nhà/điểm vẫn được ghi trong JSON.');
  out(`- Ngưỡng địa hình (theo yêu cầu): Fall = một đoạn đi xuống ≥ ${doc.thresholds.FALL_M} m (spawn cao hơn đích); Climb = đích cao hơn điểm đầu ≥ ${doc.thresholds.CLIMB_M} m (hoặc một đoạn lên ≥ ${doc.thresholds.CLIMB_M} m); Stairs = ≥ 3 điểm liên tiếp có y đổi dần cùng chiều, tổng ≥ ${doc.thresholds.STAIR_M} m, mỗi bước ≤ ${doc.thresholds.STAIR_STEP} m; Sewer/Pit (đoán) = Climb từ spawn thấp hơn sàn turret ≥ ${doc.thresholds.SEWER_BELOW_TURRET} m. Scene KHÔNG có marker "sewer": nhãn này chỉ suy từ độ cao.`);
  out('- Chuỗi route theo từng loại nhà: Zom `SpawnPoints > BotDestinations > AttackPoints`; Jump `SpawnPoint > BotDestinationsWalk > BotDestinationsEndJump > AttackPoints`; Crawl `SpawnPoint > BotDestinationsCrawl > AttackPoints`; BigHand `SpawnPoint > BotDestination (chuỗi 3 điểm) > AttackPoints`; Dog/Ogre/Stinger `Spawn > AttackPoints`. Zom (horde), Jump và Crawl có `OverrideRouteAttackRoute` trong `wwz_gameplay.json`; BigHand/Dog/Ogre/Stinger theo quy ước của Studio (`docs/GAMEPLAY.md` mục 6), BotStats chỉ ghi `OverrideHouse`. Các chuỗi của Licker, Jumper, Fence, Stinger/Revenant Ambush>JumpKing, Dog StartJump, Floater EntryRoute, Thrower là SUY ĐOÁN thứ tự (tên list + `BFChooseDestination.cs`, `BFAttackJumpClaw.cs`), không có `OverrideRoute` xác nhận. Báo cáo ghi rõ "(đoán)" ở chỗ đó.');
  out();

  // ---------------------------------------------------------------- 1b. quick summary (numbers computed)
  {
    const cat = (c) => [...new Map(flat.filter((x) => x.cat === c).map((x) => [x.spawnKey + '|' + x.r.id, x.p])).values()];
    const rng = (xs, f) => (xs.length ? `${fx(Math.min(...xs.map(f)))}-${fx(Math.max(...xs.map(f)))} m (TB ${fx(mean(xs.map(f)))})` : '-');
    const jump = cat('Jump (roof/ledge)'), dogJ = cat('Dog (StartJump)');
    const near = ['Walk (Zom)', 'Crawl', 'Eater', 'Idle', 'Dog', 'BigHand', 'Bomber', 'Jump (roof/ledge)'].flatMap(cat);
    const far = ['Ogre', 'Stinger', 'Revenant', 'Thrower', 'Licker'].flatMap(cat);
    // houses are prefabs: identical point lists in several scenes
    const sig = new Map();
    for (const s of scenes) for (const h of s.houses) if (h.usedAtRuntime && Object.keys(h.lists).length) { const k = `${h.list}|${JSON.stringify(Object.values(h.lists).map((l) => l.pts))}`; (sig.get(k) || sig.set(k, []).get(k)).push(`${sceneLabel(s)}/${h.name}`); }
    const usedHouses = [...sig.values()].reduce((a, v) => a + v.length, 0), shared = [...sig.values()].filter((v) => v.length > 1).reduce((a, v) => a + v.length, 0);
    out('## 1b. Tóm tắt nhanh');
    out();
    out(`- **${scenes.length} scene, ${scenes.reduce((a, s) => a + s.houses.length, 0)} nhà** (${scenes.reduce((a, s) => a + s.houses.filter((h) => h.usedAtRuntime).length, 0)} dùng được lúc chạy; phần còn lại là \`PVEMapHouses*\` của bot người, danh sách inactive). \`MapConfigBehaviour\` KHÔNG có cấu hình thêm cho zombie (xem mục 8).`);
    out(`- **Điểm dừng tấn công rất gần người chơi**: zombie cận chiến (Walk, Crawl, Eater, Idle, Dog, BigHand, Bomber, Jump) dừng cách camera turret ${rng(near.map((p) => ({ v: p.stopToEyeH })), (x) => x.v)} theo phương ngang, thấp hơn mắt ${rng(near.map((p) => ({ v: -p.stopToEyeDy })), (x) => x.v)}; tầm xa (Ogre, Stinger, Revenant, Thrower, Licker) dừng ${rng(far.map((p) => ({ v: p.stopToEyeH })), (x) => x.v)}.`);
    out(`- **Fall (rơi từ mái)**: ${jump.filter((p) => p.fall).length}/${jump.length} đường của \`JumpMapHouse\` rơi ≥ ${doc.thresholds.FALL_M} m, độ rơi ${rng(jump.filter((p) => p.fall), (p) => -p.maxDrop)}; Dog có StartJump (đoán) ${dogJ.length} đường, rơi ${rng(dogJ, (p) => -p.maxDrop)}. Pha rơi kết thúc ở mức mặt đường (y -2.5..0.15 tuỳ sàn turret), cách người chơi ${rng(jump.map((p) => ({ v: p.stopToEyeH })), (x) => x.v)} tại điểm dừng cuối. Nhà Jump có ở 20/24 scene (không có ở M3-K1, M4-K2, M4-K3, M8-K3); Map 7 nhiều nhất (${scenes.filter((s) => s.mapNo === 7).map((s) => s.houses.filter((h) => h.usedAtRuntime && h.kind === 'Jump').length).join('/')} nhà Jump ở K1/K2/K3).`);
    out(`- **Toạ độ nhà gần như riêng cho từng map**: chỉ ${shared}/${usedHouses} nhà dùng được có toàn bộ danh sách điểm trùng khớp với nhà ở scene khác, và chỉ ở các cặp cùng nguồn (M4-K3 và M8-K3 trùng nhà Zom \`30mHouse\`/\`50mHouse\`; M8-K1 và M8-K2 trùng Crawl/Floater/Stinger; M6-K1 với M7-K1/K2 trùng Licker/Stinger/Revenant/BarrelStatic). Các map còn lại phải dựng toạ độ riêng.`);
    out(`- **Sewer / hố**: không có marker trong scene. Hai dấu hiệu từ độ cao: (a) M2-K3, nơi turret nằm ở y = -2 và spawn Zom/Crawl/Dog/BigHand/Licker ở y ≈ -7.4 (hố sâu ~5 m, đi lên qua dốc 4-5 điểm), và (b) \`SpawnPoints\` của Zom nằm thấp hơn đường 2.1-6.3 m ở M1-K1 (-2.73), M1-K2 (-2.1..-3.4), M1-K3 (-3.17), M2-K1 (-3.3..-3.8), M2-K2 (-6.27), M4-K3 và M8-K3 (-2.73, cùng prefab nhà với M1-K1); M1 có node \`Asset_Stair\` gần đó. Stinger/Licker/Floater/Ogre ở M2-K1 và M2-K2 cũng có spawn -3.2..-6 m.`);
    out(`- **Stairs / dốc**: chỉ M4-K1, M4-K2 (dốc 1.1-1.5 m trên đường Zom) và M2-K3 (BigHand lên khỏi hố qua 5 điểm); các nhà Zom khác phẳng (y ±0.05).`);
    out(`- **Eater / Idle / Bomber** (list \`SpawnPointsEatCorpse1/2\`, \`SpawnPointsIdle\`, \`SpawnPointsBomber\`) nằm trong \`ZomMapHouse\` của mọi scene (Bomber từ map 2 trở đi trừ M4, M8-K3): Eater chỉ cách người chơi ${rng(cat('Eater'), (p) => p.spawnToEyeH)} (cụm ≤ 2.5 m rộng, 5 điểm/cụm), Idle ${rng(cat('Idle'), (p) => p.spawnToEyeH)}.`);
    out(`- **Hành vi Licker/Jumper/Stinger/Revenant** dùng các list \`HidePoints\`, \`JumpKingPoints\`, \`AttackJumpPoint\`. \`JumpKingPoints\` cao 9 m (mái nhà, cách người chơi 14-17 m) ở M1-K1, M1-K3 (Stinger) và M6-K1, M7-K1/K2/K3 (Revenant); ở scene khác thấp hơn (-3 .. 8.9 m). \`AttackJumpPoint\` cách người chơi 3.4-3.9 m (Jumper nhảy tới turret). Thứ tự route của chúng là suy đoán (mục 1).`);
    out();
  }

  // ---------------------------------------------------------------- 2. inventory
  out('## 2. Số điểm spawn theo loại nhà (nhà dùng được lúc chạy)');
  out();
  out('Số điểm trong các list spawn (SpawnPoint / SpawnPoints / SpawnPoints(50m) / Idle / EatCorpse / Bomber ...). Floater tính cả `EntryRoute_N`. Cột "Nhà" = số nhà dùng được / tổng số nhà trong scene (PVEMapHouses* là nhà bot người, inactive).');
  out();
  const used = (cats) => cats.filter((c) => true);
  const invRows = [];
  const invTot = Object.fromEntries(CATS.map((c) => [c, 0]));
  for (const s of scenes) {
    const cnt = Object.fromEntries(CATS.map((c) => [c, 0]));
    for (const h of s.houses) if (h.usedAtRuntime) for (const [k, l] of Object.entries(h.lists)) { const c = spawnCat(h, k); if (c && cnt[c] != null) cnt[c] += l.n; }
    for (const c of CATS) invTot[c] += cnt[c];
    invRows.push([`${sceneLabel(s)} \`${s.id}\``, `${s.houses.filter((h) => h.usedAtRuntime).length}/${s.houses.length}`, ...CATS.map((c) => (cnt[c] || '.'))]);
  }
  invRows.push(['**Tổng**', '', ...CATS.map((c) => `**${invTot[c]}**`)]);
  table(['Scene', 'Nhà', ...CATS], invRows);

  // ---------------------------------------------------------------- 3. terrain per scene
  out('## 3. Hành vi địa hình theo map × khu');
  out();
  out('Mỗi ô: số điểm spawn riêng biệt có (ít nhất một đường) mang cờ đó / độ chênh lớn nhất (m). "Từ dưới lên" = Climb mà spawn thấp hơn đích (Zom/Crawl/Dog/BigHand/...), "Mái/tường" = Climb của Licker/Jumper/Stinger/Revenant (đích nằm trên cao, ví dụ `JumpKingPoints`). Cột Ladder = số node tên Ladder/Stair/Ramp... trong scene (không tính cột Tunnel_Pillar), tín hiệu cho đường leo; Pit = đoán sewer.');
  out();
  const terrainRows = [];
  const score = {};
  for (const s of scenes) {
    const roofKinds = /Licker|Jumper|Ambush|Stinger|Revenant/;
    const F = uniq(s, (x) => x.p.fall), C = uniq(s, (x) => x.p.climb && !x.p.pit), St = uniq(s, stairsReal), Pt = uniq(s, (x) => x.p.pit);
    const Cw = C.filter((x) => roofKinds.test(x.r.behaviour)), Cb = C.filter((x) => !roofKinds.test(x.r.behaviour));
    const crawl = uniq(s, (x) => x.cat === 'Crawl'), eat = uniq(s, (x) => x.cat === 'Eater'), idle = uniq(s, (x) => x.cat === 'Idle');
    const hide = s.houses.filter((h) => h.usedAtRuntime && h.lists.HidePoints && h.lists.HidePoints.n).reduce((a, h) => a + h.lists.HidePoints.n, 0);
    const fence = uniq(s, (x) => x.cat === 'Fence climb');
    const ladders = (s.terrainNodeHints.byName || []).reduce((a, [, n]) => a + n, 0);
    const fall = (xs) => (xs.length ? `${xs.length} / ${fx(worst(xs, (x) => x.p.maxDrop || x.p.netDy), 1)}` : '.');
    const clim = (xs) => (xs.length ? `${xs.length} / +${fx(Math.max(...xs.map((x) => x.p.maxRise)), 1)}` : '.');
    terrainRows.push([sceneLabel(s), s.player ? `${fx(s.player.turretBaseY, 2)}` : '?', fall(F), clim(Cb), clim(Cw), St.length || '.', Pt.length ? `${Pt.length} / +${fx(Math.max(...Pt.map((x) => x.p.maxRise)), 1)}` : '.', crawl.length || '.', eat.length || '.', idle.length || '.', hide || '.', fence.length || '.', ladders || '.']);
    const feats = [F.length, Cb.length, Cw.length, St.length, Pt.length, fence.length, hide, ladders].filter((v) => v > 0).length;
    score[s.id] = { s, variety: feats, weight: F.length + Cb.length + Cw.length + St.length + Pt.length + fence.length, F: F.length, Cb: Cb.length, Cw: Cw.length, St: St.length, Pt: Pt.length, fence: fence.length, hide, ladders };
  }
  table(['Scene', 'Sàn turret y', 'Fall (điểm / drop m)', 'Từ dưới lên (điểm / +m)', 'Mái/tường (điểm / +m)', 'Stairs', 'Pit đoán (điểm / +m)', 'Crawl', 'Eater', 'Idle', 'HidePoints', 'Fence', 'Ladder/Stair node'], terrainRows);

  // ---------------------------------------------------------------- 4. kind x flag matrix
  out('## 4. Ma trận loại hành vi × cờ địa hình (toàn bộ 24 scene, điểm spawn riêng biệt)');
  out();
  const cats = [...new Set(flat.map((x) => x.cat))].sort();
  const mrows = cats.map((c) => {
    const xs = [...new Map(flat.filter((x) => x.cat === c).map((x) => [x.spawnKey, x])).values()];
    const n = (f) => xs.filter((x) => (f === 'Stairs' ? stairsReal(x) : flags(x.p)[f])).length;
    return [c, xs.length, n('Fall') || '.', n('Climb') || '.', n('Stairs') || '.', n('Pit') || '.', xs.length ? fx(mean(xs.map((x) => x.p.netDy)), 2) : '-'];
  });
  table(['Loại (route)', 'Spawn riêng biệt', 'Fall', 'Climb', 'Stairs', 'Pit đoán', 'Δy spawn→dừng TB (m)'], mrows);

  // ---------------------------------------------------------------- 5. distances
  out('## 5. Khoảng cách theo loại (ngang, mét)');
  out();
  out('Chỉ số tính trên từng đường (mỗi điểm spawn một đường) của nhà dùng được. "Dừng→người chơi" là khoảng ngang từ điểm cuối (AttackPoints...) tới camera turret, "3D" tính cả độ cao, "dy mắt" = y điểm dừng − y mắt người chơi.');
  out();
  const drows = cats.map((c) => {
    const xs = [...new Map(flat.filter((x) => x.cat === c).map((x) => [x.spawnKey + '|' + x.r.id, x])).values()].map((x) => x.p);
    const g = (f) => { const a = xs.map(f).filter((v) => v != null); return a.length ? `${fx(Math.min(...a))} / ${fx(mean(a))} / ${fx(Math.max(...a))}` : '-'; };
    return [c, xs.length, g((p) => p.spawnToStopH), g((p) => p.stopToEyeH), g((p) => p.stopToEye3), g((p) => p.stopToEyeDy), g((p) => p.spawnToEyeH)];
  });
  table(['Loại', 'Đường', 'Spawn→dừng H (min/TB/max)', 'Dừng→người chơi H', 'Dừng→người chơi 3D', 'dy dừng−mắt', 'Spawn→người chơi H'], drows);

  out('### 5.1. Kích thước vùng spawn (mỗi list spawn)');
  out();
  out('bbox ngang của list (rộng × sâu), đường chéo lớn nhất giữa hai điểm, và biên độ y của list.');
  out();
  const zrows = CATS.map((c) => {
    const ls = [];
    for (const s of scenes) for (const h of s.houses) if (h.usedAtRuntime) for (const [k, l] of Object.entries(h.lists)) if (spawnCat(h, k) === c && l.n) ls.push(l);
    if (!ls.length) return null;
    const g = (f) => `${fx(Math.min(...ls.map(f)))} / ${fx(mean(ls.map(f)))} / ${fx(Math.max(...ls.map(f)))}`;
    return [c, ls.length, g((l) => l.n), g((l) => l.bboxXZ.diag), g((l) => l.bboxXZ.w), g((l) => l.bboxXZ.d), g((l) => l.ySpread), g((l) => l.eyeDistH.mean)];
  }).filter(Boolean);
  table(['Loại', 'List', 'Số điểm', 'Đường chéo m', 'Rộng m', 'Sâu m', 'Biên độ y m', 'Cách người chơi H (TB list)'], zrows);

  // ---------------------------------------------------------------- 6. examples
  out('## 6. Ví dụ cụ thể để dựng lại trên Studio');
  out();
  out('Mỗi ví dụ: map-khu, nhà, danh sách điểm (x, y, z) từ spawn tới điểm dừng, Δy (dừng − spawn), khoảng cách ngang spawn→dừng và dừng→người chơi (mắt turret). Chọn ưu tiên khác map.');
  out();
  const pick = (xs, n, sc) => {
    const seen = new Set(), res = [];
    // houses are shared prefabs: the same coordinates recur in several scenes, so identical point lists are shown once
    const geo = (x) => x.p.points.map((q) => q.join(',')).join('>');
    const sorted = [...new Map(xs.map((x) => [geo(x), x])).values()].sort((a, b) => sc(b) - sc(a));
    for (const x of sorted) { if (res.length >= n) break; if (seen.has(x.s.id)) continue; seen.add(x.s.id); res.push(x); }
    for (const x of sorted) { if (res.length >= n) break; if (!res.includes(x)) res.push(x); }
    return res;
  };
  const ex = (x) => `- **${sceneLabel(x.s)}** \`${x.h.list}/${x.h.name}\` (${x.r.behaviour}): ${x.p.points.map(xyz).join(' → ')}; Δy ${fx(x.p.netDy, 2)} m, spawn→dừng ${fx(x.p.spawnToStopH)} m, dừng→người chơi ${fx(x.p.stopToEyeH)} m (eye ${xyz(x.s.player.eye)}).`;
  const section = (title, xs, n, sc, note) => { out(`### ${title}`); out(); if (note) { out(note); out(); } if (!xs.length) { out('Không có trong dữ liệu.'); out(); return; } for (const x of pick(xs, n, sc)) out(ex(x)); out(); };
  section('6.1. Fall (rơi từ mái / bậc cao ≥ 3 m)', flat.filter((x) => x.cat === 'Jump (roof/ledge)' && x.p.fall), 5, (x) => -x.p.maxDrop, 'JumpMapHouse: đi trên mái (`BotDestinationsWalk`, y cao) rồi nhảy xuống `BotDestinationsEndJump` (y mặt đất) rồi tới AttackPoints. Đoạn rơi là leg có Δy ≤ -3.');
  section('6.1b. Fall của Dog (StartJump, đoán) / Fence / Jumper', flat.filter((x) => (x.cat === 'Dog (StartJump)' || x.cat === 'Fence climb' || x.cat === 'Jumper') && x.p.fall), 5, (x) => -x.p.maxDrop);
  section('6.2. Climb từ dưới lên (spawn thấp hơn đích ≥ 1.5 m, không phải sewer)', flat.filter((x) => x.p.climb && !x.p.pit && !/Licker|Jumper|Ambush|Stinger|Revenant|Fence/.test(x.r.behaviour)), 5, (x) => x.p.maxRise);
  section('6.3. Climb lên mái/tường (Licker, Jumper, Stinger/Revenant `JumpKingPoints`; thứ tự route là đoán)', flat.filter((x) => x.p.climb && /Licker|Jumper|Ambush|Stinger|Revenant/.test(x.r.behaviour)), 5, (x) => x.p.maxRise);
  section('6.4. Cầu thang / dốc (≥ 3 điểm liên tiếp y đổi dần)', flat.filter(stairsReal), 5, (x) => Math.max(...x.p.stairs.map((r) => Math.abs(r.dy))), 'Chỉ route có thứ tự chắc chắn (không tính Licker/Jumper/Stinger Ambush đoán).');
  section('6.5. Sewer / hố thấp hơn sàn turret (đoán)', flat.filter((x) => x.p.pit), 5, (x) => x.p.maxRise + (/assumed/.test(x.r.behaviour) ? 0 : 100), 'Không có marker; chỉ là spawn nằm thấp hơn sàn turret ≥ 1.5 m và phải leo lên điểm dừng.');
  section('6.6. Crawl (bò từ gầm xe)', flat.filter((x) => x.cat === 'Crawl'), 5, (x) => x.p.spawnToStopH);
  section('6.7. Eater (SpawnPointsEatCorpse1/2, đi tiếp BotDestinations > AttackPoints)', flat.filter((x) => x.cat === 'Eater'), 5, (x) => -x.p.spawnToEyeH);
  section('6.8. Idle (SpawnPointsIdle: đứng yên/đi lững thững)', flat.filter((x) => x.cat === 'Idle'), 5, (x) => x.p.spawnToEyeH);
  section('6.9. Stinger / Revenant Ambush > JumpKing (HidePoints rồi `JumpKingPoints` trên cao, thứ tự đoán)', flat.filter((x) => x.cat === 'Stinger Ambush>JumpKing' || x.cat === 'Revenant Ambush>JumpKing'), 5, (x) => x.p.maxRise);
  section('6.10. Stinger đứng bắn (SpawnPoints > AttackPoints)', flat.filter((x) => x.cat === 'Stinger'), 3, (x) => x.p.spawnToStopH);
  section('6.11. Dog (SpawnPoint > AttackPoints)', flat.filter((x) => x.cat === 'Dog'), 3, (x) => -x.p.stopToEyeH);
  section('6.12. Floater EntryRoute (bay vào, đoán)', flat.filter((x) => x.cat === 'Floater EntryRoute'), 3, (x) => x.p.spawnToStopH);

  // ---------------------------------------------------------------- 7. ranking
  out('## 7. Map nhiều địa hình nhất');
  out();
  out('Điểm = tổng điểm spawn riêng biệt có Fall + Climb (dưới lên, mái/tường) + Stairs + Pit + Fence. "Đa dạng" = số nhóm địa hình khác nhau có mặt trong {Fall, Climb dưới lên, Climb mái/tường, Stairs, Pit, Fence, HidePoints, Ladder node}.');
  out();
  const byScene = Object.values(score).sort((a, b) => b.weight - a.weight);
  table(['Hạng', 'Scene', 'Điểm', 'Đa dạng', 'Fall', 'Dưới lên', 'Mái/tường', 'Stairs', 'Pit', 'Fence'], byScene.map((r, i) => [i + 1, `${sceneLabel(r.s)} \`${r.s.id}\``, r.weight, r.variety, r.F, r.Cb, r.Cw, r.St, r.Pt, r.fence]));
  const byMap = {};
  for (const r of Object.values(score)) { const m = (byMap[r.s.mapNo] ||= { map: r.s.mapNo, weight: 0, F: 0, Cb: 0, Cw: 0, St: 0, Pt: 0, fence: 0, hide: 0, ladders: 0 }); for (const k of ['weight', 'F', 'Cb', 'Cw', 'St', 'Pt', 'fence', 'hide', 'ladders']) m[k] += r[k]; }
  const mapRank = Object.values(byMap).sort((a, b) => b.weight - a.weight);
  out('Gộp 3 khu của mỗi map:');
  out();
  table(['Hạng', 'Map', 'Điểm', 'Fall', 'Dưới lên', 'Mái/tường', 'Stairs', 'Pit', 'Fence', 'HidePoints', 'Ladder/Stair node'], mapRank.map((m, i) => [i + 1, `Map ${m.map}`, m.weight, m.F, m.Cb, m.Cw, m.St, m.Pt, m.fence, m.hide, m.ladders]));
  out(`Nhiều địa hình nhất theo điểm: **Map ${mapRank[0].map}** (${mapRank[0].weight}), tiếp theo Map ${mapRank[1].map} (${mapRank[1].weight}) và Map ${mapRank[2].map} (${mapRank[2].weight}). Ít nhất: Map ${mapRank[mapRank.length - 1].map} (${mapRank[mapRank.length - 1].weight}). Theo scene đơn lẻ: \`${byScene[0].s.id}\` (${byScene[0].weight}).`);
  out();

  // ---------------------------------------------------------------- 8. MapConfig + names + hints
  out('## 8. MapConfigBehaviour: cấu hình thêm cho zombie');
  out();
  const sc0 = scenes[0];
  out(`- Trường serialize của component: ${sc0.mapConfig.serializedFields.map((f) => `\`${f}\``).join(', ')}. Ngoài \`AllPoints\`, \`AllPointLists\`, \`AllHouses\` chỉ có cờ vẽ gizmo (\`DrawGizmos\`, \`ShowLabel\`, \`DrawLineLink\`, \`DrawPoints\`, \`DrawListPoints\`, \`DrawHouses\`, \`PointsAreSelectable\`, \`PointsSize\`) và \`HideGizmos\` ở từng danh sách nhà. KHÔNG có số điểm tối thiểu, KHÔNG có \`DropPositions\` trong scene (\`MapConfig.DropPositions\` nằm trong dữ liệu cấu hình \`StreamingAssets/battle_data.bytes\`, chưa giải mã ở đây).`);
  out('- `MapHouseData.ToMapHouse()` đóng gói mỗi nhà thành `PointsData` (điểm có tên trong `Points/`, ví dụ `AttackPoint`, `Bot0`) và `ListPointsData` (các list trong `ListPoints/`). Runtime gọi theo tên list nên tên list chính là "hợp đồng" với BotStats.');
  const allPts = scenes.map((s) => `${sceneLabel(s)}: AllPoints ${s.mapConfig.allPoints.length}, AllPointLists ${s.mapConfig.allPointLists.length}`);
  out(`- \`AllPoints\` / \`AllPointLists\` (điểm chung của map): ${allPts.join('; ')}.`);
  out();
  out('Danh sách nhà trong scene:');
  out();
  const listCount = {};
  for (const s of scenes) for (const h of s.houses) { const k = `${h.list}${h.usedAtRuntime ? '' : ' (inactive)'}`; (listCount[k] ||= new Set()).add(s.id); }
  table(['Danh sách nhà', 'Số scene có'], Object.entries(listCount).sort((a, b) => b[1].size - a[1].size).map(([k, v]) => [`\`${k}\``, `${v.size}/${scenes.length}`]));
  out('Tên nhà / list chứa từ khoá (Climb, Fall, Jump, Crawl, Eat, Idle, Ambush, Crash, Jumper, Suicid, Stinger, Static...): ');
  out();
  const kw = {};
  for (const s of scenes) for (const hit of s.keywordHits) for (const part of hit.split('/')) { const m = /Climb|Fall|Jump|Crawl|Eat|Idle|Ambush|Crash|Suicid|Stinger|Static|Ogre|BigHand|Dog|Hide|Fence|Licker|Thrower|Bomb|Floater|KillMe|Hulk|Revenant/i.exec(part); if (m) (kw[m[0].toLowerCase()] ||= new Set()).add(part); }
  table(['Từ khoá', 'Tên khớp (duy nhất)'], Object.entries(kw).sort().map(([k, v]) => [k, [...v].slice(0, 8).map((x) => `\`${x}\``).join(', ')]));
  out('Không có nhà/list tên `Climb`, `Fall`, `Ambush`, `Crasher`, `Suicid...`: hành vi leo, rơi, phục kích suy ra từ list con (`FenceTopClimb`, `BotDestinationsEndJump`, `HidePoints`, `JumpKingPoints`, `StartJump`...) và từ `BotStats[].CustomAttributes.Behaviour` (ChetDiSongLai, XacChet, AnXac, DungYen, DiLungThung, VuaDiVuaDung, Licker, Jumper) trong `wwz_gameplay.json`.');
  out();
  out('### 8.1. Node tên gợi ý địa hình trong scene (Ladder / Stair / Ramp / Tunnel ...; không tính Tunnel_Pillar)');
  out();
  const hrows = scenes.filter((s) => s.terrainNodeHints.count).map((s) => [sceneLabel(s), s.terrainNodeHints.count, s.terrainNodeHints.byName.slice(0, 5).map(([n, c]) => `${n} x${c}`).join(', '), s.terrainNodeHints.list.slice(0, 3).map((h) => `${xyz(h.pos)} (${fx(h.distH)} m)`).join(' ')]);
  table(['Scene', 'Số node', 'Tên', 'Vài toạ độ (cách người chơi H)'], hrows);

  // ---------------------------------------------------------------- 9. appendix
  out('## 9. Điều chưa chắc / giới hạn');
  out();
  out('1. **Thứ tự route đoán**: chỉ Zom (`BotDestinations;AttackPoints`), Jump (`BotDestinationsWalk;BotDestinationsEndJump;AttackPoints`) và Crawl (`BotDestinationsCrawl;AttackPoints`) có `OverrideRouteAttackRoute` xác nhận trong `wwz_gameplay.json`; BigHand/Dog/Ogre/Stinger dùng chuỗi tối thiểu theo Studio. Licker (BotDestination1 > 2 > AttackPointLick), Jumper (BotDestination1 > AttackPointJumpClaw > AttackJumpPoint), Fence (EnterRun > TopClimb > ExitJump), Stinger/Revenant (HidePoints > JumpKingPoints), Dog `StartJump`, Floater `EntryRoute_N`, Thrower (Punch/Throw), Revenant special attack là suy từ tên list và `BFChooseDestination.cs` / `BFAttackJumpClaw.cs`; cần xác nhận bằng prefab bot + behaviour tree nếu muốn dựng đúng. Các route này được ghi "(assumed order)" trong JSON và không tính vào cột Stairs.');
  out('2. **Một đường / một điểm spawn là quy ước của Studio** (ghép trái-trái theo hướng nhìn turret). WWZ chọn ngẫu nhiên một điểm mỗi list rồi đi NavMesh, nên đường thật có thể chéo nhau. Số "điểm spawn riêng biệt" ở các bảng là số điểm trong scene, KHÔNG phải tần suất zombie xuất hiện (tần suất nằm ở `FightRounds[].BotStatConfig`, không phải scene).');
  out('3. **Chọn nhà theo bot**: `OverrideHouseIndex = 0` với bot Zom (StatId 1-11, 16-20, 24) nghĩa là chỉ nhà index 0 của `ZomMapHouse`; JumpMapHouse/CrawlMapHouse/BigHandHouse/StingerMapHouse dùng `-1` (ngẫu nhiên giữa các nhà). Báo cáo này liệt kê MỌI nhà của loại đó (kể cả `30mHouse`, `50mHouse`, `Big Hand House` trong `ZomMapHouse` của M4/M8-K3), nên các tổng số Zom cao hơn số điểm thực sự được chọn.');
  out('4. **Fall = cú nhảy thật**: `BotDestinationsEndJump` là điểm đáp, quỹ đạo nhảy do `BFMoveJump` (animation/duration trong prefab bot) quyết định, không có trong scene; độ cao rơi lấy từ y của hai list (Walk trên mái, EndJump dưới đường). Y của điểm là y viết tay, NavMesh thật có thể lệch vài chục cm.');
  out('5. **Sewer**: không có marker, chỉ suy từ y thấp hơn sàn turret ≥ 1.5 m rồi phải leo lên; có thể là hầm/trũng thật hoặc chỉ là tầng thấp của map.');
  out('6. **Cấu hình xuất (`battle_data.bytes`)**: `MapConfigBehaviour.LoadConfig` sinh `MapConfig.AllHouses/AllPoints/AllListPoints` và kho cấu hình có thể lưu bản xuất (`ExportMapConfig.cs`); chưa kiểm tra bản xuất có khác scene hay không, nên coi scene là nguồn dữ liệu và `DropPositions` (vị trí thả booster) là chưa biết.');
  out('7. **Người chơi**: lấy `TurretIndex0` + `GunSpawnPoint` của `Turret<N>` (N theo `MAP_TURRET` của Studio) + camera `LocalPlayer`. Ở M2-K3 turret ở (0, -2, -2); M5-K1 z = 2.62; M6-K1 y = 1.80; M6-K2 y = 2.58, z = 0.71; M7-K3 z = -8.36; còn lại (0, 2.18, 0). Scene có nhiều `TurretSpawnPointObject` được ghi trong JSON (`turrets`), nhưng mọi `FightLevel.TurretIndex` = 0.');
  out('8. **Stairs**: ngưỡng ≥ 3 điểm liên tiếp cùng chiều; đường chỉ có 2-5 điểm nên cầu thang thật ngắn (≤ 2 bậc) không bị bắt. Các node `Asset_Stair`, `Core_Stair_01`, `Stair`, `Ladder` ở bảng 8.1 là gợi ý bổ sung, không chứng minh zombie đi qua.');
  out();
  out('## 10. Phụ lục: toàn bộ nhà theo scene');
  out();
  out('Mỗi nhà: danh sách `tên n [y min..max] d=khoảng cách ngang tới người chơi min-max`. Nhà inactive hiển thị "OFF". Toạ độ từng điểm có trong JSON (`scenes.<id>.houses[].lists.<list>.pts`).');
  out();
  for (const s of scenes) {
    out(`### ${sceneLabel(s)} \`${s.id}\``);
    out();
    out(`Người chơi (mắt) ${s.player ? xyz(s.player.eye) : '?'}, yaw ${s.player ? fx(s.player.yawDeg, 1) : '?'}, sàn turret y ${s.player ? fx(s.player.turretBaseY, 2) : '?'}; số TurretSpawnPointObject ${s.turrets.length}${s.turrets.length > 1 ? ' (' + s.turrets.map((t) => xyz(t.pos)).join(' ') + ')' : ''}.`);
    out();
    const rows = s.houses.map((h) => [`\`${h.list}\``, h.name, h.usedAtRuntime ? (h.active ? 'ON' : 'OFF(self)') : 'OFF(list)', Object.entries(h.lists).map(([k, l]) => (l.n ? `${k} ${l.n} [y ${fx(l.y.min, 1)}..${fx(l.y.max, 1)}] d=${fx(l.eyeDistH.min, 0)}-${fx(l.eyeDistH.max, 0)}` : `${k} 0`)).join('; ')]);
    table(['Danh sách', 'Nhà', 'Active', 'List: số điểm [y] khoảng cách'], rows);
  }
  fs.writeFileSync(outFile, L.join('\n') + '\n');
  console.log(`report: ${L.length} lines -> ${outFile}`);
  return { score, mapRank, byScene };
}

if (!args.includes('--md')) await main();
else writeReport(JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')), OUT_MD);
