// SchemaPanel logic (docs/SCHEMA_PANEL.md), pure and node-testable: a schema is a list of knobs { group, key, label?, min, max, step, default } where `key` is a path below `settings`
// ('game.shake'). Reads settings, writes through editor.patch (one undo step per edit, one per reset), a reset removes the key (the game falls back to its own default).
import { getPath } from '../core/util.js';

const decimals = (step) => { const s = String(step); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };

/** value clamped to [min, max] and snapped to the step grid from min; null when it is not a finite number */
export function fit(k, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const step = k.step > 0 ? k.step : 0.01;
  const snapped = +(Math.round((v - k.min) / step) * step + k.min).toFixed(Math.min(decimals(step) + 2, 8));
  return Math.min(k.max, Math.max(k.min, snapped));
}
/** [{ group, knobs }] in order of first appearance; a knob without `group` goes to 'other' */
export function groupsOf(schema) {
  const m = new Map();
  for (const k of schema) { const g = k.group || 'other'; if (!m.has(g)) m.set(g, []); m.get(g).push(k); }
  return [...m].map(([group, knobs]) => ({ group, knobs }));
}
/** the stored override of a knob (a number) or undefined */
export function stored(settings, k) { const v = getPath(settings, k.key); return typeof v === 'number' ? v : undefined; }
export const valueOf = (settings, k) => stored(settings, k) ?? k.default;
export const isChanged = (settings, k) => { const v = stored(settings, k); return v !== undefined && v !== k.default; };
/** a 0 / 1 knob with step 1 is drawn as a switch */
export const isToggle = (k) => k.min === 0 && k.max === 1 && k.step === 1;

/** write a knob (coalesced while a slider is dragged); returns false when nothing was written */
export function setKnob(ed, k, v, label) {
  const x = fit(k, v);
  return x === null ? false : ed.patch('settings', k.key, x, { label: label || k.key, coalesce: 'schema:' + k.key });
}
/** remove the override of one knob */
export const resetKnob = (ed, k, label) => stored(ed.settings, k) !== undefined && ed.patch('settings', k.key, undefined, { label: label || k.key });
/** remove the overrides of several knobs as ONE undo step */
export function resetKnobs(ed, knobs, label) {
  return ed.group(label, () => { for (const k of knobs) if (stored(ed.settings, k) !== undefined) ed.patch('settings', k.key, undefined); });
}
