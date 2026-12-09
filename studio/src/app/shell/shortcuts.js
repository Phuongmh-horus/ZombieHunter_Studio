// Global keyboard shortcuts. Dispatch order for a key press (docs/EDITOR_VIEWPORT.md section 2):
//   1. typing in a text field / open modal -> nothing (except Esc / F1)
//   2. the ACTIVE TOOL (`editor.vp.toolKey(e)`): R rotates inside a placing tool, F flips there, Esc cancels a stroke, arrows nudge the selection ...
//   0. a click inside a PlayTest frame (data-fs="playtest-screen") hands the keyboard to the game: the editor keeps only Esc and F5 until the next click elsewhere
//   3. the commands registered with that combo (a combo may belong to SEVERAL commands: the first whose `when()` is true runs), then tool-select shortcuts.
import { registry } from '../core/registry.js';
import { editor } from '../core/editor.js';
import { isTyping } from '../core/util.js';
import { shownInMode } from '../core/uimode.js';

const NAMES = { escape: 'esc', ' ': 'space', delete: 'del', arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down', '+': 'plus', '=': 'plus', '-': 'minus', '_': 'minus' };
export function eventCombo(e) {
  let k = e.key;
  if (k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return null;
  if (!k) return null;
  k = (NAMES[k.toLowerCase()] || k.toLowerCase());
  // Alt + digit / letter: the browser may report a composed character on some layouts: fall back to the physical key
  if (e.altKey && e.code) { const m = /^(Digit|Key)(.)$/.exec(e.code); if (m) k = m[2].toLowerCase(); }
  // digits / punctuation typed with shift keep their physical meaning (e.g. '?' = shift+/)
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push('ctrl');
  if (e.altKey) mods.push('alt');
  if (e.shiftKey && !(k.length === 1 && !/[a-z0-9]/.test(k) && k !== 'plus' && k !== 'minus')) mods.push('shift');
  return [...mods, k].join('+');
}
export function normShortcut(s) {
  return String(s).toLowerCase().replace(/\s+/g, '').split('+').reduce((acc, p) => { acc.push(p); return acc; }, []).sort((a, b) => ord(a) - ord(b)).join('+');
}
const ord = (p) => ({ ctrl: 0, alt: 1, shift: 2 }[p] ?? 3);

let map = null;
function build() {
  map = new Map();
  const add = (k, c) => { const l = map.get(k); if (l) l.push(c); else map.set(k, [c]); };
  for (const c of registry.list('commands')) {
    if (!c.shortcut) continue;
    for (const alt of String(c.shortcut).split('|')) add(normShortcut(alt), c);
  }
  // tools: the shortcut of a tool selects it (commands win on a clash: they come first in the list)
  for (const tl of registry.list('tools')) {
    if (!tl.shortcut) continue;
    for (const alt of String(tl.shortcut).split('|')) add(normShortcut(alt), { ...tl, id: 'tool.' + tl.id, run: () => editor.setTool(tl.id) });
  }
}
registry.on('change', (k) => { if (k === 'commands' || k === 'tools') map = null; });

/** every shortcut with its command / tool, for the cheat sheet: [{ combo, id, label, group, icon, tool? }] (combos in display form 'ctrl+shift+z') */
export function shortcutTable() {
  const out = [];
  for (const c of registry.list('commands')) if (c.shortcut && shownInMode(c)) for (const s of String(c.shortcut).split('|')) out.push({ combo: s, id: c.id, label: c.label, group: c.group || 'app', icon: c.icon, order: c.order });
  for (const tl of registry.list('tools')) if (tl.shortcut && shownInMode(tl)) for (const s of String(tl.shortcut).split('|')) out.push({ combo: s, id: 'tool.' + tl.id, label: tl.label, group: 'tools', icon: tl.icon, tool: true, order: tl.order });
  return out;
}

/** run the handlers of a combo; true when something ran */
export function dispatchCombo(combo) {
  if (!map) build();
  const list = map.get(normShortcut(combo));
  if (!list) return false;
  for (const c of list) {
    if (!shownInMode(c) || (c.when && !c.when(editor))) continue;
    try { c.run(editor); } catch (err) { console.error('command', c.id, err); }
    return true;
  }
  return false;
}

let inGame = false;   // the last pointer press was inside a PlayTest frame
const GAME_KEEPS = new Set(['esc', 'f5']);   // what the editor still answers while the game has the keyboard
export function installShortcuts() {
  addEventListener('pointerdown', (e) => { inGame = !!(e.target && e.target.closest && e.target.closest('[data-fs="playtest-screen"]')); }, true);
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('.menu, .tour')) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) && e.target.closest?.('[role=tablist], [role=radiogroup], [role=separator]')) return;
    if (isTyping(e.target) && !(e.key === 'Escape')) return;
    if (document.querySelector('.modal-back') && e.key !== 'F1') return;
    const combo = eventCombo(e);
    if (!combo) return;
    if (inGame && !GAME_KEEPS.has(combo)) return;   // W / A / S / D ... go to the game, not to Move / Fit / the scene tools
    // the active tool sees the key first
    const vp = editor.vp;
    if (vp && vp.toolKey && !isTyping(e.target) && vp.toolKey(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (!map) build();
    const list = map.get(normShortcut(combo));
    if (!list) return;
    for (const c of list) {
      if (!shownInMode(c) || (c.when && !c.when(editor))) continue;
      e.preventDefault(); e.stopPropagation();
      try { c.run(editor); } catch (err) { console.error('command', c.id, err); }
      return;
    }
  }, true);
}
