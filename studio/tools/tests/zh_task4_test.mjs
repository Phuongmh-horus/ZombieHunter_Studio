// Task 4 (Input/Task/task4.md): zombie death voices from the original game, the sound rate limit (no spam on a multi-kill) and the zombie outline settings.
//   node tools/tests/zh_task4_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, registerMap, setExplosivesCount, withMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { SOUNDS, soundsFor, soundRate, deathSound, createRateGate } from '../../src/game/engine/audio.js';
import { zombieOutlineSettings } from '../../src/game/effects.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
for (const f of fs.readdirSync(path.join(STUDIO, 'data/gameplay/maps'))) if (/^wwz\d+_s\d+\.json$/.test(f)) registerMap(f.replace(/\.json$/, ''), J(`data/gameplay/maps/${f}`));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// ---- which voice a zombie plays (WWZ prefab AudioDefines Die)
ok(deathSound('bot_zombie_nor_nurse') === 'zombieDeath' && deathSound('bot_zombie_nor_bikini_Fall') === 'zombieDeath' && deathSound('bot_zombie_nor_woman_mix') === 'zombieDeath', 'women play the female voice');
ok(deathSound('bot_zombie_nor_suit') === 'zombieDeathMan', 'men play the male voice');
ok(deathSound('bot_zom_dog_suicide') === 'dogDeath', 'dogs bark');
ok(deathSound('bot_zom_bomber') === null && deathSound('bot_zom_bighand') === null && deathSound('boss_zom_ogre_optimize') === null, 'bomber, Big Hand and the boss keep their own sounds');

// ---- every new clip is in the audio bank (convert-audio-extra.mjs), with its ad tier file
const audio = J('data/unity/audio.json'), byId = new Map(audio.clips.map((c) => [c.id, c]));
for (const k of ['zombieDeath', 'zombieDeathMan', 'dogDeath', 'headBurst']) {
  ok(SOUNDS[k].clips.every((c) => byId.has(c) && fs.existsSync(path.join(STUDIO, 'data/unity', byId.get(c).tiers.ad.file))), `${k}: every clip is in the bank, ad tier on disk`);
  ok(/WWZ|PLA/.test(SOUNDS[k].src), `${k}: the source is recorded`);
}
ok(SOUNDS.zombieDeath.clips.some((c) => /^zombie_woman_die-/.test(c)) && SOUNDS.zombieDeathMan.clips.some((c) => /^zombie_normal_die-/.test(c)), 'the original game clips are used');
ok(byId.get('zombie_woman_die-8dc904').source.includes('Sound/Battle/HeartBeat/zombie_woman_die.mp3') && byId.get('zombie_woman_die-8dc904').usedBy[0].from.includes('Full_Zom_Nurse.prefab'), 'the audio index records the Unity path and the prefab that uses the clip');

// ---- a scenario ships only the voices of its zombies
const P1 = J('data/levels/2.json'), a = soundsFor(compileScenario(P1)), zs = Object.keys(compileScenario(P1).zombies);
ok(zs.some((k) => deathSound(k) === 'zombieDeath') === a.includes('zombieDeath') && zs.some((k) => deathSound(k) === 'zombieDeathMan') === a.includes('zombieDeathMan') && zs.some((k) => deathSound(k) === 'dogDeath') === a.includes('dogDeath'), 'death voices ship only for the zombie types the scenario spawns');

// ---- rate limit: 10 deaths in one second play at most `rate` voices (1 / rate between plays), a group shares one gap
{
  const gate = createRateGate(), rate = soundRate('zombieDeath');
  ok(rate > 0 && soundRate('multiKill') > 0 && soundRate('zombieDeathMan') === rate && SOUNDS.zombieDeath.group === SOUNDS.zombieDeathMan.group && SOUNDS.zombieDeath.group === SOUNDS.dogDeath.group, 'death voices have a rate and share a group');
  let played = 0; for (let i = 0; i < 10; i++) if (gate.allow(SOUNDS.zombieDeath.group, rate, i * 0.1)) played++;
  ok(played <= Math.ceil(rate), `10 deaths in 1 s play ${played} voices (cap ${rate}/s)`);
  ok(gate.allow('x', 2, 0) && !gate.allow('x', 2, 0.3) && gate.allow('x', 2, 0.5), 'the gap is 1 / rate');
  ok(gate.allow('y', 0, 0) && gate.allow('y', 0, 0) && gate.allow('z', -1, 0), 'rate 0 = unlimited');
  ok(soundRate('multiKill', { multiKill: { maxPerSecond: 5 } }) === 5 && soundRate('multiKill', { multiKill: { maxPerSecond: 99 } }) === 30 && soundRate('shot') === 0, 'the scenario overrides the rate; shots are not limited');
  gate.clear(); ok(gate.allow(SOUNDS.zombieDeath.group, rate, 0), 'clear() starts over (retry)');
}

// ---- the death event says whether a weak-point hit killed (headBurst), and each death carries the zombie key
{
  const C = compileScenario(P1), sim = createZhSim(C, { seed: 3 });
  sim.setBot({ skill: 1, weak: true });
  const deaths = [];
  while (!sim.done && sim.time < 120) { sim.step(STEP); for (const e of sim.drainEvents()) if (e.type === 'death') deaths.push(e); }
  ok(deaths.length > 0 && deaths.every((e) => typeof e.zombie === 'string' && typeof e.weak === 'boolean'), `${deaths.length} death events carry zombie + weak`);
  ok(deaths.some((e) => e.weak), 'a bot that aims at the weak point gets weak kills');
}

// ---- outline settings
{
  const d = zombieOutlineSettings(undefined);
  ok(d.enabled && d.color === '#fd171e' && d.width === 0.5 && d.opacity === 1, 'the outline is on by default, in the Fresnel red (x0.5 width: about 1.5 px)');
  const c = zombieOutlineSettings({ screen: { zombieOutline: { enabled: false, color: '#ffffff', width: 99, opacity: 0 } } });
  ok(!c.enabled && c.color === '#ffffff' && c.width === 4 && c.opacity === 0.1, 'overrides are clamped');
  ok(zombieOutlineSettings({ screen: { zombieOutline: { color: 'red' } } }).color === '#fd171e', 'a bad colour falls back');
}

// ---- both playable scenarios (KICHBAN, KICHBAN 2) end up with the outline and the rate limits: in the level, and in the sample override laid over it (an override that
// replaces `effects` falls back to the code defaults, which are on / limited; what matters is that nothing switches them off)
for (const f of ['data/levels/2.json', 'data/levels/3.json', 'data/sample-overrides/2.json', 'data/sample-overrides/3.json']) {
  if (!fs.existsSync(path.join(STUDIO, f))) continue;
  const fx = J(f).effects || {};
  ok(zombieOutlineSettings(fx.screen?.zombieOutline).enabled && ['zombieDeath', 'zombieDeathMan', 'dogDeath', 'headBurst', 'multiKill'].every((k) => soundRate(k, fx.sounds) > 0), `${f}: zombie outline + death sound rates are in effect (own values or the defaults)`);
}

// ---- explosive props: the `barrels` switch turns EVERY prop into an oil barrel (it used to convert only index 1 of 3)
{
  const catalog = J('data/gameplay/maps/catalog.json'), doc = withMap(structuredClone(J('data/levels/3.json')), catalog[0]);
  doc.mechanics.gasProps = { ...doc.mechanics.gasProps, enabled: true, barrels: true, count: 4 };
  delete doc.layout?.explosives; delete doc.layout?.explosiveBarrels;
  const on = compileScenario(doc);
  ok(on.props.length === 4 && on.propBarrels.length === 4 && on.propBarrels.every(Boolean), 'barrels on: all 4 props are oil barrels');
  doc.mechanics.gasProps.barrels = false;
  ok(compileScenario(doc).propBarrels.every((b) => b === false), 'barrels off: all gas cylinders');
  // placed props: switching clears the per-prop types, like the Scenario panel does
  doc.mechanics.gasProps.barrels = true; doc.layout = { ...doc.layout, explosives: on.props.slice(0, 3) }; setExplosivesCount(doc, 2);
  ok(doc.layout.explosives.length === 2 && compileScenario(doc).propBarrels.every(Boolean), 'placed props follow the switch (2 of 2 barrels)');
  doc.mechanics.gasProps.barrels = false; delete doc.layout.explosiveBarrels;
  ok(compileScenario(doc).propBarrels.every((b) => b === false), 'switch off after clearing the stored types: no barrels');
}
{
  const strings = fs.readFileSync(path.join(STUDIO, 'src/app/modules/scenario/strings.js'), 'utf8');
  ok(strings.split("'sc.m.p.barrels'").length === 3, 'the barrels switch has a label in both languages (no raw key on screen)');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
