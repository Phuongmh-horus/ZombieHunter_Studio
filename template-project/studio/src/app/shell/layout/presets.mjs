// The preset layout of the studio and the default dock of every module panel. A module registers a panel with `slot` ('inspector' | 'dock') and
// optional `defaultDock` ('left' | 'right' | 'bottom' | 'top' | 'float'), `group` (Window-menu section), `expert` (shown in "Chuyên gia" only) and `roles` (shown for those roles only: 've' | 'ua' | 'dev');
// a panel with no `defaultDock` starts in its slot's zone (inspector -> right, dock -> bottom). A panel the user closed stays closed (model.mjs `seen`).
import { emptyLayout } from './model.mjs';

export const GROUPS = ['design', 'tools', 'publish', 'other'];                 // the sections of the Window menu, in order
export const groupOf = (id, def) => (def && def.group) || 'other';
/** true when the panel is shown in the "Chuyên gia" UI mode only (its registration's `expert` flag; a panel with `roles` follows its roles instead) */
export const isExpertPanel = (id, def) => !!(def && def.expert === true && !Array.isArray(def.roles));
export const dockOf = (id, def) => (def && def.defaultDock) || (def && def.slot === 'inspector' ? 'right' : 'bottom');

/** the start sizes: the right column and the bottom band of the old shell (a 760 px high window starts with the band open) */
const RIGHT_W = 348;
const bottomH = (h) => Math.max(200, Math.min(292, Math.round(h * 0.3)));

export const PRESET = { id: 'default' };

/**
 * The layout the studio starts from (and "Đặt lại bố cục" goes back to): panels are placed by their default dock when the store reconciles with the
 * registry, so the preset is the empty zones with their sizes. `win` = { h } of the window.
 */
export function presetLayout(panelIds, win = { h: typeof innerHeight === 'number' ? innerHeight : 800 }) {
  const s = emptyLayout();
  s.ws = PRESET.id;
  s.zones.right = { tabs: [], active: null, size: RIGHT_W, open: true };
  s.zones.bottom = { tabs: [], active: null, size: bottomH(win.h), open: win.h >= 760 };
  s.zones.left = { tabs: [], active: null, size: 264, open: false };
  s.zones.top = { tabs: [], active: null, size: 220, open: false };
  s.seen = [];
  return s;
}
