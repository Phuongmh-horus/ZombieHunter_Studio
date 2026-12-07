// Compact gameplay geometry for the sim, derived from the pipeline/unity conversions (Unity coordinates, rest pose):
//   data/gameplay/maps/<map>.json  paths per BotType (PathManager.Listwaypoint), reward points, Spawn count per BotType, the player's camera rig
//   data/gameplay/hitboxes.json    per prefab: colliders on the bot / reward / WeakPoint layers in prefab-root space + clip event times the sim needs
//   node pipeline/gameplay/map-geometry.mjs
// Rest pose only: the colliders ride on bones in Unity; the sim keeps them where the bind pose puts them (docs/GAMEPLAY.md, discrepancy G1).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const U = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/unity', p), 'utf8'));
const r4 = (v) => (Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? +v.toFixed(4) : v);
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mulv = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

// ---------- map wwz02
const scene = U('scenes/wwz02_section1.json'), gp = scene.gameplay;
const paths = {};
for (const l of gp.paths) paths[l.botTypeName] = l.wayPoints.map((w) => ({ points: r4(w.points), attackPoints: r4(w.attackPoints || []) }));
const lids = scene.render.objects.filter((o) => /\/SewerWithEffect(?: \(\d+\))?\/NapCong$/.test(o.path));
paths.sewer = lids.map((o, i) => {
  const at = o.matrix.slice(12, 15), route = paths.zombieNorCrawl[i % paths.zombieNorCrawl.length];
  return { ...route, spawn: 'pit', points: [r4(at), ...route.points.slice(1)] };
});
for (const p of paths.zombieNorCrawl) p.spawn = 'pit';
for (const p of paths.ZombieSuicide) {
  p.spawn = 'pit';
  p.kinds = p.points.slice(1).map((point, i) => Math.abs(point[1] - p.points[i][1]) > 0.3 ? 'ramp' : 'walk');
}
const rewardPoints = {};
for (const r of gp.rewardPoints) rewardPoints[r.rewardTypeName] = r.spawnPoints.map((s) => r4(s.points));
const spawnCount = {};
for (const s of gp.spawns) if (s.botType) spawnCount[s.botTypeName || s.botType] = (spawnCount[s.botTypeName || s.botType] || 0) + 1;
const pl = gp.player, head = pl.head.pos, cam = pl.cameraTrans;
const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/gameplay/maps/wwz02.json'), 'utf8')); } catch { return {}; } })();
const map = {
  format: 'zh-map-gameplay', version: 1, map: 'wwz02', source: scene.source,
  head: r4(head), camOffset: r4(qrot([-head[0] * 0, 0, 0, 1].map((v, i) => (i === 3 ? 1 : 0)), [cam.pos[0] - head[0], cam.pos[1] - head[1], cam.pos[2] - head[2]])),
  camPitch0: r4(-(cam.euler[0] > 180 ? cam.euler[0] - 360 : cam.euler[0])), camYaw0: r4(cam.euler[1] > 180 ? cam.euler[1] - 360 : cam.euler[1]),
  paths, rewardPoints, spawnCount,
  flow: {
    opening: { lane: 'right' },
    feature: { botType: 'zombieNorwormanmixClim', zombie: 'bot_zombie_nor_woman_mixTestClim' },
    emerge: { botType: paths.sewer.length ? 'sewer' : 'zombieNorCrawl', zombie: 'bot_zombie_nor_crawl_bikini' },
    pressure: { botType: 'ZombieSuicide', zombie: 'bot_zom_dog_suicide' },
    closing: { botType: 'zombieNornurse', zombie: 'bot_zombie_nor_bikini_Fall' },
    lightmap: 1.5,
    ogre: 'BossOgre', jump: { freeFallAbove: 0 },
  },
  gasTanks: gp.gasTanks || [],
  occluders: prev.occluders || [],   // written by pipeline/gameplay/scene-colliders.mjs
};
fs.mkdirSync(path.join(STUDIO, 'data/gameplay/maps'), { recursive: true });
fs.writeFileSync(path.join(STUDIO, 'data/gameplay/maps/wwz02.json'), JSON.stringify(map) + '\n');

// ---------- hit volumes (bot layer 6, reward 7, WeakPoint 10; Physics.queriesHitTriggers = 1 in ProjectSettings/DynamicsManager.asset, so triggers count)
const LAYERS = { 6: 'body', 7: 'body', 10: 'weak' };
const hit = {};
for (const f of fs.readdirSync(path.join(STUDIO, 'data/unity/models')).filter((n) => n.endsWith('.json'))) {
  const m = U(`models/${f}`), key = path.basename(f, '.json');
  const vols = [];
  const colliders = [...(m.colliders || [])];
  if (key === 'boss_zom_ogre_optimize') colliders.sort((a, b) => Number(b.path.endsWith('/Head_Indicator')) - Number(a.path.endsWith('/Head_Indicator')));
  for (const c of colliders) {
    if (!c.enabled || !(c.layer in LAYERS) || !c.spawnSpace) continue;
    const sp = c.spawnSpace, s = sp.scl || [1, 1, 1], q = sp.rot;
    const center = add(sp.pos, qrot(q, mulv(c.center || [0, 0, 0], s)));
    const kind = LAYERS[c.layer] === 'body' && /\/(Head|neck)$/i.test(c.path) ? 'head' : LAYERS[c.layer];
    if (c.type === 'box') vols.push({ k: 'box', kind, c: r4(center), q: r4(q), h: r4(mulv(c.size, s).map((v) => Math.abs(v) / 2)) });
    else if (c.type === 'sphere') vols.push({ k: 'sphere', kind, c: r4(center), r: r4(c.radius * Math.max(...s.map(Math.abs))) });
    else if (c.type === 'capsule') {
      const axis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]][c.direction || 0], half = Math.max(0, c.height / 2 - c.radius);
      const d = qrot(q, mulv(axis, s).map((v) => v * half));
      vols.push({ k: 'capsule', kind, a: r4(add(center, d.map((v) => -v))), b: r4(add(center, d)), r: r4(c.radius) });
    }
  }
  const events = {};
  for (const clip of Object.values(m.clips || {})) for (const e of clip.events || []) (events[e.functionName] ||= []).push({ clip: clip.name, time: r4(e.time), duration: r4(clip.duration) });
  hit[key] = { source: m.source && (m.source.path || m.source), volumes: vols, events };
}
fs.writeFileSync(path.join(STUDIO, 'data/gameplay/hitboxes.json'), JSON.stringify(hit) + '\n');
console.log(`maps/wwz02.json: ${Object.keys(paths).length} bot types, ${Object.values(paths).reduce((n, l) => n + l.length, 0)} paths; camera offset ${map.camOffset} pitch0 ${map.camPitch0}`);
for (const [k, v] of Object.entries(hit)) console.log(`  ${k}: ${v.volumes.length} volumes (${v.volumes.filter((x) => x.kind === 'weak').length} weak), events ${Object.keys(v.events).join(',') || '-'}`);
