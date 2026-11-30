// Playtest host (feature 008, docs/EDITOR_VIEWPORT.md section 6): the REAL sim (adapter.createSim) + a play-mode renderer (adapter.createRenderer({mode:'playtest'})) +
// the real HUD (adapter.createHud, R2) inside the viewport, on a COPY of the level: the document, the history and the selection are never touched.
// State for the stats panel (E3) = `editor.playtest` (mutated in place) + topic 'playtest' (throttled ~10 Hz). Driven by the Viewport frame loop (`tick(dt)`).
import * as THREE from 'three';
import { editor } from '../core/editor.js';
import { bankForPlaytest } from '../../shared/modelopt/index.js';
import { getLang } from '../core/i18n.js';

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
export const STEP = 0.02;                                    // fixed sim step (CONTRACTS 10.1)
const MAX_STEPS = 48, EVENTS_KEEP = 50, SERIES_MAX = 900, EMIT_MS = 100;
const NOISY = new Set(['chip.damage', 'chip.spawn']);        // one per chip per tick: they would flood the event list of the stats panel
export const BOT_PARAMS = { tapInterval: 0, upgrade: 'greedy', shake: true };
const MUTE_KEY = 'gg.studio.ptMuted';

export const nearestSpeed = (v) => SPEEDS.reduce((b, s) => (Math.abs(s - v) < Math.abs(b - v) ? s : b), 1);
export const nextSpeed = (v, dir) => SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(nearestSpeed(v)) + dir))];
const msgOf = (e) => String((e && e.message) || e || 'error');
const loadMuted = () => { try { return localStorage.getItem(MUTE_KEY) !== '0'; } catch (e) { return true; } };
const saveMuted = (m) => { try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch (e) { /* optional */ } };

/** runtime settings of the playtest: adapter defaults < project settings (editor.settings); `game` = GameSettings overrides only (the ad preset never applies to a playtest) */
export function playtestSettings(seed, muted) {
  const A = editor.adapter, base = (A && A.defaultSettings ? A.defaultSettings() : null) || {}, mine = editor.settings || {};
  const S = { ...base, ...mine, seed };
  S.game = { ...(base.game || {}), ...(mine.game || {}) };
  S.audio = { ...(base.audio || {}), ...(mine.audio || {}), muted: !!muted, bgm: false };
  S.ui = { ...(base.ui || {}), ...(mine.ui || {}), lang: getLang() === 'en' ? 'en' : 'vi', tutorial: { ...((base.ui || {}).tutorial || {}), ...(((mine.ui || {}).tutorial) || {}), enabled: false } };
  return S;
}

/** tiny HUD used when the adapter has no createHud (cash, progress bar, tap button): same method set as R2's */
function miniHud(container, sim0) {
  let sim = sim0;
  const el = document.createElement('div');
  el.className = 'vx-minihud';
  el.innerHTML = '<div class="m-cash"></div><div class="m-bar"><i></i></div><button type="button" class="m-tap"></button>';
  container.appendChild(el);
  const cash = el.querySelector('.m-cash'), bar = el.querySelector('.m-bar i'), tap = el.querySelector('.m-tap');
  tap.textContent = 'TAP';
  tap.addEventListener('click', () => { try { sim.act({ type: 'tap' }); } catch (e) { /* ignore */ } });
  return {
    el, ready: Promise.resolve(), mini: true,
    update() { const h = sim.hud(); cash.textContent = String(Math.round(h.cash || 0)); bar.style.width = (h.goal > 0 ? Math.min(100, 100 * h.progress / h.goal) : 0) + '%'; tap.textContent = `TAP ${Math.floor(h.charges || 0)}/${h.maxCharges || 0}`; },
    handle() {}, resize() {}, setVisible(b) { el.style.display = b ? '' : 'none'; }, setPhase() {}, setMuted() {}, trigger() {}, reset(s) { sim = s; }, showComplete() {}, dispose() { el.remove(); },
  };
}

export class PlaytestHost {
  constructor(vp) {
    this.vp = vp;
    this.compiled = null; this.sim = null; this.renderer = null; this.group = null; this.hud = null; this.hudEl = null; this.settings = null;
    this.ready = false; this._busy = false; this._dead = false; this._acc = 0; this._lastSec = -1; this._lastEmit = 0; this._frameKey = ''; this.prevMode = null; this.lastSnap = null;
    this.muted = loadMuted();
  }
  get pt() { return editor.playtest; }
  get on() { return this.pt.on; }

  // ------------------------------------------------------------------------------------------------------------------------ build
  /** compile a COPY of the current document and create the sim (throws a readable Error) */
  _buildSim() {
    const A = editor.adapter, pt = this.pt;
    if (!editor.level) throw new Error('no level loaded');
    const compiled = A.compileLevel(JSON.parse(JSON.stringify(editor.level)), {});
    const S = playtestSettings(pt.seed, this.muted);
    const sim = A.createSim(compiled, { seed: pt.seed, options: { mode: 'playtest', settings: { ...S, game: S.game }, events: true } });
    if (!sim) throw new Error('createSim returned nothing');
    if (pt.bot && sim.setBot) sim.setBot({ ...BOT_PARAMS });
    return { compiled, sim, S };
  }
  _resetStats(sim) {
    const pt = this.pt;
    pt.sim = sim; pt.stats = sim.stats || null; pt.hud = sim.hud ? sim.hud() : null; pt.events = []; pt.series = []; pt.steps = 0; this._lastSec = -1; this._acc = 0;
  }
  _homeScroll(compiled) {
    const r = compiled.camera && compiled.camera.scroll;
    if (!r) return 0;
    const lo = Math.min(r.minY, r.maxY), hi = Math.max(r.minY, r.maxY), home = r.homeY !== undefined ? r.homeY : (this.renderer && this.renderer.scrollRange ? this.renderer.scrollRange().homeY : lo);
    return Math.max(lo, Math.min(hi, Number.isFinite(home) ? home : lo));
  }

  /** start (or restart from scratch). Resolves true when the playtest runs; false with `editor.playtest.error` set otherwise */
  async start() {
    if (this._busy || this._dead) return false;
    const pt = this.pt, vp = this.vp, A = editor.adapter;
    this._busy = true; pt.error = null; pt.starting = true; editor.emit('playtest', 'starting');
    try {
      if (pt.on) this._teardown({ keepStats: false, restoreView: false });
      const { compiled, sim, S } = this._buildSim();
      this.compiled = compiled; this.sim = sim; this.settings = S;
      if (this.prevMode == null) this.prevMode = editor.view.mode;
      // ---- renderer (play mode) in its own group; the edit world is hidden meanwhile
      this.group = new THREE.Group(); this.group.name = 'playtest'; vp.scene.add(this.group); vp.world.visible = false;
      let renderer = null;
      try { renderer = A.createRenderer ? A.createRenderer({ THREE, scene: this.group, camera: vp.gcam, bank: bankForPlaytest(A, editor.assets && editor.assets.bank, editor.settings), settings: S, mode: 'playtest', canvas: vp.gl }) || null : null; } catch (e) { console.warn('playtest renderer', e); }
      this.renderer = renderer;
      editor.setViewMode('game');
      pt.frame = editor.view.aspect;
      this._frameKey = '';
      this._mountHud(sim, S);
      this._layout(true);
      if (renderer) { try { await renderer.setLevel(compiled); } catch (e) { console.warn('playtest setLevel', e); } }
      if (this._dead) return false;
      vp.view.scroll = this._homeScroll(compiled);
      if (renderer && renderer.setScroll) renderer.setScroll(vp.view.scroll);
      this._resetStats(sim);
      pt.on = true; pt.paused = false;
      this.ready = true;
      this._present(0, 0);
      editor.emit('playtest', 'start'); vp.invalidate();
      return true;
    } catch (e) {
      console.warn('playtest start failed', e);
      this._teardown({ keepStats: true, restoreView: true });
      pt.on = false; pt.error = msgOf(e);
      editor.emit('playtest', 'error');
      return false;
    } finally { this._busy = false; pt.starting = false; editor.emit('playtest', 'started'); }
  }

  _mountHud(sim, S) {
    const vp = this.vp, A = editor.adapter, renderer = this.renderer;
    this.hudEl = document.createElement('div'); this.hudEl.className = 'vx-pt-hud';
    vp.host.appendChild(this.hudEl);
    const project = (x, y) => { const p = renderer && renderer.project ? renderer.project(x, y, 0) : null; return p || [0, 0]; };
    let hud = null;
    if (A.createHud) {
      try { hud = A.createHud({ container: this.hudEl, sim, bank: editor.assets && editor.assets.bank, settings: S, mode: 'playtest', lang: S.ui.lang, audio: renderer && renderer.audio || null, project, onNext() {}, onAction() {}, tutorial: false }); } catch (e) { console.warn('createHud failed, using the mini HUD', e); hud = null; }
    }
    if (!hud) hud = miniHud(this.hudEl, sim);
    this.hud = hud;
    try { hud.setPhase && hud.setPhase('running'); hud.setMuted && hud.setMuted(this.muted); } catch (e) { /* optional */ }
    if (renderer && renderer.audio && renderer.audio.setMuted) { try { renderer.audio.setMuted(this.muted); } catch (e) { /* optional */ } }
    if (hud.ready && hud.ready.then) hud.ready.then(() => { if (!this._dead && this.hud === hud && hud.resize) hud.resize(); }, () => {});
  }

  /** the HUD container + the renderer follow the device frame of the viewport */
  _layout(force) {
    const vp = this.vp, f = vp.gameFrame(), key = `${Math.round(f.x)}|${Math.round(f.y)}|${Math.round(f.w)}|${Math.round(f.h)}`;
    if (!force && key === this._frameKey) return;
    this._frameKey = key;
    if (this.hudEl) { const s = this.hudEl.style; s.left = f.x + 'px'; s.top = f.y + 'px'; s.width = f.w + 'px'; s.height = f.h + 'px'; s.borderRadius = (f.r || 0) + 'px'; }
    if (this.renderer && this.renderer.resize) { try { this.renderer.resize(f.w, f.h); } catch (e) { /* optional */ } }
    if (this.hud && this.hud.resize) { try { this.hud.resize(); } catch (e) { /* optional */ } }
    this.pt.frame = editor.view.aspect;
  }

  // ------------------------------------------------------------------------------------------------------------------------ frame loop
  /** called by the Viewport every animation frame while editor.playtest.on */
  tick(dt) {
    if (!this.ready || this._dead || !this.sim) return;
    const pt = this.pt, sim = this.sim;
    this._layout(false);
    let n = 0;
    if (!pt.paused && !sim.done) {
      this._acc += Math.min(dt, 0.1) * pt.speed;
      n = Math.min(MAX_STEPS, Math.floor(this._acc / STEP + 1e-9));
      this._acc = n >= MAX_STEPS ? 0 : this._acc - n * STEP;
      for (let i = 0; i < n; i++) sim.step(STEP);
    }
    this._present(pt.paused ? 0 : dt * pt.speed, n);
  }
  _present(dt, steps) {
    const pt = this.pt, sim = this.sim, vp = this.vp;
    if (!sim) return;
    const snap = sim.snapshot();
    this.lastSnap = snap;
    const r = this.renderer;
    if (r) {
      if (r.setScroll && r.getScroll && r.getScroll() !== vp.view.scroll) r.setScroll(vp.view.scroll);
      try { r.update(dt, snap); } catch (e) { if (!this._warnedUpdate) { this._warnedUpdate = true; console.error('playtest renderer.update', e); } }
    }
    const hud = this.hud;
    if (hud) { try { hud.handle && hud.handle(snap.events || null); hud.update && hud.update(dt); } catch (e) { if (!this._warnedHud) { this._warnedHud = true; console.error('playtest hud', e); } } }
    const h = snap.hud || sim.hud();
    pt.steps = sim.steps; pt.stats = sim.stats || pt.stats; pt.hud = h;
    const ev = snap.events;
    if (ev && ev.length) {
      for (let i = 0; i < ev.length; i++) if (!NOISY.has(ev[i].type)) pt.events.push({ ...ev[i] });
      if (pt.events.length > EVENTS_KEEP) pt.events.splice(0, pt.events.length - EVENTS_KEEP);
    }
    const sec = Math.floor(sim.time || 0);
    if (sec > this._lastSec) { this._lastSec = sec; pt.series.push({ t: sim.time, cash: h ? h.cash : 0, progress: h ? h.progress : 0, chips: h ? h.chips : 0 }); if (pt.series.length > SERIES_MAX) pt.series.shift(); }
    const now = performance.now();
    if (steps || sim.done || now - this._lastEmit > EMIT_MS) { if (now - this._lastEmit > EMIT_MS) { this._lastEmit = now; editor.emit('playtest', 'tick'); } }
    vp._dirtyGL = true; vp._dirtyOv = true;
  }

  // ------------------------------------------------------------------------------------------------------------------------ controls
  tap() { if (!this.ready || !this.sim || this.pt.paused) return null; try { return this.sim.act({ type: 'tap' }); } catch (e) { return { ok: false, reason: msgOf(e) }; } }
  setPaused(p) { const pt = this.pt; if (!pt.on) return; pt.paused = !!p; editor.emit('playtest', 'pause'); }
  togglePause() { this.setPaused(!this.pt.paused); }
  /** advance `n` fixed steps (0.02 s each) and pause */
  step(n = 1) {
    const pt = this.pt; if (!pt.on || !this.sim) return;
    pt.paused = true;
    const k = Math.max(1, Math.min(500, Math.round(n)));
    for (let i = 0; i < k; i++) this.sim.step(STEP);
    this._present(0, k); editor.emit('playtest', 'step');
  }
  setSpeed(v) { const pt = this.pt; pt.speed = nearestSpeed(Number(v) || 1); editor.emit('playtest', 'speed'); }
  setBot(on) { const pt = this.pt; pt.bot = !!on; if (this.sim && this.sim.setBot) { try { this.sim.setBot(pt.bot ? { ...BOT_PARAMS } : null); } catch (e) { console.warn('setBot', e); } } editor.emit('playtest', 'bot'); }
  setSeed(v) { const pt = this.pt; const s = Math.max(0, Math.min(999999, Math.round(Number(v) || 0))); if (s === pt.seed) return; pt.seed = s; editor.emit('playtest', 'seed'); if (pt.on) this.restart(); }
  setMuted(m) {
    this.muted = !!m; saveMuted(this.muted);
    try { this.hud && this.hud.setMuted && this.hud.setMuted(this.muted); } catch (e) { /* optional */ }
    try { this.renderer && this.renderer.audio && this.renderer.audio.setMuted && this.renderer.audio.setMuted(this.muted); } catch (e) { /* optional */ }
    editor.emit('playtest', 'mute');
  }
  /** new sim from the CURRENT document, same seed (designers edit, then Alt+R) */
  async restart() {
    const pt = this.pt;
    if (!pt.on || this._busy) return pt.on ? false : this.start();
    this._busy = true;
    try {
      const { compiled, sim, S } = this._buildSim();
      this.compiled = compiled; this.sim = sim; this.settings = S;
      if (this.renderer) { try { await this.renderer.setLevel(compiled); } catch (e) { console.warn('playtest setLevel', e); } }
      if (this._dead) return false;
      if (this.hud && this.hud.reset) { try { this.hud.reset(sim); this.hud.setVisible && this.hud.setVisible(true); this.hud.setPhase && this.hud.setPhase('running'); } catch (e) { console.warn('hud.reset', e); } }
      this.vp.view.scroll = this._homeScroll(compiled);
      this._resetStats(sim); pt.paused = false; pt.error = null;
      this._present(0, 0); editor.emit('playtest', 'restart'); this.vp.invalidate();
      return true;
    } catch (e) {
      console.warn('playtest restart failed', e);
      this._teardown({ keepStats: true, restoreView: true }); pt.on = false; pt.error = msgOf(e); editor.emit('playtest', 'error');
      return false;
    } finally { this._busy = false; }
  }
  /** PNG data URL of the device frame (the 3D world; the DOM HUD is not part of a canvas capture) */
  screenshot() {
    const vp = this.vp; vp._renderGL(0);
    const f = vp.gameFrame(), d = vp.dpr, out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(f.w * d)); out.height = Math.max(1, Math.round(f.h * d));
    out.getContext('2d').drawImage(vp.gl, Math.round(f.x * d), Math.round(f.y * d), out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }
  stop() { if (!this.pt.on && !this.group) return; this._teardown({ keepStats: true, restoreView: true }); this.pt.on = false; this.pt.paused = false; editor.emit('playtest', 'stop'); }
  dismissError() { if (this.pt.error) { this.pt.error = null; editor.emit('playtest', 'error'); } }

  _teardown({ keepStats, restoreView }) {
    const vp = this.vp, pt = this.pt;
    this.ready = false;
    try { this.hud && this.hud.dispose && this.hud.dispose(); } catch (e) { /* ignore */ }
    if (this.hudEl) this.hudEl.remove();
    try { this.renderer && this.renderer.dispose && this.renderer.dispose(); } catch (e) { /* ignore */ }
    if (this.group) { vp.scene.remove(this.group); this.group = null; }
    vp.world.visible = true;
    this.hud = null; this.hudEl = null; this.renderer = null; this.sim = null; this.compiled = null; this.lastSnap = null;
    pt.sim = null;
    if (!keepStats) { pt.stats = null; pt.hud = null; pt.events = []; pt.series = []; pt.steps = 0; }
    if (restoreView && this.prevMode != null) { const m = this.prevMode; this.prevMode = null; editor.setViewMode(m); }
    vp.invalidate();
  }
  dispose() { this._dead = true; if (this.pt.on || this.group) { this._teardown({ keepStats: true, restoreView: true }); this.pt.on = false; } }
}
