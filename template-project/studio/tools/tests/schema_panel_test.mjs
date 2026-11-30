// test_all: timeout=60
// SchemaPanel logic (node, no browser): grouping, clamp / snap, writes through editor.patch (one undo step per edit), reset of a knob and of a group (one undo step, key removed), toggle detection.
//   node tools/tests/schema_panel_test.mjs
import { Editor } from '../../src/app/core/editor.js';
import { fit, groupsOf, stored, valueOf, isChanged, isToggle, setKnob, resetKnob, resetKnobs } from '../../src/app/ui/schema.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else { process.exitCode = 1; console.log('FAIL ' + m); } };
const SCHEMA = [
  { group: 'shot', key: 'game.power', label: 'Power', min: 0, max: 2, step: 0.05, default: 1 },
  { group: 'shot', key: 'game.spin', min: -1, max: 1, step: 0.5, default: 0 },
  { group: 'juice', key: 'fx.shake.amount', min: 0, max: 10, step: 1, default: 3 },
  { group: 'juice', key: 'fx.hitstop', min: 0, max: 1, step: 1, default: 0 },
  { key: 'misc', min: 0, max: 1, step: 0.1, default: 0.5 },
];
const [power, spin, shake, hitstop, misc] = SCHEMA;
const fresh = () => { const e = new Editor(); e.settings = {}; return e; };

// ---- groups
ok(JSON.stringify(groupsOf(SCHEMA).map((g) => [g.group, g.knobs.length])) === '[["shot",2],["juice",2],["other",1]]', 'groupsOf: first-appearance order, a knob without a group goes to "other"');
ok(isToggle(hitstop) && !isToggle(power) && !isToggle(shake), 'isToggle: only min 0, max 1, step 1');

// ---- clamp / snap
ok(fit(power, 5) === 2 && fit(power, -5) === 0, 'fit clamps to min and max');
ok(fit(power, 1.07) === 1.05 && fit(power, 1.08) === 1.1, 'fit snaps to the step grid (no float noise)');
ok(fit(spin, 0.3) === 0.5 && fit(spin, 0.2) === 0, 'fit snaps from min (step 0.5 on -1..1)');
ok(fit(shake, 3.6) === 4, 'integer step');
ok(fit(power, NaN) === null && fit(power, '1') === null && fit(power, Infinity) === null && fit(power, undefined) === null, 'fit rejects what is not a finite number');

// ---- write
{
  const e = fresh();
  ok(valueOf(e.settings, power) === 1 && !isChanged(e.settings, power) && stored(e.settings, power) === undefined, 'untouched knob reads its default');
  ok(setKnob(e, power, 1.5, 'Power') === true && e.settings.game.power === 1.5, 'setKnob writes settings.<key>');
  ok(valueOf(e.settings, power) === 1.5 && isChanged(e.settings, power), 'the stored value wins over the default');
  ok(e.history.undoStack.length === 1 && e.history.undoStack[0].label === 'Power', 'one undo step, labelled');
  setKnob(e, power, 1.6); setKnob(e, power, 1.7);
  ok(e.history.undoStack.length === 1 && e.settings.game.power === 1.7, 'a drag (several writes of one knob) stays one undo step');
  setKnob(e, power, 99);
  ok(e.settings.game.power === 2, 'a write above max is clamped');
  ok(setKnob(e, power, NaN) === false && e.settings.game.power === 2, 'a non-number writes nothing');
  setKnob(e, shake, 7.4);
  ok(e.settings.fx.shake.amount === 7 && e.history.undoStack.length === 2, 'a nested key creates its parents; another knob is another step');
  e.undo(); e.undo();
  ok(e.settings.game.power === undefined && e.settings.fx.shake.amount === undefined, 'two undos take both knobs back');
  e.redo();
  ok(e.settings.game.power === 2, 'redo');
}

// ---- reset a knob
{
  const e = fresh();
  ok(resetKnob(e, power) === false && e.history.undoStack.length === 0, 'resetting an untouched knob does nothing');
  setKnob(e, power, 1.5); setKnob(e, spin, 0.5);
  const steps = e.history.undoStack.length;
  ok(resetKnob(e, power, 'Reset Power') === true && stored(e.settings, power) === undefined && !('power' in JSON.parse(JSON.stringify(e.settings.game))), 'reset removes the key');
  ok(valueOf(e.settings, power) === 1 && stored(e.settings, spin) === 0.5, 'the knob is back at its default, the other one is kept');
  ok(e.history.undoStack.length === steps + 1 && e.history.undoStack.at(-1).label === 'Reset Power', 'a reset is one undo step');
  e.undo();
  ok(e.settings.game.power === 1.5, 'undo of a reset restores the value');
}

// ---- reset a group
{
  const e = fresh();
  setKnob(e, power, 1.5); setKnob(e, spin, 0.5); setKnob(e, shake, 8);
  const steps = e.history.undoStack.length;
  resetKnobs(e, groupsOf(SCHEMA)[0].knobs, 'Reset group shot');
  ok(stored(e.settings, power) === undefined && stored(e.settings, spin) === undefined && stored(e.settings, shake) === 8, 'reset group clears the knobs of that group only');
  ok(e.history.undoStack.length === steps + 1 && e.history.undoStack.at(-1).label === 'Reset group shot', 'a group reset is ONE undo step');
  e.undo();
  ok(e.settings.game.power === 1.5 && e.settings.game.spin === 0.5, 'one undo restores the whole group');
  const before = e.history.undoStack.length;
  resetKnobs(e, [misc], 'x');
  ok(e.history.undoStack.length === before, 'a group with nothing stored records nothing');
}

// ---- a stored value that is not a number is ignored (a hand-edited project)
{
  const e = fresh(); e.settings = { game: { power: 'high' } };
  ok(stored(e.settings, power) === undefined && valueOf(e.settings, power) === 1, 'a non-number in the settings reads as the default');
}

console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
