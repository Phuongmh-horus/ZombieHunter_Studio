// UI editor U2 (docs/UI_EDITOR_PLAN.md): pure maths in STAGE PIXELS (boxes = { x, y, w, h } axis-aligned, relative to the stage) and the paste operation.
// The editor turns a pixel delta into design units with stage.mjs moveDrag, so anchors / pivots / responsive overrides stay the runtime's business.
import { findElement, walkElements } from '../../../shared/ui/doc.mjs';

const xs = (b) => [b.x, b.x + b.w / 2, b.x + b.w];
const ys = (b) => [b.y, b.y + b.h / 2, b.y + b.h];

/** snap lines of the other boxes and of the stage itself: { x: [..], y: [..] } */
export function snapLines(stage, others) {
  const out = { x: xs(stage), y: ys(stage) };
  for (const b of others) { out.x.push(...xs(b)); out.y.push(...ys(b)); }
  return out;
}

/** a move of `box` by (dx, dy): the nearest edge / centre within `th` px of a line snaps to it, per axis.
 *  -> { dx, dy, guides: [{ axis: 'x' | 'y', at }] } (the lines that matched, for drawing) */
export function snapMove(box, dx, dy, lines, th = 6) {
  const pick = (vals, cands) => {
    let best = null;
    for (const v of vals) for (const c of cands) { const d = c - v; if (Math.abs(d) <= th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c }; }
    return best;
  };
  const moved = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
  const bx = pick(xs(moved), lines.x), by = pick(ys(moved), lines.y);
  return { dx: dx + (bx ? bx.d : 0), dy: dy + (by ? by.d : 0), guides: [...(bx ? [{ axis: 'x', at: bx.at }] : []), ...(by ? [{ axis: 'y', at: by.at }] : [])] };
}

/** align boxes: mode left | hcenter | right | top | vcenter | bottom; one box aligns to `stage`, several to their common bounds. -> [{ dx, dy }] */
export function alignDeltas(boxes, mode, stage) {
  const ref = boxes.length > 1 ? bounds(boxes) : stage;
  return boxes.map((b) => {
    switch (mode) {
      case 'left': return { dx: ref.x - b.x, dy: 0 };
      case 'hcenter': return { dx: ref.x + ref.w / 2 - (b.x + b.w / 2), dy: 0 };
      case 'right': return { dx: ref.x + ref.w - (b.x + b.w), dy: 0 };
      case 'top': return { dx: 0, dy: ref.y - b.y };
      case 'vcenter': return { dx: 0, dy: ref.y + ref.h / 2 - (b.y + b.h / 2) };
      case 'bottom': return { dx: 0, dy: ref.y + ref.h - (b.y + b.h) };
      default: return { dx: 0, dy: 0 };
    }
  });
}

/** equal gaps between 3+ boxes along 'h' or 'v' (the outer two stay); fewer boxes: no move. Deltas in the input order. */
export function distributeDeltas(boxes, axis) {
  const out = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (boxes.length < 3) return out;
  const p = axis === 'h' ? 'x' : 'y', s = axis === 'h' ? 'w' : 'h';
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[a][p] - boxes[b][p]);
  const first = boxes[order[0]], last = boxes[order[order.length - 1]];
  const total = order.reduce((n, i) => n + boxes[i][s], 0), gap = (last[p] + last[s] - first[p] - total) / (order.length - 1);
  let at = first[p];
  for (const i of order) { const d = at - boxes[i][p]; out[i] = axis === 'h' ? { dx: d, dy: 0 } : { dx: 0, dy: d }; at += boxes[i][s] + gap; }
  return out;
}

export function bounds(boxes) {
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  return { x: x0, y: y0, w: Math.max(...boxes.map((b) => b.x + b.w)) - x0, h: Math.max(...boxes.map((b) => b.y + b.h)) - y0 };
}

/** boxes that intersect the marquee rectangle */
export const inRect = (r, boxes) => boxes.filter(({ box: b }) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y);

/** copies of the elements `ids` (a snapshot taken with copyElements) appended on top of `screen`, every id (children too) made unique; -> { doc, ids } */
export function copyElements(doc, ids) { return ids.map((id) => findElement(doc, id)).filter(Boolean).map((h) => JSON.parse(JSON.stringify(h.el))); }
export function pasteElements(doc, screen, els, offset = 30) {
  const d = JSON.parse(JSON.stringify(doc)), taken = new Set();
  for (const s of Object.keys(d.screens)) walkElements(d.screens[s], (e) => taken.add(e.id));
  const fresh = (id) => { let n = id, i = 1; while (taken.has(n)) n = `${id}_${i++}`; taken.add(n); return n; };
  const list = d.screens[screen] || (d.screens[screen] = []), ids = [], onScreen = new Set();
  walkElements(list, (e) => onScreen.add(e.id));
  for (const src of els) {
    const e = JSON.parse(JSON.stringify(src));
    walkElements([e], (x) => { x.id = fresh(x.id); });
    if (onScreen.has(src.id)) { e.x = (e.x || 0) + offset; e.y = (e.y || 0) + offset; }   // pasted beside its original: offset so the copy shows
    list.push(e); ids.push(e.id);
  }
  return { doc: d, ids };
}
