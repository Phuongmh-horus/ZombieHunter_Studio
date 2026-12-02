// The editor model: ONE singleton (`editor`) holding the document (the stage JSON, opaque to the shell), selection, view state, undo history and shared
// services. Panels never talk to each other: they read this object, call its methods and subscribe to topics (hooks.js `useTopic`). Game specifics
// (what a stage contains, how it is compiled / validated) come from the GameAdapter, never from here.
//
// Topics (editor.on(topic, fn)):  level  settings  ad  selection  tool  view  hover  analysis  history  project  tasks  services  ui  focus  toast  ready  viewport  registry
//   'level' payload: { kind:'load'|'replace'|'edit'|'undo'|'redo'|'patch'|'commit', path?, full?, label? }
import { Emitter } from './events.js';
import { deepClone, deepEqual, getPath, setPath, debounce, uid } from './util.js';
import { resolveAd } from '../../playable/adcfg.js';
import { getGameAdapter } from '../../shared/game-adapter.mjs';
import { registry } from './registry.js';
import { normalizeSelection, mergeSelection, selectionItems, sameSelection, pruneSelection } from './selection.mjs';
import { itemsRect } from '../viewport/hit.mjs';

// layer ids of the viewport menu (docs/EDITOR_VIEWPORT.md section 4): overlay layers + renderer layers; modules may register more through registerOverlay({layer})
export const DEFAULT_LAYERS = { grid: true, frame: false, minimap: true };
const WIN_H = typeof innerHeight === 'number' ? innerHeight : 900;
const UI_DEFAULTS = { lang: 'vi', inspectorW: 348, dockH: Math.max(200, Math.min(292, Math.round(WIN_H * 0.3))), inspectorOpen: true, dockOpen: WIN_H >= 760, inspectorTab: 'level', dockTab: 'analysis', collapsed: {}, hudTips: true };
export const DEFAULT_FRAME = { cols: 11, rows: 23, cell: 1.171003 };

class History {
  constructor(ed) { this.ed = ed; this.undoStack = []; this.redoStack = []; this.max = 400; this.groups = []; this.seq = 0; }
  clear() { this.undoStack.length = 0; this.redoStack.length = 0; this.groups.length = 0; this.ed.emit('history'); }
  push(entry) {
    entry.time = performance.now(); entry.id = ++this.seq;
    const g = this.groups[this.groups.length - 1];
    if (g) { g.entries.push(entry); return; }
    this.undoStack.push(entry);
    this.redoStack.length = 0;
    if (this.undoStack.length > this.max) this.undoStack.shift();
    this.ed.emit('history');
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  list() { return this.undoStack.map((e) => ({ id: e.id, label: e.label || e.kind })); }
}

export class Editor extends Emitter {
  constructor() {
    super();
    this.ready = false;
    this.registry = registry;
    /** @type {import('./assets.js').Assets} */ this.assets = null;
    this.level = null;                               // the stage JSON (Unity schema), edited in place through patch()/exec()
    this.rev = 0;                                    // bumps on every level change (cache key for derived data)
    this.settings = {};                              // runtime settings handed to the playable / exporter (game defines the keys)
    this.ad = resolveAd({});                         // ad config (src/playable/adcfg.js)
    this.network = 'generic';                        // selected network id for export
    this.project = { id: uid('p'), dirty: false, savedAt: 0, source: '' };
    this.selection = { kind: 'none' };
    this.tool = 'select';
    this.toolState = {};
    this.view = { cx: 0, cy: 0, ppu: 24, mode: 'edit', aspect: 9 / 16, layers: { ...DEFAULT_LAYERS }, scroll: 0 };   // cx/cy/ppu/scroll are written by the Viewport only
    this.hover = null;                               // { cx, cy, x, y } | null  (cx = column, cy = row, x/y metres)
    this.hoverItem = null;                           // { kind, id? } | null : the item under the cursor (select tool)
    this.clipboard = null;                           // { kind:'sc-clip', items:[...] } (level.copy / level.paste)
    this.playtest = { on: false, starting: false, paused: false, speed: 1, seed: 1, bot: false, sim: null, stats: null, hud: null, events: [], series: [], steps: 0, error: null, frame: 9 / 16 };   // hosted by the viewport (docs/EDITOR_VIEWPORT.md section 6)
    this.ui = { ...UI_DEFAULTS, collapsed: {} };
    this.analysis = { validation: null };
    this.services = {};
    this.tasks = [];
    this.history = new History(this);
    this._cache = {};
    this._validate = debounce(() => this._runValidation(), 220);
    registry.on('change', (kind) => this.emit('registry', kind));
  }

  // ------------------------------------------------------------------------------------------------------------------------ boot
  init(assets) { this.assets = assets; return this; }
  markReady() { this.ready = true; this.emit('ready'); }
  /** modules publish services here (analysis pool, ghost provider ...) so others can use them without importing each other */
  provide(name, impl) { this.services[name] = impl; this.emit('services', name); return impl; }
  service(name) { return this.services[name] || null; }
  run(commandId, args) {
    const c = registry.commands.get(commandId);
    if (!c) { console.warn('unknown command', commandId); return; }
    if (c.when && !c.when(this)) return;
    return c.run(this, args);
  }

  // ------------------------------------------------------------------------------------------------------------------------ level lifecycle
  get adapter() { return getGameAdapter(); }
  get levelName() { const L = this.level; if (!L) return ''; const A = this.adapter; return (A.levelName ? A.levelName(L) : (L.DraftName || (L.StageId != null ? `Stage ${L.StageId}` : 'Stage'))) || ''; }
  /** frame of the stage as the viewport draws it: { cols, rows, cell, id } (from `Grid{Columns,Rows,CellSize}` when present) */
  get frame() {
    const L = this.level, g = (L && L.Grid) || {};
    return { id: L && L.StageId != null ? L.StageId : null, cols: g.Columns || DEFAULT_FRAME.cols, rows: g.Rows || DEFAULT_FRAME.rows, cell: g.CellSize || DEFAULT_FRAME.cell };
  }
  /** compiled level (cached by rev) = adapter.compileLevel(level) */
  get compiled() {
    if (!this.level) return null;
    const c = this._cache;
    if (c.compiled && c.compiledRev === this.rev) return c.compiled;
    try { c.compiled = this.adapter.compileLevel(this.level, {}); } catch (e) { c.compiled = null; console.warn('compileLevel failed', e); }   // `{}` bypasses the adapter's per-object WeakMap cache: the editor edits the level object IN PLACE
    c.compiledRev = this.rev;
    return c.compiled;
  }
  /** Load a level as the document (history cleared). `src` = object | JSON text. opts: { source?, settings?, ad?, network?, projectId? } */
  loadLevel(src, opts = {}) {
    const A = this.adapter;
    const level = A.parseLevel ? A.parseLevel(src) : (typeof src === 'string' ? JSON.parse(src) : deepClone(src));
    this.level = level; this.rev++;
    if (opts.settings !== undefined) this.settings = opts.settings ? deepClone(opts.settings) : (A.defaultSettings ? A.defaultSettings() : {});
    if (opts.ad !== undefined) this.ad = resolveAd(opts.ad || {});
    if (opts.network) this.network = opts.network;
    this.project = { id: opts.projectId || uid('p'), dirty: false, savedAt: 0, source: opts.source || '' };
    this.selection = { kind: 'none' };
    this.analysis = { validation: null };
    this._cache = {};
    this.history.clear();
    this.emit('level', { kind: 'load', full: true });
    this.emit('settings', { full: true, kind: 'load' }); this.emit('ad', { full: true, kind: 'load' });   // kind 'load': opening a document is not an edit (the autosave in core/persist.js skips it, so an untouched stage is not saved as "mine")
    this.emit('selection'); this.emit('analysis', { kind: 'reset' }); this.emit('project');
    this._validate();
    return level;
  }
  /** load one of the shipped stages by id ('1' .. '75') */
  async openTemplate(id) {
    const json = await this.assets.templateJson(id);
    return this.loadLevel(json, { source: String(id), settings: null, ad: null });
  }
  /** swap the whole level as ONE undoable step (generator / "new level") */
  replaceLevel(next, label = 'Replace level') {
    const prev = this.level;
    const level = typeof next === 'string' ? JSON.parse(next) : next;
    const swap = (to) => { this.level = to; this.rev++; this._cache = {}; this.selection = { kind: 'none' }; this.emit('selection'); };
    swap(level);
    this.history.push({ kind: 'fn', label, undo: () => swap(prev), redo: () => swap(level) });
    this._changed({ kind: 'replace', full: true, label });
    return level;
  }

  // ------------------------------------------------------------------------------------------------------------------------ editing + history
  get dirty() { return this.project.dirty; }
  markDirty() { if (!this.project.dirty) { this.project.dirty = true; this.emit('project'); } }
  /**
   * Generic undoable command: `exec(label, redo, undo)` runs redo() now and records the pair as ONE history entry.
   * Tools use it for strokes: do the whole stroke live with `changed()`, then `commit(label, redo, undo)` once on pointer-up (redo is NOT re-run).
   */
  exec(label, redo, undo) { redo(); this.rev++; this.history.push({ kind: 'fn', label, undo, redo }); this._changed({ kind: 'edit', label }); }
  commit(label, redo, undo) { this.history.push({ kind: 'fn', label, undo, redo }); this._changed({ kind: 'commit', label }); }
  /** announce a change already applied that must NOT enter the history (live preview during a drag) */
  changed(evt = {}) { this.rev++; this._changed({ kind: 'edit', ...evt }); }
  /**
   * Undoable property edit. target: 'level' | 'settings' | 'ad'. path: 'Grid.Rows'. Value is deep-cloned.
   * opts: { label, coalesce:'key' } consecutive patches with the same target+path+coalesce within 900 ms merge (slider drags).
   */
  patch(target, path, value, opts = {}) {
    const root = this._root(target);
    const before = deepClone(getPath(root, path));
    value = deepClone(value);
    if (deepEqual(before, value)) return false;
    setPath(root, path, deepClone(value));
    if (target === 'level') this.rev++;
    const top = this.history.undoStack[this.history.undoStack.length - 1];
    const now = performance.now();
    if (opts.coalesce && !this.history.groups.length && top && top.kind === 'patch' && top.target === target && top.path === path && top.coalesce === opts.coalesce && now - top.time < 900) {
      top.after = deepClone(value); top.time = now; this.history.redoStack.length = 0;
    } else this.history.push({ kind: 'patch', target, path, before, after: deepClone(value), coalesce: opts.coalesce, label: opts.label || `${target}.${path}` });
    this._changed({ kind: 'patch', target, path, label: opts.label });
    return true;
  }
  patchMany(target, map, opts = {}) { return this.group(opts.label || 'Edit', () => { for (const [p, v] of Object.entries(map)) this.patch(target, p, v, { ...opts, label: opts.label }); }); }
  /** run fn; everything it commits becomes ONE undo step called `label` */
  group(label, fn) {
    const g = { entries: [] };
    this.history.groups.push(g);
    let res;
    try { res = fn(); } finally { this.history.groups.pop(); }
    if (g.entries.length) {
      if (g.entries.length === 1) { g.entries[0].label = label || g.entries[0].label; this.history.push(g.entries[0]); }
      else this.history.push({ kind: 'group', label, entries: g.entries });
    }
    return res;
  }
  undo() { return this._step('undo'); }
  redo() { return this._step('redo'); }
  _step(dir) {
    const from = dir === 'undo' ? this.history.undoStack : this.history.redoStack;
    const to = dir === 'undo' ? this.history.redoStack : this.history.undoStack;
    const e = from.pop();
    if (!e) return false;
    const evt = this._apply(e, dir);
    to.push(e);
    this.emit('history');
    this.rev++;
    this._changed({ ...evt, kind: dir, label: e.label });
    this.toast(`${dir === 'undo' ? '↶' : '↷'} ${e.label || ''}`, { kind: 'info', duration: 1200, silent: true });
    return true;
  }
  _apply(e, dir) {
    const undo = dir === 'undo';
    switch (e.kind) {
      case 'patch': { const root = this._root(e.target); setPath(root, e.path, deepClone(undo ? e.before : e.after)); return { target: e.target, path: e.path }; }
      case 'fn': { (undo ? e.undo : e.redo)(); return { full: true }; }
      case 'group': {
        const targets = new Set();
        for (const sub of (undo ? [...e.entries].reverse() : e.entries)) { const r = this._apply(sub, dir); if (r.target) targets.add(r.target); }
        return { full: true, targets: [...targets] };
      }
      default: throw new Error('unknown history entry ' + e.kind);
    }
  }
  _root(target) {
    if (target === 'level') return this.level;
    if (target === 'settings') return this.settings;
    if (target === 'ad') return this.ad;
    throw new Error('patch target must be level | settings | ad');
  }
  _changed(evt) {
    this.markDirty();
    const target = evt.target || 'level';
    if (evt.targets) for (const tg of evt.targets) if (tg !== 'level') this.emit(tg, evt);
    if (target === 'level') { this._pruneSelection(); this.emit('level', evt); this._validate(); } else this.emit(target, evt);
  }

  // ------------------------------------------------------------------------------------------------------------------------ selection / tool / view
  // ---- selection model (src/app/core/selection.mjs): { kind:'none'|'stage'|'multi'|<game kind>, id?, items? } ; the game tells whether an item still exists with GameAdapter.hasItem(level, kind, id)
  get _exists() { const a = this.adapter; return a && a.hasItem ? (kind, id) => !!a.hasItem(this.level, kind, id) : undefined; }
  select(sel) {
    sel = normalizeSelection(sel, this.level, this._exists);
    if (sameSelection(sel, this.selection)) return;
    this.selection = sel; this.emit('selection', sel);
  }
  /** mode: 'set' | 'add' | 'toggle' | 'remove' ; items: [{kind, id}] (an item without id replaces the selection) */
  selectItems(items, mode = 'set') { this.select(mergeSelection(this.selection, items, mode, this.level, this._exists)); }
  /** flat list of the selected things [{kind,id}] ([] for none / stage) */
  selectedItems() { return selectionItems(this.selection); }
  isSelected(kind, id) { return selectionItems(this.selection).some((i) => i.kind === kind && (id === undefined || i.id === id)); }
  selectionIds(kind) { return selectionItems(this.selection).filter((i) => i.kind === kind).map((i) => i.id); }
  /** remove ids that no longer exist (called after every level change) */
  _pruneSelection() { const n = pruneSelection(this.selection, this.level, this._exists); if (n !== this.selection) { this.selection = n; this.emit('selection', n); } }
  setHoverItem(it) { const a = this.hoverItem, b = it || null; if (a === b || (a && b && a.kind === b.kind && a.id === b.id)) return; this.hoverItem = b; this.emit('hover', this.hover); }
  /** move the camera to the selection (or `items`) */
  focusSelection(items) { const r = itemsRect(this.level, items || selectionItems(this.selection)); if (r) this.focus({ rect: r }); return !!r; }
  setTool(id) { if (id === this.tool || !registry.tools.has(id)) return; this.tool = id; this.emit('tool', id); }
  toolOpts(id, defaults = {}) { return (this.toolState[id] ||= { ...defaults }); }
  /** merge `patch` into the options of a tool and announce it (topic 'tool'): the palette uses editor.setToolOpts('brush', { typeKey }) */
  setToolOpts(id, patch) { Object.assign(this.toolOpts(id), patch); this.emit('tool', this.tool); }
  setLayer(id, on) { if (this.view.layers[id] === !!on) return; this.view.layers[id] = !!on; this.emit('view', { layer: id }); }
  layerOn(id) { return this.view.layers[id] !== false; }
  setViewMode(mode) { if (mode === this.view.mode) return; this.view.mode = mode; this.emit('view', { mode }); }
  setFrameAspect(a) { this.view.aspect = a; this.emit('view', { aspect: a }); }
  /** ask the viewport to move: { x, y, ppu? } | { rect:{minX,minY,maxX,maxY} } | { cell:[col,row] } | { fit:'level'|'width' } ; animate defaults to true */
  focus(target) { this.emit('focus', target); }
  setHover(h) { this.hover = h; this.emit('hover', h); }
  setUi(patch) { Object.assign(this.ui, patch); this.emit('ui', patch); }
  toggleSection(id, collapsed) { this.ui.collapsed = { ...this.ui.collapsed, [id]: collapsed }; this.emit('ui', { collapsed: id }); }
  toast(message, opts = {}) { this.emit('toast', { message, kind: 'info', duration: 2600, ...opts }); }
  /** long running work shown in the status bar: const task = editor.task('Phân tích'); task.update(0.4); task.done(); */
  task(label, { cancel } = {}) {
    const t = { id: uid('t'), label, progress: null, cancel, update: (p, l) => { t.progress = p; if (l) t.label = l; this.emit('tasks'); }, done: () => { this.tasks = this.tasks.filter((x) => x !== t); this.emit('tasks'); } };
    this.tasks = [...this.tasks, t];
    this.emit('tasks');
    return t;
  }

  _runValidation() {
    const L = this.level;
    if (!L) return;
    let res;
    try { res = this.adapter.validateLevel ? this.adapter.validateLevel(L) : { ok: true, errors: [], warnings: [] }; } catch (e) { res = { ok: false, errors: [{ code: 'VALIDATE_CRASH', message: String(e.message || e) }], warnings: [] }; }
    const issues = [...(res.errors || []).map((x) => ({ severity: 'error', ...x })), ...(res.warnings || []).map((x) => ({ severity: 'warning', ...x }))];
    this.analysis.validation = { rev: this.rev, ok: res.ok !== false && !(res.errors || []).length, issues };
    this.emit('analysis', { kind: 'validation' });
  }
  validateNow() { this._validate.cancel(); this._runValidation(); return this.analysis.validation; }
}

export const editor = new Editor();
if (typeof window !== 'undefined') window.__studio = editor;
