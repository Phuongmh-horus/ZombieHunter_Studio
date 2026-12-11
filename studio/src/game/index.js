// THE registration point of Zombie Hunter (imported by src/app/main.jsx and by the exported ad runtime src/playable/entry.js).
// A level of this studio is a scenario document `zh-scenario/1` (docs/CONTRACTS.md section 3); there is no grid: the Core's frame falls back to its default.
import { registerGameAdapter } from '../shared/game-adapter.mjs';
import { compileScenario, plaBaseScenario, MECHANICS, registerMap, registeredMap, MAX_LIGHTS, LIGHT_DEFAULT } from './sim/scenario.mjs';
import { setWaypoint, addWaypoint, removeWaypoint, copyRoute, MIN_WAYPOINTS } from './sim/routes.mjs';
import PLA from '../../data/gameplay/pla.json' with { type: 'json' };
import { createZhSim } from './sim/sim.mjs';
import { routeLane, routeTypeName } from './sim/playable-routes.mjs';
import { createDirector } from './director.mjs';
import { bossWorldOcclusion, createZhRenderer } from './render/view.js';
import { zhUiDoc, hudScope, HUD_PREVIEW, linkAmmoHex } from './hud.mjs';
import { registerUnityAssets } from './render/assets.js';
import { createUnityAssets, DEFAULT_TIER, TIERS, unityFilesFor, prefabsFor, vfxFor } from './engine/provider.js';
import { activeSoundKeys, audioFilesFor, AUDIO_EVENTS, soundAssets } from './engine/audio.js';
import { zmeshCodec } from './engine/zmesh-modelopt.js';

registerUnityAssets(({ bank, map, mode, settings, compiled }) => createUnityAssets({ bank, map, mode, compiled, tier: (settings && settings.quality && settings.quality.assetTier) || undefined }));

let viewport = { w: 412, h: 915 };   // last playable/playtest size: the fire-button zone needs the aspect (shortcut: one shared value; fine while one game view runs at a time)

export function compileLevel(json) {
  const C = compileScenario(json);
  const g = (json && json.Grid) || {};   // Core frame (the editor's flat view and ids); the game itself has no grid
  C.cols = g.Columns || 1; C.rows = g.Rows || 1; C.cell = g.CellSize || 1;
  C.bounds = { minX: -C.cols * C.cell / 2, maxX: C.cols * C.cell / 2, minY: -C.rows * C.cell, maxY: 0 };
  if (json && json.StageId != null) C.id = json.StageId;
  C.presentation = { hud: json && json.hud, targetRing: json && json.targetRing, tutorial: json && json.tutorial, fx: json && json.fx, effects: json && json.effects, objective: json && json.objective, camera: { fov: C.geo.fov || 37, ...((json && json.camera) || {}) } };   // WWZ maps: the LocalPlayer camera fov (60) unless the scenario sets one
  return C;
}

export function createSim(C, { seed = 1 } = {}) {
  const sim = createZhSim(C, {
    seed,
    getAspect: () => viewport.w / Math.max(1, viewport.h),
    worldOccludes: (from, to) => bossWorldOcclusion.get(C)?.(from, to),
  });
  const dir = createDirector(C.presentation || {});
  const step = sim.step, input = sim.input, snapshot = sim.snapshot;
  sim.step = (dt) => { step(dt); dir.update(sim, dt); };
  sim.input = (e) => input(e && e.type !== 'ui' ? { ...e, aspect: viewport.w / Math.max(1, viewport.h) } : e);
  const ringKills = (C.presentation && C.presentation.tutorial && C.presentation.tutorial.enabled !== false && C.presentation.tutorial.ringKills) | 0;   // playable 2: a red ring marks the nearest zombie for the first kills
  sim.snapshot = () => {
    const s = snapshot(); s.events = sim.eventsSince(Math.max(0, s.evSeq - 60)); s.dir = { tut: dir.tut, banner: dir.banner, objective: dir.objective, texts: dir.texts };
    if (ringKills && s.totalKills < ringKills && !s.frozen && !s.cutscene && s.phase === 'play') {
      let best = null, bd = Infinity;
      for (const z of s.zombies) { if (z.state === 'dead' || z.state === 'gone' || z.hidden || z.boss) continue; const d = Math.hypot(z.pos[0] - s.eye[0], z.pos[2] - s.eye[2]); if (d < bd) { bd = d; best = z; } }
      if (best) s.dir.target = best.id;
    }
    return s;
  };
  if (C.presentation?.tutorial?.enabled && C.presentation.tutorial.prime) sim.step(0.02);
  sim.director = dir;
  return sim;
}

export function createRenderer(ctx) {
  const r = createZhRenderer(ctx);
  const resize = r.resize;
  r.resize = (w, h) => { if (ctx.mode !== 'edit' && !ctx.settings?.scenePreview) viewport = { w, h }; resize(w, h); };
  return r;
}

/** exactly the bank files a scenario needs (the exporter packs these): converted map + models once pipeline/unity has produced them */
export async function assetManifest(C, settings = {}, { bank } = {}) {
  if (!bank) return { files: [], reasons: {} };
  const tier = (settings.quality && settings.quality.assetTier) || DEFAULT_TIER;
  const tr = C.presentation && C.presentation.targetRing, ringDoc = typeof tr === 'string' && bank.has(tr) ? await bank.json(tr) : null;
  const marks = ringDoc ? [tr, ...Object.values(ringDoc.files).map((f) => `unity/${f.file}`)].filter((f) => bank.has(f)) : [];   // the red target rings of the renderer (view.js): a document naming the files, as fxui.json does
  const soundOverrides = C.presentation?.effects?.sounds;
  const soundKeys = activeSoundKeys(C, settings, soundOverrides);
  const files = [...new Set([...marks, ...await unityFilesFor(bank, C.map, tier, prefabsFor(C), vfxFor(C).filter((id) => C.presentation?.effects?.particles?.[id]?.enabled !== false)), ...await audioFilesFor(bank, tier, soundKeys, soundOverrides)])].sort();
  // the map's scene json goes in slimmed: provenance the runtime never reads (WWZ house lists + prop colliders, already compiled into the map gameplay,
  // baked-off lights, per-object TRS duplicates of the matrix)
  const replace = {};
  for (const p of files) {
    if (p.startsWith('unity/scenes/')) replace[p] = slimScene(await bank.json(p));
    if (p.startsWith('unity/vfx/')) replace[p] = slimVfx(await bank.json(p));
    if (p.startsWith('unity/models/')) {
      const { colliders, behaviours, components, warnings, ...model } = await bank.json(p);
      replace[p] = model;
    }
  }
  if (files.includes('unity/audio.json')) replace['unity/audio.json'] = slimAudio(await bank.json('unity/audio.json'), new Set(soundAssets(soundKeys, soundOverrides)), tier);
  return { files, replace, reasons: Object.fromEntries(files.map((p) => [p, `Unity ${tier}: map ${C.map} + playable prefabs`])) };
}
/** the audio index goes in slimmed: only the clips this scenario plays, only the tier it ships (the runtime reads `id` and `tiers[tier].file`; sources, importer settings, usedBy stay in the studio) */
function slimAudio(meta, ids, tier) {
  return { format: meta.format, version: meta.version, clips: meta.clips.filter((c) => ids.has(c.id)).map((c) => ({ id: c.id, duration: c.duration, tiers: Object.fromEntries(Object.entries(c.tiers).filter(([k]) => k === tier).map(([k, v]) => [k, { file: v.file }])) })) };
}
// Keep the particle modules read by the renderer and the first material bound to each system.
function slimVfx({ nodes, systems, materials, textures }) {
  const used = new Set();
  const modules = ['InitialModule', 'ShapeModule', 'EmissionModule', 'ColorModule', 'SizeModule',
    'RotationModule', 'VelocityModule', 'ForceModule', 'ClampVelocityModule', 'UVModule'];
  const packed = systems.map(({ name, node, renderer, startDelay, triggerDelay, duration, simulationSpeed, looping, modules: source }) => {
    if (renderer?.enabled) used.add(renderer.materials?.[0]);
    return { name, node, renderer, startDelay, triggerDelay, duration, simulationSpeed, looping,
      modules: Object.fromEntries(modules.filter((key) => source[key] && (key === 'InitialModule' || source[key].enabled)).map((key) => [key, source[key]])) };
  });
  const mats = {}, tex = {};
  for (const id of used) {
    if (!materials[id]) continue;
    const { shader, colors, textures: maps } = materials[id];
    const main = maps?._MainTex;
    mats[id] = { shader: { name: shader.name }, colors, textures: main && { _MainTex: main } };
    if (main && textures[main.tex]) tex[main.tex] = textures[main.tex];
  }
  return { nodes, systems: packed, materials: mats, textures: tex };
}
function slimScene(j) {
  const { weaponRig, weapons } = j.gameplay || {};
  const { ambient, cameras, fog, lightmaps, lightmapScale, materials, objects, skyboxMaterialId, textures } = j.render;
  const render = { ambient, cameras, fog, lightmaps, lightmapScale, materials, skyboxMaterialId, textures };
  render.objects = objects.map(({ pos, rot, scl, euler, static: st, lightProbeUsage, castShadows, receiveShadows, ...o }) => o);
  return { format: j.format, version: j.version, id: j.id, project: j.project, gameplay: { weaponRig, weapons }, render };
}

/** export: a level on a map other than the built-in wwz02 carries that map's gameplay json (`mapGeo`), so the ad needs no map registry */
export async function exportLevel(json, { bank } = {}) {
  if (json) delete json.presetSource;   // studio bookkeeping (Library › preset it came from), never shipped
  const id = json && json.map;
  if (!id || id === 'wwz02') { if (json) delete json.mapGeo; return json; }
  let m = registeredMap(id);
  if (!m && bank && bank.has && bank.has(`gameplay/maps/${id}.json`)) { m = await bank.json(`gameplay/maps/${id}.json`); registerMap(id, m); }   // CLI exports: no studio registry
  if (m) {
    const { camera, ...geo } = m;
    const C = compileScenario({ ...json, mapGeo: m });
    const used = new Set(['zombieNornurse', ...C.rounds.flatMap((r) => r.bots.map((b) => b.botType))]);
    json.mapGeo = {
      map: m.map, head: m.head, camOffset: m.camOffset, camPitch0: m.camPitch0, camYaw0: m.camYaw0, fov: m.fov, near: camera?.near,
      paths: Object.fromEntries(Object.entries(geo.paths).filter(([type]) => used.has(type)).map(([type, list]) => [type, list.map((r) => {
        const p = C.mech.terrain.enabled && r.terrain ? { ...r, ...r.terrain } : r;
        return { points: p.points, attackPoints: p.attackPoints, ...(C.mech.terrain.enabled ? { spawn: p.spawn, kinds: p.kinds } : {}) };
      })])),
      flow: C.mech.terrain.enabled ? m.flow : undefined, spawnCount: m.spawnCount, rewardPoints: m.rewardPoints,
      occluders: m.occluders?.map(({ node, ...o }) => o),
    };
  }   // near: LocalPlayer FPCamera (0.1 on WWZ maps)   // provenance stays in the studio
  return json;
}

export function validateLevel(json) {
  const errors = [], warnings = [];
  if (!json || json.format !== 'zh-scenario') errors.push({ code: 'NOT_SCENARIO', message: 'không phải tài liệu kịch bản zh-scenario', path: 'format' });
  else {
    if (!Array.isArray(json.rounds) || !json.rounds.length) errors.push({ code: 'NO_ROUNDS', message: 'kịch bản không có đợt (round) nào', path: 'rounds' });
    (json.rounds || []).forEach((r, i) => {
      const n = (r.bots || []).filter((b) => !b.off && !b.notCount).reduce((s, b) => s + (b.quantity | 0), 0);
      if (!n) errors.push({ code: 'EMPTY_ROUND', message: `đợt ${i + 1} không có zombie nào được tính để thắng`, path: `rounds.${i}.bots` });
    });
    try { compileScenario(json); } catch (e) { errors.push({ code: 'COMPILE', message: e.message, path: '' }); }
  }
  return { ok: !errors.length, errors, warnings };
}

// Scene view seam (docs/SCENE.md): the player camera and the pickup spawn points; moving a pickup writes level.layout.rewardPoints (one undo step).
const REWARD_LABEL = { RapidFire: 'Vật phẩm: Bắn nhanh', ChangeMachineGun: 'Vật phẩm: Đổi súng', ChangeRocket: 'Vật phẩm: Tên lửa' };
const REWARD_LABEL_EN = { RapidFire: 'Pickup: Rapid fire', ChangeMachineGun: 'Pickup: Switch gun', ChangeRocket: 'Pickup: Rocket' };
const rewardTypeOf = (key) => PLA.rewards[key] && PLA.rewards[key].rewardType;
const usedRewardTypes = (level) => new Set((level.rounds || []).flatMap((r) => (r.rewards || []).filter((b) => !b.off).map((b) => rewardTypeOf(b.reward))));
const sceneSeam = {
  entries(level, lang = 'vi') {
    const say = (vi, en) => lang === 'en' ? en : vi;
    const C = compileScenario(level), out = [], usedR = usedRewardTypes(level);
    Object.entries(C.geo.rewardPoints).forEach(([type, lists], i) => { if (usedR.has(type)) out.push({ kind: 'reward', id: i + 1, type, label: say(REWARD_LABEL[type], REWARD_LABEL_EN[type]) || type, group: say('Vật phẩm', 'Pickups'), pos: lists[0][0].slice(), rot: [0, 0, 0], scale: [1, 1, 1], size: [0.8, 0.8, 0.8], offset: [0, 0.4, 0], scalable: false, color: '#ffd34d' }); });
    const used = [...new Set(C.rounds.flatMap((r) => r.bots.filter((b) => b.quantity > 0).map((b) => b.botType)))];
    let n = 0, w = 0;
    for (const type of used) {
      const routes = C.geo.paths[type] || [];
      for (const [index, route] of routes.entries()) {
        const src = route.src ?? index;
        const group = `${routeTypeName(type, lang)} · ${say('Tuyến', 'Route')} ${index + 1}`;
        const lane = routeLane(route.points[0], C.geo);
        const waves = C.rounds.flatMap((round, r) => round.bots.some((b) => b.quantity > 0 && b.botType === type &&
          (!b.lane || b.lane === lane || !routes.some((p) => routeLane(p.points[0], C.geo) === b.lane))) ? [r + 1] : []);
        const use = waves.length ? `${say('Dùng ở đợt', 'Used in waves')} ${waves.join(', ')}.` : say('Tuyến dự phòng. Đợt hiện tại ưu tiên hướng khác.', 'Fallback route. The current wave prioritizes another direction.');
        const common = { type, route: src, group, collapsed: true, rot: [0, 0, 0], scale: [1, 1, 1], scalable: false };
        out.push({ ...common, kind: 'spawn', id: ++n, label: say('Điểm xuất hiện', 'Spawn point'), pos: route.points[0].slice(),
          description: `${group}. ${say('Zombie xuất hiện tại đây.', 'Zombies spawn here.')} ${use}`, size: [0.6, 1.8, 0.6], offset: [0, 0.9, 0], color: '#ff5a4a', removable: routes.length > 1 });
        const count = route.points.length - 1;
        route.points.slice(1).forEach((pos, k) => {
          const final = k + 1 === count;
          const label = `${say('Điểm', 'Waypoint')} ${k + 1}${final ? (route.attackPoints?.length ? say(' · hết tuyến tiếp cận', ' · end of approach') : say(' · tấn công', ' · attack')) : ''}`;
          out.push({ ...common, kind: 'waypoint', id: ++w, index: k + 1, count, label, description: `${group}. ${label}. ${use}`,
            pos: pos.slice(), size: [0.4, 0.4, 0.4], offset: [0, 0.2, 0], color: '#5ad1ff', removable: count > MIN_WAYPOINTS });
        });
      }
    }
    // movable lights (doc.lighting.lights, render/lighting.js): realtime point lights for the zombies, the gun and the pickups
    C.lighting && C.lighting.lights.forEach((l, i) => out.push({ kind: 'light', id: i + 1, label: `${say('Đèn', 'Light')} ${i + 1}`, group: say('Ánh sáng', 'Lighting'), pos: l.pos.slice(), rot: [0, 0, 0], scale: [1, 1, 1], size: [0.4, 0.4, 0.4], offset: [0, 0, 0], scalable: false, color: l.color, removable: true }));
    C.props.forEach((pos, i) => {
      const barrel = C.propBarrels[i];
      const label = barrel ? say('Thùng dầu', 'Oil barrel') : say('Bình gas', 'Gas cylinder');
      out.push({ kind: 'prop', id: i + 1, barrel, label: `${label} ${i + 1}`, group: say('Vật thể nổ', 'Explosive props'), pos: pos.slice(), description: say('Bắn để nổ, kéo để đổi vị trí hoặc nhấn Del để xóa khỏi kịch bản.', 'Shoot to detonate, drag to move, or press Delete to remove from the scenario.'), rot: [0, 0, 0], scale: [1, 1, 1], size: barrel ? [0.6, 0.95, 0.6] : [0.5, 1.2, 0.5], offset: [0, barrel ? 0.48 : 0.6, 0], scalable: false, removable: true, color: '#f8a344' });
    });
    out.push({ kind: 'player', id: 0, label: say('Camera người chơi (cố định theo cảnh Unity)', 'Player camera (fixed to the Unity scene)'), group: say('Người chơi', 'Player'), pos: C.geo.eye.slice(), rot: [-C.geo.pitch0, C.geo.forwardYaw, 0], scale: [1, 1, 1], size: [0.4, 0.4, 0.6], offset: [0, 0, 0], scalable: false, color: '#4ade80' });
    return out;
  },
  transformEntry(level, key, patch) {
    const [kind, id] = key.split(':');
    if (kind === 'spawn' && patch.pos) {
      const e = sceneSeam.entries(level).find((x) => x.kind === 'spawn' && x.id === +id);
      if (!e) return;
      level.layout = level.layout || {};
      if (typeof e.route === 'string') { const add = level.layout.routesAdd[e.type].map((r) => ({ ...r })); add[+e.route.slice(1)].start = patch.pos.slice(); level.layout.routesAdd = { ...level.layout.routesAdd, [e.type]: add }; }
      else level.layout.spawns = { ...(level.layout.spawns || {}), [`${e.type}:${e.route}`]: patch.pos.slice() };
      return;
    }
    if (kind === 'waypoint' && patch.pos) {
      const e = sceneSeam.entries(level).find((x) => x.kind === 'waypoint' && x.id === +id);
      if (e) setWaypoint(level, e.type, e.route, e.index, patch.pos);
      return;
    }
    if (kind === 'light' && patch.pos) {
      const l = level.lighting && level.lighting.lights && level.lighting.lights[+id - 1];
      if (l) l.pos = patch.pos.slice();
      return;
    }
    if (kind === 'prop' && patch.pos) {
      const props = compileScenario(level).props;
      if (!props[+id - 1]) return;
      level.layout ||= {};
      props[+id - 1] = patch.pos.slice();
      level.layout.explosives = props;
      return;
    }
    if (kind !== 'reward' || !patch.pos) return;
    const type = Object.keys(compileScenario(level).geo.rewardPoints)[+id - 1];
    if (!type) return;
    level.layout = level.layout || {}; level.layout.rewardPoints = { ...(level.layout.rewardPoints || {}), [type]: patch.pos.slice() };
  },
  // ---- game-side edit operations (Scene seam leaves add / delete to the game, docs/SCENE.md section 8); all edit `level` IN PLACE, the caller records one undo step
  /** a spawn: removes its route from this scenario (never the last one of a type); a pickup: this scenario stops spawning that pickup type. true = changed */
  remove(level, key) {
    const e = sceneSeam.entries(level).find((x) => `${x.kind}:${x.id}` === key);
    if (!e) return false;
    if (e.kind === 'spawn') {
      if (!e.removable) return false;
      level.layout = level.layout || {};
      level.layout.routesOff = [...new Set([...(level.layout.routesOff || []), `${e.type}:${e.route}`])];
      return true;
    }
    if (e.kind === 'waypoint') return removeWaypoint(level, e.type, e.route, e.index);
    if (e.kind === 'prop') {
      level.layout ||= {};
      const C = compileScenario(level);
      level.layout.explosives = C.props.filter((_, i) => i !== e.id - 1);
      level.layout.explosiveBarrels = C.propBarrels.filter((_, i) => i !== e.id - 1);
      level.mechanics ||= {};
      level.mechanics.gasProps = { ...level.mechanics.gasProps, count: level.layout.explosives.length };
      return true;
    }
    if (e.kind === 'light') { level.lighting.lights.splice(e.id - 1, 1); return true; }
    if (e.kind === 'reward') {
      for (const r of level.rounds || []) for (const b of r.rewards || []) if (rewardTypeOf(b.reward) === e.type) b.off = true;
      return true;
    }
    return false;
  },
  /** a spawn: a new route that copies this one and starts 1.5 m to its side; returns the new entry key or null */
  duplicate(level, key) {
    const e = sceneSeam.entries(level).find((x) => `${x.kind}:${x.id}` === key);
    if (e && e.kind === 'waypoint') {   // a new waypoint right after this one
      const at = addWaypoint(level, e.type, e.route, e.index);
      const ne = at && sceneSeam.entries(level).find((x) => x.kind === 'waypoint' && x.type === e.type && x.route === e.route && x.index === at);
      return ne ? `waypoint:${ne.id}` : null;
    }
    if (e && e.kind === 'light') {   // a copy 1.5 m to the side
      const L = level.lighting.lights, src = L[e.id - 1];
      if (!src || L.length >= MAX_LIGHTS) return null;
      L.push({ ...src, pos: [src.pos[0] + 1.5, src.pos[1], src.pos[2]] });
      return `light:${L.length}`;
    }
    if (!e || e.kind !== 'spawn') return null;
    level.layout = level.layout || {};
    const add = { ...(level.layout.routesAdd || {}) }, list = [...(add[e.type] || [])];
    const from = typeof e.route === 'string' ? list[+e.route.slice(1)].from : e.route;
    list.push({ from, start: [e.pos[0] + 1.5, e.pos[1], e.pos[2]] });
    add[e.type] = list; level.layout.routesAdd = add;
    copyRoute(level, e.type, e.route, `a${list.length - 1}`);   // the copy keeps the waypoints the source route has been given
    const ne = sceneSeam.entries(level).find((x) => x.kind === 'spawn' && x.type === e.type && x.route === `a${list.length - 1}`);
    return ne ? `spawn:${ne.id}` : null;
  },
  /** pickup types a scenario can add (not spawned yet) -> [{ key, type, label }] */
  addableRewards(level) {
    const used = usedRewardTypes(level);
    const keys = Object.keys(PLA.rewards).filter((k) => !used.has(rewardTypeOf(k))), shared = (k) => keys.filter((x) => rewardTypeOf(x) === rewardTypeOf(k)).length > 1;
    return keys.map((k) => ({ key: k, type: rewardTypeOf(k), label: (REWARD_LABEL[rewardTypeOf(k)] || k) + (shared(k) ? ` (${k})` : '') }));   // two PLA pickups share ChangeMachineGun
  },
  /** spawn pickup `rewardKey` once in round 1 (an `off` entry of it is switched back on); returns its entry key */
  addReward(level, rewardKey) {
    const r0 = (level.rounds || [])[0];
    if (!r0 || !PLA.rewards[rewardKey]) return null;
    r0.rewards = r0.rewards || [];
    const old = (level.rounds || []).flatMap((r) => r.rewards || []).find((b) => b.reward === rewardKey);
    if (old) old.off = false; else r0.rewards.push({ reward: rewardKey, quantity: 1, interval: 0, wait: 1, onKill: null, off: false });
    const e = sceneSeam.entries(level).find((x) => x.kind === 'reward' && x.type === rewardTypeOf(rewardKey));
    return e ? `reward:${e.id}` : null;
  },
  /** a new movable light between the player and the first zombie spawn point, 2 m up; returns its entry key or null (the limit is MAX_LIGHTS) */
  addLight(level) {
    const C = compileScenario(level), L = (level.lighting && level.lighting.lights) || [];
    if (L.length >= MAX_LIGHTS) return null;
    const first = Object.values(C.geo.paths).flat()[0], to = first ? first.points[0] : [C.geo.eye[0], C.geo.eye[1], C.geo.eye[2] + 10];
    const pos = [(C.geo.eye[0] + to[0]) / 2, C.geo.eye[1] + 0.5, (C.geo.eye[2] + to[2]) / 2].map((v) => +v.toFixed(2));
    level.lighting = { ...(level.lighting || {}), lights: [...L, { pos, color: LIGHT_DEFAULT.color, intensity: LIGHT_DEFAULT.intensity, range: LIGHT_DEFAULT.range }] };
    return `light:${level.lighting.lights.length}`;
  },
  groundY: 0,
};

export const zhAdapter = {
  id: 'zombie-hunter',
  compileLevel, createSim, createRenderer, assetManifest, validateLevel, exportLevel,
  levelName: (json) => (json && (json.DraftName || json.name || json.id)) || 'Kịch bản',
  levelId: (json) => (json && json.StageId != null ? `stage_${json.StageId}` : String((json && json.id) || 'scenario').replace(/[^\w-]+/g, '-')),
  docPaths: [],
  defaultSettings: () => ({ quality: { assetTier: DEFAULT_TIER } }),
  // the camera is the Unity pose of each map (+ the scenario's fov, ObjectInspector 'player'): one project-wide settings.camera cannot fit every map,
  // so the studio only looks through it (renderer.gameCamera) and never writes it (docs/adr/0002)
  camera: { readOnly: true },
  ui: { defaultDoc: (level) => zhUiDoc(level), finalize: linkAmmoHex, hud: (snap, game) => hudScope(snap, snap && snap.dir, game && game.compiled, game && game.settings), sample: hudScope(null), preview: HUD_PREVIEW,
    previewDefaults: (level) => level?.hud === 'p2'
      ? { __applyWhen: true, hudP2: true, buttonMode: false, arOn: true, tutFastReload: true, dimOn: true }
      : { __applyWhen: true, hudP2: false, missileOn: !!level?.mechanics?.missileSupport?.enabled } },
  playtestStats: (snap) => [
    { icon: 'target', label: 'Kills', labelKey: 'pt.stat.kills', value: `${snap.killsAll ?? snap.kills}/${snap.totalAll ?? snap.total}` },   // the whole match, as the HUD kill bar (not just the current round)
    { icon: 'heart', label: 'HP', labelKey: 'pt.stat.hp', value: `${Math.round(snap.hp)}/${snap.hpMax}` },
    { icon: 'clock', label: 'Round', labelKey: 'pt.stat.round', value: `${snap.round + 1}/${snap.rounds}` },
  ],
  mechanics: MECHANICS,
  scene: sceneSeam,
  audioEvents: AUDIO_EVENTS,
  // Model Lab (src/shared/modelopt): settings.modelDetail / modelGlobal reduce the production meshes of the ad / production tiers. models() lists them from gameplay/meshes.json when
  // the bank holds it (the command line exporter reads data/ from disk, so a global setting reaches every model there too); the studio replaces it with the imported list (src/game/studio.js)
  modelOptimize: {
    codec: zmeshCodec, resolve: async (bank, id, settings) => {
      const tier = settings && !starterAdapter.isFullQualityAsset?.(`unity/production/meshes/${id}.zmesh`) ? (TIERS[settings.quality?.assetTier] || TIERS[DEFAULT_TIER])[0] : 'production';
      const file = `unity/${tier}/meshes/${id}.zmesh`;
      const lite = `unity/lite/meshes/${id}.zmesh`;
      return !settings && !bank.has(file) && bank.has(lite) ? lite : file;
    }, budgets: { zombie: { tris: 6000 }, weapon: { tris: 8000 }, pickup: { tris: 4000 }, map: { tris: 12000 } },
    models: ({ assets } = {}) => {
      const raw = assets && assets.bank && assets.bank.files && assets.bank.files.get('gameplay/meshes.json');
      try { return raw ? JSON.parse(new TextDecoder().decode(raw)).map((m) => ({ id: m.id, kind: m.kind, label: m.label })) : []; } catch (e) { return []; }
    },
  },
  hasItem: (level, kind, id) => (kind === 'light' ? !!(level.lighting && level.lighting.lights && level.lighting.lights[+id - 1]) : kind === 'spawn' || kind === 'waypoint' || kind === 'prop' ? sceneSeam.entries(level).some((e) => e.kind === kind && e.id === +id)
    : kind !== 'reward' || +id >= 1 && +id <= Object.keys(compileScenario(level).geo.rewardPoints).length),
  newLevel: () => plaBaseScenario(),
};
registerGameAdapter(zhAdapter);
/** alias kept for src/game/studio.js and the gameSwap build plugin */
export const starterAdapter = zhAdapter;
