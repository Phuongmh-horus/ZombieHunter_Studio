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
const DOG = 'bot_zom_dog_suicide', BOMBER = 'bot_zom_bomber', OGRE = 'boss_zom_ogre_optimize';
const RAPID = 'powerup_reward_hitable', GUN = 'Powerup_Lazer';
const MULTI = { on: 'multiKill', do: [{ kind: 'banner', text: 'MULTI KILL x{n}!', dur: 1.2 }, { kind: 'flash', color: '#fff2a8', dur: 0.15, alpha: 0.25 }] };
const BASE_FX = [
  { on: 'booster', do: [{ kind: 'banner', text: '{kind}', dur: 1.8 }, { kind: 'flash', color: '#fff2a8', dur: 0.25 }] },
  { on: 'playerHit', do: [{ kind: 'flash', color: '#b00000', dur: 0.35, alpha: 0.35 }, { kind: 'shake', amp: 0.06, dur: 0.25 }] },
  { on: 'explode', do: [{ kind: 'shake', amp: 0.18, dur: 0.5 }] },
];

// task4 / ADR 0017: the two KICHBAN scenarios carry the zombie outline and the death-voice rate limits in their data (the Effects tab edits the same keys; zh_task4 checks them).
// They used to be patched into data/levels/{2,3}.json by hand, so a regeneration lost them: kept here so build.mjs reproduces the shipped files.
const TASK4_EFFECTS = () => ({
  screen: { zombieOutline: { enabled: true, color: '#fd171e', width: 1, opacity: 1 } },
  sounds: { zombieDeath: { maxPerSecond: 2 }, zombieDeathMan: { maxPerSecond: 2 }, dogDeath: { maxPerSecond: 2 }, headBurst: { maxPerSecond: 2 }, multiKill: { maxPerSecond: 0.8 } },
});

// Core frame metadata (the game ignores it; the Core shell and its mock-game suites read Grid): the starter's sizes
const FRAMES = [{ Columns: 11, Rows: 23, CellSize: 1 }, { Columns: 9, Rows: 17, CellSize: 1 }, { Columns: 13, Rows: 29, CellSize: 1 }, { Columns: 11, Rows: 23, CellSize: 1 }, { Columns: 9, Rows: 17, CellSize: 1 }, { Columns: 13, Rows: 29, CellSize: 1 }];
const CORE_FRAME = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, FRAMES[i % FRAMES.length]]));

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
    d.cleanHud = true;
    Object.assign(d.mechanics.terrain, { enabled: true, flow: true });
    d.player.control = 'button'; d.player.weapon = 'play_carbine';   // numbers (gun, reserve, zombies, rocket) = the studio defaults of Playable/Zombie_Weapon_Value.md, shared by every scenario
    d.rounds = [
      { bots: [
        bot(NURSE, 'zombieNornurse', 3, 0.5, 0.8, { terrainRole: 'opening' }),
        bot(NURSE, 'zombieNorsuit', 4, 5, 1.1, { lane: 'left', startFrac: 0.25 }),
        bot(NURSE, 'zombieNornursemix', 3, 8, 1.3),
        bot(NURSE, 'zombieNornursemix', 3, 12, 1.1, { terrainRole: 'feature' }),
        bot(NURSE, 'zombieNornursemix', 2, 18, 1.2, { terrainRole: 'pressure' }),
      ], rewards: [reward(RAPID, 4)] },
      { bots: [bot(BIGHAND, 'zombieNorsuit', 2, 0.5, 7, { terrainRole: 'boss', startFrac: 0.35 }), bot(NURSE, 'zombieNornursemix', 4, 3, 2.2, { terrainRole: 'closing' })], rewards: [] },
    ];
    d.mechanics.lowHp.enabled = true;
    Object.assign(d.mechanics.roundGift, { enabled: true, afterRound: 0, weapon: 'play_minigun', openStore: true });   // user, 2026-12-04: taking the gun opens the store at once (no button), the game waits for the player to come back
    Object.assign(d.mechanics.missileSupport, { enabled: true, count: 2, unlockRound: 1, getMore: true, tutorial: true });
    d.tutorial = { enabled: true, outline: true, steps: [
      { id: 'swipe', text: 'SWIPE TO KILL ZOMBIES', until: 'aimMove' },
      { id: 'rocket', text: 'TAP TO LAUNCH A ROCKET', from: 'missileUnlock', until: 'support' },
    ] };
    d.objective = 'KILL THEM ALL';
    d.lighting = { lightmap: 1.5 };   // studio grade (user, 2026-12-03, ADR 0012 D5: raise the map's lightmap first; picture brightness / movable lights are theirs to add in the Scene): 1 = the Unity look. Missing from the generator since 3521efb although docs/SCENARIOS.md, ADR 0012 and FeatureProgress.md still list it (zh_lighting, zh_batch, zh_lighting_ui expect it)
    d.fx = { rules: [
      { on: 'roundStart', do: [{ kind: 'banner', text: 'ROUND {roundNo}', dur: 1.2 }] },
      { on: 'booster', do: [{ kind: 'banner', text: '{kind}', dur: 1.5 }] },
      { on: 'giftDrop', do: [{ kind: 'banner', text: 'SHOOT THE GIFT!', dur: 2.5 }] },
      { on: 'giftTaken', do: [{ kind: 'banner', text: 'NEW WEAPON: MINIGUN!', dur: 2.5 }] },
      { on: 'missileUnlock', do: [{ kind: 'banner', text: 'BOSS INCOMING!', dur: 2 }] },
      { on: 'hpLow', do: [{ kind: 'banner', text: 'LOW HP!', dur: 1.5 }] },
    ] };
    d.endcard = { afterSeconds: 0, note: 'end card on win and on lose; both buttons open the store' };
    d.effects = TASK4_EFFECTS();
  };
}

// KICHBAN.md "Order playable 2" (ADR 0013): the reference playable html_ZH14_op4_Playable_Tutorial_Manh.html with our maps / guns / zombies. One script (stage 3, Map 1); every other map = withMap
// at export time. Numbers marked [ref] are the reference's own live values (docs/analysis/PLAYABLE2_REF.md); the rest are studio values.
export const KICHBAN2_MAP = { n: 3, map: 'wwz01_s1', name: 'Map 1' };
export function kichban2(map) {
  return (d) => {
    d.map = map;
    d.cleanHud = true;
    Object.assign(d.mechanics.terrain, { enabled: true, flow: true });
    d.hud = 'p2';   // HUD style: top kill bar + medals, left HP bar, ammo box = reload button
    d.hudDoc = { elements: p2Elements(), assets: HUD2_ASSETS, nineSlice: HUD2_NINE };   // carried by the scenario (hud.mjs zhUiDoc(level)): the runtime of every other scenario carries none of it
    d.player.control = 'hold'; d.player.weapon = 'play_lmg';   // hold anywhere = aim + fire (ref); gun / zombie / rocket numbers = the studio defaults
    d.rounds = [
      // [ref] ConfigGame_Tutorial: 2 + 4 + 3 + 2 + 1 + 2 = 14 ordinary zombies (+ the boss = 15 on the kill bar). This was the value of the first Playable 2 task (ADR 0013).
      // 2026-12-10 (user): 17 ordinary zombies + the boss = 18 on the kill bar: 3 + 5 + 3 + 2 + 1 + 3 (the opening wave, the left lane wave and the pressure wave get one more each).
      { bots: [
        bot(NURSE, 'zombieNorsuit', 3, 0, 0.3, { terrainRole: 'opening' }),
        bot(NURSE, 'zombieNornursemix', 5, 1, 0.8, { lane: 'left', startFrac: 0.25 }),
        bot(NURSE, 'zombieNornursemix', 3, 8, 1.3),
        bot(NURSE, 'zombieNornursemix', 2, 12, 1.3, { terrainRole: 'feature' }),
        bot(NURSE, 'zombieNornursemix', 1, 15, 0, { terrainRole: 'feature' }),
        bot(NURSE, 'zombieNornursemix', 3, 18, 1.2, { terrainRole: 'pressure' }),
      ], rewards: [] },
      { bots: [bot(OGRE, 'zombieNorsuit', 1, 0.3, 0, { terrainRole: 'boss' })], rewards: [] },
    ];
    Object.assign(d.mechanics.lowHp, { enabled: true });
    Object.assign(d.mechanics.roundGift, { enabled: true, afterRound: 0, weapon: 'play_minigun', reward: 'Powerup_MachineGun', atLeft: 14 });   // atLeft 2 in the first Playable 2 task; 2026-12-10 (user): 14, so the gun drops after the 3rd kill of the 17 instead of at the end of the wave
    Object.assign(d.mechanics.missileSupport, { enabled: true, count: 2, unlockRound: 1, getMore: true, tutorial: true });
    Object.assign(d.mechanics.medals, { enabled: false });   // ADR 0013 turned the multikill medals on; 2026-12-10 (user): off, and the achievement row is left out of the HUD (hud2.mjs p2Elements({ medals })); the classic multikill / megakill sting (audio.js SOUNDS.multiKill, 3 kills in 1 s) stays on
    Object.assign(d.mechanics.gasProps, { enabled: true, count: 5 });
    Object.assign(d.mechanics.activeReload, { enabled: true, goodBonus: 30, perfectBonus: 50, perfectFrac: 0.25 });
    Object.assign(d.mechanics.reloadTutorial, { enabled: true });
    Object.assign(d.mechanics.bossFight, { enabled: true, zombie: OGRE });
    Object.assign(d.mechanics.hitShake, { enabled: true });
    d.targetRing = 'unity/ui/p2-rings.json';   // the document naming the PLA Detector rings drawn on the tutorial zombie and on the boss's weak point (renderer)
    Object.assign(d.mechanics.tutorialZombie, { enabled: true });   // user, 2026-12-04: the ringed zombie stands still on the map; the others spawn once it is dead
    d.tutorial = { enabled: true, prime: true, ringKills: 1, steps: [{ id: 'hold', text: 'HOLD TO SHOOT', until: 'shot' }] };
    d.objective = 'KILL THEM ALL';
    d.fx = { rules: [] };
    d.endcard = { afterSeconds: 0, note: 'end card on win and on lose; both buttons open the store' };
    d.effects = TASK4_EFFECTS();
  };
}

export const SCENARIOS = [
  make(`kichban-${KICHBAN_MAP.map}`, KICHBAN_MAP.n, `Zombie Hunter · KICHBAN`, kichban(KICHBAN_MAP.map, KICHBAN_MAP.name)),
  make(`kichban2-${KICHBAN2_MAP.map}`, KICHBAN2_MAP.n, `Zombie Hunter · KICHBAN 2`, kichban2(KICHBAN2_MAP.map)),
  // S0: the sample's flow on the real game: swipe + fire button, magazine/reserve HUD, 5 short waves, soft lose -> weapon gift -> CTA
  make('s0-subway-gift', 4, 'S0 · Ga ngầm — Vũ khí quà', (d) => {
    d.player.control = 'button'; d.player.reserve = 480;
    d.rounds = [
      { bots: [bot(NURSE, 'zombieNornurse', 4, 0.5, 0.8)], rewards: [] },
      { bots: [bot(NURSE, 'zombieNorsuit', 2, 0, 0.6), bot(DOG, 'ZombieSuicide', 1, 1.5, 0)], rewards: [] },
      { bots: [bot(NURSE, 'zombieNornurse', 3, 0, 0.5)], rewards: [reward(RAPID, 1)] },
      { bots: [bot(BOMBER, 'ZombieSuicide', 1, 0, 0), bot(NURSE, 'zombieNorsuit', 3, 1, 0.6)], rewards: [] },
      { bots: [bot(NURSE, 'zombieNornurse', 8, 0, 0.25), bot(NURSE, 'zombieNorsuit', 6, 0.5, 0.3), bot(DOG, 'ZombieSuicide', 3, 0.5, 1), bot(BOMBER, 'ZombieSuicide', 1, 1, 0)], rewards: [] },
    ];
    Object.assign(d.mechanics.softLose, { enabled: true, gift: 'w87' });
    d.mechanics.lowHp.enabled = true;
    d.tutorial = { enabled: true, steps: [{ id: 'swipe', text: 'SWIPE TO KILL ZOMBIES', until: 'aimMove' }, { id: 'tap', text: 'TAP TO SHOOT', until: 'shot' }] };
    d.fx = { rules: [...BASE_FX, MULTI, { on: 'roundStart', do: [{ kind: 'banner', text: 'WAVE {roundNo}', dur: 1.1 }] }, { on: 'softLose', do: [{ kind: 'banner', text: 'NEW WEAPON!', dur: 2 }, { kind: 'zoom', fov: -8, dur: 1.2 }] }] };
    d.objective = 'KILL THEM ALL';
    d.endcard = { afterSeconds: 0, note: 'end card after the win, or after the gift on a soft lose' };
  }),
  // S1: near-loss from the first second: 35 % HP, low-HP warning, heal button, undying second wind, slow motion on the last kill
  make('s1-hold-the-line', 5, 'S1 · Giữ vững — Suýt thua', (d) => {
    d.player.startHpPct = 35;
    d.rounds = [{ bots: [bot(NURSE, 'zombieNornurse', 10, 0.2, 0.25), bot(NURSE, 'zombieNorsuit', 10, 0.4, 0.25), bot(DOG, 'ZombieSuicide', 6, 1, 1.1), bot(BOMBER, 'ZombieSuicide', 3, 2, 1.6)], rewards: [reward(RAPID, 7)] }];
    for (const k of ['lowHp', 'undying', 'healSupport', 'slowMoKill']) d.mechanics[k].enabled = true;
    d.objective = 'SURVIVE!';
    d.fx = { rules: [...BASE_FX, MULTI,
      { on: 'hpLow', do: [{ kind: 'banner', text: 'LOW HP — TAP + TO HEAL!', dur: 2 }] },
      { on: 'undying', do: [{ kind: 'banner', text: 'SECOND WIND!', dur: 1.6 }, { kind: 'flash', color: '#3fd17a', dur: 0.5, alpha: 0.35 }] },
      { on: 'support', do: [{ kind: 'flash', color: '#3fd17a', dur: 0.4, alpha: 0.3 }] },
      { on: 'lastZombie', do: [{ kind: 'zoom', fov: -10, dur: 1.5 }, { kind: 'banner', text: 'YOU SURVIVED!', dur: 2 }] }] };
    d.endcard = { afterSeconds: 0, note: 'CTA right after surviving' };
  }),
  // S2: surprise: a calm opening, then the 4th kill unleashes bombers and dogs; the missile support turns it around
  make('s2-ambush', 6, 'S2 · Phục kích — Bất ngờ', (d) => {
    d.rounds = [
      { bots: [bot(NURSE, 'zombieNornurse', 5, 0.5, 1.2), bot(BOMBER, 'ZombieSuicide', 2, 0, 1.5, { onKill: 4 }), bot(DOG, 'ZombieSuicide', 3, 0, 1, { onKill: 4 })], rewards: [reward(RAPID, 0, { onKill: 3 })] },
      { bots: [bot(NURSE, 'zombieNorsuit', 8, 0.5, 0.4)], rewards: [reward(GUN, 1)] },
    ];
    d.mechanics.missileSupport.enabled = true; d.mechanics.respawn.enabled = true; d.mechanics.fewLeft.enabled = true;
    d.objective = 'KILL THEM ALL';
    d.fx = { rules: [...BASE_FX, MULTI,
      { on: 'spawn', match: { zombie: BOMBER }, once: true, do: [{ kind: 'banner', text: 'AMBUSH! BOMBERS INCOMING', dur: 2 }, { kind: 'shake', amp: 0.12, dur: 0.6 }, { kind: 'flash', color: '#ff5a2a', dur: 0.3, alpha: 0.3 }] },
      { on: 'missileBlast', do: [{ kind: 'shake', amp: 0.25, dur: 0.6 }, { kind: 'flash', color: '#ffd07a', dur: 0.3, alpha: 0.4 }] },
      { on: 'fewLeft', once: true, do: [{ kind: 'banner', text: 'ONLY {left} LEFT!', dur: 1.5 }] },
      { on: 'respawn', do: [{ kind: 'banner', text: 'REVIVED!', dur: 1.4 }] }] };
    d.endcard = { afterSeconds: 0 };
  }),
  // S3: bullet rain: boosters up front, a dense horde, chain lightning (PLA flag), multi-kill banners, slow-mo finish, ~20 s
  make('s3-bullet-rain', 7, 'S3 · Mưa đạn — Sảng khoái', (d) => {
    d.rounds = [{ bots: [bot(NURSE, 'zombieNornurse', 12, 0.3, 0.3), bot(NURSE, 'zombieNorsuit', 12, 2, 0.35), bot(BOMBER, 'ZombieSuicide', 1, 7, 0)], rewards: [reward(RAPID, 0.5), reward(GUN, 4)] }];
    for (const k of ['chainLightning', 'slowMoKill']) d.mechanics[k].enabled = true;
    d.camera = { fov: 40 };
    d.objective = 'BULLET RAIN!';
    d.tutorial = { enabled: true, steps: [{ id: 'swipe', text: 'HOLD & SWIPE TO SHOOT', until: 'shot' }] };
    d.fx = { rules: [...BASE_FX, { ...MULTI, do: [{ kind: 'banner', text: 'MULTI KILL x{n}!', dur: 1 }, { kind: 'flash', color: '#8fd8ff', dur: 0.15, alpha: 0.3 }, { kind: 'shake', amp: 0.05, dur: 0.15 }] },
      { on: 'lastZombie', do: [{ kind: 'zoom', fov: -12, dur: 1.5 }, { kind: 'banner', text: 'CLEARED!', dur: 2 }] }] };
    d.endcard = { afterSeconds: 20 };
  }),
  // S4: boss: a warm-up wave, then BigHand (Map 6 config of PLA) walks in; its Weakness sphere bursts at 600 weak damage (WeaknessExplosionController)
  make('s4-bighand-boss', 8, 'S4 · Trùm Big Hand', (d) => {
    d.rounds = [
      { bots: [bot(NURSE, 'zombieNornurse', 6, 0.5, 0.6)], rewards: [] },
      { bots: [bot(BIGHAND, 'zombieNorsuit', 1, 0.5, 0), bot(NURSE, 'zombieNornurse', 4, 3, 1.2)], rewards: [reward(RAPID, 2)] },
    ];
    d.mechanics.lowHp.enabled = true;
    d.objective = 'KILL THE BIG HAND';
    d.fx = { rules: [...BASE_FX, MULTI,
      { on: 'spawn', match: { zombie: BIGHAND }, once: true, do: [{ kind: 'banner', text: 'BOSS: BIG HAND!', dur: 2 }, { kind: 'shake', amp: 0.15, dur: 0.8 }, { kind: 'zoom', fov: -6, dur: 1.2 }] },
      { on: 'hit', match: { weak: true }, every: 2, do: [{ kind: 'banner', text: 'WEAK POINT!', dur: 0.6 }] },
      { on: 'weakBurst', do: [{ kind: 'banner', text: 'WEAK POINT DESTROYED!', dur: 1.8 }, { kind: 'flash', color: '#ffffff', dur: 0.3, alpha: 0.5 }, { kind: 'shake', amp: 0.2, dur: 0.5 }] },
      { on: 'lastZombie', do: [{ kind: 'zoom', fov: -10, dur: 1.5 }, { kind: 'banner', text: 'BOSS DOWN!', dur: 2 }] }] };
    d.endcard = { afterSeconds: 0 };
  }),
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
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const selected = process.argv.slice(2).map(Number);
  for (const { n, doc } of SCENARIOS.filter(({ n }) => !selected.length || selected.includes(n))) fs.writeFileSync(path.join(STUDIO, 'data/levels', `${n}.json`), JSON.stringify(doc, null, 1) + '\n');
  console.log(`wrote ${SCENARIOS.filter(({ n }) => !selected.length || selected.includes(n)).map(({ n }) => `${n}.json`).join(', ')}`);
}
