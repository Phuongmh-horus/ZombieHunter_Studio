// Plug-in registries: the shell renders whatever the modules register (panels, tools, commands, overlays, top-bar items, slot items ...).
// Ownership: each entry carries `owner` = the module that registered it (stamped by withOwner() while a module registers, or passed in the def),
// so removeOwner() can take a whole module out again.
// Every register* call is idempotent per id (a second call replaces the first), so hot re-registration is safe.
import { Emitter } from './events.js';

export const REGISTRY_KINDS = Object.freeze(['panels', 'tools', 'commands', 'overlays', 'topbar', 'status', 'hud', 'slots', 'entries']);

class Registry extends Emitter {
  constructor() {
    super();
    this.panels = new Map();     // inspector / dock tabs
    this.tools = new Map();      // viewport tools
    this.commands = new Map();   // palette + shortcuts
    this.overlays = new Map();   // viewport 2D overlays
    this.topbar = new Map();     // extra top-bar items
    this.status = new Map();     // status-bar items
    this.hud = new Map();        // floating viewport widgets
    this.slots = new Map();      // items a host renders inside its own UI through <Slot name> (shell/Slot.jsx) or reads as data (slotItems)
    this.entries = new Map();    // "how to open" a tool: rows of a tool launcher
    this._owner = null;          // module currently registering (withOwner)
  }
  _put(map, kind, def) {
    if (!def || !def.id) throw new Error(`register ${kind}: missing id`);
    if (this._owner && def.owner === undefined) def = { ...def, owner: this._owner };
    map.set(def.id, def);
    this.emit('change', kind);
    return def;
  }
  /** sorted list (by `order`, then registration order) */
  list(kind, filter) {
    const arr = [...this[kind].values()];
    if (filter) return arr.filter(filter).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    return arr.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }
  /** remove one entry; true when something was removed */
  remove(kind, id) {
    const map = this[kind];
    if (!map || !map.delete(id)) return false;
    this.emit('change', kind);
    return true;
  }
  /** remove every entry registered by `owner` (a module id); returns the number removed */
  removeOwner(owner) {
    let n = 0;
    for (const kind of REGISTRY_KINDS) {
      let hit = 0;
      for (const [id, def] of this[kind]) if (def.owner === owner) { this[kind].delete(id); hit++; }
      if (hit) { n += hit; this.emit('change', kind); }
    }
    return n;
  }
  /** run fn with `owner` stamped on everything it registers (the module loader wraps register() in this) */
  withOwner(owner, fn) {
    const prev = this._owner;
    this._owner = owner;
    try { return fn(); } finally { this._owner = prev; }
  }
  /** the items of one slot, ordered; `when(ctx)` filters (a throwing `when` counts as false) */
  slotItems(name, ctx) {
    return this.list('slots', (d) => {
      if (d.slot !== name) return false;
      if (!d.when) return true;
      try { return !!d.when(ctx); } catch (e) { return false; }
    });
  }
}
export const registry = new Registry();

/**
 * Inspector / dock panel (a dockable panel, docs/LAYOUT.md): a tab of a zone, a floating window or maximised.
 * `slot` ('inspector' -> the right column, 'dock' -> the bottom band) is where it starts unless `defaultDock` ('left'|'right'|'bottom'|'top'|'float') says
 * otherwise; `group` ('design'|'tools'|'publish'|'other') is its section of the Window menu; `expert: true` = shown in the "Chuyên gia" UI mode only
 * (in "Cơ bản" it keeps its place in the layout and comes back there); `roles: ['ve'|'ua'|'dev', ...]` = shown for those roles only (core/roles.mjs; no `roles` = every role;
 * with `roles` the `expert` flag is ignored); `when(editor)` hides it while false.
 * @param {{ id:string, slot:'inspector'|'dock', title:string /* i18n key *\/, icon?:string, order?:number, component:Function,
 *           badge?:Function /* component rendered next to the tab title (counts, dots) *\/, keywords?:string,
 *           defaultDock?:string, group?:string, expert?:boolean, roles?:string[], when?:Function }} def
 */
export const registerPanel = (def) => registry._put(registry.panels, 'panels', { order: 100, ...def });

/**
 * Viewport tool. `create({ editor, vp })` returns the tool instance (see docs/EDITOR_CONTRACT.md, "Tools").
 * @param {{ id:string, label:string /* i18n key *\/, icon:string, shortcut?:string, group?:string, order?:number, cursor?:string,
 *           create:Function, options?:Function /* component shown in the tool-options bar while the tool is active *\/ }} def
 */
export const registerTool = (def) => registry._put(registry.tools, 'tools', { order: 100, group: 'edit', ...def });

/**
 * Command (palette, shortcuts, menus).
 * @param {{ id:string, label:string /* i18n key *\/, icon?:string, shortcut?:string, group?:string, order?:number,
 *           run:Function, when?:Function /* () => boolean *\/, keywords?:string, expert?:boolean /* hidden from the palette in "Cơ bản" *\/, roles?:string[] /* shown for these roles only *\/ }} def
 */
export const registerCommand = (def) => registry._put(registry.commands, 'commands', { order: 100, ...def });

/**
 * Viewport overlay drawn on the 2D canvas above the WebGL world.
 * `create(vp, editor)` returns `{ draw(ctx, vp, dt), dispose?() , hitTest?(sx, sy, vp) }`.
 */
export const registerOverlay = (def) => registry._put(registry.overlays, 'overlays', { order: 100, ...def });

/** Extra top-bar item: `{ id, align:'left'|'right', order, component, expert?, roles? }` (`expert: true` = Chuyên gia only; `roles` = those roles only) */
export const registerTopbar = (def) => registry._put(registry.topbar, 'topbar', { align: 'right', order: 100, ...def });
/** Status-bar item: `{ id, align:'left'|'right', order, component }` */
export const registerStatus = (def) => registry._put(registry.status, 'status', { align: 'left', order: 100, ...def });
/** Floating widget inside the viewport: `{ id, anchor:'tl'|'tr'|'bl'|'br'|'top'|'bottom', order, component }` */
export const registerHud = (def) => registry._put(registry.hud, 'hud', { anchor: 'tr', order: 100, ...def });

/**
 * Slot item: content a host module renders inside its own UI (`<Slot name="publish.step.export" />`, shell/Slot.jsx) or reads as data
 * (registry.slotItems(name, ctx)). Slot names are listed in docs/EDITOR_CONTRACT.md section 2b.
 * @param {{ id:string, slot:string, order?:number, component?:Function /* receives the host's ctx as props *\/, when?:Function /* (ctx) => boolean *\/,
 *           expert?:boolean /* hidden in the "Cơ bản" mode *\/, roles?:string[] /* shown for these roles only *\/, [k:string]:any /* data slots carry their own fields *\/ }} def
 */
export const registerSlot = (def) => {
  if (!def || !def.slot) throw new Error(`register slot ${def && def.id}: missing slot name`);
  return registry._put(registry.slots, 'slots', { order: 100, ...def });
};

/**
 * How to open a tool: a row of a tool launcher (a module may render registry.list('entries')).
 * @param {{ id:string, order?:number, label?:string /* i18n key *\/, what?:string /* i18n key: one line, what the tool is for *\/, icon?:string,
 *           panel?:string /* dock panel id to reveal *\/, open?:Function /* () => any: the rest of the way *\/, [k:string]:any }} def
 */
export const registerEntry = (def) => registry._put(registry.entries, 'entries', { order: 100, ...def });
