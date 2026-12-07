// Layout store: the docking state (model.mjs), its persistence (localStorage), and the bridge to the older UI API. Components read `layout.get()` and
// re-render on the 'layout' topic. Modules keep calling editor.setUi({ dockOpen, dockTab, inspectorOpen, inspectorTab, dockH, inspectorW }): the bridge
// turns those into reveal / open / size changes, and the same keys are mirrored back into editor.ui (without an event) so existing readers keep working.
import { editor } from '../../core/editor.js';
import { registry, registerCommand } from '../../core/registry.js';
import * as M from './model.mjs';
import { PRESET, presetLayout, dockOf, groupOf, isExpertPanel } from './presets.mjs';
import { isExpert, shownInMode } from '../../core/uimode.js';

const bounds = () => ({ w: innerWidth, h: innerHeight - 28, top: 48 });   // the window minus the status bar; floats stay under the top bar
const KEY = 'zombie_hunter.layout.v1';
let st = null;                       // the layout state
let saveTimer = 0;
const cmdIds = new Set();

const allIds = () => registry.list('panels').map((p) => p.id);
// quiet: a panel whose `when` is off now joins its zone without taking the active tab (model.mjs reconcile)
const modelDefs = () => registry.list('panels').map((p) => ({ id: p.id, parentPanel: p.parentPanel, defaultDock: dockOf(p.id, p), quiet: !!(p.when && !p.when(editor)) }));
const defOf = (id) => registry.panels.get(id);

// UI mode (core/uimode.js): in "Cơ bản" an expert panel is left out of what the shell shows (zones, floats, Window menu, palette) but keeps its place in
// the state, so "Chuyên gia" shows it where it was. A panel revealed on purpose in basic mode (layout.reveal) is shown until it is closed or the mode changes.
const shownInBasic = new Set();
/** true when the UI mode or the user's role hides this panel now (`roles`: strictly the role; `expert`: the mode, unless revealed on purpose) */
const modeHidden = (id) => {
  const d = defOf(id);
  if (d && Array.isArray(d.roles)) return !shownInMode(d);
  return !isExpert() && isExpertPanel(id, d) && !shownInBasic.has(id);
};
/** true when the panel's own `when(editor)` hides it now: docked, floated or maximised */
const whenHidden = (id) => { const d = defOf(id); return !!(d && d.when && !d.when(editor)); };

function load() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (j && j.v === M.LAYOUT_VERSION && j.state && typeof j.state === 'object') return j.state;
  } catch (e) { /* ignore: a broken layout falls back to the preset */ }
  return null;
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ v: M.LAYOUT_VERSION, state: st })); } catch (e) { /* quota / private mode: the layout is kept for the session */ }
  }, 300);
}

/** the start layout: the preset's zones with every registered panel at its default dock (the first panel of a zone is its active tab) */
function fresh() {
  const p = presetLayout(allIds());
  const s = M.reconcile(p, modelDefs());
  for (const z of M.ZONES) { s.zones[z].open = p.zones[z].open && s.zones[z].tabs.length > 0; s.zones[z].active = s.zones[z].tabs[0] ?? null; }
  s.ws = PRESET.id;
  return s;
}

/** the tab a zone shows now (its active one, unless the UI mode or a `when` hides it: then its first shown tab) */
const shownTab = (z) => { const zn = st.zones[z], shown = layout.tabsOf(z); return (shown.find((d) => d.id === zn.active) || shown[0] || {}).id || null; };

/** editor.ui mirror (no event): the old keys describe the bottom / right zones and the focused panel */
function mirror() {
  const b = st.zones.bottom, r = st.zones.right;
  Object.assign(editor.ui, {
    dockOpen: b.open, dockH: typeof b.size === 'number' ? b.size : 292,
    dockTab: st.focus || b.active,
    inspectorOpen: r.open, inspectorW: typeof r.size === 'number' ? r.size : 348, inspectorTab: r.active,
  });
}

function commit(next) {
  if (!next || (st && JSON.stringify(next) === JSON.stringify(st))) return false;
  next.ws = PRESET.id;
  st = next;
  mirror();
  save();
  syncPanelCommands();
  editor.emit('layout', { kind: 'state' });
  return true;
}

/** the old API: setUi({ dockOpen, dockTab, dockH, inspectorOpen, inspectorTab, inspectorW }) */
function compat(p) {
  if (!p || typeof p !== 'object' || !st) return;
  let s = st;
  if ('dockH' in p && Number.isFinite(+p.dockH)) s = M.setZone(s, 'bottom', { size: +p.dockH });
  if ('inspectorW' in p && Number.isFinite(+p.inspectorW)) s = M.setZone(s, 'right', { size: +p.inspectorW });
  if ('dockOpen' in p && !p.dockTab && p.dockOpen !== undefined) s = M.setZone(s, 'bottom', { open: !!p.dockOpen });
  if ('inspectorOpen' in p && p.inspectorOpen !== undefined) s = M.setZone(s, 'right', { open: !!p.inspectorOpen });
  // an expert panel opened on purpose (setUi({ dockTab })) shows in basic mode too, like layout.reveal
  const markBasic = (id) => { if (!isExpert() && isExpertPanel(id, defOf(id))) shownInBasic.add(id); };
  if (p.dockTab && defOf(p.dockTab)) { markBasic(p.dockTab); s = reveal(s, p.dockTab); }
  if (p.inspectorTab && defOf(p.inspectorTab)) { markBasic(p.inspectorTab); s = reveal(s, p.inspectorTab); }
  commit(s);
}
function reveal(s, id) {
  const def = defOf(id) || {};
  return M.reveal(s, id, { defaultDock: dockOf(id, def) });
}

// ------------------------------------------------------------------------------------------------------------------------ palette
function syncPanelCommands() {
  // a panel whose module was taken out of the registry takes its "show panel" command with it
  const live = new Set(registry.list('panels').map((p) => p.id));
  for (const id of [...cmdIds]) if (!live.has(id)) { cmdIds.delete(id); registry.remove('commands', 'layout.panel.' + id); }
  for (const p of registry.list('panels')) {
    if (cmdIds.has(p.id)) continue;
    cmdIds.add(p.id);
    registerCommand({ id: 'layout.panel.' + p.id, label: p.title, icon: p.icon || 'dots', group: 'layout', order: 60, keywords: 'bang panel cua so window dock',
      when: () => { const d = defOf(p.id); return Array.isArray(d && d.roles) ? shownInMode(d) : isExpert() || !isExpertPanel(p.id, d); }, run: () => layout.reveal(p.id) });
  }
}

// ------------------------------------------------------------------------------------------------------------------------ public API
export const layout = {
  get: () => st,
  visible: (id) => !!st && !modeHidden(id) && !whenHidden(id) && M.isVisible(st, id),
  /** true when the UI mode ("Cơ bản") or the panel's own `when()` hides this panel now; it keeps its place */
  hiddenByMode: (id) => modeHidden(id) || whenHidden(id),
  /** panel definitions of a zone, in tab order, without the ones hidden by their `when()` or by the UI mode */
  tabsOf(z) {
    if (!st) return [];
    return st.zones[z].tabs.map((id) => defOf(id)).filter((d) => d && !modeHidden(d.id) && !whenHidden(d.id));
  },
  /** the floats the shell shows (the UI mode hides the expert ones) */
  floats: () => (st ? st.floats.filter((f) => !modeHidden(f.id) && !whenHidden(f.id)) : []),
  /** every registered panel with its placement: { id, title, icon, group, where: zone | 'float' | null }; "Cơ bản" lists no expert panel */
  catalog() {
    return registry.list('panels').filter((p) => !modeHidden(p.id)).map((p) => {
      const l = st && M.locate(st, p.id);
      return { id: p.id, title: p.title, icon: p.icon, group: groupOf(p.id, p), where: !l ? null : l.float ? 'float' : l.zone, open: !!st && M.isVisible(st, p.id) };
    });
  },
  /** show a panel; an expert panel revealed in "Cơ bản" (a module asked for it) is shown until it is closed or the mode changes */
  reveal(id) {
    if (!defOf(id)) return;
    if (!isExpert() && isExpertPanel(id, defOf(id)) && !shownInBasic.has(id)) { shownInBasic.add(id); if (!commit(reveal(st, id))) editor.emit('layout', { kind: 'mode' }); return; }
    commit(reveal(st, id));
  },
  toggle(id) { if (layout.visible(id)) layout.close(id); else layout.reveal(id); },
  close(id) { shownInBasic.delete(id); if (!commit(M.closePanel(st, id))) editor.emit('layout', { kind: 'mode' }); },
  /** drop a panel as a tab of a zone (index = slot in the strip, null = end) */
  dock(id, zone, index = null) { commit(M.placeTab(st, id, zone, index)); },
  float(id, rect) {
    const r = rect ? M.clampFloat({ x: rect.x, y: rect.y, w: rect.w || 420, h: rect.h || 380, min: false }, bounds()) : null;
    commit(M.floatPanel(st, id, r));
  },
  /** a resize goes to the tab the zone shows (a tab with its own width keeps it) */
  setZone(z, patch) { if (st && patch && 'size' in patch && !patch.tab) patch = { ...patch, tab: shownTab(z) }; commit(M.setZone(st, z, patch)); },
  /** the size of a zone now (px or 'NN%'): the width of the tab it shows when that tab has its own */
  sizeOf(z) { return st ? M.sizeOf(st.zones[z], shownTab(z)) : 0; },
  moveFloat(id, patch) {
    const f = st.floats.find((x) => x.id === id);
    if (!f) return;
    const c = M.clampFloat({ ...f, ...patch }, bounds());
    commit(M.moveFloat(st, id, { x: c.x, y: c.y, w: c.w, h: c.h, ...('min' in patch ? { min: patch.min } : {}) }));
  },
  /** after a window resize: every float back on screen */
  fit() { if (!st) return; for (const f of st.floats) { const c = M.clampFloat(f, bounds()); if (c.x !== f.x || c.y !== f.y || c.w !== f.w || c.h !== f.h) commit(M.moveFloat(st, f.id, { x: c.x, y: c.y, w: c.w, h: c.h })); } },
  /** full-window view of a panel (the viewport stays mounted underneath); again = restore */
  maximise(id) {
    if (!id || st.max === id) return commit(M.setMax(st, null));
    if (!defOf(id)) return false;
    return commit(M.setMax(reveal(st, id), id));
  },
  /** back to the preset layout ("Đặt lại bố cục") */
  reset() {
    shownInBasic.clear();
    st = fresh();
    mirror(); save(); syncPanelCommands();
    editor.emit('layout', { kind: 'reset' });
  },
};

// Esc restores the maximised panel. Added in the capture phase when this module loads, so it runs before a module's own early key listeners (a canvas
// that takes Esc to deselect): the max layer covers them.
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !st || !st.max || modeHidden(st.max) || whenHidden(st.max) || document.querySelector('.modal-back')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    layout.maximise(st.max);
  }, true);
}

/** called once after the modules registered their panels */
export function startLayout() {
  const stored = load();
  st = stored ? M.reconcile(stored, modelDefs()) : fresh();
  st.ws = PRESET.id;
  mirror();
  editor.provide('layout.visible', (id) => layout.visible(id));
  if (typeof window !== 'undefined') window.__layout = layout;   // debugging / tests
  editor.on('ui', compat);
  editor.on('registry', () => { if (st) commit(M.reconcile(st, modelDefs())); });
  // the UI mode changed: the state is not touched (an expert panel keeps its place), the shell re-renders what it shows
  editor.on('uimode', () => {
    shownInBasic.clear();
    if (st && st.max && modeHidden(st.max)) commit(M.setMax(st, null));
    editor.emit('layout', { kind: 'mode' });
  });
  syncPanelCommands();
  editor.emit('layout', { kind: 'start' });
  return layout;
}
