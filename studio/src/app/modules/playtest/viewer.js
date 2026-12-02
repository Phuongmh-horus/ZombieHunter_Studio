// A PlayTest copy (`playtest@2` ...): NO game of its own. It draws the one game of the first PlayTest tab (ROOT) with its own camera
// (game.view.addView(settings of its video-editor camera)) into its own canvas, so one run is seen (and recorded) from several angles.
// HUD: when the copy's HUD switch is on, the first tab's HUD DOM is mirrored every frame (scaled to fit); the video editor's Hide UI
// hides it like any HUD (videoeditor.css), so the copy shows a HUD only when its switch is on AND Hide UI is off.
// A game without view.addView: the copy says so (no second run is started behind the user's back).
import * as THREE from 'three';
import { editor } from '../../core/editor.js';
import { hosts, playtestSettings } from './host.js';
import { ROOT, hudOf } from './insts.js';

/** the copies by instance id (the Recorder draws them in step with the game: renderNow) */
export const viewers = new Map();

export class ViewerHost {
  constructor({ inst, camId = 'c1', onChange }) {
    this.kind = 'tab'; this.inst = inst; this.camId = camId; this.onChange = onChange || (() => {});
    this.state = { loading: true, info: null, error: '', log: [] };
    this.box = null; this.gl = null; this.v = null; this.g = null; this.raf = 0; this.hudBox = null; this.size = '';
    this.hud = hudOf(inst); this.offs = [];
    this.forceSize = null; this.hold = false;   // Recorder: drawing buffer at the recording size; hold = only renderNow() draws
  }
  patch(p) {
    const n = { ...this.state, ...p };
    if (n.loading === this.state.loading && n.info === this.state.info && n.error === this.state.error) return;
    this.state = n; this.onChange(n);
  }
  mount(box) {
    this.box = box; viewers.set(this.inst, this);
    const again = () => this.build();   // a VE camera / settings edit
    this.offs = [editor.on('playtest.refresh', again), editor.on('settings', again), editor.on('ve', again)];
    const loop = () => { this.raf = requestAnimationFrame(loop); try { this.frame(); } catch (e) { console.error('playtest copy', e); } };
    loop();
  }
  watch() { return null; }
  /** the view takes its camera again in place (a new view drew one frame before the game placed it: the flash on a camera edit); a new game is picked up by frame() */
  build() {
    if (this.v && this.v.set) { try { this.v.set(playtestSettings('tab', this.camId)); return; } catch (e) { console.warn('playtest copy camera', e); } }
    this.detach();
  }
  setMuted() {} setBot() {} setSpeed() {}
  setHud(on) { this.hud = on; if (!on && this.hudBox) this.hudBox.replaceChildren(); }
  resize() {}   // the frame loop reads the box size
  stats() { const r = hosts.get(ROOT); return r ? r.stats() : null; }
  restart() { const r = hosts.get(ROOT); if (r) r.build(); }

  detach() { if (this.v) { try { this.v.dispose(); } catch (e) { /* the game is gone */ } } this.v = null; this.g = null; }
  frame() {
    const box = this.box, root = hosts.get(ROOT), g = root && root.game;
    if (!box) return;
    if (!g || !g.scene || !g.view) {
      if (this.g) this.detach();
      this.patch({ loading: !!root, info: root ? null : { key: 'pt.viewer.wait' } });
      return;
    }
    if (typeof g.view.addView !== 'function') { this.patch({ loading: false, info: { key: 'pt.viewer.unsupported' } }); return; }
    if (g !== this.g) { this.detach(); this.g = g; this.v = g.view.addView(playtestSettings('tab', this.camId)); this.size = ''; this.patch({ loading: false, info: null }); }
    if (!this.v) return;
    if (!this.gl) {
      const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
      this.gl = new THREE.WebGLRenderer({ canvas: c, antialias: true });
      box.prepend(c);
    }
    const gl = this.gl, src = g.gl;
    if (src) {   // the look of the first tab's renderer
      gl.outputColorSpace = src.outputColorSpace; gl.toneMapping = src.toneMapping; gl.toneMappingExposure = src.toneMappingExposure;
      gl.shadowMap.enabled = src.shadowMap.enabled; gl.shadowMap.type = src.shadowMap.type;
      const pr = this.forceSize ? 1 : (g._pr ?? src.getPixelRatio());
      if (gl.getPixelRatio() !== pr) { gl.setPixelRatio(pr); this.size = ''; }
    }
    const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
    if (this.hold) return;
    this.draw(root, w, h);
  }
  /** render now (Recorder, right after a game step) -> the canvas; null while there is no view */
  renderNow() {
    const root = hosts.get(ROOT);
    if (!this.box || !this.gl || !this.v || !root || root.game !== this.g) return null;
    this.draw(root, Math.max(1, this.box.clientWidth), Math.max(1, this.box.clientHeight));
    return this.gl.domElement;
  }
  draw(root, w, h) {
    const gl = this.gl, g = this.g, fs = this.forceSize, key = w + 'x' + h + (fs ? `@${fs.w}x${fs.h}` : '');
    if (key !== this.size) {
      this.size = key;
      if (fs) { gl.setPixelRatio(1); gl.setSize(fs.w, fs.h, false); } else gl.setSize(w, h, false);
      this.v.resize(w, h);
    }
    gl.render(g.scene, this.v.camera);
    this.mirrorHud(root.box, g.gl && g.gl.domElement, w, h, g.docUi && typeof g.docUi.mirror === 'function' ? g.docUi : null);
  }

  /** copy the first tab's HUD (every element of its frame but the game canvas) into this frame; canvases (minimap) by pixels.
   *  The document UI (`game.docUi`, the HUD / menus) is laid out again for THIS frame's size and aspect (docUi.mirror), so a copy of another aspect gets
   *  the HUD the game really builds for it; whatever else the frame holds is the first tab's picture scaled to fit (letterbox). */
  mirrorHud(from, gameCanvas, w, h, ui) {
    if (!this.hud || !from || document.body.classList.contains('ve-hideui')) { if (this.hudBox && this.hudBox.firstChild) this.hudBox.replaceChildren(); return; }
    if (!this.hudBox) { this.hudBox = document.createElement('div'); this.hudBox.className = 'pt-hud-mirror'; this.hudBox.dataset.pt = 'hud-mirror'; this.box.appendChild(this.hudBox); }
    const W = Math.max(1, from.clientWidth), H = Math.max(1, from.clientHeight), s = Math.min(w / W, h / H), hb = this.hudBox;
    hb.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden;';
    for (let i = 0; i < from.style.length; i++) { const p = from.style[i]; if (p.startsWith('--')) hb.style.setProperty(p, from.style.getPropertyValue(p)); }
    const own = [], rest = document.createElement('div'), pairs = [];
    rest.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;pointer-events:none;overflow:hidden;transform:translate(${(w - W * s) / 2}px,${(h - H * s) / 2}px) scale(${s})`;
    for (const c of from.children) {
      if (c === gameCanvas) continue;
      const k = c.cloneNode(true), mine = !!(ui && ui.root === c);
      if (mine) own.push(k); else rest.appendChild(k);
      const a = [...c.querySelectorAll('canvas')], b = [...k.querySelectorAll('canvas')];
      if (c.tagName === 'CANVAS') { a.unshift(c); b.unshift(k); }
      a.forEach((cv, i) => pairs.push([cv, b[i]]));
    }
    for (const [cv, d] of pairs) if (d && cv.width && cv.height) { try { d.getContext('2d').drawImage(cv, 0, 0); } catch (e) { /* a WebGL canvas without its buffer */ } }
    for (const k of own) ui.mirror(k, w, h);
    hb.replaceChildren(...own, ...(rest.firstChild ? [rest] : []));
  }

  destroy() {
    cancelAnimationFrame(this.raf); if (viewers.get(this.inst) === this) viewers.delete(this.inst); this.offs.forEach((f) => { if (typeof f === 'function') f(); });
    this.detach();
    if (this.gl) { this.gl.dispose(); this.gl.domElement.remove(); this.gl = null; }
    if (this.hudBox) { this.hudBox.remove(); this.hudBox = null; }
  }
}
