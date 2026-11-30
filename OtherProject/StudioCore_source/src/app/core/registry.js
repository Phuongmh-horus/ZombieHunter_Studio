// Plug-in registries: the shell renders whatever the modules register (panels, tools, commands, overlays, top-bar items ...).
// Every register* call is idempotent per id (a second call replaces the first), so hot re-registration is safe.
import { Emitter } from './events.js';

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
  }
  _put(map, kind, def) {
    if (!def || !def.id) throw new Error(`register ${kind}: missing id`);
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
}
export const registry = new Registry();

/**
 * Inspector / dock tab.
 * @param {{ id:string, slot:'inspector'|'dock', title:string /* i18n key *\/, icon?:string, order?:number, component:Function,
 *           badge?:Function /* component rendered next to the tab title (counts, dots) *\/, keywords?:string }} def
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
 *           run:Function, when?:Function /* () => boolean *\/, keywords?:string }} def
 */
export const registerCommand = (def) => registry._put(registry.commands, 'commands', { order: 100, ...def });

/**
 * Viewport overlay drawn on the 2D canvas above the WebGL world.
 * `create(vp, editor)` returns `{ draw(ctx, vp, dt), dispose?() , hitTest?(sx, sy, vp) }`.
 */
export const registerOverlay = (def) => registry._put(registry.overlays, 'overlays', { order: 100, ...def });

/** Extra top-bar item: `{ id, align:'left'|'right', order, component }` */
export const registerTopbar = (def) => registry._put(registry.topbar, 'topbar', { align: 'right', order: 100, ...def });
/** Status-bar item: `{ id, align:'left'|'right', order, component }` */
export const registerStatus = (def) => registry._put(registry.status, 'status', { align: 'left', order: 100, ...def });
/** Floating widget inside the viewport: `{ id, anchor:'tl'|'tr'|'bl'|'br'|'top'|'bottom', order, component }` */
export const registerHud = (def) => registry._put(registry.hud, 'hud', { anchor: 'tr', order: 100, ...def });
