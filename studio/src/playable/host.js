// Generic playable host: runs ANY game that implements the GameAdapter (compileLevel + createSim + createRenderer). It owns the canvas, the camera fit, the fixed-step
// loop, the phases (ready -> running -> won|lost -> end card), the persistent CTA button, the end card and retry, pause and the hooks entry.js listens to.
// The real game (features 006/007) only supplies the sim and the scene; a game that wants its own HUD can implement `GameAdapter.createPlayable(ctx)` instead (see game-hook.js).
//
// Surface used by entry.js and by the export tests (pipeline/export/test_export.mjs):
//   init(), start(), advance(dt, draw=true), resize(), setPaused(b), paused, phase, sim, stats{frames,simSteps}, cta(src), restart(), forceEnd(win), setBot(p), dispose()
//   timeCap (seconds of play after which the end card comes although the stage is not complete, 0 = off; entry.js sets it from ad.endCardAfterSeconds, feature 022), playT (seconds of the running phase of this attempt), endKind ('win' | 'lose' | 'time')
//   hooks: onReady(g) onStart() onInteraction() onEnd(win, kind) onEndCard(win) onCTA(source) onRestart()
// DOM contract (selectors the tests rely on): .pl-ui > .pl-cta (persistent CTA), .pl-end[.pl-hide] > .pl-btn.big (end card CTA) + .pl-retry
// UI document (src/shared/ui): when the game declares GameAdapter.ui, the HUD / start / win / lose screens come from settings.uiDoc (edited in the studio's UI editor)
// over the game's default document; the built-in widgets stay in the DOM but hidden. settings.backgroundImage (bank path or data URL) sits behind the transparent canvas.
import * as THREE from 'three';
import { getGameAdapter } from '../shared/game-adapter.mjs';
import { resolveUiDoc } from '../shared/ui/doc.mjs';
import { createUi } from '../shared/ui/runtime.js';

export const STEP = 0.02;                                  // fixed sim step (CONTRACTS section 2: Unity Fixed Timestep)
const TEXTS = { cta: 'INSTALL', win: 'YOU WIN', lose: 'TRY AGAIN', retry: 'RETRY', tap: 'TAP TO PLAY', timeUp: "TIME'S UP!" };
const CSS = '.pl-ui{position:absolute;inset:0;pointer-events:none;font:700 calc(var(--u,8px)*3.2) system-ui,Arial,sans-serif;color:#fff;user-select:none}'
  + '.pl-ui button{pointer-events:auto;cursor:pointer;font:inherit;color:#222;border:0;border-radius:calc(var(--u,8px)*1.2);background:#ffb200;padding:calc(var(--u,8px)*1.4) calc(var(--u,8px)*4)}'
  + '.pl-ui .pl-hide{display:none!important}'
  + '.pl-ctaw{position:absolute;left:0;right:0;bottom:calc(var(--u,8px)*2.4 + env(safe-area-inset-bottom,0px));display:flex;justify-content:center}'
  + '.pl-tap{position:absolute;left:0;right:0;top:38%;text-align:center;text-shadow:0 2px 6px rgba(0,0,0,.7);animation:plp 1.2s ease-in-out infinite}@keyframes plp{50%{transform:scale(1.08)}}'
  + '.pl-end{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(6,8,14,.58);pointer-events:auto}'
  + '.pl-card{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u,8px)*2)}.pl-title{font-size:calc(var(--u,8px)*6.4)}'
  + '.pl-btn.big{font-size:calc(var(--u,8px)*5)}.pl-retry{background:#fff!important;font-size:calc(var(--u,8px)*3)}';

export class GenericPlayable {
  /** @param opts { container, bank, level (json), settings, hooks } */
  constructor(opts) {
    this.opts = opts; this.container = opts.container; this.bank = opts.bank; this.level = opts.level; this.hooks = opts.hooks || {};
    this.settings = opts.settings || {};
    this.adapter = getGameAdapter();
    this.phase = 'loading'; this.paused = false; this.disposed = false; this.attempt = 0;
    this.stats = { frames: 0, simSteps: 0 }; this.t = 0; this._acc = 0; this._endTimer = -1; this._raf = 0; this._last = 0; this.size = { w: 1, h: 1, aspect: 1 };
    this.timeCap = 0; this.playSteps = 0; this.endKind = null;      // feature 022: play-time cap (integer sim steps of the running phase, so 6 s = exactly 300 steps)
    this._frame = this._frame.bind(this);
  }
  /** seconds of the running phase of this attempt (fixed sim steps: not the loading shell, the wait for the first tap, a pause, the popup or the end card) */
  get playT() { return this.playSteps * STEP; }
  get texts() { return { ...TEXTS, ...((this.settings.ui && this.settings.ui.texts) || {}) }; }

  async init() {
    const A = this.adapter, S = this.settings;
    this.compiled = A.compileLevel(this.level);
    const c = document.createElement('canvas');
    c.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    this.canvas = c; this.container.appendChild(c);
    const bgImg = S.backgroundImage;
    this.gl = new THREE.WebGLRenderer({ canvas: c, antialias: !(S.quality && S.quality.antialias === false), alpha: !!bgImg, preserveDrawingBuffer: !!this.opts.preserveDrawingBuffer });
    this.gl.setPixelRatio(Math.min((S.quality && S.quality.maxPixelRatio) || 2, window.devicePixelRatio || 1));
    this.gl.setClearColor(new THREE.Color((S.background !== undefined ? S.background : 0x101820)), bgImg ? 0 : 1);
    if (bgImg) await this._background(bgImg);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
    this.view = A.createRenderer({ THREE, scene: this.scene, camera: this.camera, bank: this.bank, settings: S, mode: 'playable' });
    if (this.view && this.view.camera) this.camera = this.view.camera;
    this._newSim();
    if (this.view) await this.view.setLevel(this.compiled);
    this._buildUi();
    await this._buildDocUi();
    this._bindInput();
    this.resize();
    this.phase = 'ready';
    if (this.hooks.onReady) this.hooks.onReady(this);
  }

  _newSim() {
    this.sim = this.adapter.createSim(this.compiled, { seed: this.settings.seed === undefined ? 1 : this.settings.seed, options: { mode: 'playable', settings: this.settings } });
    if (this.bot && this.sim.setBot) this.sim.setBot(this.bot);
    this._acc = 0;
  }

  _buildUi() {
    const st = document.createElement('style'); st.id = 'pl-host-style'; st.textContent = CSS; document.head.appendChild(st); this.style = st;
    const ui = document.createElement('div'); ui.className = 'pl-ui';
    const T = this.texts, persistent = !(this.settings.ui && this.settings.ui.cta && this.settings.ui.cta.persistent === false);
    ui.innerHTML = `<div class="pl-tap">${esc(T.tap)}</div>`
      + `<div class="pl-ctaw${persistent ? '' : ' pl-hide'}"><button type="button" class="pl-btn pl-cta">${esc(T.cta)}</button></div>`
      + `<div class="pl-end pl-hide"><div class="pl-card"><div class="pl-title"></div><button type="button" class="pl-btn big">${esc(T.cta)}</button><button type="button" class="pl-btn pl-retry small">${esc(T.retry)}</button></div></div>`;
    this.container.appendChild(ui); this.ui = ui;
    ui.querySelector('.pl-cta').addEventListener('click', (e) => { e.stopPropagation(); this.cta('button'); });
    ui.querySelector('.pl-btn.big').addEventListener('click', (e) => { e.stopPropagation(); this.cta('endcard'); });   // a TAP: 'end' / 'auto' / 'interactions' are the automatic redirect sources (ads.js isAutoSource)
    ui.querySelector('.pl-retry').addEventListener('click', (e) => { e.stopPropagation(); this.restart(); });
    // end card showing: a tap anywhere else on it opens the store too (buttons above stop propagation, so no double CTA)
    this._onEndTap = () => { if (this._endShown) this.cta('endcard'); };
    this.container.addEventListener('click', this._onEndTap);
    ui.setMuted = () => {};
  }

  /** settings.backgroundImage behind the (then transparent) canvas: colour settings.background + the image, cover */
  async _background(src) {
    let url = src;
    if (!/^(data:|blob:|https?:)/.test(src)) { try { url = await this.bank.url(src); } catch { url = ''; } }
    const hex = '#' + ((this.settings.background !== undefined ? this.settings.background : 0x101820) >>> 0).toString(16).padStart(6, '0').slice(-6);
    this.container.style.background = url ? `${hex} url(${url}) center / cover no-repeat` : hex;
  }

  /** GameAdapter.ui: the document UI replaces the built-in tap hint / CTA / end card (kept hidden for the DOM contract) */
  async _buildDocUi() {
    const doc = resolveUiDoc(this.adapter, this.settings, this.level);
    if (!doc) return;
    for (const s of ['.pl-tap', '.pl-ctaw']) this.ui.querySelector(s).classList.add('pl-hide');
    this.docUi = createUi({ container: this.container, doc, bank: this.bank, onAction: (action, el, screen) => this._uiAction(action, el, screen) });
    await this.docUi.ready;
    this.docUi.update(1, this._uiScope());
    this.docUi.show('hud'); this.docUi.show('start');
  }
  _uiAction(action, el, screen) {
    if (this.hooks.onInteraction) this.hooks.onInteraction();
    if (action === 'cta') this.cta(screen === 'win' || screen === 'lose' ? 'endcard' : 'button');
    else if (action === 'retry') this.restart();
    else if (this.sim && this.sim.input) this.sim.input({ type: 'ui', action, id: el.id });
  }
  /** what text templates / bars / `when` read: texts, play time, phase, attempt, canRetry (settings.maxRetries) + the game's GameAdapter.ui.hud(snapshot, game) */
  _uiScope(snap) {
    if (snap === undefined) snap = this.sim && this.sim.snapshot ? this.sim.snapshot() : null;
    const A = this.adapter.ui;
    let hud = {};
    try { hud = (A && A.hud && A.hud(snap, this)) || {}; } catch (e) { hud = {}; }
    const max = this.settings.maxRetries || 0;
    return { texts: this.texts, time: this.playT, phase: this.phase, attempt: this.attempt, canRetry: !max || (this.losses || 0) < max, ...hud };
  }

  _bindInput() {
    const c = this.canvas;
    const send = (type, e) => {
      const r = c.getBoundingClientRect();
      if (this.sim && this.sim.input) this.sim.input({ type, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, id: e.pointerId });
    };
    this._onDown = (e) => { if (this._hold) { this._hold = false; this.setPaused(false); } if (this.phase === 'ready') this._begin();if (this.hooks.onInteraction) this.hooks.onInteraction(); send('down', e); };
    this._onMove = (e) => send('move', e);
    this._onUp = (e) => send('up', e);
    c.addEventListener('pointerdown', this._onDown); c.addEventListener('pointermove', this._onMove); c.addEventListener('pointerup', this._onUp); c.addEventListener('pointercancel', this._onUp);
  }

  /** start the run without a pointer press (autoStart, bots, tests) */
  begin() { this._begin(); }
  _begin() {
    if (this.phase !== 'ready') return;
    this.phase = 'running';
    const tap = this.ui.querySelector('.pl-tap'); if (tap) tap.classList.add('pl-hide');
    if (this.docUi) this.docUi.hide('start');
    if (this.hooks.onStart) this.hooks.onStart();
  }

  /** called once by entry.js when the network says go: starts the render loop (the sim waits in 'ready' until the first pointer press or settings.autoStart) */
  start() {
    if (this._raf || this.disposed) return;
    if (this.settings.autoStart) this._begin();
    this._raf = requestAnimationFrame(this._frame);
  }
  _frame(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._frame);
    // studio Recorder tap { fixedStep, gate(now), before(dt), after(dt, now) }: gate() true = skip this frame (encoder busy / frame-rate cap, the
    // game time waits); a constant frame rate steps exactly fixedStep per drawn frame; after() runs right after the draw (the WebGL buffer is valid)
    const tap = this.recorder;
    if (tap && tap.gate(now)) return;
    let dt = this._last ? Math.min(0.1, (now - this._last) / 1000) : 0;
    this._last = now;
    if (tap && tap.fixedStep) dt = tap.fixedStep;
    if (this.paused) return;
    if (tap) tap.before(dt);
    this.advance(dt, true);
    if (tap) tap.after(dt, now);
  }

  /** advance by `rawDt` seconds of game time (the entry wraps it so that a throwing frame does not kill the loop); draw=false steps the sim only (tests) */
  advance(rawDt, draw = true) {
    if (this.disposed || !this.sim) return;
    const dt = Math.max(0, Math.min(rawDt, 0.25));
    this.t += dt;
    if (this.phase === 'running') {
      this._acc += dt;
      while (this._acc >= STEP - 1e-9 && this.phase === 'running') {
        this.sim.step(STEP); this.stats.simSteps++; this._acc -= STEP; this.playSteps++;
        if (this.sim.storeRequest) { this._storeBreak(); break; }
        if (this.sim.done) { this._finish(this.sim.result === 'won'); break; }                                  // a stage completed on the very step of the cap still wins
        if (this.timeCap > 0 && this.playSteps >= Math.ceil(this.timeCap / STEP - 1e-6)) { this._finish(false, 'time'); break; }
      }
    }
    if (this._endTimer >= 0) { this._endTimer -= dt; if (this._endTimer < 0) this._showEnd(); }
    if (draw) {
      const snap = (this.view || this.docUi) && this.sim.snapshot ? this.sim.snapshot() : null;
      if (this.view) this.view.update(dt, snap);
      this.gl.render(this.scene, this.camera);
      if (this.docUi) this.docUi.update(dt, this._uiScope(snap));
      this.stats.frames++;
    }
  }

  /** `kind` 'time' = the play-time cap ended the attempt (the stage is not complete: end(false) for the network, title `timeUp`); default 'win' | 'lose' */
  _finish(win, kind) {
    if (this.phase === 'won' || this.phase === 'lost') return;
    this.phase = win ? 'won' : 'lost';
    this.endKind = kind || (win ? 'win' : 'lose');
    if (win) this.wins = (this.wins || 0) + 1; else this.losses = (this.losses || 0) + 1;
    this._endTimer = this.settings.endCardDelay === undefined ? 0.4 : this.settings.endCardDelay;
    if (this.hooks.onEnd) this.hooks.onEnd(win, this.endKind);
  }
  _showEnd() {
    const win = this.phase === 'won', T = this.texts;
    const screen = win ? 'win' : 'lose';
    this._endShown = true;
    if (this.docUi && (this.docUi.doc.screens[screen] || []).length) {
      this.docUi.update(1, this._uiScope()); this.docUi.show(screen);
      if (this.hooks.onEndCard) this.hooks.onEndCard(win);
      return;
    }
    const end = this.ui.querySelector('.pl-end');
    end.querySelector('.pl-title').textContent = this.endKind === 'time' ? T.timeUp : win ? T.win : T.lose;
    const max = this.settings.maxRetries || 0;
    end.querySelector('.pl-retry').classList.toggle('pl-hide', !!max && (this.losses || 0) >= max);
    end.classList.remove('pl-hide');
    if (this.hooks.onEndCard) this.hooks.onEndCard(win);
  }

  /** the sim asked for the store (`sim.storeRequest` = the source, e.g. the gun gift of playable 1): hold the game, open the store; entry.js applyPause resumes it when the player is back
   *  (page visible / viewable again), and a tap on the game does too, for stores that leave the page showing */
  _storeBreak() {
    const source = this.sim.storeRequest; this.sim.storeRequest = null;
    this._hold = true; this._acc = 0; this.setPaused(true); this.cta(source);
  }
  cta(source = 'button') { if (this.hooks.onCTA) this.hooks.onCTA(source); }
  /** test / bot hook: finish the attempt now */
  forceEnd(win = false) { if (this.sim && this.sim.forceEnd) this.sim.forceEnd(win); this._finish(!!win); }
  setBot(params) { this.bot = params; if (this.sim && this.sim.setBot) this.sim.setBot(params); }
  setPaused(p) { this.paused = !!p; if (!p) { this._last = 0; this._hold = false; } }

  async restart() {
    this.attempt++; this._endShown = false;
    this.ui.querySelector('.pl-end').classList.add('pl-hide');
    if (this.docUi) { this.docUi.hide('win'); this.docUi.hide('lose'); }
    this._endTimer = -1;
    this.playSteps = 0; this.endKind = null;                          // a new attempt gets a fresh play-time cap
    this._newSim();
    if (this.view && this.view.setLevel) await this.view.setLevel(this.compiled);
    this.phase = 'running';
    if (this.hooks.onRestart) this.hooks.onRestart();
  }

  resize() {
    const c = this.container;   // layout size: a transformed ancestor (modal opening animation) must not shrink the drawing buffer or the HUD frame
    const w = Math.max(2, Math.floor(c.clientWidth || c.getBoundingClientRect().width)), h = Math.max(2, Math.floor(c.clientHeight || c.getBoundingClientRect().height));
    this.size = { w, h, aspect: w / h };
    // renderSize { w, h } (studio Recorder): the drawing buffer at the recording size, 1 px per pixel; the HUD and the camera keep the frame size
    if (this._pr === undefined) this._pr = this.gl.getPixelRatio();
    const rs = this.renderSize;
    this.gl.setPixelRatio(rs ? 1 : this._pr);
    if (rs) this.gl.setSize(rs.w, rs.h, false); else this.gl.setSize(w, h, false);
    this.ui.style.setProperty('--u', Math.max(4, Math.min(w, h) / 100) + 'px');
    if (this.view && this.view.resize) this.view.resize(w, h);
    if (this.docUi) this.docUi.layout();
    if (!this.view || !this.view.camera) this._fitCamera(w / h);
  }
  /** default framing: the compiled bounds fill the view (a game with its own camera exposes `renderer.camera`) */
  _fitCamera(aspect) {
    const b = this.compiled.bounds || { minX: -6, maxX: 6, minY: -12, maxY: 0 };
    const minX = b.minX !== undefined ? b.minX : b.minx, maxX = b.maxX !== undefined ? b.maxX : b.maxx, minY = b.minY !== undefined ? b.minY : b.miny, maxY = b.maxY !== undefined ? b.maxY : b.maxy;
    let hw = (maxX - minX) / 2 * 1.04, hh = (maxY - minY) / 2 * 1.04;
    if (hw / hh < aspect) hw = hh * aspect; else hh = hw / aspect;
    const c = this.camera, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    c.left = cx - hw; c.right = cx + hw; c.top = cy + hh; c.bottom = cy - hh; c.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this._raf); this.container.removeEventListener("click", this._onEndTap);
    if (this.view && this.view.dispose) this.view.dispose();
    if (this.gl) this.gl.dispose();
    if (this.docUi) this.docUi.destroy();
    for (const el of [this.canvas, this.ui, this.style]) if (el && el.parentNode) el.parentNode.removeChild(el);
  }
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
