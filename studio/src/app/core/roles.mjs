// Studio roles (docs/LAYOUT.md section 3): the pure rules, shared by the state in role.js and by node tests. No DOM, no editor.
// The stored 'dev' role is shown as PLA in the Studio. Keep the id used by saved UI preferences.
// A registry entry (panel, top-bar item, command, slot item) may carry `roles: ['ua', 'dev']`: it is shown for those roles only. An entry with no `roles`
// is shown for every role, except that the older `expert: true` flag still hides it from the UA role (UA runs in the basic UI mode).
export const ROLES = Object.freeze(['ve', 'ua', 'dev']);
export const isRole = (r) => ROLES.includes(r);
export const canAuthor = (role) => role === 'dev';
export const canRecord = (role) => role === 've' || canAuthor(role);

/** the UI mode a role runs in: UA is "basic"; VE and Dev are "expert" */
export const modeOfRole = (role) => (role === 'ua' ? 'basic' : 'expert');
/** the role the older stored UI mode stands for (used when no role was chosen yet) */
export const roleOfMode = (mode) => (mode === 'expert' ? 'dev' : 'ua');

/** true when an entry is shown for `role`: `roles` decides when the entry has it, else the `expert` flag against the role's UI mode */
export function shownFor(def, role) {
  if (def && Array.isArray(def.roles)) return def.roles.includes(role);
  return modeOfRole(role) === 'expert' || !(def && def.expert === true);
}
