// Drag and drop of panels: a tab or a floating window is dragged over the shell. Drop targets are read from the DOM with
// elementFromPoint(): [data-drop="tab"] (insert before / after a tab), [data-drop="zone"] (zone head / body: append),
// [data-drop="edge"] (the 36 px strips along the window edges, shown only while dragging). Anything else = float the panel.
// The pointer position is pushed to `dragBus` ('drag' topic) so only the drop overlay re-renders; floats move through the DOM directly.
import { Emitter } from '../../core/events.js';

export const dragBus = new Emitter();
let cur = null;
const EDGE = 36;

/** the strips a drop can land on, from the current grid geometry (app pixels, viewport coordinates) */
export function edgeRects() {
  const tool = document.querySelector('.area.tool'), centre = document.querySelector('.area.centre'), app = document.querySelector('.app');
  if (!tool || !centre || !app) return null;
  const T = tool.getBoundingClientRect(), C = centre.getBoundingClientRect(), A = app.getBoundingClientRect();
  return {
    left: { x: T.right, y: T.top, w: EDGE, h: T.height },
    right: { x: A.right - EDGE, y: T.top, w: EDGE, h: T.height },
    top: { x: C.left, y: C.top, w: C.width, h: EDGE },
    bottom: { x: C.left, y: C.bottom - EDGE, w: C.width, h: EDGE },
    app: { x: A.left, y: A.top, w: A.width, h: A.height },
  };
}

/** the drop target under the pointer: { zone, index } (index null = append) or null = float */
export function resolveDrop(x, y) {
  const el = document.elementFromPoint(x, y);
  const home = el?.closest('[data-dock-home]');
  if (cur?.home && home?.dataset.dockHome === cur.home) {
    return { home: cur.home, zone: home.closest('[data-zone-el]')?.dataset.zoneEl, index: null };
  }
  const hit = el && el.closest ? el.closest('[data-drop]') : null;
  if (!hit) return null;
  const zone = hit.getAttribute('data-zone');
  if (!zone) return null;
  if (hit.getAttribute('data-drop') === 'tab') {
    const r = hit.getBoundingClientRect();
    return { zone, index: +hit.getAttribute('data-index') + (x > r.left + r.width / 2 ? 1 : 0) };
  }
  return { zone, index: null };
}

/** info: { id, label, icon, from: zone | 'float', x, y, ox?, oy?, el? } (ox/oy = pointer offset inside the dragged window) */
export function beginDrag(info) {
  cur = { ox: 0, oy: 0, el: null, ...info, target: null, rects: edgeRects() };
  if (cur.el) cur.el.classList.add('dragging');          // a dragged window must not hide the drop target under the pointer
  cur.target = resolveDrop(info.x, info.y);
  dragBus.emit('drag', cur);
  return cur;
}
export function moveDrag(x, y) {
  if (!cur) return null;
  cur.x = x; cur.y = y;
  cur.target = resolveDrop(x, y);
  if (cur.el && cur.from === 'float' && !cur.target) {
    const a = cur.rects && cur.rects.app;
    cur.el.style.left = (x - cur.ox - (a ? a.x : 0)) + 'px';
    cur.el.style.top = (y - cur.oy - (a ? a.y : 0)) + 'px';
  }
  dragBus.emit('drag', { ...cur });
  return cur;
}
export function endDrag() {
  const c = cur;
  if (c && c.el) c.el.classList.remove('dragging');
  cur = null;
  dragBus.emit('drag', null);
  return c;
}
export const isDragging = () => !!cur;
