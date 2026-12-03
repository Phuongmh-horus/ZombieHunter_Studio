// The shipped scenario presets (docs/SCENARIOS.md): pure builders over the PLA base, written to data/levels/<n>.json.
//   node pipeline/scenarios/build.mjs            write the levels
//   node pipeline/scenarios/build.mjs --check    play each with bots of 3 skills + an idle player and print the outcome table (no writes)
// Only real mechanics: PLA BotConfig/RewardConfig fields, WWZ switches, the sample's soft lose. Presentation (tutorial, fx, camera, objective) never changes the sim.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plaBaseScenario, compileScenario, registerMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { p2Elements, HUD2_ASSETS, HUD2_NINE } from '../../src/game/hud2.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// every converted map is known to the sim here (the studio registers them at startup, src/game/studio.js)
for (const f of fs.readdirSync(path.join(STUDIO, 'data/gameplay/maps'))) if (/^wwz\d+_s\d+\.json$/.test(f)) registerMap(f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/gameplay/maps', f), 'utf8')));
const NURSE = 'bot_zombie_nor_nurse', BIGHAND = 'bot_zom_bighand';
const bot = (zombie, botType, quantity, wait, interval, extra = {}) => ({ zombie, botType, quantity, wait, interval, onKill: null, notCount: false, off: false, ...extra });
const reward = (key, wait, extra = {}) => ({ reward: key, quantity: 1, interval: 0, wait, onKill: null, off: false, ...extra });
const RAPID = 'powerup_reward_hitable';

// Core frame metadata (the game ignores it; the Core shell and its mock-game suites read Grid): the starter's sizes
const FRAMES = [{ Columns: 11, Rows: 23, CellSize: 1 }, { Columns: 9, Rows: 17, CellSize: 1 }, { Columns: 13, Rows: 29, CellSize: 1 }, { Columns: 11, Rows: 23, CellSize: 1 }, { Columns: 9, Rows: 17, CellSize: 1 }, { Columns: 13, Rows: 29, CellSize: 1 }];
const CORE_FRAME = Object.fromEntries(Array.from({ length: 3 }, (_, i) => [i + 1, FRAMES[i % FRAMES.length]]));

function make(id, n, name, fn) {
  const d = plaBaseScenario();
  d.id = id; d.name = name;
  fn(d);
  // ADR 0005: a rule only shows text; screen effects (shake, blood sprites, glass) are what PLA plays, in the renderer. Rules left without an action go.
  if (d.fx && d.fx.rules) d.fx.rules = d.fx.rules.map((r) => ({ ...r, do: (r.do || []).filter((a) => a.kind === 'banner') })).filter((r) => r.do.length);
  return { n, doc: { StageId: n, DraftName: name, Grid: CORE_FRAME[n] || CORE_FRAME[1], ...d } };
}

// KICHBAN.md (WWZ/_Game/Playable, 2026-12-02): ONE shared script, five maps. Round 1: ordinary zombies + a fire-rate booster; clearing it drops the minigun
// (taking it opens the store button); round 2: two Big Hand bosses, the rocket support unlocks with a tutorial (2 rockets, cooldown, then GET MORE -> store).
// The sim only gets real mechanics (PLA BotConfig / RewardConfig, WWZ support, studio switches with their `origin`); texts and the tutorial are presentation.
// The shipped sample: ONE KICHBAN scenario (stage 2, on Map 1). Other maps are not separate samples: the Publish > Export tab exports this scenario (or any scenario
// the user edited) on every map and network the user ticks, in one click (src/app/modules/scenario/batch.js, withMap in sim/scenario.mjs).
export const KICHBAN_MAP = { n: 2, map: 'wwz01_s1', name: 'Map 1' };
export function kichban(map, label) {
  return (d) => {
    d.map = map;
    d.player.control = 'button'; d.player.weapon = 'play_carbine'; d.player.reserve = 480;
    d.rounds = [
      { bots: [bot(NURSE, 'zombieNornurse', 5, 0.5, 1.1), bot(NURSE, 'zombieNorsuit', 4, 2, 1.3)], rewards: [reward(RAPID, 4)] },
      { bots: [bot(BIGHAND, 'zombieNorsuit', 2, 0.5, 7), bot(NURSE, 'zombieNornurse', 4, 3, 2.2)], rewards: [] },
    ];
    d.mechanics.lowHp.enabled = true;
    Object.assign(d.mechanics.roundGift, { enabled: true, afterRound: 0, weapon: 'play_minigun' });
    Object.assign(d.mechanics.missileSupport, { enabled: true, damage: 220, radius: 6, cooldown: 6, count: 2, unlockRound: 1, getMore: true, findRadius: 45 });
    d.tutorial = { enabled: true, steps: [
      { id: 'swipe', text: 'SWIPE TO KILL ZOMBIES', until: 'aimMove' },
      { id: 'rocket', text: 'TAP TO LAUNCH A ROCKET', from: 'missileUnlock', until: 'support' },
    ] };
    d.objective = 'KILL THEM ALL';
    d.lighting = { lightmap: 1.5 };   // studio grade (user, 2026-12-03: raise the map's lightmap first; the picture brightness / movable lights are theirs to add in the Scene): 1 = the Unity look, Kịch bản › Bản đồ › Ánh sáng › Về mặc định removes it
    d.fx = { rules: [
      { on: 'roundStart', do: [{ kind: 'banner', text: 'ROUND {roundNo}', dur: 1.2 }] },
      { on: 'booster', do: [{ kind: 'banner', text: '{kind}', dur: 1.5 }] },
      { on: 'giftDrop', do: [{ kind: 'banner', text: 'SHOOT THE GIFT!', dur: 2.5 }] },
      { on: 'giftTaken', do: [{ kind: 'banner', text: 'NEW WEAPON: MINIGUN!', dur: 2.5 }] },
      { on: 'missileUnlock', do: [{ kind: 'banner', text: 'BOSS INCOMING!', dur: 2 }] },
      { on: 'hpLow', do: [{ kind: 'banner', text: 'LOW HP!', dur: 1.5 }] },
    ] };
    d.endcard = { afterSeconds: 0, note: 'end card on win and on lose; both buttons open the store' };
  };
}

// KICHBAN.md "Order playable 2" (ADR 0013): the reference playable html_ZH14_op4_Playable_Tutorial_Manh.html with our maps / guns / zombies. One script (stage 3, Map 1); every other map = withMap
// at export time. Numbers marked [ref] are the reference's own live values (docs/analysis/PLAYABLE2_REF.md); the rest are studio values.
export const KICHBAN2_MAP = { n: 3, map: 'wwz01_s1', name: 'Map 1' };
export function kichban2(map) {
  return (d) => {
    d.map = map;
    d.hud = 'p2';   // HUD style: top kill bar + medals, left HP bar, ammo box = reload button
    d.hudDoc = { elements: p2Elements(), assets: HUD2_ASSETS, nineSlice: HUD2_NINE };   // carried by the scenario (hud.mjs zhUiDoc(level)): the runtime of every other scenario carries none of it
    d.player.control = 'hold'; d.player.weapon = 'play_lmg'; d.player.reserve = null;   // hold anywhere = aim + fire (ref); infinite reserve: only the magazine matters (ref ammo "41 | 150")
    d.weapons = { play_lmg: { damage: 20, mag: 50, fireRate: 0.1, reloadTime: 2 } };   // [ref] Weapon26: 20 dmg, 0.1 s, 50 rounds, 2 s reload
    d.zombieStats = { [BIGHAND]: { health: 20000, damage: 60, moveSpeed: 1.35 } };   // [ref] boss_zombie_Swat_BotConfigSO: 11500 hp, 50 dmg, 1.35 m/s; studio: 20000 hp (the minigun deals 5x the reference LMG), 60 dmg (our player has 1000 hp)
    d.rounds = [
      // [ref] ConfigGame_Tutorial: 2 + 4 + 3 + 2 + 1 + 2 = 14 ordinary zombies (+ the boss = 16 on the kill bar)
      { bots: [bot(NURSE, 'zombieNorsuit', 2, 0, 0.3), bot(NURSE, 'zombieNornurse', 4, 0, 1), bot(NURSE, 'zombieNornurse', 3, 0, 1.5), bot(NURSE, 'zombieNorsuit', 2, 0, 2), bot(NURSE, 'zombieNornurse', 1, 5, 0), bot(NURSE, 'zombieNorsuit', 2, 6, 0.1)], rewards: [] },
      { bots: [bot(BIGHAND, 'zombieNorsuit', 1, 0.3, 0)], rewards: [] },
    ];
    Object.assign(d.mechanics.lowHp, { enabled: true });
    Object.assign(d.mechanics.roundGift, { enabled: true, afterRound: 0, weapon: 'play_minigun', atLeft: 2 });
    Object.assign(d.mechanics.missileSupport, { enabled: true, damage: 220, radius: 6, cooldown: 6, count: 2, unlockRound: 1, getMore: true, findRadius: 45, tutorial: true });
    Object.assign(d.mechanics.medals, { enabled: true });
    Object.assign(d.mechanics.gasProps, { enabled: true, count: 5 });
    Object.assign(d.mechanics.activeReload, { enabled: true });
    Object.assign(d.mechanics.reloadTutorial, { enabled: true });
    Object.assign(d.mechanics.bossFight, { enabled: true });
    Object.assign(d.mechanics.hitShake, { enabled: true });
    d.targetRing = 'unity/ui/p2-rings.json';   // the document naming the PLA Detector rings drawn on the tutorial zombie and on the boss's weak point (renderer)
    d.tutorial = { enabled: true, ringKills: 3, steps: [{ id: 'hold', text: 'HOLD TO SHOOT', until: 'shot' }] };
    d.objective = 'KILL THEM ALL';
    d.lighting = { lightmap: 1.5 };
    d.fx = { rules: [
      { on: 'giftDrop', do: [{ kind: 'banner', text: 'SHOOT THE MINIGUN!', dur: 2.5 }] },
      { on: 'giftTaken', do: [{ kind: 'banner', text: 'MINIGUN!', dur: 2 }] },
      { on: 'medal', do: [{ kind: 'banner', text: '{name}', dur: 1.4 }] },
      { on: 'cutscene', do: [{ kind: 'banner', text: 'BOSS INCOMING!', dur: 3 }] },
      { on: 'bossWeak', match: { on: true }, do: [{ kind: 'banner', text: 'SHOOT THE WEAK POINT!', dur: 2 }] },
      { on: 'bossStun', do: [{ kind: 'banner', text: 'STUNNED!', dur: 1.5 }] },
      { on: 'hpLow', do: [{ kind: 'banner', text: 'LOW HP!', dur: 1.5 }] },
    ] };
    d.endcard = { afterSeconds: 0, note: 'end card on win and on lose; both buttons open the store' };
  };
}

export const SCENARIOS = [
  make(`kichban-${KICHBAN_MAP.map}`, KICHBAN_MAP.n, `Zombie Hunter · KICHBAN`, kichban(KICHBAN_MAP.map, KICHBAN_MAP.name)),
  make(`kichban2-${KICHBAN2_MAP.map}`, KICHBAN2_MAP.n, `Zombie Hunter · KICHBAN 2`, kichban2(KICHBAN2_MAP.map)),
];

function check(doc) {
  const rows = [];
  for (const who of [{ label: 'bot 1.0', b: { skill: 1, heal: true } }, { label: 'bot 0.6', b: { skill: 0.6, heal: true } }, { label: 'bot 0.3', b: { skill: 0.3 } }, { label: 'bot weak', b: { skill: 0.8, weak: true } }, { label: 'idle', b: null }]) {
    const res = [];
    for (const seed of [1, 2, 3]) {
      const s = createZhSim(compileScenario(doc), { seed });
      if (who.b) s.setBot(who.b);
      let minHp = 1;
      while (!s.done && s.time < 120) { s.step(STEP); minHp = Math.min(minHp, s.snapshot().hpPct); }
      res.push({ r: s.result || 'timeout', t: s.time, minHp });
    }
    rows.push(`${who.label.padEnd(8)} ${res.map((x) => `${x.r[0]} ${x.t.toFixed(1)}s minHP ${(x.minHp * 100).toFixed(0)}%`).join(' | ')}`);
  }
  return rows;
}

if (process.argv.includes('--check')) {
  for (const { n, doc } of SCENARIOS) { console.log(`== ${n} ${doc.name}`); for (const r of check(doc)) console.log('  ' + r); }
} else {
  for (const { n, doc } of SCENARIOS) fs.writeFileSync(path.join(STUDIO, 'data/levels', `${n}.json`), JSON.stringify(doc, null, 1) + '\n');
  console.log(`wrote ${SCENARIOS.map((s) => `${s.n}.json`).join(', ')}`);
}
