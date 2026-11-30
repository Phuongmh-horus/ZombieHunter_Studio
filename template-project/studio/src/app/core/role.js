// The user's role (VE / UA / Dev): one global choice shown at the top right, stored in localStorage (a UI pref, not the project).
// The UI mode (uimode.js) follows it: UA -> basic, VE and Dev -> expert. Modules read getRole() / useRole() and listen to editor.on('role', ({ role }) => ...);
// entries filter themselves with `roles: [...]` (roles.mjs). Written to <html data-role> for CSS.
import { useEffect, useState } from 'preact/hooks';
import { editor } from './editor.js';
import { ROLES, isRole, roleOfMode } from './roles.mjs';

export { ROLES };
export const ROLE_KEY = 'zombie_hunter.role.v1';

const stored = () => { try { const v = localStorage.getItem(ROLE_KEY); return isRole(v) ? v : null; } catch (e) { return null; } };
let role = 'ua';
const mark = () => { if (typeof document !== 'undefined') document.documentElement.dataset.role = role; };

export const getRole = () => role;
/** true once the user (or a test) picked a role: until then the first-visit picker asks */
export const hasStoredRole = () => !!stored();
/** called once by uimode.js at load: the stored role, else the one the older stored UI mode stands for */
export function initRole(fallbackMode) { role = stored() || roleOfMode(fallbackMode); mark(); }

/** choose the role (saved, then editor.emit('role', { role }) when it changed) */
export function setRole(next) {
  if (!isRole(next)) return;
  const changed = next !== role;
  role = next;
  try { localStorage.setItem(ROLE_KEY, next); } catch (e) { /* private mode: in memory only */ }
  mark();
  if (changed) editor.emit('role', { role });
}

/** Preact hook: the current role, re-rendered on change */
export function useRole() {
  const [r, setR] = useState(role);
  useEffect(() => editor.on('role', (e) => setR(e && isRole(e.role) ? e.role : role)), []);
  return r;
}
