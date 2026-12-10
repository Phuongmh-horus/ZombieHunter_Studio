// Scene view (Unity-like): its own three.js canvas over the Core viewport. The game draws the level with createRenderer({ mode:'scene' }) (or scene.sceneRenderer) into `world`
// (Unity world -> three (x, y, -z)); without a scene renderer the entries are drawn as boxes. 3D perspective / iso camera with Unity navigation, 2D orthographic views locked to
// Front (XY) / Top (XZ) / Side (ZY), selection (raycast, box select) synced with the Core editor, a TransformControls gizmo (move / rotate / scale), body drag on the view plane,
// a game camera frustum and the game's own gizmos. Every edit is ONE undo step (edit.js). The pure math is in scene_math.mjs (tested in node).
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { editor } from '../../core/editor.js';
import { getRole } from '../../core/role.js';
import { canAuthor } from '../../core/roles.mjs';
import { t } from '../../core/i18n.js';
import { previewBank } from '../../core/preview.js';
import { bankForPlaytest } from '../../../shared/modelopt/index.js';
import { S, setS, hidden, keyOf, cams, sceneHook, gizmoOn } from './store.js';
import { createGrid } from './grid.js';
import { EditSession, dropEntry, issuesOf } from './edit.js';
import { gameCam, viewAsCam, followGameCam, navigated } from './camlink.js';
import { sceneCams, setSceneCam, selectSceneCam } from './camlist.js';
import * as M from './scene_math.mjs';
import { ScenePlayback } from './playback.mjs';
import { exportSettingsFor } from '../../../export/presets.js';

const { PLANES, VIEWS, D2R } = M;
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const unitBox = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
const lineMat = (color, opacity = 1, depthTest = false) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest, depthWrite: false });
const MAT = { sel: lineMat(0xffa31a), hover: lineMat(0xbfe6ff, 0.8), issue: lineMat(0xff3b52, 0.95) };
const lerp3 = (a, b, e) => [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];

export class SceneView {
  constructor(host, onContext = () => {}) {
    this.host = host; this.onContext = onContext; this.dead = false; this.size = { w: 1, h: 1 };
    this.s3 = cams.s3; this.s2 = cams.s2;                                       // kept in store.js: the view opens where it was
    this.keys = new Set(); this.drag = null; this.g0 = null; this.anim = null; this.dirty = 3;
    this.entries = []; this.byKey = new Map(); this.objs = new Map(); this.issues = new Map(); this.gz = [];
    this.playback = new ScenePlayback(); this.syncId = 0;
  }

  A() { return sceneHook(); }
  /** the selected entries of this level: [{ kind, id }] */
  _sel() { return editor.selectedItems().filter((i) => this.byKey.has(keyOf(i))); }
  _entries(items) { return items.map((i) => this.byKey.get(keyOf(i))).filter(Boolean); }

  init() {
    const gl = this.gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.cv = gl.domElement;
    this._contextLost = (event) => { event.preventDefault(); this.contextLost = true; this.onContext(true); };
    this._contextRestored = () => { this.contextLost = false; this.dirty = 4; this.onContext(false); };
    this.cv.addEventListener('webglcontextlost', this._contextLost);
    this.cv.addEventListener('webglcontextrestored', this._contextRestored);
    this.cv.className = 'sc-gl'; this.cv.tabIndex = 0; this.cv.setAttribute('data-sc', 'canvas');
    this.ov = document.createElement('canvas'); this.ov.className = 'sc-2d'; this.g = this.ov.getContext('2d');
    this.host.append(this.cv, this.ov);
    this.scene = new THREE.Scene();
    this.world = new THREE.Group(); this.world.name = 'world'; this.scene.add(this.world);   // the game's renderer adds its objects here
    this.fb = new THREE.Group(); this.world.add(this.fb);                                       // boxes standing in for a game without a scene renderer
    this.persp = new THREE.PerspectiveCamera(60, 1, 0.05, 4000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 6000);
    this.grid = createGrid((this.A() && this.A().groundY) || 0); this.scene.add(this.grid.mesh);
    this.gizmoRoot = new THREE.Group(); this.gizmoRoot.name = 'gizmos'; this.scene.add(this.gizmoRoot);
    this.boxes = new THREE.Group(); this.scene.add(this.boxes);                                 // selection / hover / issue outlines
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: 0x46e6ff, depthTest: false, transparent: true })); this.marker.visible = false; this.marker.renderOrder = 40; this.scene.add(this.marker);
    this._makeRenderer();
    this._makeGizmos();
    // the transform gizmo sits on a proxy at the selection (its pointer listeners are registered BEFORE ours: it sees the press first)
    this.proxy = new THREE.Object3D(); this.scene.add(this.proxy);
    const tc = this.tc = new TransformControls(this.persp, this.cv);
    tc.size = 0.9;
    this.scene.add(tc.getHelper());
    tc.addEventListener('mouseDown', () => this._gizmoStart());
    tc.addEventListener('objectChange', () => this._gizmoMove());
    tc.addEventListener('mouseUp', () => this._gizmoEnd());
    this._bind();
    this._offs = [
      editor.on('level', () => this.sync()),
      editor.on('selection', () => { if (editor.selectedItems().length) this.camSel = null; this._syncProxy(); this._outlines(); this._frustum(); this.dirty = 3; }),
      editor.on('hover', () => { this._outlines(); this.dirty = 2; }),
      editor.on('scene', (p) => this._onPrefs(p || {})),
      editor.on('settings', (e) => { if (S.realtime || !e || e.full || this._settingsAffect(e.path)) this._makeRenderer(true); if (typeof editor.adapter.camera?.sceneOrigin === 'function') this.sync(); followGameCam(this); this._frustum(); }),
      editor.on('role', () => { this._makeRenderer(true); this._frustum(); this._syncProxy(); }),
      editor.on('ve', () => { this._frustum(); if (!this.g0) this._syncProxy(); }),
      editor.on('assetfx', () => this._makeRenderer(true)),                                    // an edited image / sound is in the bank now
    ];
    this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(this.host);
    this.resize();
    this._onPrefs({ mode: S.mode });
    this.sync(true);
    this._raf = requestAnimationFrame((n) => this._frame(n));
    return this;
  }
  dispose() {
    this.dead = true; cancelAnimationFrame(this._raf);
    this.syncId++; this.playback.dispose();
    (this._offs || []).forEach((f) => f());
    this._unbind && this._unbind();
    this._ro && this._ro.disconnect();
    this.tc.detach(); this.tc.dispose();
    for (const f of this.fcs?.values() || []) this._dropFc(f);
    for (const object of [this.grid.mesh, this.marker, ...this.fb.children]) {
      object.geometry.dispose(); object.material.dispose();
    }
    for (const { inst } of this.gz) { try { inst.dispose && inst.dispose(); } catch (e) { /* optional */ } }
    if (this.gr) { try { this.gr.dispose(); } catch (e) { console.warn('scene renderer dispose', e); } }
    this.cv.removeEventListener('webglcontextlost', this._contextLost);
    this.cv.removeEventListener('webglcontextrestored', this._contextRestored);
    this.gl.forceContextLoss();
    this.gl.dispose(); this.cv.remove(); this.ov.remove();
  }

  // ------------------------------------------------------------------------------------------------ game renderer (mode 'scene') + level sync
  _settingsAffect(path) {
    const A = this.A(), list = (A && A.settingsAffectsScene) || [];
    return /^model(Detail|Global)/.test(path || '') || list.some((p) => (path || '').startsWith(p));
  }
  _makeRenderer(rebuild) {
    this.syncId++; this.playback.dispose();
    if (this.gr) { try { this.gr.dispose(); } catch (e) { console.warn('scene renderer dispose', e); } this.gr = null; }
    const A = this.A(); if (!A) return;
    this.renderMap = editor.compiled?.map;
    const ctx = { THREE, scene: this.world, camera: this.persp, bank: bankForPlaytest(editor.adapter, previewBank(), editor.settings), settings: S.realtime ? exportSettingsFor({ adapter: editor.adapter, compiled: editor.compiled, settings: editor.settings }) : editor.settings, mode: 'scene', realtime: !!S.realtime };
    try { this.gr = (typeof A.sceneRenderer === 'function' ? A.sceneRenderer(ctx) : editor.adapter.createRenderer(ctx)) || null; } catch (e) { console.error('scene renderer', e); this.gr = null; }
    this._scenery(); this._frustum();
    if (rebuild) this.sync();
  }
  _scenery() { if (this.gr && typeof this.gr.setSceneryVisible === 'function') { try { this.gr.setSceneryVisible(gizmoOn('scenery', true)); } catch (e) { /* optional */ } } }
  /** re-read the level (every edit, undo / redo); the renderer reuses unchanged visuals */
  sync(fit) {
    const A = this.A(), L = editor.level, c = editor.compiled; if (!A || !L || !c) return;
    if (this.gr && c.map !== this.renderMap) this._makeRenderer(false);
    const id = ++this.syncId;
    this.playback.dispose();
    this.entries = A.entries(L) || []; this.byKey = new Map(this.entries.map((e) => [keyOf(e), e]));
    // the issue check walks every collider: not on each frame of a drag (the drag's end records the step and re-syncs)
    if (!(this.g0 || (this.drag && this.drag.body)) || !this.issues) this.issues = gizmoOn('issues', true) ? issuesOf(L) : new Map();
    const done = () => {
      if (this.dead || id !== this.syncId) return;
      if (S.realtime) this.playback.reset(editor.adapter, c, exportSettingsFor({ adapter: editor.adapter, compiled: c, settings: editor.settings }));
      this._collect(); this._applyVisibility(); this._shading(); this._gizmosUpdate(); this._outlines(); this._frustum();
      if (!this.g0) this._syncProxy();
      if (fit === true && !cams.fitted) { cams.fitted = true; this.frame(null, false, true); }
      this.dirty = 4;
    };
    if (!this.gr) { this._fallback(); done(); return; }
    let p = null;
    try { p = this.gr.setLevel(c, { level: L, entries: this.entries }); } catch (e) { console.error('scene setLevel', e); }
    if (p && p.then) p.then(done, (e) => console.error('scene setLevel', e)); else done();
    this._outlines(); this.dirty = 2;
  }
  /** key -> the root object the game tagged with userData.sceneKey */
  _collect() {
    this.objs = new Map();
    this.world.traverse((o) => { const k = o.userData && o.userData.sceneKey; if (k != null && !this.objs.has(k)) this.objs.set(k, o); });
  }
  /** a box per entry (oriented bounds): the view of a game that has no scene renderer */
  _fallback() {
    for (const c of [...this.fb.children]) { this.fb.remove(c); c.geometry.dispose(); c.material.dispose(); }
    for (const e of this.entries) {
      const b = M.boxOf(e), m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(e.color || '#8a93a8'), transparent: true, opacity: 0.85 }));
      m.position.set(...M.u2t(b.c)); m.quaternion.set(...M.qu2t(b.q)); m.scale.set(...b.size); m.userData.sceneKey = keyOf(e);
      this.fb.add(m);
    }
  }
  _applyVisibility() { for (const [k, o] of this.objs) o.visible = !hidden.has(k); }
  _shading() {
    const wire = S.shading === 'wire', both = S.shading === 'both';
    for (const root of this.objs.values()) root.traverse((o) => {
      if (!o.isMesh || o.userData.scWire) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && 'wireframe' in m) m.wireframe = wire;
      let w = o.children.find((c) => c.userData.scWire);
      if (both && !w) { w = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ color: 0x0b0f18, wireframe: true, transparent: true, opacity: 0.45 })); w.userData.scWire = true; o.add(w); }
      if (w) w.visible = both;
    });
  }

  // ------------------------------------------------------------------------------------------------ outlines, game gizmos, game camera
  _boxLines(e, mat) {
    const b = M.boxOf(e), l = new THREE.LineSegments(unitBox, mat);
    l.position.set(...M.u2t(b.c)); l.quaternion.set(...M.qu2t(b.q)); l.scale.set(b.size[0] + 0.02, b.size[1] + 0.02, b.size[2] + 0.02); l.renderOrder = 20;
    return l;
  }
  _outlines() {
    this.boxes.clear(); if (!editor.level) return;
    const on = new Set(this._sel().map(keyOf)), hov = editor.hoverItem;
    for (const k of this.issues.keys()) { if (on.has(k) || hidden.has(k)) continue; const e = this.byKey.get(k); if (e) this.boxes.add(this._boxLines(e, MAT.issue)); }
    if (hov && !on.has(keyOf(hov)) && this.byKey.has(keyOf(hov)) && !hidden.has(keyOf(hov))) this.boxes.add(this._boxLines(this.byKey.get(keyOf(hov)), MAT.hover));
    for (const it of this._sel()) this.boxes.add(this._boxLines(this.byKey.get(keyOf(it)), MAT.sel));
    this.dirty = 2;
  }
  _makeGizmos() {
    const A = this.A();
    for (const def of (A && A.gizmos) || []) {
      try { const inst = def.create({ THREE, editor }) || {}; if (inst.object) this.gizmoRoot.add(inst.object); this.gz.push({ def, inst }); } catch (e) { console.warn(`scene gizmo '${def.id}'`, e); }
    }
  }
  _gizmosUpdate() {
    for (const { def, inst } of this.gz) {
      const on = gizmoOn(def.id, def.default);
      if (inst.update && on) { try { inst.update(editor.level, this.entries); } catch (e) { console.warn(`scene gizmo '${def.id}'`, e); } }
      if (inst.object) inst.object.visible = on;
    }
  }
  /** every camera of sceneCams() as a frustum (orthographic = a box, perspective = a pyramid, to its real far plane) plus its footprint on the
   *  ground (what it sees of the sea); the selected list camera is bright, the others dim. this.fc / fcHelper = the first one (older callers) */
  _frustum() {
    if (!this.gizmoRoot) return;
    const list = gizmoOn('frustum', true) ? sceneCams(this) : [], keep = new Set(), asp = editor.view.aspect || 9 / 16;
    const gy = (this.A() && this.A().groundY) || 0;
    this.fcs = this.fcs || new Map();
    for (const c of list) {
      const k = c.id == null ? '' : c.id, ortho = c.cam.projection === 'orthographic';
      keep.add(k);
      let f = this.fcs.get(k);
      if (!f || f.ortho !== ortho) {
        if (f) this._dropFc(f);
        const cam = ortho ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 30) : new THREE.PerspectiveCamera(60, 9 / 16, 0.3, 30);
        const helper = new THREE.CameraHelper(cam); helper.material.transparent = true;
        const foot = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd34d, transparent: true, depthTest: false }));
        foot.renderOrder = 26;
        this.gizmoRoot.add(helper, foot);
        f = { cam, helper, foot, ortho, sel: null };
        this.fcs.set(k, f);
      }
      const C = c.cam, fc = f.cam, far = Math.min(C.far, 400), sel = c.id != null && c.id === this.camSel;
      Object.assign(f, { id: c.id, name: c.name, c: C });
      if (f.sel !== sel) {
        f.sel = sel;
        const a = new THREE.Color(sel ? 0xffd34d : 0xf2f2f2), b = new THREE.Color(sel ? 0xff8a1f : 0xffd34d);
        f.helper.setColors(a, b, a, b, a); f.helper.material.opacity = sel ? 0.95 : 0.45; f.foot.material.opacity = sel ? 0.9 : 0.35;
      }
      if (ortho) { fc.left = -C.orthSize * asp; fc.right = C.orthSize * asp; fc.top = C.orthSize; fc.bottom = -C.orthSize; } else { fc.fov = C.fov; fc.aspect = asp; }
      fc.near = Math.min(C.near, far / 2); fc.far = far; fc.updateProjectionMatrix();
      fc.position.set(...M.u2t(C.position)); fc.quaternion.set(...M.qu2t(M.eulerToQuat(C.rotation))); fc.updateMatrixWorld(true);
      f.helper.update();
      const pts = [];
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = new THREE.Vector3(x, y, -1).unproject(fc), q = new THREE.Vector3(x, y, 1).unproject(fc);
        if ((p.y - gy) * (q.y - gy) > 0) { pts.length = 0; break; }   // that corner never reaches the ground: no footprint
        pts.push(p.lerp(q, (p.y - gy) / (p.y - q.y)).setY(gy + 0.05));
      }
      f.foot.geometry.setFromPoints(pts); f.foot.visible = pts.length === 4;
    }
    for (const [k, f] of this.fcs) if (!keep.has(k)) { this._dropFc(f); this.fcs.delete(k); }
    const first = list.length ? this.fcs.get(list[0].id == null ? '' : list[0].id) : null;
    this.fc = first ? first.cam : null; this.fcHelper = first ? first.helper : null;
    if (this.camSel != null && !this.fcs.has(this.camSel)) this.camSel = null;
    this.dirty = 2;
  }
  _dropFc(f) { this.gizmoRoot.remove(f.helper, f.foot); f.helper.dispose(); f.foot.geometry.dispose(); f.foot.material.dispose(); }
  /** the list camera whose label / position is under the pointer (screen px), or null */
  _camHit(sx, sy) {
    let best = null, bd = 18;
    for (const f of (this.fcs || new Map()).values()) {
      if (f.id == null || !f.helper.visible) continue;
      const p = this.project(f.c.position);
      if (p[2] >= 1) continue;
      const d = Math.min(Math.hypot(p[0] - sx, p[1] - sy), sx >= p[0] && sx <= p[0] + 90 && Math.abs(sy - (p[1] - 6)) < 9 ? 0 : 1e9);   // the dot or its label
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  // ------------------------------------------------------------------------------------------------ prefs / modes / camera
  is3D() { return S.mode === '3d'; }
  get cam() { return this.is3D() && !S.iso ? this.persp : this.ortho; }
  _onPrefs(p) {
    if ('realtime' in p) this._makeRenderer(true);
    if (p.mode || p.plane || 'iso' in p) { this.tc.camera = this.cam; this._planeSetup(); }
    if (p.gizmos) { this._scenery(); this._frustum(); this._gizmosUpdate(); this.issues = gizmoOn('issues', true) ? issuesOf(editor.level) : new Map(); this._outlines(); }
    if (p.shading) this._shading();
    if (p.link || p.mode || 'iso' in p) followGameCam(this);
    if (p.hidden) { this._applyVisibility(); this._outlines(); }
    if (p.tool || p.pivot || p.space || p.mode || p.plane) this._syncProxy();
    this.grid.mesh.visible = gizmoOn('grid', true);
    const bg = typeof editor.settings.background === 'number' && gizmoOn('scenery', true) ? editor.settings.background : 0x2c3342;
    this.scene.background = new THREE.Color(bg);
    this.dirty = 4;
  }
  _planeSetup() {
    const gy = (this.A() && this.A().groundY) || 0;
    if (this.is3D()) { this.grid.setPlane('xz', gy); return; }
    const P = PLANES[S.plane] || PLANES.top, r = M.rectOf(this.entries);
    if (P.grid === 'xy') this.grid.setPlane('xy', -((r ? r.max[2] : 20) + 3));
    else if (P.grid === 'zy') this.grid.setPlane('zy', (r ? r.min[0] : -5) - 3);
    else this.grid.setPlane('xz', gy);
  }
  /** frame `items` (default: the selection, else every entry); animate */
  frame(items, animate = true, both = false) {
    let list = this._entries(items || this._sel());
    if (!list.length) list = this.entries;
    const r = M.rectOf(list); if (!r) return;
    const f = M.frameRect(r, this.persp.fov, items || this._sel().length ? 1.15 : 1.6);   // the whole level gets some air around it
    const t3 = { pivot: f.pivot, dist: f.dist }, t2 = { pivot2: f.pivot, half: f.half };
    this._animTo(both ? { ...t3, ...t2 } : this.is3D() ? t3 : t2, animate);
  }
  /** "Align View to game camera": the 3D perspective view at the game camera (same pose and vertical FOV); `cam` defaults to the game camera */
  alignGameCamera(cam = gameCam(this)) {
    if (!cam) return false;
    if (S.mode !== '3d' || S.iso) setS({ mode: '3d', iso: false });
    this.viewName = null;
    if (cam.projection !== 'orthographic') { this.persp.fov = cam.fov; this.persp.updateProjectionMatrix(); }
    const v = M.camToView(cam, 12);
    this._animTo({ pivot: v.pivot, yaw: v.yaw, pitch: v.pitch, dist: v.dist }, true);
    return true;
  }
  /** the 3D perspective view as a Cam (Unity space); null outside the 3D perspective view */
  viewAsGameCamera() {
    if (!this.is3D() || S.iso) return null;
    return viewAsCam(this);
  }
  snapView(key) { const v = VIEWS[key]; if (!v || !this.is3D()) return; this._animTo({ yaw: v[0], pitch: v[1] }, true); this.viewName = v[2]; }
  _animTo(target, animate) {
    const s3 = this.s3, s2 = this.s2;
    const from = { pivot: s3.pivot.slice(), yaw: s3.yaw, pitch: s3.pitch, dist: s3.dist, pivot2: s2.pivot.slice(), half: s2.half };
    if (target.yaw != null) target = { ...target, yaw: M.nearYaw(s3.yaw, target.yaw) };
    this.anim = { from, to: target, t: 0, dur: animate ? 0.28 : 0 };
    if (!animate) this._animStep(1);
    this.dirty = 4;
  }
  _animStep(k) {
    const a = this.anim, f = a.from, to = a.to, e = 1 - Math.pow(1 - k, 3), s3 = this.s3, s2 = this.s2;
    if (to.pivot) s3.pivot = lerp3(f.pivot, to.pivot, e);
    if (to.yaw != null) s3.yaw = f.yaw + (to.yaw - f.yaw) * e;
    if (to.pitch != null) s3.pitch = f.pitch + (to.pitch - f.pitch) * e;
    if (to.dist != null) s3.dist = f.dist + (to.dist - f.dist) * e;
    if (to.pivot2) s2.pivot = lerp3(f.pivot2, to.pivot2, e);
    if (to.half != null) s2.half = f.half + (to.half - f.half) * e;
    if (k >= 1) this.anim = null;
  }
  /** place the active camera from the view state */
  _applyCamera() {
    const { w, h } = this.size, asp = w / h;
    if (this.is3D()) {
      const s = this.s3, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch, s.yaw, 0, 'YXZ')), f = M.fwdOf(s.yaw, s.pitch);
      if (!S.iso) { const c = this.persp; c.aspect = asp; c.position.set(...M.eyeOf(s)); c.quaternion.copy(q); c.near = Math.max(0.02, s.dist / 400); c.updateProjectionMatrix(); c.updateMatrixWorld(); return; }
      const hh = s.dist * Math.tan(this.persp.fov * D2R / 2), c = this.ortho;
      c.left = -hh * asp; c.right = hh * asp; c.top = hh; c.bottom = -hh; c.near = 0.1; c.far = 6000;
      c.position.set(...M.sub(s.pivot, M.mul(f, 1500))); c.quaternion.copy(q); c.updateProjectionMatrix(); c.updateMatrixWorld();
      return;
    }
    const P = PLANES[S.plane] || PLANES.top, s = this.s2, c = this.ortho, f = M.fwdOf(P.yaw, P.pitch);
    c.left = -s.half * asp; c.right = s.half * asp; c.top = s.half; c.bottom = -s.half; c.near = 0.1; c.far = 6000;
    c.position.set(...M.sub(s.pivot, M.mul(f, 1500))); c.quaternion.setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  _pan(dx, dy) {
    if (this.is3D()) { this.s3.pivot = M.pan(this.s3.pivot, this.s3.yaw, this.s3.pitch, dx, dy, M.unitsPerPx3(this.s3.dist, this.persp.fov, this.size.h)); return; }
    const P = PLANES[S.plane] || PLANES.top;
    this.s2.pivot = M.pan(this.s2.pivot, P.yaw, P.pitch, dx, dy, M.unitsPerPx2(this.s2.half, this.size.h));
  }
  resize() {
    const r = this.host.getBoundingClientRect(), w = Math.max(2, Math.floor(r.width)), h = Math.max(2, Math.floor(r.height)), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.size = { w, h };
    this.gl.setSize(w, h, false); this.cv.style.width = this.ov.style.width = w + 'px'; this.cv.style.height = this.ov.style.height = h + 'px';
    this.ov.width = Math.round(w * dpr); this.ov.height = Math.round(h * dpr); this.dpr = dpr;
    this.dirty = 3;
  }

  // ------------------------------------------------------------------------------------------------ picking
  _ndc(sx, sy) { return new THREE.Vector2(sx / this.size.w * 2 - 1, -(sy / this.size.h) * 2 + 1); }
  _ray(sx, sy) { const r = new THREE.Raycaster(); this._applyCamera(); r.setFromCamera(this._ndc(sx, sy), this.cam); return r; }
  /** first entry under a screen point (never the floor or the background): { kind, id, key, point:[Unity], normal:[Unity] } | null */
  pick(sx, sy) {
    this.scene.updateMatrixWorld();
    const hits = this._ray(sx, sy).intersectObjects(this.world.children, true);
    for (const h of hits) {
      if (h.object.userData.scWire) continue;
      let o = h.object, vis = true, key = null;
      for (; o && o !== this.world; o = o.parent) { if (!o.visible) vis = false; if (key == null && o.userData.sceneKey != null) key = o.userData.sceneKey; }
      const e = key != null && this.byKey.get(key);
      if (!e || !vis || hidden.has(key)) continue;
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null;
      return { kind: e.kind, id: e.id, key, point: M.t2u([h.point.x, h.point.y, h.point.z]), normal: n ? M.t2u([n.x, n.y, n.z]) : null };
    }
    return null;
  }
  _planePoint(sx, sy, plane) { const p = new THREE.Vector3(); return this._ray(sx, sy).ray.intersectPlane(plane, p) ? p : null; }
  /** screen point [x, y, depth (>= 1 = behind the camera)] of a Unity point */
  project(p) { const v = v3(M.u2t(p)).project(this.cam); return [(v.x + 1) / 2 * this.size.w, (1 - v.y) / 2 * this.size.h, v.z]; }
  /** screen point of an entry's centre (tests, box select); `it` = { kind, id } */
  entryScreen(it) { const e = this.byKey.get(keyOf(it)); if (!e) return null; this._applyCamera(); return this.project(M.boxOf(e).c); }

  // ------------------------------------------------------------------------------------------------ gizmo (TransformControls on a proxy)
  _gizmoItems() { const l = this._entries(this._sel()); return S.tool === 'scale' ? l.filter((e) => e.scalable !== false) : l; }
  _syncProxy() {
    const tc = this.tc; if (!tc || this.g0) return;
    const fcam = this.camSel != null && this.fcs && this.fcs.get(this.camSel);
    if (fcam && S.mode !== 'flat' && S.tool !== 'hand') {   // a list camera: move / turn it (scale has no meaning: move)
      this.proxy.position.copy(fcam.cam.position); this.proxy.quaternion.copy(fcam.cam.quaternion); this.proxy.scale.set(1, 1, 1); this.proxy.updateMatrixWorld();
      tc.setMode(S.tool === 'rotate' ? 'rotate' : 'translate'); tc.setSpace(S.space === 'local' ? 'local' : 'world');
      tc.showX = tc.showY = tc.showZ = true;
      if (tc.object !== this.proxy) tc.attach(this.proxy);
      this.dirty = 2; return;
    }
    const list = this._gizmoItems();
    if (!canAuthor(getRole()) || !editor.level || !list.length || S.tool === 'hand' || S.mode === 'flat') { tc.detach(); this.dirty = 2; return; }
    const first = list[0], c = M.centreOf(M.rectOf(list)), p = S.pivot === 'pivot' ? first.pos : c;
    this.proxy.position.set(...M.u2t(p));
    if (S.space === 'local' || S.tool === 'scale') this.proxy.quaternion.set(...M.qu2t(M.eulerToQuat(first.rot || [0, 0, 0]))); else this.proxy.quaternion.set(0, 0, 0, 1);
    this.proxy.scale.set(1, 1, 1); this.proxy.updateMatrixWorld();
    tc.setMode(S.tool === 'rotate' ? 'rotate' : S.tool === 'scale' ? 'scale' : 'translate');
    tc.setSpace(S.space === 'local' ? 'local' : 'world');
    const show = this.is3D() ? [1, 1, 1] : (PLANES[S.plane] || PLANES.top).show;
    tc.showX = !!show[0]; tc.showY = !!show[1]; tc.showZ = !!show[2];
    if (tc.object !== this.proxy) tc.attach(this.proxy);
    this.dirty = 2;
  }
  _snapOn() { return !!(this.keys.has('Control') || S.snapAlways); }
  _applySnap() { const on = this._snapOn(); this.tc.setTranslationSnap(on ? S.snapMove : null); this.tc.setRotationSnap(on ? S.snapRot * D2R : null); }
  _gizmoStart() {
    if (this.camSel != null && this.fcs && this.fcs.get(this.camSel)) { this.g0 = { cam: this.camSel, base: this.fcs.get(this.camSel).c }; return; }
    if (!canAuthor(getRole())) return;
    const items = this._gizmoItems().map((entry) => ({ ...entry })); if (!items.length) return;
    const op = t(S.tool === 'rotate' ? 'scn.op.rotate' : S.tool === 'scale' ? 'scn.op.scale' : 'scn.op.move');
    this.g0 = { s: new EditSession(op, items), items, centre: M.centreOf(M.rectOf(items)), p: this.proxy.position.toArray(), q: this.proxy.quaternion.toArray(), sc: this.proxy.scale.toArray() };
  }
  _gizmoMove() {
    const g = this.g0; if (!g) return;
    if (g.cam != null) {
      const position = M.t2u(this.proxy.position.toArray()).map(M.round4), rotation = M.quatToEuler(M.qt2u(this.proxy.quaternion.toArray())).map(M.round4);
      setSceneCam(g.cam, { ...g.base, position, rotation }); this.dirty = 3; return;
    }
    const mode = this.tc.mode, d = M.proxyDelta(g.p, g.q, this.proxy.position.toArray(), this.proxy.quaternion.toArray());
    if (mode === 'translate') this._previewEdit(g.s, M.translatePatches(g.items, d.du));
    else if (mode === 'rotate') this._previewEdit(g.s, M.rotatePatches(g.items, d.dq, S.pivot === 'center' || g.items.length === 1 ? g.centre : null));
    else this._previewEdit(g.s, M.scalePatches(g.items, this.proxy.scale.toArray().map((v, i) => v / g.sc[i])));
    this.dirty = 3;
  }
  _previewEdit(session, patches) {
    session.apply(patches, { preview: true });
    for (const { key, patch } of patches) {
      const entry = this.byKey.get(key), object = this.objs.get(key);
      if (!entry) continue;
      Object.assign(entry, patch);
      if (!object) continue;
      if (patch.pos) object.position.set(...M.u2t(patch.pos));
      if (patch.rot) object.quaternion.set(...M.qu2t(M.eulerToQuat(patch.rot)));
      if (patch.scale) object.scale.set(...patch.scale);
    }
    this.outlinesPending = true;
    this.dirty = 2;
  }
  _gizmoEnd() { const g = this.g0; this.g0 = null; if (g && g.s) g.s.end(); this._frustum(); this._syncProxy(); }

  // ------------------------------------------------------------------------------------------------ pointer / keyboard
  _bind() {
    const cv = this.cv, pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e) => {
      cv.focus({ preventScroll: true });
      if (this.tc.dragging) return;                                       // the gizmo took the press
      const [sx, sy] = pt(e), is3 = this.is3D();
      if (e.button === 0 && !e.altKey && this.widgetClick(sx, sy)) return;
      const nav = e.button === 2 ? (is3 ? 'look' : 'pan') : e.button === 1 ? 'pan' : e.button === 0 && e.altKey && is3 ? 'orbit' : e.button === 0 && S.tool === 'hand' ? 'pan' : null;
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
      if (nav) { this.drag = { nav, x: e.clientX, y: e.clientY, moved: 0, sx, sy }; if (nav === 'look') this.flying = true; e.preventDefault(); return; }
      if (e.button !== 0) return;
      const ch = this._camHit(sx, sy);
      if (ch) { editor.select({ kind: 'none' }); this.camSel = ch.id; selectSceneCam(ch.id); this._frustum(); this._syncProxy(); return; }
      if (this.camSel != null) { this.camSel = null; this._frustum(); this._syncProxy(); }
      if (!canAuthor(getRole())) return;
      const hit = this.pick(sx, sy);
      if (hit) {
        if (e.ctrlKey || e.metaKey) editor.selectItems([hit], 'toggle');
        else if (e.shiftKey) editor.selectItems([hit], 'add');
        else if (!editor.isSelected(hit.kind, hit.id)) editor.selectItems([hit], 'set');
        if (S.tool === 'move' && editor.isSelected(hit.kind, hit.id)) this._bodyStart(sx, sy, hit);
        return;
      }
      this.drag = { box: true, x0: sx, y0: sy, x1: sx, y1: sy, add: e.shiftKey || e.ctrlKey, moved: 0 };
    };
    const move = (e) => {
      const [sx, sy] = pt(e), d = this.drag;
      if (!d) { if (!this.tc.dragging && !this.tc.axis) { const h = this.pick(sx, sy); editor.setHoverItem(h ? { kind: h.kind, id: h.id } : null); } return; }
      const dx = e.clientX - (d.x ?? 0), dy = e.clientY - (d.y ?? 0);
      if (d.nav) {
        d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY;
        if (d.nav === 'pan') this._pan(dx, dy);
        else if (d.nav === 'look') Object.assign(this.s3, M.look(this.s3, dx, dy));
        else if (d.nav === 'orbit') Object.assign(this.s3, M.orbit(this.s3, dx, dy));
        this.viewName = null; this.dirty = 2; navigated(this); return;
      }
      if (d.box) { d.x1 = sx; d.y1 = sy; d.moved = Math.hypot(sx - d.x0, sy - d.y0); this.dirty = 2; return; }
      if (d.body) this._bodyMove(sx, sy);
    };
    const up = (e) => {
      const d = this.drag; this.drag = null; this.flying = false;
      try { cv.releasePointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
      if (d && d.nav) navigated(this, true);
      if (!d) return;
      if (d.box) {
        if (d.moved < 4) { if (!d.add) editor.select({ kind: 'none' }); return; }
        const r = { x0: Math.min(d.x0, d.x1), x1: Math.max(d.x0, d.x1), y0: Math.min(d.y0, d.y1), y1: Math.max(d.y0, d.y1) }, got = [];
        for (const e2 of this.entries) {
          const k = keyOf(e2); if (hidden.has(k)) continue;
          const p = this.entryScreen(e2); if (p && p[2] < 1 && M.inRect(p, r)) got.push({ kind: e2.kind, id: e2.id });
        }
        editor.selectItems(got, d.add ? 'add' : 'set'); this.dirty = 2; return;
      }
      if (d.body) { d.s.end(); this._syncProxy(); }
    };
    const wheel = (e) => {
      e.preventDefault();
      const k = M.wheelFactor(e.deltaY, e.deltaMode);
      if (this.is3D()) this.s3.dist = M.zoom3(this.s3.dist, k);
      else { const [sx, sy] = pt(e), n = this._ndc(sx, sy), P = PLANES[S.plane] || PLANES.top; Object.assign(this.s2, M.zoom2(this.s2, k, [n.x, n.y], this.size.w / this.size.h, P.yaw, P.pitch)); }
      this.dirty = 2; navigated(this, true);
    };
    const dbl = (e) => { if (!canAuthor(getRole())) return; const [sx, sy] = pt(e), h = this.pick(sx, sy); if (h) { editor.selectItems([h], 'set'); this.frame([h]); } };
    const leave = () => { if (!this.drag) editor.setHoverItem(null); };
    const key = (e) => {
      const isDown = e.type === 'keydown';
      if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt') { if (isDown) this.keys.add(e.key); else this.keys.delete(e.key); this._applySnap(); return; }
      const k = e.key.toLowerCase();
      if ('wasdqe'.includes(k) && k.length === 1) { if (isDown && this.flying) this.keys.add(k); else this.keys.delete(k); }
    };
    const blur = () => { this.keys.clear(); this._applySnap(); };
    // palette drag and drop (scene.dropMime): a marker rests on the hovered surface, the drop calls scene.drop (drop.js)
    const mime = () => { const A = this.A(); return A && A.dropMime; };
    const has = (e) => { const m = mime(); return !!(m && e.dataTransfer && [...e.dataTransfer.types].includes(m)); };
    const over = (e) => { if (!has(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const [sx, sy] = pt(e), s = this._surfaceAt(sx, sy); this._marker(s && s.p); };
    const drop = (e) => {
      if (!has(e)) return; e.preventDefault();
      let data = e.dataTransfer.getData(mime()) || e.dataTransfer.getData('text/plain');
      try { data = JSON.parse(data); } catch (x) { /* a plain string stays a string */ }
      const [sx, sy] = pt(e); this.dropAt(sx, sy, data);
    };
    const dleave = () => this._marker(null);
    const H = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['wheel', wheel, { passive: false }], ['dblclick', dbl], ['pointerleave', leave], ['contextmenu', (e) => e.preventDefault()], ['dragover', over], ['drop', drop], ['dragleave', dleave]];
    for (const [n, f, o] of H) cv.addEventListener(n, f, o);
    addEventListener('keydown', key, true); addEventListener('keyup', key, true); addEventListener('blur', blur);
    this._unbind = () => { for (const [n, f] of H) cv.removeEventListener(n, f); removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); removeEventListener('blur', blur); };
  }
  /** move tool: drag the selected entries by their body on the view plane (3D: the horizontal plane through the grab point, i.e. x / z; 2D: the view plane) */
  _bodyStart(sx, sy, hit) {
    const p = v3(M.u2t(hit.point)), c = this.cam, n = this.is3D() ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p), start = this._planePoint(sx, sy, plane);
    if (!start) return;
    const items = this._entries(this._sel()); if (!items.length) return;
    this.drag = { body: true, plane, start, items: items.map((entry) => ({ ...entry })), anchor: items[0].pos.slice(), s: new EditSession(t('scn.op.move'), items), moved: 0, x0: sx, y0: sy };
  }
  _bodyMove(sx, sy) {
    const d = this.drag, p = this._planePoint(sx, sy, d.plane); if (!p) return;
    if (!d.moved && Math.hypot(sx - d.x0, sy - d.y0) < 4) return;
    let du = [p.x - d.start.x, p.y - d.start.y, -(p.z - d.start.z)];
    if (this._snapOn()) du = M.snapDelta(d.anchor, du, S.snapMove, this.is3D());
    d.moved = 1;
    this._previewEdit(d.s, M.translatePatches(d.items, du));
  }

  // ------------------------------------------------------------------------------------------------ palette drop
  _marker(p) { if (p) this.marker.position.set(...M.u2t(p)); this.marker.visible = !!p; this.dirty = 2; }
  /** the surface under a screen point: the first entry hit, else the ground plane (3D) / the view plane through the pivot (2D) */
  _surfaceAt(sx, sy) {
    const h = this.pick(sx, sy);
    if (h) return { p: h.point, n: h.normal, hit: h.key };
    const gy = (this.A() && this.A().groundY) || 0, back = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    const plane = this.is3D() ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -gy) : new THREE.Plane().setFromNormalAndCoplanarPoint(back, v3(this.s2.pivot));
    const p = this._planePoint(sx, sy, plane);
    return p ? { p: M.t2u([p.x, p.y, p.z]), n: null, hit: null } : null;
  }
  /** commit a palette drop at a screen point (ONE undo step); returns the new entry's { kind, id } or null */
  dropAt(sx, sy, data) {
    this._marker(null);
    const A = this.A(); if (!canAuthor(getRole()) || !A || typeof A.drop !== 'function') return null;
    const s = this._surfaceAt(sx, sy); if (!s) return null;
    const key = dropEntry(t('scn.op.drop'), data, s.p, { normal: s.n, hit: s.hit });
    if (key == null) return null;
    this.sync();
    const e = this.byKey.get(key); if (!e) return null;
    editor.selectItems([{ kind: e.kind, id: e.id }], 'set');
    return { kind: e.kind, id: e.id };
  }

  // ------------------------------------------------------------------------------------------------ frame loop + 2D overlay
  _frame(now) {
    if (this.dead) return;
    this._raf = requestAnimationFrame((n) => this._frame(n));
    const dt = Math.min(0.1, (now - (this._last || now)) / 1000); this._last = now;
    if (S.mode === 'flat' || !this.size.w || this.contextLost) return;
    if (this.anim) { this.anim.t += dt; this._animStep(this.anim.dur ? Math.min(1, this.anim.t / this.anim.dur) : 1); this.dirty = 2; }
    if (this.flying && this.is3D()) {
      const next = M.fly(this.s3, this.keys, dt, this.keys.has('Shift'));
      if (next !== this.s3) { Object.assign(this.s3, next); this.dirty = 2; navigated(this); }
    }
    this._periodic = (this._periodic || 0) + dt;
    if (this._periodic > 0.25) { this._periodic = 0; this.dirty = Math.max(this.dirty, 1); }   // late textures / async visuals
    if (this.dirty <= 0 && !S.realtime && !this.tc.dragging && !this.drag) return;
    this.dirty = Math.max(0, this.dirty - 1);
    this._applyCamera();
    const cam = this.cam;
    this.tc.camera = cam;
    for (const f of (this.fcs || new Map()).values()) f.helper.visible = gizmoOn('frustum', true) && !(this.is3D() && !S.iso && cam.position.distanceTo(f.cam.position) < 0.6);   // not from inside it
    this.grid.update(cam, this.is3D() && !S.iso ? Math.max(40, this.s3.dist * 6) : 3000);
    if (this.gr && this.gr.update) {
      try {
        const game = S.realtime ? editor.service('playtest')?.runtime?.() : null;
        this.gr.update(dt, S.realtime ? (game?.sim?.snapshot?.() ?? this.playback.advance(dt)) : null);
        if (S.realtime) { this._collect(); for (const [k, o] of this.objs) if (hidden.has(k)) o.visible = false; } }
      catch (e) { console.error('scene update', e); this.playback.dispose(); }
    }
    if (this.outlinesPending) { this.outlinesPending = false; this._outlines(); }
    this.gl.render(this.scene, cam);
    this._overlay();
  }
  _overlay() {
    const g = this.g, { w, h } = this.size;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!editor.level) return;
    const label = (x, y, text, bg, fg = '#0a0e15') => { g.font = '650 10.5px system-ui, sans-serif'; const tw = g.measureText(text).width + 10; g.fillStyle = bg; g.beginPath(); (g.roundRect ? g.roundRect(x, y - 16, tw, 16, 5) : g.rect(x, y - 16, tw, 16)); g.fill(); g.fillStyle = fg; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, x + 5, y - 8); };
    // issues the game flags: a red badge over the entry
    for (const k of this.issues.keys()) {
      if (hidden.has(k)) continue;
      const e = this.byKey.get(k); if (!e) continue;
      const b = M.boxOf(e), p = this.project([b.c[0], b.c[1] + b.size[1] / 2, b.c[2]]);
      if (p[2] > 1) continue;
      g.fillStyle = '#ff3b52'; g.beginPath(); g.arc(p[0], p[1] - 9, 7, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.font = '800 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', p[0], p[1] - 8.5);
    }
    // selection: the Unity position label
    const s = this._entries(this._sel());
    if (s.length === 1) { const e = s[0], b = M.boxOf(e), p = this.project([b.c[0] + b.size[0] / 2, b.c[1] + b.size[1] / 2, b.c[2]]); if (p[2] < 1) label(p[0] + 6, p[1], e.kind === 'spawn' || e.kind === 'waypoint' ? e.label : `x ${(+e.pos[0]).toFixed(2)}  y ${(+e.pos[1]).toFixed(2)}  z ${(+e.pos[2]).toFixed(2)}`, '#ffa31a'); }
    // the game's gizmos draw their own labels; the game camera is labelled here
    const ctx = { project: (p) => this.project(p), level: editor.level, entries: this.entries, size: this.size };
    for (const { def, inst } of this.gz) if (inst.draw && gizmoOn(def.id, def.default)) { try { g.save(); inst.draw(g, ctx); g.restore(); } catch (e) { g.restore(); } }
    if (gizmoOn('frustum', true)) for (const f of (this.fcs || new Map()).values()) {
      const p = this.project(f.c.position); if (p[2] >= 1) continue;
      g.fillStyle = f.sel ? '#ffd34d' : 'rgba(242,242,242,.9)'; g.beginPath(); g.arc(p[0], p[1], 4, 0, Math.PI * 2); g.fill();
      label(p[0] + 8, p[1] - 6, f.name, f.sel ? 'rgba(255,211,77,.95)' : 'rgba(242,242,242,.92)');
    }
    // box select
    const d = this.drag;
    if (d && d.box && d.moved > 3) { g.fillStyle = 'rgba(70,230,255,.10)'; g.strokeStyle = 'rgba(70,230,255,.95)'; g.lineWidth = 1; g.setLineDash([5, 4]); const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1); g.fillRect(x, y, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); g.strokeRect(x + 0.5, y + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); g.setLineDash([]); }
    if (this.is3D()) this._axisWidget();
  }
  /** Unity-like view gizmo (top right): clickable axis cones snap the view, the centre toggles Persp / Iso */
  _axisWidget() {
    const g = this.g, cx = this.size.w - 64, cy = 118, R = 34, q = this.cam.quaternion.clone().invert();
    const ax = [['px', [1, 0, 0], '#e0484f', 'X'], ['py', [0, 1, 0], '#46c25a', 'Y'], ['pz', [0, 0, 1], '#3d7bff', 'Z'], ['nx', [-1, 0, 0], '#8a8f9a', ''], ['ny', [0, -1, 0], '#8a8f9a', ''], ['nz', [0, 0, -1], '#8a8f9a', '']];
    const pts = ax.map(([k, u, col, lbl]) => { const v = new THREE.Vector3(u[0], u[1], -u[2]).applyQuaternion(q); return { k, col, lbl, x: cx + v.x * R, y: cy - v.y * R, z: v.z }; }).sort((a, b) => a.z - b.z);
    g.fillStyle = 'rgba(13,17,25,.55)'; g.beginPath(); g.arc(cx, cy, R + 16, 0, Math.PI * 2); g.fill();
    for (const p of pts) {
      if (p.lbl) { g.strokeStyle = p.col; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(p.x, p.y); g.stroke(); }
      g.fillStyle = p.col; g.globalAlpha = p.z < 0 && !p.lbl ? 0.6 : 1; g.beginPath(); g.arc(p.x, p.y, p.lbl ? 9 : 6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      if (p.lbl) { g.fillStyle = '#fff'; g.font = '800 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.lbl, p.x, p.y + 0.5); }
    }
    g.fillStyle = '#e9eef8'; g.font = '700 10.5px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(S.iso ? 'Iso' : 'Persp', cx, cy + R + 26);
    if (this.viewName) { g.fillStyle = '#aab5cc'; g.fillText(t('scn.view.' + this.viewName), cx, cy + R + 40); }
    this._widget = { cx, cy, R, pts };
  }
  /** click on the view gizmo (screen coordinates in the canvas): true when consumed */
  widgetClick(sx, sy) {
    const W = this._widget; if (!W || !this.is3D()) return false;
    for (const p of [...W.pts].reverse()) if (Math.hypot(sx - p.x, sy - p.y) < (p.lbl ? 11 : 8)) { this.snapView(p.k); return true; }
    if (Math.hypot(sx - W.cx, sy - (W.cy + W.R + 26)) < 18 || Math.hypot(sx - W.cx, sy - W.cy) < 10) { setS({ iso: !S.iso }); return true; }
    return false;
  }
}
