// Profiler add-on: the button and the overlay inside the ad (docs/PROFILER.md, step 3). They exist only in a profiling build (the add-on itself is a
// build option), and the button is always on screen there: it is the visible mark that this file carries the profiler.
//   button   tap = open / close the overlay;  hold 0.5 s = a user marker (H3);  drag = move it off a HUD element it covers. A hold is decided by the
//            events' own time stamps when the press ends (a busy main thread runs the feedback timer late, never turns a hold into a tap)
//   overlay  4 updates a second while open, read straight from the frame ring and the last memory sample: never report(), nothing allocated per
//            frame. "Copy JSON" builds one report on demand. Its own cost is measured (report self.overlay) and its opening / closing is a marker.
// A press on the button or the panel is not part of the ad: a capture listener on window (it runs before the runtime's listeners on document and
// on the canvas) handles it and stops it there, so it is never a first interaction, a game tap, a CTA or an audio unlock.
import { r1, bootTimeline } from './stats.mjs';

const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'touchcancel'];
const HOLD_MS = 500, DRAG_PX = 8, GRAPH_N = 120, STAT_N = 60, UPDATE_MS = 250, SCALE_MS = 50;
const SLOTS = ['sim', 'view', 'render', 'hud', 'other'];
const COLORS = { sim: '#4fc3f7', view: '#81c784', render: '#ffb74d', hud: '#ce93d8', other: '#78909c' };
const CSS = '#pl-prof-ui,#pl-prof-ui *{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none}'
  + '#pl-prof-ui{font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#e8eef5}'
  + '#pl-prof-btn{position:fixed;z-index:2147483001;width:48px;height:32px;border-radius:16px;border:1.5px solid #ffcc33;background:rgba(14,18,26,.78);'
  + 'color:#ffcc33;font:800 11px/29px ui-monospace,Menlo,Consolas,monospace;text-align:center;letter-spacing:.04em;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.45)}'
  + '#pl-prof-btn.on{background:#ffcc33;color:#111}#pl-prof-btn.hold{background:#ff7043;border-color:#ff7043;color:#111}'
  + '#pl-prof-panel{position:fixed;z-index:2147483000;width:256px;max-width:calc(100vw - 12px);padding:7px 8px 8px;border-radius:8px;border:1px solid rgba(255,204,51,.55);'
  + 'background:rgba(8,12,18,.88);box-shadow:0 4px 18px rgba(0,0,0,.5);display:none}'
  + '#pl-prof-panel.on{display:block}#pl-prof-panel b{color:#ffcc33;font-weight:700}#pl-prof-panel .r{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#pl-prof-panel .r.wr{white-space:normal}'
  + '#pl-prof-panel canvas{display:block;width:100%;height:64px;margin:4px 0 2px;background:rgba(255,255,255,.04);border-radius:3px}'
  + '#pl-prof-panel .lg{display:flex;gap:7px;font-size:10px;opacity:.85;margin-bottom:3px}#pl-prof-panel .lg i{display:inline-block;width:7px;height:7px;margin-right:2px;border-radius:2px}'
  + '#pl-prof-panel .bt{display:flex;gap:6px;margin-top:6px}#pl-prof-panel .bt span{flex:1;text-align:center;padding:6px 0;border-radius:5px;background:rgba(255,255,255,.1);cursor:pointer}'
  + '#pl-prof-panel textarea{display:none;width:100%;height:70px;margin-top:6px;font:10px ui-monospace,monospace;color:#cfd8dc;background:#000;border:1px solid #455a64;-webkit-user-select:text;user-select:text}'
  + '#pl-prof-toast{position:fixed;z-index:2147483002;padding:4px 8px;border-radius:5px;background:rgba(255,204,51,.95);color:#111;font:700 11px ui-monospace,monospace;display:none}';

const mb = (b) => (b > 0 ? (b / 1048576).toFixed(1) : '-');
const ms = (v) => (Number.isFinite(v) ? (v < 10 ? v.toFixed(2) : v.toFixed(1)) : '-');
const kilo = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(Math.round(v || 0)));
const f1 = (v) => (Number.isFinite(v) ? (v < 100 ? v.toFixed(1) : String(Math.round(v))) : '-');

/**
 * @param R   the recorder of entry.js (frames ring, memory samples, marks, markers, game, overlay cost)
 * @param w   window
 * @param api { report, mark } of window.__plProf
 * @returns { attach(), toggle(), live() }  attach() once the runtime runs (after the network's DOM gate)
 */
export function installOverlay(R, w, api) {
  const d = w.document;
  const cost = (R.overlayCost = { updates: 0, ms: 0 });
  const tmp = new Float64Array(STAT_N);
  const L = { fps: null, p95: null, work: null, split: { sim: 0, view: 0, render: 0, hud: 0, other: 0 }, calls: null, tris: null, phase: '', mem: null, frames: 0 };
  let root = null, btn = null, panel = null, toastEl = null, cv = null, ta = null, T = {}, open = false, timer = 0, bootLine = '', press = null, toastT = 0;

  /** the newest valid (not paused) frames: fps, interval p95, average work per slot, the last draw counts (C1 C3 D1 for the overlay and live()) */
  function live() {
    const F = R.frames, C = F.cols;
    let k = 0, sumDt = 0, nw = 0;
    const sp = L.split;
    for (const s of SLOTS) sp[s] = 0;
    let work = 0;
    for (let j = 0; j < F.n && k < STAT_N; j++) {
      const i = (F.total - 1 - j) % F.cap;
      if (C.paused[i] === 1) continue;
      const dt = C.dt[i];
      if (Number.isFinite(dt)) { tmp[k++] = dt; sumDt += dt; }
      const wk = C.work[i];
      if (Number.isFinite(wk) && nw < STAT_N) {
        nw++; work += wk;
        let inner = 0;
        for (const s of SLOTS) if (s !== 'other') { const v = C[s][i] || 0; sp[s] += v; inner += v; }
        sp.other += Math.max(0, wk - inner);
      }
    }
    const a = tmp.subarray(0, k).sort();
    L.fps = sumDt > 0 ? r1((k * 1000) / sumDt) : null;
    L.p95 = k ? a[Math.min(k - 1, Math.ceil(0.95 * k) - 1)] : null;
    L.work = nw ? work / nw : null;
    for (const s of SLOTS) sp[s] = nw ? sp[s] / nw : 0;
    const li = F.last();
    L.calls = li >= 0 ? C.calls[li] : null; L.tris = li >= 0 ? C.tris[li] : null;
    L.phase = (R.game && R.game.phase) || '';
    L.mem = R.mem.length ? R.mem[R.mem.length - 1] : R.bootMem.length ? R.bootMem[R.bootMem.length - 1] : null;
    L.frames = F.total;
    return L;
  }

  /* -------------------------------------------------------------------------------------------------------- DOM */

  function el(tag, attrs, parent) {
    const e = d.createElement(tag);
    for (const k of Object.keys(attrs || {})) { if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (parent) parent.appendChild(e);
    return e;
  }
  function attach() {
    if (root || !d || !d.body) return;
    const st = el('style', { id: 'pl-prof-style', text: CSS });
    (d.head || d.body).appendChild(st);
    root = el('div', { id: 'pl-prof-ui', 'data-pl-prof': '' }, d.body);
    btn = el('div', { id: 'pl-prof-btn', role: 'button', 'aria-label': 'profiler', text: 'PROF' }, root);
    panel = el('div', { id: 'pl-prof-panel' }, root);
    T.head = el('div', { class: 'r' }, panel);
    T.fps = el('b', {}, T.head);
    T.rest = d.createTextNode('');
    T.head.appendChild(T.rest);
    cv = el('canvas', { width: 512, height: 128 }, panel);
    const lg = el('div', { class: 'lg' }, panel);
    for (const s of SLOTS) { const sp = el('span', {}, lg); el('i', { style: 'background:' + COLORS[s] }, sp); sp.appendChild(d.createTextNode(s)); }
    for (const id of ['work', 'draw', 'mem', 'boot', 'self']) T[id] = el('div', { class: id === 'boot' ? 'r wr' : 'r' }, panel);
    const bt = el('div', { class: 'bt' }, panel);
    el('span', { 'data-act': 'mark', text: 'Đánh dấu' }, bt);
    el('span', { 'data-act': 'copy', text: 'Chép JSON' }, bt);
    el('span', { 'data-act': 'close', text: 'Đóng' }, bt);
    ta = el('textarea', { readonly: '' }, panel);
    toastEl = el('div', { id: 'pl-prof-toast' }, root);
    place(8, 64);                                       // top left
    w.addEventListener('resize', () => place(bx, by));
    R.marker('ui', 'button');
  }

  let bx = 0, by = 0;
  /** the button at (x, y) inside the viewport; the panel beside it, on the side with room */
  function place(x, y) {
    const vw = w.innerWidth || 360, vh = w.innerHeight || 640;
    bx = Math.max(2, Math.min(vw - 50, x)); by = Math.max(2, Math.min(vh - 34, y));
    btn.style.left = bx + 'px'; btn.style.top = by + 'px';
    const pw = Math.min(256, vw - 12), left = bx + 24 < vw / 2 ? Math.max(6, Math.min(bx, vw - pw - 6)) : Math.max(6, Math.min(bx + 48 - pw, vw - pw - 6));
    panel.style.left = left + 'px';
    if (by < vh / 2) { panel.style.top = by + 38 + 'px'; panel.style.bottom = ''; } else { panel.style.top = ''; panel.style.bottom = vh - by + 6 + 'px'; }
  }

  /* -------------------------------------------------------------------------------------------------------- presses (never reach the ad) */

  function onEvent(e) {
    const t = e.target;
    const ours = root && t && t.nodeType === 1 && root.contains(t);
    if (!ours && !(press && e.pointerId === press.id)) return;
    e.stopPropagation();
    // no menu, double-click zoom or synthetic click; touches are passive listeners (no scroll / zoom on the button: CSS touch-action none)
    if (e.cancelable && !/^touch|^pointer(down|up)$/.test(e.type) && t !== ta) e.preventDefault();
    const act = ours && t.closest ? t.closest('[data-act]') : null;
    if (e.type === 'pointerdown') {
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, ts: e.timeStamp, bx, by, onBtn: t === btn, act: act && act.getAttribute('data-act'), moved: false, held: false, hold: 0 };
      if (press.onBtn) {
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* old webview */ }
        press.hold = setTimeout(() => { if (press && !press.moved) { press.held = true; btn.classList.add('hold'); userMark('hold'); } }, HOLD_MS);
      }
    } else if (e.type === 'pointermove' && press && e.pointerId === press.id && press.onBtn) {
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (!press.moved && Math.abs(dx) + Math.abs(dy) > DRAG_PX && !press.held) { press.moved = true; clearTimeout(press.hold); }
      if (press.moved) place(press.bx + dx, press.by + dy);
    } else if ((e.type === 'pointerup' || e.type === 'pointercancel') && press && e.pointerId === press.id) {
      const p = press;
      press = null;
      clearTimeout(p.hold);
      btn.classList.remove('hold');
      if (e.type === 'pointercancel') return;
      if (p.onBtn && !p.moved && !p.held) { if (e.timeStamp - p.ts >= HOLD_MS) userMark('hold'); else toggle(); }
      else if (p.act && act && act.getAttribute('data-act') === p.act) run(p.act);
    }
  }
  function userMark(how) {
    const m = api.mark('mark ' + (R.markers.filter((x) => x.kind === 'user').length + 1));
    if (m && how) m.data = { via: how };
    toast(m ? m.name + ' @ ' + Math.round(m.t) + ' ms' : 'mark');
  }
  function run(act) {
    if (act === 'mark') userMark('panel');
    else if (act === 'close') toggle(false);
    else if (act === 'copy') copyJson();
  }
  function copyJson() {
    let txt = '';
    try { txt = JSON.stringify(api.report()); } catch (e) { toast('report failed: ' + (e && e.message)); return; }
    const size = Math.round(txt.length / 1024) + ' KB';
    const shown = () => { ta.style.display = 'block'; ta.value = txt; try { ta.focus(); ta.select(); } catch (e) { /* no selection */ } };
    const fallback = () => {
      shown();
      let ok = false;
      try { ok = d.execCommand('copy'); } catch (e) { ok = false; }
      toast(ok ? 'JSON copied (' + size + ')' : 'select the text below (' + size + ')');
    };
    const cb = w.navigator && w.navigator.clipboard;
    if (cb && typeof cb.writeText === 'function') cb.writeText(txt).then(() => { ta.style.display = 'none'; toast('JSON copied (' + size + ')'); }, fallback);
    else fallback();
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.left = Math.max(4, bx) + 'px';
    toastEl.style.top = (by > 40 ? by - 26 : by + 36) + 'px';
    toastEl.style.display = 'block';
    clearTimeout(toastT);
    toastT = setTimeout(() => { toastEl.style.display = 'none'; }, 1400);
  }

  /* -------------------------------------------------------------------------------------------------------- open / close / draw */

  function toggle(on) {
    if (!root) return false;
    open = on === undefined ? !open : !!on;
    btn.classList.toggle('on', open);
    panel.classList.toggle('on', open);
    R.marker('ui', open ? 'overlay open' : 'overlay close');
    clearInterval(timer);
    if (open) { update(); timer = setInterval(update, UPDATE_MS); } else ta.style.display = 'none';
    return open;
  }
  function update() {
    const t0 = R.now();
    const l = live(), m = l.mem;
    T.fps.textContent = (l.fps == null ? '-' : l.fps) + ' fps';
    T.rest.nodeValue = ' p95 ' + ms(l.p95) + ' ms  ' + (l.phase || '');
    T.work.textContent = 'cpu ' + f1(l.work) + ' ms = ' + SLOTS.map((s) => f1(l.split[s])).join('+');      // the legend's order
    T.draw.textContent = 'draw ' + (Number.isFinite(l.calls) ? Math.round(l.calls) : '-') + ' calls  ' + kilo(l.tris) + ' tris';
    T.mem.textContent = m ? 'RAM~ ' + mb(m.total) + ' MB = ' + (m.heap ? 'heap ' + mb(m.heap.used) : 'ad ' + mb(m.cpu)) + ' + gpu ' + mb(m.gpu.total) : 'RAM~ -';
    if (!bootLine && R.marks.frame) bootLine = 'boot ' + Math.round(R.marks.frame) + ' ms: ' + bootTimeline(R.marks).map((s) => s.id + ' ' + Math.round(s.ms)).join(' ');
    T.boot.textContent = bootLine || 'boot ...';
    T.self.textContent = 'marks ' + R.markers.filter((x) => x.kind === 'user').length + '  frames ' + l.frames + '  ui ' + ms(cost.updates ? cost.ms / cost.updates : 0) + ' ms';
    draw();
    cost.updates++; cost.ms += R.now() - t0;
  }
  /** the newest GRAPH_N frames: the frame interval (grey) behind the stacked work of each slot; lines at 16.7 and 33.3 ms */
  function draw() {
    const g = cv.getContext && cv.getContext('2d');
    if (!g) return;
    const W = cv.width, H = cv.height, F = R.frames, C = F.cols, n = Math.min(GRAPH_N, F.n), bw = W / GRAPH_N, y = (v) => Math.min(H, (v / SCALE_MS) * H);
    g.clearRect(0, 0, W, H);
    for (let j = 0; j < n; j++) {
      const i = (F.total - n + j) % F.cap, x = Math.floor(j * bw), wdt = Math.max(1, Math.floor(bw) - 1);
      if (C.paused[i] === 1) continue;
      const dt = C.dt[i];
      if (Number.isFinite(dt)) { g.fillStyle = dt > 33.4 ? 'rgba(239,83,80,.55)' : 'rgba(255,255,255,.18)'; g.fillRect(x, H - y(dt), wdt, y(dt)); }
      let acc = 0, inner = 0;
      for (const s of SLOTS) {
        const v = s === 'other' ? Math.max(0, (C.work[i] || 0) - inner) : C[s][i] || 0;
        if (s !== 'other') inner += v;
        if (!(v > 0)) continue;
        g.fillStyle = COLORS[s];
        g.fillRect(x, H - y(acc + v), wdt, y(acc + v) - y(acc));
        acc += v;
      }
    }
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(0, H - y(1000 / 60), W, 1);
    g.fillStyle = 'rgba(239,83,80,.5)';
    g.fillRect(0, H - y(1000 / 30), W, 1);
  }

  // registered now, before any script of the page: the first capture listeners on window run before every other listener of a press
  // (touchstart / touchmove stay passive: a blocking listener on window would make every touch of the ad wait for the main thread, the input
  // latency the profiler measures)
  for (const t of EVENTS) w.addEventListener(t, onEvent, { capture: true, passive: /^touch/.test(t) });
  return { attach, toggle, live: () => JSON.parse(JSON.stringify(live())), isOpen: () => open, attached: () => !!root };
}
