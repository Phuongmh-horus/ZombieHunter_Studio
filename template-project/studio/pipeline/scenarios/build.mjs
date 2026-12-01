// The shipped scenario presets (docs/SCENARIOS.md): pure builders over the PLA base, written to data/levels/<n>.json.
//   node pipeline/scenarios/build.mjs            write the levels
//   node pipeline/scenarios/build.mjs --check    play each with bots of 3 skills + an idle player and print the outcome table (no writes)
// Only real mechanics: PLA BotConfig/RewardConfig fields, WWZ switches, the sample's soft lose. Presentation (tutorial, fx, camera, objective) never changes the sim.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plaBaseScenario, compileScenario, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NURSE = 'bot_zombie_nor_nurse', DOG = 'bot_zom_dog_suicide', BOMBER = 'bot_zom_bomber', BIGHAND = 'bot_zom_bighand';
const bot = (zombie, botType, quantity, wait, interval, extra = {}) => ({ zombie, botType, quantity, wait, interval, onKill: null, notCount: false, off: false, ...extra });
const reward = (key, wait, extra = {}) => ({ reward: key, quantity: 1, interval: 0, wait, onKill: null, off: false, ...extra });
const RAPID = 'powerup_reward_hitable', GUN = 'Powerup_Lazer';
const MULTI = { on: 'multiKill', do: [{ kind: 'banner', text: 'MULTI KILL x{n}!', dur: 1.2 }, { kind: 'flash', color: '#fff2a8', dur: 0.15, alpha: 0.25 }] };
const BASE_FX = [
  { on: 'booster', do: [{ kind: 'banner', text: '{kind}', dur: 1.8 }, { kind: 'flash', color: '#fff2a8', dur: 0.25 }] },
  { on: 'playerHit', do: [{ kind: 'flash', color: '#b00000', dur: 0.35, alpha: 0.35 }, { kind: 'shake', amp: 0.06, dur: 0.25 }] },
  { on: 'explode', do: [{ kind: 'shake', amp: 0.18, dur: 0.5 }] },
];

// Core frame metadata (the game ignores it; the Core shell and its mock-game suites read Grid): the starter's sizes
const CORE_FRAME = { 1: { Columns: 11, Rows: 23, CellSize: 1 }, 2: { Columns: 9, Rows: 17, CellSize: 1 }, 3: { Columns: 13, Rows: 29, CellSize: 1 }, 4: { Columns: 11, Rows: 23, CellSize: 1 }, 5: { Columns: 9, Rows: 17, CellSize: 1 }, 6: { Columns: 13, Rows: 29, CellSize: 1 } };

function make(id, n, name, fn) {
  const d = plaBaseScenario();
  d.id = id; d.name = name;
  fn(d);
  // ADR 0005: a rule only shows text; screen effects (shake, blood sprites, glass) are what PLA plays, in the renderer. Rules left without an action go.
  if (d.fx && d.fx.rules) d.fx.rules = d.fx.rules.map((r) => ({ ...r, do: (r.do || []).filter((a) => a.kind === 'banner') })).filter((r) => r.do.length);
  return { n, doc: { StageId: n, DraftName: name, Grid: CORE_FRAME[n] || CORE_FRAME[1], ...d } };
}

export const SCENARIOS = [
  // S0: the sample's flow on the real game: swipe + fire button, magazine/reserve HUD, 5 short waves, soft lose -> weapon gift -> CTA
  make('s0-subway-gift', 2, 'S0 · Ga ngầm — Vũ khí quà', (d) => {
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
  make('s1-hold-the-line', 3, 'S1 · Giữ vững — Suýt thua', (d) => {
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
  make('s2-ambush', 4, 'S2 · Phục kích — Bất ngờ', (d) => {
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
  make('s3-bullet-rain', 5, 'S3 · Mưa đạn — Sảng khoái', (d) => {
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
  make('s4-bighand-boss', 6, 'S4 · Trùm Big Hand', (d) => {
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
} else {
  for (const { n, doc } of SCENARIOS) fs.writeFileSync(path.join(STUDIO, 'data/levels', `${n}.json`), JSON.stringify(doc, null, 1) + '\n');
  console.log(`wrote ${SCENARIOS.map((s) => `${s.n}.json`).join(', ')}`);
}
