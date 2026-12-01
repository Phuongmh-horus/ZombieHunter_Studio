// THE registration point of Zombie Hunter (imported by src/app/main.jsx and by the exported ad runtime src/playable/entry.js).
// A level of this studio is a scenario document `zh-scenario/1` (docs/CONTRACTS.md section 3); there is no grid: the Core's frame falls back to its default.
import { registerGameAdapter } from '../shared/game-adapter.mjs';
import { compileScenario, plaBaseScenario, MECHANICS, registerMap, registeredMap } from './sim/scenario.mjs';
import { createZhSim } from './sim/sim.mjs';
import { createDirector } from './director.mjs';
import { createZhRenderer } from './render/view.js';
import { zhUiDoc, hudScope } from './hud.mjs';
import { registerUnityAssets } from './render/assets.js';
import { createUnityAssets, unityFilesFor, prefabsFor, vfxFor } from './engine/provider.js';
import { audioFilesFor, soundsFor, AUDIO_EVENTS } from './engine/audio.js';
import { zmeshCodec } from './engine/zmesh-modelopt.js';

registerUnityAssets(({ bank, map, mode, settings }) => createUnityAssets({ bank, map, mode, tier: (settings && settings.quality && settings.quality.assetTier) || undefined }));

let viewport = { w: 412, h: 915 };   // last playable/playtest size: the fire-button zone needs the aspect (shortcut: one shared value; fine while one game view runs at a time)

export function compileLevel(json) {
  const C = compileScenario(json);
  const g = (json && json.Grid) || {};   // Core frame (the editor's flat view and ids); the game itself has no grid
  C.cols = g.Columns || 1; C.rows = g.Rows || 1; C.cell = g.CellSize || 1;
  C.bounds = { minX: -C.cols * C.cell / 2, maxX: C.cols * C.cell / 2, minY: -C.rows * C.cell, maxY: 0 };
  if (json && json.StageId != null) C.id = json.StageId;
  C.presentation = { tutorial: json && json.tutorial, fx: json && json.fx, objective: json && json.objective, camera: { fov: C.geo.fov || 37, ...((json && json.camera) || {}) } };   // WWZ maps: the LocalPlayer camera fov (60) unless the scenario sets one
  return C;
}

export function createSim(C, { seed = 1 } = {}) {
  const sim = createZhSim(C, { seed });
  const dir = createDirector(C.presentation || {});
  const step = sim.step, input = sim.input, snapshot = sim.snapshot;
  sim.step = (dt) => { step(dt); dir.update(sim, dt); };
  sim.input = (e) => input(e && e.type !== 'ui' ? { ...e, aspect: viewport.w / Math.max(1, viewport.h) } : e);
  sim.snapshot = () => { const s = snapshot(); s.events = sim.eventsSince(Math.max(0, s.evSeq - 60)); s.dir = { tut: dir.tut, banner: dir.banner, objective: dir.objective, texts: dir.texts, camera: dir.camera(), flash: dir.flash() }; return s; };
  sim.director = dir;
  return sim;
}

export function createRenderer(ctx) {
  const r = createZhRenderer(ctx);
  const resize = r.resize;
  r.resize = (w, h) => { if (ctx.mode !== 'edit') viewport = { w, h }; resize(w, h); };
  return r;
}

/** exactly the bank files a scenario needs (the exporter packs these): converted map + models once pipeline/unity has produced them */
export async function assetManifest(C, settings = {}, { bank } = {}) {
  if (!bank) return { files: [], reasons: {} };
  const tier = (settings.quality && settings.quality.assetTier) || 'ad';
  const music = !(settings.audio && settings.audio.bgm === false);
  const files = [...new Set([...await unityFilesFor(bank, C.map, tier, prefabsFor(C), vfxFor(C)), ...(await audioFilesFor(bank, tier, soundsFor(C))).filter((p) => music || !/Background_BH1/.test(p))])].sort();
  // the map's scene json goes in slimmed: provenance the runtime never reads (WWZ house lists + prop colliders, already compiled into the map gameplay,
  // baked-off lights, per-object TRS duplicates of the matrix)
  const replace = {};
  for (const p of files) if (p.startsWith('unity/scenes/')) replace[p] = slimScene(await bank.json(p));
  return { files, replace, reasons: Object.fromEntries(files.map((p) => [p, `Unity ${tier}: map ${C.map} + playable prefabs`])) };
}
function slimScene(j) {
  const { colliders, mapConfig, ...gameplay } = j.gameplay || {};
  const { lights, ...render } = j.render;
  render.objects = render.objects.map(({ pos, rot, scl, euler, static: st, lightProbeUsage, castShadows, receiveShadows, ...o }) => o);
  return { ...j, gameplay, render };
}

/** export: a level on a map other than the built-in wwz02 carries that map's gameplay json (`mapGeo`), so the ad needs no map registry */
export async function exportLevel(json, { bank } = {}) {
  const id = json && json.map;
  if (!id || id === 'wwz02') { if (json) delete json.mapGeo; return json; }
  let m = registeredMap(id);
  if (!m && bank && bank.has && bank.has(`gameplay/maps/${id}.json`)) { m = await bank.json(`gameplay/maps/${id}.json`); registerMap(id, m); }   // CLI exports: no studio registry
  if (m) { const { pathSource, occluderSource, rewardPointsSource, camera, source, ...geo } = m; json.mapGeo = geo; }   // provenance stays in the studio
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
const BOT_LABEL = { zombieNorsuit: 'Zombie vest', zombieNornurse: 'Nurse', zombieNornursemix: 'Nurse mix', zombieNorwormanmixClim: 'Zombie leo', zombieNorCrawl: 'Zombie bò', ZombieSuicide: 'Tự sát/chó', BossChainsaw: 'Boss cưa', BossOgre: 'Boss Ogre' };
const REWARD_LABEL = { RapidFire: 'Vật phẩm: Bắn nhanh', ChangeMachineGun: 'Vật phẩm: Đổi súng', ChangeRocket: 'Vật phẩm: Tên lửa' };
const sceneSeam = {
  entries(level) {
    const C = compileScenario(level), out = [];
    Object.entries(C.geo.rewardPoints).forEach(([type, lists], i) => out.push({ kind: 'reward', id: i + 1, type, label: REWARD_LABEL[type] || type, group: 'Vật phẩm', pos: lists[0][0].slice(), rot: [0, 0, 0], scale: [1, 1, 1], size: [0.8, 0.8, 0.8], offset: [0, 0.4, 0], scalable: false, color: '#ffd34d' }));
    // zombie spawn points: the first point of each route of the bot types this scenario sends (moving one writes level.layout.spawns)
    const used = [...new Set((level.rounds || []).flatMap((r) => (r.bots || []).filter((b) => !b.off).map((b) => b.botType)))].filter((ty) => C.geo.paths[ty]);
    let n = 0;
    for (const ty of used) C.geo.paths[ty].forEach((route, i) => { n++; out.push({ kind: 'spawn', id: n, type: ty, route: i, label: `${BOT_LABEL[ty] || ty} · đường ${i + 1}`, group: 'Điểm ra zombie', pos: route.points[0].slice(), rot: [0, 0, 0], scale: [1, 1, 1], size: [0.6, 1.8, 0.6], offset: [0, 0.9, 0], scalable: false, color: '#ff5a4a' }); });
    out.push({ kind: 'player', id: 0, label: 'Camera người chơi (cố định theo scene Unity)', group: 'Người chơi', pos: C.geo.eye.slice(), rot: [-C.geo.pitch0, C.geo.forwardYaw, 0], scale: [1, 1, 1], size: [0.4, 0.4, 0.6], offset: [0, 0, 0], scalable: false, color: '#4ade80' });
    return out;
  },
  transformEntry(level, key, patch) {
    const [kind, id] = key.split(':');
    if (kind === 'spawn' && patch.pos) {
      const e = sceneSeam.entries(level).find((x) => x.kind === 'spawn' && x.id === +id);
      if (e) { level.layout = level.layout || {}; level.layout.spawns = { ...(level.layout.spawns || {}), [`${e.type}:${e.route}`]: patch.pos.slice() }; }
      return;
    }
    if (kind !== 'reward' || !patch.pos) return;
    const type = Object.keys(compileScenario(level).geo.rewardPoints)[+id - 1];
    if (!type) return;
    level.layout = level.layout || {}; level.layout.rewardPoints = { ...(level.layout.rewardPoints || {}), [type]: patch.pos.slice() };
  },
  groundY: 0,
};

export const zhAdapter = {
  id: 'zombie-hunter',
  compileLevel, createSim, createRenderer, assetManifest, validateLevel, exportLevel,
  levelName: (json) => (json && (json.DraftName || json.name || json.id)) || 'Kịch bản',
  levelId: (json) => (json && json.StageId != null ? `stage_${json.StageId}` : String((json && json.id) || 'scenario').replace(/[^\w-]+/g, '-')),
  docPaths: [],
  defaultSettings: () => ({}),
  // the camera is the Unity pose of each map (+ the scenario's fov, ObjectInspector 'player'): one project-wide settings.camera cannot fit every map,
  // so the studio only looks through it (renderer.gameCamera) and never writes it (docs/adr/0002)
  camera: { readOnly: true },
  ui: { defaultDoc: zhUiDoc, hud: (snap, game) => hudScope(snap, snap && snap.dir, game && game.compiled, game && game.settings), sample: hudScope(null) },
  playtestStats: (snap) => [
    { icon: 'target', label: 'Kills', value: `${snap.kills}/${snap.total}` },
    { icon: 'heart', label: 'HP', value: `${Math.round(snap.hp)}/${snap.hpMax}` },
    { icon: 'clock', label: 'Round', value: `${snap.round + 1}/${snap.rounds}` },
  ],
  mechanics: MECHANICS,
  scene: sceneSeam,
  audioEvents: AUDIO_EVENTS,
  // Model Lab (src/shared/modelopt): settings.modelDetail reduces the production meshes of the ad / production tiers; the studio adds models() (src/game/studio.js)
  modelOptimize: { codec: zmeshCodec, resolve: async (bank, id) => `unity/production/meshes/${id}.zmesh`, budgets: { zombie: { tris: 6000 }, weapon: { tris: 8000 }, pickup: { tris: 4000 }, map: { tris: 12000 } } },
  hasItem: (level, kind, id) => (kind === 'spawn' ? sceneSeam.entries(level).some((e) => e.kind === 'spawn' && e.id === +id)
    : kind !== 'reward' || +id >= 1 && +id <= Object.keys(compileScenario(level).geo.rewardPoints).length),
  newLevel: () => plaBaseScenario(),
};
registerGameAdapter(zhAdapter);
/** alias kept for src/game/studio.js and the gameSwap build plugin */
export const starterAdapter = zhAdapter;
