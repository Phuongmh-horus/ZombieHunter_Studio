// UI mode "Cơ bản / Chuyên gia" (docs/LAYOUT.md section 3). It is a function of the user's role (role.js): UA -> basic, VE and Dev -> expert; the top bar shows
// the role switch, and this module keeps the mode (and the older isExpert() / setUiMode() API) in step with it. Default role UA (basic) for non-technical users.
// Basic hides what is marked `expert` (panels, slot items, top-bar items, palette commands); an entry with `roles` is shown for those roles only and ignores the
// mode. Nothing is deleted: a panel hidden by the mode or the role keeps its place in the layout and comes back there.
// Modules read isExpert() / useUiMode() and listen to editor.on('uimode', ({ mode }) => ...); it fires on every role change, even when the mode stays "expert".
// Stored in localStorage (a UI pref, not the project). The test harness (tools/studio_test.mjs openStudio) starts as Dev so the suites see every control.
import { useEffect, useState } from 'preact/hooks';
import { editor } from './editor.js';
import { getRole, setRole, initRole } from './role.js';
import { modeOfRole, shownFor } from './roles.mjs';

export const UI_MODE_KEY = 'zombie_hunter.uimode.v1';
export const UI_MODES = Object.freeze(['basic', 'expert']);

function read() {
  try { return localStorage.getItem(UI_MODE_KEY) === 'expert' ? 'expert' : 'basic'; } catch (e) { return 'basic'; }
}
initRole(read());                       // the stored role, else the role the stored mode stands for
let mode = modeOfRole(getRole());

/** 'basic' | 'expert' */
export const uiMode = () => mode;
export const isExpert = () => mode === 'expert';

/** switch the mode: it picks the role the mode stands for (basic -> UA, expert -> Dev) unless the current role already runs in it */
export function setUiMode(next) {
  const m = next === 'expert' ? 'expert' : 'basic';
  if (m === mode) return;
  setRole(m === 'expert' ? 'dev' : 'ua');
}

// the role changed: the mode follows (saved for the older reader), and the shell re-renders even when the mode stayed the same (dev <-> ve)
editor.on('role', () => {
  mode = modeOfRole(getRole());
  try { localStorage.setItem(UI_MODE_KEY, mode); } catch (e) { /* private mode: in memory only */ }
  editor.emit('uimode', { mode });
});

/** Preact hook: the current mode, re-rendered on change */
export function useUiMode() {
  const [m, setM] = useState(mode);
  useEffect(() => editor.on('uimode', (e) => setM(e && e.mode === 'expert' ? 'expert' : 'basic')), []);
  return m;
}

/** true when a registry entry (panel, slot item, top-bar item, command) is shown now: its `roles` when it has them, else `expert: true` entries only in "Chuyên gia" */
export const shownInMode = (def) => shownFor(def, getRole());
