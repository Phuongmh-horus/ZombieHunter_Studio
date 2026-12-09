// The live VE state (ve.mjs rules), its persistence, and the two things it does to the page: the `ve-hideui` / `ve-handon` body classes and the hand cursor image.
// Both act in the recording workspaces. A camera change tells the PlayTest tab through the topic 'playtest.refresh' (playtest/host.js).
import { editor } from '../../core/editor.js';
import { useEffect } from 'preact/hooks';
import { getRole } from '../../core/role.js';
import { canRecord } from '../../core/roles.mjs';
import { t } from '../../core/i18n.js';
import { loadVe, saveVe, normalizeVe, withVeCamera, veCameraPaths, hasCamOverride, camById, CAM1, HAND_SVG } from './ve.mjs';

export { HAND_SVG };
export const FRAME = '[data-fs="playtest-screen"]';   // the PlayTest tab's frame (playtest/Stage.jsx)
export const ve = loadVe(globalThis.localStorage);
export const veOn = () => canRecord(getRole());

/** change the VE state: fn(ve), then clamp, save, re-apply, notify ('ve'); a camera change also refreshes the PlayTest tab */
export function patchVe(fn) {
  const hook = editor.adapter && editor.adapter.camera, prev = JSON.parse(JSON.stringify(ve.cams));
  fn(ve);
  Object.assign(ve, normalizeVe(ve));
  if (!saveVe(globalThis.localStorage, ve)) editor.toast(t('ve.save.fail'), { kind: 'warning' });
  applyVe();
  editor.emit('ve');
  if (JSON.stringify(prev) !== JSON.stringify(ve.cams) && veOn()) {
    const all = (cams) => cams.flatMap((c) => veCameraPaths({ cams }, hook, editor.settings, c.id));
    const paths = [...new Set([...all(prev), ...all(ve.cams)])];
    editor.emit('playtest.refresh', { paths });
  }
}

/** slot item `playtest.settings` (ctx { kind, camId }): the project camera is replaced by the VE override of the tab's camera (default Camera 1) while recording as VE */
export const veSettings = (settings, ctx) => (veOn() ? withVeCamera(settings, ve, editor.adapter && editor.adapter.camera, (ctx && ctx.camId) || CAM1) : settings);
export const camActive = (id = CAM1) => hasCamOverride(camById(ve, id).cam);

// ------------------------------------------------------------------------------------------------------------------------ hand cursor
const hands = new Map(); // one DOM cursor per document, with a lease for each mounted PlayTest frame
let started = false;

export function attachVeWindow(win) {
  if (!win) return () => {};
  let state = hands.get(win);
  if (!state) {
    const doc = win.document, hand = doc.createElement('img');
    hand.className = 've-hand'; hand.alt = ''; hand.draggable = false;
    doc.body.appendChild(hand);
    let pressed = false, last = null;
    const paint = () => {
      const h = ve.hand, active = veOn() && h.on;
      if (!active) pressed = false;
      const src = (pressed ? h.clicked : h.normal) || h.normal || HAND_SVG, p = pressed && h.clicked ? h.pc : h.pn;
      if (hand.getAttribute('src') !== src) hand.setAttribute('src', src);
      hand.style.width = h.size + 'px';
      hand.style.transform = `translate(${-p[0] * 100}%, ${-p[1] * 100}%)${pressed && !h.clicked ? ' scale(.84)' : ''}`;
      hand.style.transformOrigin = `${p[0] * 100}% ${p[1] * 100}%`;
      hand.style.display = active && last?.target?.isConnected && last.target.closest?.(FRAME) ? 'block' : 'none';
      if (last) { hand.style.left = last.clientX + 'px'; hand.style.top = last.clientY + 'px'; }
      doc.body.classList.toggle('ve-handon', active);
      doc.body.classList.toggle('ve-hideui', veOn() && ve.hideUi);
    };
    const move = e => { last = e; paint(); };
    const down = e => { pressed = true; move(e); };
    const up = e => { pressed = false; move(e); };
    const leave = () => { pressed = false; last = null; paint(); };
    // Capturing listeners also see descendants: losing focus from a toolbar button is not leaving the window.
    const blur = e => { if (e.target === win) leave(); };
    const exit = e => { if (e.target === doc || e.target === doc.documentElement) leave(); };
    const listeners = [[win, 'pointermove', move], [win, 'pointerdown', down], [win, 'pointerup', up],
      [win, 'pointercancel', leave], [win, 'blur', blur], [doc, 'pointerleave', exit]];
    listeners.forEach(([target, event, fn]) => target.addEventListener(event, fn, true));
    const off = [editor.on('ve', paint), editor.on('role', paint)];
    state = { refs: 0, paint, dispose: () => {
      listeners.forEach(([target, event, fn]) => target.removeEventListener(event, fn, true));
      off.forEach(fn => fn()); hand.remove();
      doc.body.classList.remove('ve-handon', 've-hideui');
    } };
    hands.set(win, state);
    paint();
  }
  state.refs++;
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (--state.refs === 0) { state.dispose(); hands.delete(win); }
  };
}

/** Optional PlayTest frame slot: no VideoEditor import is needed by the PlayTest module or the window shell. */
export function HandCursor({ box }) {
  useEffect(() => attachVeWindow(box.current?.ownerDocument.defaultView), [box]);
  return null;
}

export function applyVe() {
  if (typeof document === 'undefined') return;
  if (!started) {
    started = true;
    attachVeWindow(window);
    editor.on('role', () => { applyVe(); editor.emit('playtest.refresh', {}); });
  }
  for (const state of hands.values()) state.paint();
}
