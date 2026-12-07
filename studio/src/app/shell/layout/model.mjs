// Docking layout model (pure, no DOM): zones + floating windows + the panel placement rules. Used by the store (store.js), the
// presets (presets.mjs) and the node test (tools/layout_test.mjs). Every function returns a NEW state; the input is never mutated.
//
// Zones: left | right (side columns), top | bottom (bands of the centre column, above / below the viewport).
// A panel id is in ONE place: a zone tab list, the floats list, or nowhere (= closed). `seen` remembers the panels the layout already
// placed, so a panel the user closed stays closed; a panel registered later is placed at its default dock.
export const ZONES = ['left', 'right', 'bottom', 'top'];
export const DOCK_TARGETS = [...ZONES, 'float'];
export const LAYOUT_VERSION = 2;
const clone = (x) => JSON.parse(JSON.stringify(x));

const zone = (size, open) => ({ tabs: [], active: null, size, open });
export function emptyLayout() {
  return {
    v: LAYOUT_VERSION, ws: 'design',
    zones: { left: zone(264, false), right: zone(340, true), bottom: zone(292, true), top: zone(220, false) },
    floats: [], seen: [], max: null, focus: null, z: 10,
  };
}

/** where a panel is: { zone, index } | { float: true } | null (closed) */
export function locate(s, id) {
  for (const z of ZONES) { const i = s.zones[z].tabs.indexOf(id); if (i >= 0) return { zone: z, index: i }; }
  if (s.floats.some((f) => f.id === id)) return { float: true };
  return null;
}
export const isVisible = (s, id) => {
  const l = locate(s, id);
  if (!l) return false;
  if (l.float) return true;
  return s.zones[l.zone].open && s.zones[l.zone].tabs.length > 0;
};

// internal: remove a panel from wherever it is (mutates the clone `s`)
function detach(s, id) {
  for (const z of ZONES) {
    const zn = s.zones[z], i = zn.tabs.indexOf(id);
    if (i < 0) continue;
    zn.tabs.splice(i, 1);
    if (zn.active === id) zn.active = zn.tabs[Math.min(i, zn.tabs.length - 1)] ?? null;
  }
  s.floats = s.floats.filter((f) => f.id !== id);
  if (s.max === id) s.max = null;
}
const remember = (s, id) => { if (!s.seen.includes(id)) s.seen.push(id); };

/** put a panel as a tab of a zone at `index` (null = end). The zone opens and the panel becomes its active tab. */
export function placeTab(state, id, dock, index = null) {
  const s = clone(state);
  if (!ZONES.includes(dock)) return floatPanel(s, id, null);
  const from = locate(s, id);
  if (from && !from.float && from.zone === dock && index != null && from.index < index) index -= 1;   // same zone: the removed tab shifts the slot
  detach(s, id);
  const zn = s.zones[dock];
  const at = index == null || index > zn.tabs.length ? zn.tabs.length : Math.max(0, index);
  zn.tabs.splice(at, 0, id);
  zn.active = id; zn.open = true;
  remember(s, id); s.focus = id;
  return s;
}
export function floatRect(s) {
  const n = s.floats.length;
  return { x: 240 + (n % 6) * 28, y: 120 + (n % 6) * 26, w: 420, h: 380 };
}
/** float a panel. rect = { x, y, w, h } in app pixels (null = a default rect) */
export function floatPanel(state, id, rect) {
  const s = clone(state);
  detach(s, id);
  s.z += 1;
  const r = rect || floatRect(s);
  s.floats.push({ id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), z: s.z, min: false });
  remember(s, id); s.focus = id;
  return s;
}
/** make the panel visible and current: its zone opens and shows it, a float is raised, a closed panel is opened at `def.defaultDock` */
export function reveal(state, id, def = {}) {
  const l = locate(state, id);
  if (!l) return placeDefault(state, id, def);
  const s = clone(state);
  if (l.float) { s.z += 1; const f = s.floats.find((x) => x.id === id); f.z = s.z; f.min = false; }
  else { s.zones[l.zone].active = id; s.zones[l.zone].open = true; }
  s.focus = id;
  return s;
}
function placeDefault(state, id, def) {
  const dock = def.defaultDock || 'bottom';
  if (dock === 'float') return floatPanel(state, id, def.rect || null);
  return placeTab(state, id, dock);
}
/** remove the panel from the layout (closed; stays closed until reopened) */
export function closePanel(state, id) { const s = clone(state); detach(s, id); if (s.focus === id) s.focus = null; return s; }
/** the size of a zone while `tab` shows: zn.sizes holds a size per tab (the character library widens the left column), else zn.size */
export const sizeOf = (zn, tab = zn && zn.active) => (zn && zn.sizes && tab && zn.sizes[tab] != null ? zn.sizes[tab] : zn ? zn.size : 0);
/** change a zone: size / open / active. patch.tab: the tab the size is for (default the active one; a tab with its own size keeps it there) */
export function setZone(state, z, patch) {
  const s = clone(state); const zn = s.zones[z];
  if ('size' in patch) {
    const k = patch.tab || zn.active;
    if (zn.sizes && k && zn.sizes[k] != null) zn.sizes[k] = Math.round(patch.size); else zn.size = Math.round(patch.size);
  }
  if ('open' in patch) zn.open = !!patch.open;
  if (patch.active && zn.tabs.includes(patch.active)) zn.active = patch.active;
  return s;
}
/** move / resize a float (raise it too) */
export function moveFloat(state, id, patch) {
  const s = clone(state); const f = s.floats.find((x) => x.id === id);
  if (!f) return s;
  for (const k of ['x', 'y', 'w', 'h']) if (k in patch) f[k] = Math.round(patch[k]);
  if ('min' in patch) f.min = !!patch.min;
  s.z += 1; f.z = s.z; s.focus = id;
  return s;
}
export function setMax(state, id) { const s = clone(state); s.max = id && locate(s, id) ? id : null; return s; }

/**
 * Bring a layout up to date with the registered panels (`panels`: [{ id, defaultDock, rect, quiet, parentPanel }]):
 * panels that vanished are removed; panels never seen before are placed at their default dock; closed panels stay closed.
 */
export function reconcile(state, panels) {
  let s = clone(state);
  const ids = new Set(panels.map((p) => p.id));
  for (const z of ZONES) {
    const zn = s.zones[z];
    zn.tabs = zn.tabs.filter((id) => ids.has(id));
    if (!zn.tabs.includes(zn.active)) zn.active = zn.tabs[0] ?? null;
  }
  s.floats = s.floats.filter((f) => ids.has(f.id));
  if (s.max && !ids.has(s.max)) s.max = null;
  if (s.focus && !ids.has(s.focus)) s.focus = null;
  for (const p of panels) {
    if (p.parentPanel || s.seen.includes(p.id)) continue;
    // a quiet panel (a mode panel whose mode is not on, e.g. "Kho hình" outside HUD) joins its zone's tabs without taking the zone's active tab or opening it
    const zn = p.quiet && s.zones[p.defaultDock];
    const keep = zn ? { active: zn.active, open: zn.open } : null;
    s = placeDefault(s, p.id, p);
    if (keep) { const z = s.zones[p.defaultDock]; if (keep.active) z.active = keep.active; z.open = keep.open; if (s.focus === p.id) s.focus = null; }
  }
  s.seen = s.seen.filter((id) => ids.has(id));
  return s;
}
/** keep a float fully on screen (bounds: { w, h, top } in app pixels; top = the top bar). A collapsed float only needs its header. */
export function clampFloat(f, bounds) {
  const top = bounds.top || 0;
  const w = Math.max(200, Math.min(f.w, bounds.w)), h = Math.max(120, Math.min(f.h, bounds.h - top));
  const x = Math.max(0, Math.min(f.x, bounds.w - w));
  const y = Math.max(top, Math.min(f.y, bounds.h - (f.min ? 36 : h)));
  return { ...f, x, y, w, h };
}
/** px size of a zone for the given window (size: px or 'NN%' of the width / height); clamped so the viewport keeps room */
export function zoneSize(z, size, win) {
  const raw = typeof size === 'string' && size.endsWith('%') ? (parseFloat(size) / 100) * (z === 'left' || z === 'right' ? win.w : win.h) : size;
  if (z === 'left' || z === 'right') return Math.max(200, Math.min(raw, Math.max(200, win.w * 0.5)));
  return Math.max(120, Math.min(raw, Math.max(120, win.h - 300)));
}
