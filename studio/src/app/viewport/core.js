// Viewport core (feature 008): WebGL world (the game renderer through the GameAdapter, or a placeholder) + 2D overlay canvas + camera (edit view: flat front;
// game view: the player camera in a device frame) + pointer pipeline -> tools + picking (hit.mjs) + playtest hook. Contract: docs/EDITOR_VIEWPORT.md.
// World frame = grid-local metres: x right, y UP, row r covers y in [-(r+1)*cell, -r*cell]; Three.js scene uses three = (x, y, -z).
import * as THREE from 'three';
import { Emitter } from '../core/events.js';
import { editor } from '../core/editor.js';
import { previewBank } from '../core/preview.js';
import { registry } from '../core/registry.js';
import { clamp, isTyping } from '../core/util.js';
import { hitTest, hitStack, pickRect, gridOf, itemsRect } from './hit.mjs';
import { PlaytestHost } from './playtest.js';

export const MIN_PPU = 2;
export const MAX_PPU = 320;
export const GAME_VIEW_H = 25.58;                         // 2 x orthographic size 12.79 (docs/GEOMETRY.md)
export const ASPECTS = [['9:16', 9 / 16], ['9:19.5', 9 / 19.5], ['3:4', 3 / 4], ['1:1', 1], ['16:9', 16 / 9], ['21:9', 21 / 9]];
export const aspectLabel = (a) => (ASPECTS.find(([, v]) => Math.abs(v - a) < 0.005) || [a.toFixed(2)])[0];
// drag and drop of palette cards: the game names its mime type with GameAdapter.dropMime and handles the drop in the command 'level.drop' ({ data, col, row })
const dropMime = () => (editor.adapter && editor.adapter.dropMime) || null;
const hasDropType = (e) => { const m = dropMime(); return !!(m && e.dataTransfer && [...e.dataTransfer.types].includes(m)); };
// renderer layers are named by the game's renderer API (api.layers = ['walls', ...]); the layer menu shows them next to the Core layers

export class Viewport extends Emitter {
  constructor(host) {
    super();
    this.host = host;
    this.size = { w: 1, h: 1 };
    this.dpr = 1;
    this.view = editor.view;
    this.target = { cx: 0, cy: 0, ppu: 24 };
    this.frames = 0; this.fps = 0; this._fpsT = 0; this._fpsN = 0;
    this.tool = null; this._tools = new Map(); this._baseCursor = 'default'; this._cursor = '';
    this._overlays = new Map(); this._ptrs = new Map();
    this._pan = null; this._pinch = null; this._scrollDrag = null; this._space = false; this._stroke = false;
    this._dirtyGL = true; this._dirtyOv = true; this._animating = false; this._dead = false; this._contOv = false; this._keepUntil = 0;
    this.gameRenderer = undefined; this.rendererApi = null; this.playtest = null; this._lastPt = null; this._lastRev = -1;
    this._lt = 0;
  }

  async init() {
    const host = this.host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x0a0e15, 1);
    this.gl = this.renderer.domElement; this.gl.className = 'vp-gl';
    this.cv = document.createElement('canvas'); this.cv.className = 'vp-2d'; this.cv.tabIndex = 0; this.cv.style.outline = 'none';
    host.append(this.gl, this.cv);
    this.g = this.cv.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200);          // edit view: flat front, looks down -Z (Unity +Z)
    this.gcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 100);              // game view: the player camera (compiled.camera.at)
    this.world = new THREE.Group(); this.scene.add(this.world);
    this._rebuildWorld();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(host);
    this._offs = [
      editor.on('level', (e) => { this._onLevel(e); }),
      editor.on('assetfx', () => this._reloadRenderer()),
      editor.on('role', () => this._reloadRenderer()),
      editor.on('view', (e) => this._onView(e)),
      editor.on('tool', () => { this._activateTool(); this.invalidateOverlay(); }),
      editor.on('focus', (t) => this.focus(t)),
      editor.on('selection', () => { this._pushSelection(); this.invalidateOverlay(); }),
      editor.on('hover', () => { this._pushHover(); this.invalidateOverlay(); }),
      editor.on('analysis', () => this.invalidateOverlay()),
      editor.on('services', () => this.invalidateOverlay()),
      editor.on('playtest', () => this.invalidateOverlay()),
      registry.on('change', (k) => { if (k === 'overlays') this._syncOverlays(); if (k === 'tools') this._activateTool(); }),
    ];
    this._bindPointer();
    this._onKey = (e) => this._key(e);
    addEventListener('keydown', this._onKey); addEventListener('keyup', this._onKey);
    editor.vp = this;
    this._syncOverlays();
    this.fit('level', { animate: false });
    this._activateTool();
    this.applyLayers();
    this._pushSelection();
    this._raf = requestAnimationFrame((n) => this._frame(n));
    editor.emit('viewport', this);
  }

  dispose() {
    this._dead = true; cancelAnimationFrame(this._raf);
    this._ro && this._ro.disconnect();
    (this._offs || []).forEach((f) => f && f());
    this._unbind && this._unbind();
    removeEventListener('keydown', this._onKey); removeEventListener('keyup', this._onKey);
    this.playtest && this.playtest.dispose && this.playtest.dispose();
    for (const o of this._overlays.values()) o.inst && o.inst.dispose && o.inst.dispose();
    for (const t of this._tools.values()) t.dispose && t.dispose();
    if (this.gameRenderer && this.gameRenderer.dispose) this.gameRenderer.dispose();
    this.renderer && this.renderer.dispose();
    if (editor.vp === this) editor.vp = null;
    this.host.replaceChildren();
  }

  // ------------------------------------------------------------------------------------------------------------------------ world (renderer or placeholder)
  /** the game renderer is created ONCE (mode 'edit'); every level change calls `renderer.setLevel(compiled)` (it diffs itself). Without a renderer: placeholder grid. */
  _rebuildWorld() {
    if (this.gameRenderer === undefined) {
      const A = editor.adapter;
      let r = null;
      try { r = A.createRenderer ? A.createRenderer({ THREE, scene: this.world, camera: this.camera, bank: previewBank(), settings: editor.settings, mode: 'edit' }) || null : null; } catch (e) { console.error('createRenderer failed', e); }
      this.gameRenderer = r; this.rendererApi = (r && r.api) || null;
      if (r) this.applyLayers();
    }
    if (this.gameRenderer) {
      const c = editor.compiled;
      if (!c) return;
      try {
        const res = this.gameRenderer.setLevel(c);
        if (res && typeof res.then === 'function') res.then(() => { this._pushSelection(); this.invalidate(); }, (e) => console.error('renderer.setLevel failed', e));
      } catch (e) { console.error('renderer.setLevel failed', e); }
      return;
    }
    for (const c of [...this.world.children]) { this.world.remove(c); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); }
    this._placeholder(editor.frame);
  }
  /** dispose the game renderer and create it again from editor.settings (a camera change the renderer cannot apply live: `setCamera(cam) === false`, e.g. another projection) */
  rebuildRenderer() {
    if (this._dead) return;
    const r = this.gameRenderer;
    if (r && r.dispose) { try { r.dispose(); } catch (e) { console.warn('renderer.dispose', e); } }
    this.gameRenderer = undefined; this.rendererApi = null;
    this._rebuildWorld();
    if (this.gameRenderer && this.gameRenderer.resize) { try { this.gameRenderer.resize(this.size.w, this.size.h); } catch (e) { /* optional */ } }
    this.invalidate();
  }
  /** an edited image / sound is in the bank now (topic 'assetfx', assets module): the renderer made its textures from the old bytes, so it is created again */
  _reloadRenderer() {
    if (this._dead || !this.gameRenderer) return;
    try { this.gameRenderer.dispose && this.gameRenderer.dispose(); } catch (e) { console.warn('renderer.dispose', e); }
    this.gameRenderer = undefined; this.rendererApi = null;
    this._rebuildWorld(); this._pushSelection(); this.invalidate();
  }
  /** built-in placeholder: floor, the frame, the two boundary columns (the game's 2D overlays draw its items from the data) */
  _placeholder({ cols, rows, cell }) {
    const W = cols * cell, H = rows * cell, x0 = -W / 2;
    const add = (o) => { this.world.add(o); return o; };
    const box = (x, y, w, h, color, z) => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color }))); m.position.set(x, y, z); return m; };
    box(0, -H / 2, W, H, 0x101a2a, -1);
    box(x0 + cell / 2, -H / 2, cell, H, 0x1b2740, -0.9); box(x0 + W - cell / 2, -H / 2, cell, H, 0x1b2740, -0.9);
    const lines = (pts, color, z) => { const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })); l.position.z = z; add(l); };
    const v = (x, y) => new THREE.Vector3(x, y, 0);
    lines([v(x0, 0), v(x0 + W, 0), v(x0 + W, 0), v(x0 + W, -H), v(x0 + W, -H), v(x0, -H), v(x0, -H), v(x0, 0)], 0xffb41f, 0.3);
  }
  _onLevel(e) {
    if (this._dead) return;
    const k = e && e.kind;
    if (k === 'load' || k === 'replace') { this._rebuildWorld(); this.fit('level', { animate: false }); }
    else this._rebuildWorld();
    this._pushSelection(); this.invalidate();
  }
  /** apply the layer menu to the renderer (the layers it lists in api.layers) */
  applyLayers() {
    const api = this.rendererApi; if (!api || !api.setLayerVisible) return;
    for (const id of (api.layers || [])) { try { api.setLayerVisible(id, editor.layerOn(id)); } catch (e) { /* optional */ } }
  }
  _pushSelection() {
    const api = this.rendererApi; if (!api || !api.setSelection) return;
    try { api.setSelection(editor.selectedItems().map((i) => i.id).filter(Boolean)); } catch (e) { /* optional */ }
  }
  _pushHover() { const api = this.rendererApi; if (!api || !api.setHover) return; try { api.setHover(editor.hoverItem && editor.hoverItem.id || null); } catch (e) { /* optional */ } }
  /** ghost of the item being placed (optional renderer API `previewItem`); null clears */
  previewItem(spec) { const api = this.rendererApi; if (api && api.previewItem) { try { api.previewItem(spec || null); this.invalidate(); } catch (e) { console.warn('previewItem', e); } } }

  // ------------------------------------------------------------------------------------------------------------------------ coordinates
  resize() {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(2, Math.floor(r.width)), h = Math.max(2, Math.floor(r.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.size.w && h === this.size.h && dpr === this.dpr && this.frames > 0) return;
    this.size = { w, h }; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.gl.style.width = this.cv.style.width = w + 'px'; this.gl.style.height = this.cv.style.height = h + 'px';
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    if (this.gameRenderer && this.gameRenderer.resize) { try { this.gameRenderer.resize(w, h); } catch (e) { /* optional */ } }
    this.invalidate();
    editor.emit('view', { resize: true });
  }
  w2s(x, y) { const v = this.view; return [this.size.w / 2 + (x - v.cx) * v.ppu, this.size.h / 2 - (y - v.cy) * v.ppu]; }
  s2w(sx, sy) { const v = this.view; return [v.cx + (sx - this.size.w / 2) / v.ppu, v.cy - (sy - this.size.h / 2) / v.ppu]; }
  px(u) { return u * this.view.ppu; }
  visibleRect(o = {}) { const [x0, y1] = this.s2w(0, 0), [x1, y0] = this.s2w(this.size.w, this.size.h); o.minX = x0; o.maxX = x1; o.minY = y0; o.maxY = y1; return o; }
  /** world (x, y) -> stage cell { cx: column, cy: row } */
  cellAt(x, y) { const { cols, cell } = editor.frame; return { cx: Math.floor((x + cols * cell / 2) / cell + 1e-9), cy: Math.floor(-y / cell + 1e-9) }; }
  cellOfScreen(sx, sy) { const [x, y] = this.s2w(sx, sy); const c = this.cellAt(x, y); return { ...c, x, y }; }
  cellCenter(c, r) { const { cols, cell } = editor.frame; return [(c + 0.5) * cell - cols * cell / 2, -(r + 0.5) * cell]; }
  /** screen rect {x,y,w,h} of a block of cells (w x h cells) */
  cellRect(c, r, w = 1, h = 1) { const { cols, cell } = editor.frame; const [sx, sy] = this.w2s(c * cell - cols * cell / 2, -r * cell); return { x: sx, y: sy, w: w * cell * this.view.ppu, h: h * cell * this.view.ppu }; }
  setView(p, { animate = true } = {}) {
    const T = this.target;
    if (p.cx != null) T.cx = p.cx; if (p.cy != null) T.cy = p.cy; if (p.ppu != null) T.ppu = clamp(p.ppu, MIN_PPU, MAX_PPU);
    if (!animate) { Object.assign(this.view, { cx: T.cx, cy: T.cy, ppu: T.ppu }); this._animating = false; this.invalidate(); editor.emit('view', { pan: true }); return; }
    this._animating = true; this.invalidate();
  }
  panTo(x, y, { ppu, animate = true } = {}) { this.setView({ cx: x, cy: y, ...(ppu ? { ppu } : {}) }, { animate }); }
  /** 'level' = whole stage, 'width' = the 11 columns fill the width (from the top), 'selection', or a world rect */
  fit(what = 'level', { animate = true, margin = 0.08 } = {}) {
    const { cols, rows, cell } = editor.frame, W = cols * cell, H = rows * cell, { w, h } = this.size;
    if (what === 'width') { const ppu = w / (W * (1 + margin)); return this.setView({ cx: 0, cy: -(h / 2) / ppu + 1, ppu }, { animate }); }
    if (what === 'selection') { const r = itemsRect(editor.level, editor.selectedItems()); if (r) return this.fit(r, { animate, margin: 0.4 }); what = 'level'; }
    if (what && typeof what === 'object') {
      const r = what, rw = Math.max(1e-3, r.maxX - r.minX), rh = Math.max(1e-3, r.maxY - r.minY);
      const ppu = Math.min(w * (1 - 2 * margin) / rw, h * (1 - 2 * margin) / rh, 90);
      return this.setView({ cx: (r.minX + r.maxX) / 2, cy: (r.minY + r.maxY) / 2, ppu }, { animate });
    }
    const top = 64, ppu = Math.max(MIN_PPU, Math.min(w / (W * (1 + margin * 2)), (h - top - 24) / H));
    this.setView({ cx: 0, cy: -H / 2 + (top - 24) / 2 / ppu, ppu }, { animate });
  }
  /** 1:1 with the game: 25.58 m (the player camera height) over the viewport height */
  gameZoom() { this.setView({ ppu: this.size.h / GAME_VIEW_H }); }
  /** zoom relative to the game camera (1 = the stage looks as big as in the game) */
  gameScale() { return this.view.ppu / (this.size.h / GAME_VIEW_H); }
  focus(t) {
    if (!t) return;
    const animate = t.animate !== false;
    if (t.fit) return this.fit(t.fit === 'route' ? 'level' : t.fit, { animate });
    if (t.rect) return this.fit(t.rect, { animate, margin: 0.18 });
    if (t.cell) { const [x, y] = this.cellCenter(t.cell[0], t.cell[1]); return this.panTo(x, y, { ppu: t.ppu, animate }); }
    if (t.x != null) this.panTo(t.x, t.y, { ppu: t.ppu, animate });
  }
  zoomAt(sx, sy, factor) {
    const T = this.target, { w, h } = this.size, v = this.view;
    const ppu = clamp(T.ppu * factor, MIN_PPU, MAX_PPU);
    const wx = v.cx + (sx - w / 2) / v.ppu, wy = v.cy - (sy - h / 2) / v.ppu;
    T.ppu = ppu; T.cx = wx - (sx - w / 2) / ppu; T.cy = wy + (sy - h / 2) / ppu;
    // zoom is applied immediately (wheel feels crisp) and the target keeps in sync
    v.ppu = ppu; v.cx = T.cx; v.cy = T.cy; this._animating = false;
    this.invalidate(); editor.emit('view', { zoom: true });
  }
  /** device-frame rectangle (screen px) of the game view for the current aspect; the edit view returns the same rectangle (used for the camera frame overlay) */
  gameFrame() {
    const { w, h } = this.size, a = this.view.aspect || 9 / 16, padX = 36, padTop = this._padTop(), padBot = 30;
    const aw = w - 2 * padX, ah = h - padTop - padBot;
    let fw = Math.min(aw, ah * a), fh = fw / a;
    return { x: (w - fw) / 2, y: padTop + (ah - fh) / 2, w: fw, h: fh, r: Math.round(Math.min(26, fw * 0.07)) };
  }
  /** top margin of the device frame (screen px): the view controls (top right, 10..48 px) always; the playtest bar too once the viewport is narrow (the bar then sits in a second row, 54 px down:
   *  UX audit 020, it covered the top of the phone: cash and level bar of the HUD) */
  _padTop() {
    let top = 58;
    const root = this.host && this.host.parentElement;
    if (root && this.view.mode === 'game' && editor.playtest && editor.playtest.on) {
      const now = performance.now();
      if (!this._barM || now - this._barM.t > 250) {
        const bar = root.querySelector('.vp-hud.opts > *'), rr = root.getBoundingClientRect(), b = bar ? bar.getBoundingClientRect() : null;
        this._barM = { t: now, bottom: b && b.height > 0 ? b.bottom - rr.top : 0 };
      }
      if (this._barM.bottom) top = Math.max(top, Math.ceil(this._barM.bottom) + 10);
    }
    return top;
  }
  /** world rect (grid-local) shown by the player camera at scroll `y` (Unity world y) for the current aspect, on the plane z = 0 */
  playerRect(scrollY = this.view.scroll) {
    const c = this._compiledNow(); if (!c || !c.camera) return null;
    return c.camera.visibleLocal(scrollY, this.view.aspect || 9 / 16, 0);
  }
  scrollRange() { const c = this._compiledNow(); return c && c.camera ? c.camera.scroll : { minY: 0, maxY: 0, canScroll: false }; }
  /** the level the player camera looks at: the playtest copy while it runs, else the document */
  _compiledNow() { const p = this.playtest; return p && editor.playtest.on && p.compiled ? p.compiled : editor.compiled; }
  setScroll(y, { silent = false } = {}) {
    const r = this.scrollRange(); const v = clamp(y, r.minY, Math.max(r.minY, r.maxY));
    if (v === this.view.scroll) return; this.view.scroll = v; this.invalidate(); if (!silent) editor.emit('view', { scroll: v });
  }

  // ------------------------------------------------------------------------------------------------------------------------ loop
  invalidate() { this._dirtyGL = true; this._dirtyOv = true; }
  invalidateOverlay() { this._dirtyOv = true; }
  keepAlive(ms = 400) { this._keepUntil = Math.max(this._keepUntil, performance.now() + ms); }
  setCursor(c) { c = c || this._baseCursor || 'default'; if (this._cursor !== c) { this._cursor = c; this.cv.style.cursor = c; } }
  resetCursor() { this._updateCursor(); }
  _onView(e) {
    if (e && e.layer) this.applyLayers();
    if (e && (e.mode || e.aspect)) { this._dirtyGL = true; if (e.mode && e.mode === 'game') this.setScroll(this.view.scroll, { silent: true }); this._activateTool(); }
    this.invalidate();
  }
  _syncOverlays() {
    const defs = registry.list('overlays');
    for (const [id, o] of [...this._overlays]) if (!registry.overlays.has(id)) { o.inst && o.inst.dispose && o.inst.dispose(); this._overlays.delete(id); }
    for (const def of defs) {
      const cur = this._overlays.get(def.id);
      if (cur && cur.def === def) continue;
      cur && cur.inst && cur.inst.dispose && cur.inst.dispose();
      try { this._overlays.set(def.id, { def, inst: def.create(this, editor) }); } catch (e) { console.error('overlay create ' + def.id, e); }
    }
    this.invalidateOverlay();
  }
  _frame(now) {
    if (this._dead) return;
    this._raf = requestAnimationFrame((n) => this._frame(n));
    const dt = Math.min(0.1, (now - (this._last || now)) / 1000); this._last = now;
    this._fpsN++; if (now - this._fpsT > 800) { this.fps = Math.round(this._fpsN * 1000 / (now - this._fpsT)); this._fpsN = 0; this._fpsT = now; }
    const pt = this.playtest;
    if (pt && editor.playtest.on) { try { pt.tick(dt); } catch (e) { console.error('playtest tick', e); } this._dirtyGL = true; this._dirtyOv = true; }
    if (this._animating) {
      const k = 1 - Math.exp(-dt * 14), T = this.target, v = this.view;
      v.cx += (T.cx - v.cx) * k; v.cy += (T.cy - v.cy) * k; v.ppu *= Math.pow(T.ppu / v.ppu, k);
      if (Math.abs(T.cx - v.cx) * v.ppu < 0.2 && Math.abs(T.cy - v.cy) * v.ppu < 0.2 && Math.abs(T.ppu / v.ppu - 1) < 0.002) { Object.assign(v, { cx: T.cx, cy: T.cy, ppu: T.ppu }); this._animating = false; editor.emit('view', { pan: true }); }
      else editor.emit('view', { pan: true, passive: true });
      this._dirtyGL = this._dirtyOv = true;
    }
    if (this._dirtyGL || now < this._keepUntil) { this._renderGL(dt); this._dirtyGL = false; }
    if (this._dirtyOv || now < this._keepUntil || this._contOv) { this._drawOverlays(dt); this._dirtyOv = false; }
  }
  /** set the camera for the current mode and draw the world */
  _renderGL(dt = 0.016) {
    const { w, h } = this.size, v = this.view, r = this.renderer, game = v.mode === 'game';
    const pt = game && this.playtest && editor.playtest.on && this.playtest.ready ? this.playtest : null;
    const c = game ? (pt ? pt.compiled : editor.compiled) : null;
    r.setScissorTest(false); r.setViewport(0, 0, w, h);
    if (game && c && c.camera) {
      const f = this.gameFrame();
      let cam;
      if (pt && pt.renderer && pt.renderer.camera) cam = pt.renderer.camera;          // the play-mode renderer's own game camera (width fit included): identical to the exported ad
      else {
        const T = c.camera.at(this.view.scroll, f.w / f.h).three, gc = this.gcam, asp = f.w / f.h;
        // narrow aspects enlarge the ortho size so the 11 columns fit (the same rule as the runtime renderer: ASSUMPTION of R1, docs/RUNTIME.md)
        const need = c.grid ? ((c.grid.Columns * c.grid.CellSize) / 2 + 0.55) / (GAME_VIEW_H / 2) : 0, k = asp < need ? need / asp : 1;
        gc.left = T.left * k; gc.right = T.right * k; gc.top = T.top * k; gc.bottom = T.bottom * k; gc.near = T.near; gc.far = T.far;
        gc.position.set(T.position[0], T.position[1] - c.camera.gridTopY, T.position[2]); gc.rotation.set(T.rotationXRad, 0, 0); gc.updateProjectionMatrix();
        cam = gc;
      }
      r.clear();
      r.setViewport(f.x, h - f.y - f.h, f.w, f.h); r.setScissor(f.x, h - f.y - f.h, f.w, f.h); r.setScissorTest(true);
      this._update(dt); r.render(this.scene, cam);
      r.setScissorTest(false); r.setViewport(0, 0, w, h);
    } else {
      const cam = this.camera;
      cam.left = v.cx - w / 2 / v.ppu; cam.right = v.cx + w / 2 / v.ppu; cam.top = v.cy + h / 2 / v.ppu; cam.bottom = v.cy - h / 2 / v.ppu; cam.position.set(0, 0, 50); cam.rotation.set(0, 0, 0); cam.updateProjectionMatrix();
      this._update(dt); r.render(this.scene, cam);
    }
    this.frames++; this.emit('rendered');
  }
  _update(dt) {
    const pt = this.playtest;
    if (pt && editor.playtest.on && pt.renderer) return;                  // the playtest renderer is driven by the host tick
    if (this.gameRenderer && this.gameRenderer.update) { try { this.gameRenderer.update(dt, null); } catch (e) { if (!this._warnedUpdate) { this._warnedUpdate = true; console.error('renderer.update', e); } } }
  }
  /** PNG data URL of the current GL canvas (no overlays) */
  screenshot(type = 'image/png') { this._renderGL(); return this.gl.toDataURL(type); }
  _drawOverlays(dt) {
    const { w, h } = this.size, g = this.g, game = this.view.mode === 'game';
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, w, h);
    let cont = false;
    const list = [...this._overlays.values()].sort((p, q) => (p.def.order ?? 100) - (q.def.order ?? 100));
    for (const o of list) {
      const d = o.def;
      if (d.layer && !editor.layerOn(d.layer)) continue;
      if (game && !d.game) continue;
      g.save(); try { o.inst.draw && o.inst.draw(g, this, dt); } catch (e) { if (!o.err) { o.err = true; console.error('overlay ' + d.id, e); } } g.restore();
      if (o.inst.continuous) cont = true;
    }
    if (this.tool && this.tool.draw && !game) { g.save(); try { this.tool.draw(g, this, dt); } catch (e) { console.error('tool draw', e); } g.restore(); if (this.tool.continuous) cont = true; }
    this._contOv = cont;
  }

  // ------------------------------------------------------------------------------------------------------------------------ playtest (host: ./playtest.js)
  /** start / restart the playtest on a copy of the level; resolves true when it runs (false: editor.playtest.error says why) */
  async startPlaytest() { if (!this.playtest) this.playtest = new PlaytestHost(this); return this.playtest.start(); }
  stopPlaytest() { if (this.playtest) this.playtest.stop(); }

  // ------------------------------------------------------------------------------------------------------------------------ picking
  /** first overlay hit (highest order first) at a screen point (validation markers ...) -> whatever the overlay returns or null */
  hitOverlays(sx, sy) {
    const list = [...this._overlays.values()].sort((p, q) => (q.def.order ?? 100) - (p.def.order ?? 100));
    for (const o of list) {
      if (!o.inst.hitTest || (o.def.layer && !editor.layerOn(o.def.layer))) continue;
      const r = o.inst.hitTest(sx, sy, this); if (r) return r;
    }
    return null;
  }
  /** item under a screen point from the compiled geometry: { kind, id?, index? } | null */
  hitTest(sx, sy, opts = {}) { const [x, y] = this.s2w(sx, sy); return hitTest(editor.level, editor.compiled, x, y, { tol: opts.tol, kinds: opts.kinds }); }
  pickRect(rect, opts) { return pickRect(editor.level, editor.compiled, rect, opts); }
  hitStackAt(sx, sy, opts) { const [x, y] = this.s2w(sx, sy); return hitStack(editor.level, editor.compiled, x, y, opts || {}); }
  get grid() { return gridOf(editor.level); }

  // ------------------------------------------------------------------------------------------------------------------------ tools + pointer pipeline
  /** the (lazily created) instance of a registered tool, active or not: commands call its actions (deleteSel, rotateSel ...) */
  toolInstance(id) {
    const def = registry.tools.get(id); if (!def || !def.create) return null;
    let inst = this._tools.get(id);
    if (!inst || inst.__def !== def) { try { inst = def.create({ editor, vp: this }) || {}; inst.__def = def; inst.__id = id; this._tools.set(id, inst); } catch (e) { console.error('tool create ' + id, e); return null; } }
    return inst;
  }
  _activateTool() {
    const def = registry.tools.get(editor.tool);
    const prev = this.tool;
    if (prev && prev.__id === editor.tool && prev.__def === def) { this._updateCursor(); return; }
    if (prev && prev.deactivate) { try { prev.deactivate(); } catch (e) { console.error('tool deactivate', e); } }
    this.tool = null;
    if (def && def.create) {
      let inst = this._tools.get(def.id);
      if (!inst || inst.__def !== def) {
        try { inst = def.create({ editor, vp: this }) || {}; inst.__def = def; inst.__id = def.id; this._tools.set(def.id, inst); } catch (e) { console.error('tool create ' + def.id, e); inst = null; }
      }
      this.tool = inst;
      try { inst && inst.activate && inst.activate(); } catch (e) { console.error('tool activate', e); }
    }
    this._updateCursor(); this.invalidateOverlay();
  }
  _updateCursor() {
    const def = registry.tools.get(editor.tool);
    this._baseCursor = (this.tool && this.tool.cursor) || (def && def.cursor) || (editor.tool === 'hand' ? 'grab' : 'default');
    this.setCursor(this.view.mode === 'game' ? 'grab' : this._space ? 'grab' : this._baseCursor);
  }
  _norm(e, type) {
    const r = this.cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [x, y] = this.s2w(sx, sy), c = this.cellAt(x, y);
    const last = this._lastPt || { sx, sy }; this._lastPt = { sx, sy };
    return { type, sx, sy, x, y, cx: c.cx, cy: c.cy, button: e.button, buttons: e.buttons, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, pointerId: e.pointerId, pointerType: e.pointerType, dsx: sx - last.sx, dsy: sy - last.sy, raw: e };
  }
  _bindPointer() {
    const el = this.cv;
    const h = {
      pointerdown: (e) => this._down(e), pointermove: (e) => this._move(e), pointerup: (e) => this._up(e), pointercancel: (e) => this._up(e, true),
      pointerleave: (e) => { if (!this._ptrs.size) { editor.setHover(null); editor.setHoverItem(null); this.tool && this.tool.pointerLeave && this.tool.pointerLeave(this._norm(e, 'leave')); this.invalidateOverlay(); } },
      dblclick: (e) => { if (this.view.mode !== 'game' && this.tool && this.tool.doubleClick) this.tool.doubleClick(this._norm(e, 'dbl')); },
      contextmenu: (e) => e.preventDefault(),
      dragover: (e) => { if (hasDropType(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const n = this._norm(e, 'drag'); editor.setHover({ cx: n.cx, cy: n.cy, x: n.x, y: n.y }); } },
      drop: (e) => {
        if (!hasDropType(e)) return;
        e.preventDefault();
        const data = e.dataTransfer.getData(dropMime()) || e.dataTransfer.getData('text/plain'), n = this._norm(e, 'drop');
        editor.run('level.drop', { data, col: n.cx, row: n.cy });
      },
    };
    for (const [k, f] of Object.entries(h)) el.addEventListener(k, f);
    const wheel = (e) => this._wheel(e); el.addEventListener('wheel', wheel, { passive: false });
    this._unbind = () => { for (const [k, f] of Object.entries(h)) el.removeEventListener(k, f); el.removeEventListener('wheel', wheel); };
  }
  _down(e) {
    this.cv.focus({ preventScroll: true });
    try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch' && this._ptrs.size === 2) {
      if (this._stroke) { this.tool && this.tool.pointerCancel && this.tool.pointerCancel(); this._stroke = false; }
      this._pan = null; this._scrollDrag = null;           // a one-finger pan / scroll drag ends here: no jump back, no stray playtest tap when the last finger lifts
      const [a, b] = [...this._ptrs.values()];
      this._pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; return;
    }
    const game = this.view.mode === 'game', pt = editor.playtest.on && this.playtest;
    if (game) {                                           // player camera: drag = scroll, a click in playtest = tap
      this._scrollDrag = { y: e.clientY, scroll: this.view.scroll, moved: 0, ev: this._norm(e, 'down') };
      this.setCursor('grabbing'); e.preventDefault(); return;
    }
    const nav = e.button === 1 || e.button === 2 || (e.button === 0 && (this._space || editor.tool === 'hand'));
    if (nav) {
      this._pan = { x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy, button: e.button, moved: false, ev: this._norm(e, 'ctx') };
      this.setCursor('grabbing'); e.preventDefault(); return;
    }
    void pt;
    this._stroke = true;
    const ev = this._norm(e, 'down');
    const t = this.tool; if (t) { const f = t.pointerDown || t.down; f && f.call(t, ev); }
  }
  _move(e) {
    const p = this._ptrs.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (this._pinch && this._ptrs.size >= 2) {
      const [a, b] = [...this._ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, r = this.cv.getBoundingClientRect();
      this._panBy(mx - this._pinch.mx, my - this._pinch.my);
      if (d > 0 && this._pinch.d > 0) this.zoomAt(mx - r.left, my - r.top, d / this._pinch.d);
      this._pinch = { d, mx, my }; return;
    }
    if (this._scrollDrag) {
      const d = this._scrollDrag, f = this.gameFrame(), mPerPx = 26.48 / f.h, dy = e.clientY - d.y;
      d.moved = Math.max(d.moved, Math.abs(dy)); this.setScroll(d.scroll + dy * mPerPx); return;
    }
    if (this._pan) {
      const dx = e.clientX - this._pan.x, dy = e.clientY - this._pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) this._pan.moved = true;
      const v = this.view; v.cx = this._pan.cx - dx / v.ppu; v.cy = this._pan.cy + dy / v.ppu; this.target.cx = v.cx; this.target.cy = v.cy; this._animating = false;
      this.invalidate(); editor.emit('view', { pan: true }); return;
    }
    const ev = this._norm(e, 'move');
    if (this.view.mode === 'game') return;
    editor.setHover({ cx: ev.cx, cy: ev.cy, x: ev.x, y: ev.y });
    const t = this.tool; if (t) { const f = t.pointerMove || t.move; f && f.call(t, ev); }
    this.invalidateOverlay();
  }
  _up(e, cancel = false) {
    this._ptrs.delete(e.pointerId);
    if (this._pinch) { if (this._ptrs.size < 2) { this._pinch = null; this._updateCursor(); } return; }
    if (this._scrollDrag) {
      const d = this._scrollDrag; this._scrollDrag = null; this._updateCursor();
      if (!cancel && d.moved < 6 && this.playtest && editor.playtest.on) this.playtest.tap(d.ev);
      return;
    }
    if (this._pan) {
      const pan = this._pan; this._pan = null; this._updateCursor();
      if (pan.button === 2 && !pan.moved && !cancel) { const handled = this.tool && this.tool.contextMenu ? this.tool.contextMenu(pan.ev) !== false : false; if (!handled) this.emit('contextmenu', pan.ev); }
      return;
    }
    if (this._stroke) {
      this._stroke = false; const t = this.tool;
      if (cancel) { t && t.pointerCancel && t.pointerCancel(); return; }
      if (t) { const f = t.pointerUp || t.up; f && f.call(t, this._norm(e, 'up')); }
    }
  }
  _panBy(dx, dy) { const v = this.view; v.cx -= dx / v.ppu; v.cy += dy / v.ppu; this.target.cx = v.cx; this.target.cy = v.cy; this._animating = false; this.invalidate(); editor.emit('view', { pan: true }); }
  _wheel(e) {
    e.preventDefault();
    if (this.view.mode === 'game') { const f = this.gameFrame(); this.setScroll(this.view.scroll - e.deltaY * (26.48 / f.h) * 0.6); return; }
    if (this.tool && this.tool.wheel && this.tool.wheel(this._norm(e, 'wheel'), e)) return;
    const r = this.cv.getBoundingClientRect();
    let dy = e.deltaY, dx = e.deltaX; if (e.deltaMode === 1) { dy *= 16; dx *= 16; }
    if (e.shiftKey && !e.ctrlKey) { this._panBy(-(dx || dy) * 0.6, 0); return; }
    if (e.altKey && !e.ctrlKey) { this._panBy(0, -dy * 0.6); return; }
    this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-clamp(dy, -240, 240) * (e.ctrlKey ? 0.01 : 0.0016)));
  }
  _key(e) {
    if (isTyping(e.target) && e.target !== this.cv) return;
    if (e.code === 'Space' && editor.playtest.on && this.playtest) {          // playtest: Space / Enter taps (no panning in the game view)
      if (e.type === 'keydown' && !e.repeat) { this.playtest.tap(); e.preventDefault(); }
      return;
    }
    if (e.code === 'Space') {
      const down = e.type === 'keydown';
      if (down && !e.repeat && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
      if (this._space !== down) { this._space = down; if (!this._pan) this._updateCursor(); }
    }
    if (e.type === 'keyup' && this.tool && this.tool.keyUp) this.tool.keyUp(e);
  }
  /** keyboard: the active tool first (docs/EDITOR_VIEWPORT.md section 2). Called by shell/shortcuts.js; true = consumed */
  toolKey(e) {
    if (this.view.mode === 'game') return false;                       // the game view / playtest has no tools: Esc, P, K ... belong to the commands
    const t = this.tool; if (!t) return false;
    const f = t.keyDown || t.key; if (!f) return false;
    try { return f.call(t, e) === true; } catch (err) { console.error('tool key', err); return false; }
  }
}
