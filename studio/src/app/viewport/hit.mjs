// Grid geometry for the viewport (no DOM, no THREE, no editor import) + picking that is delegated to the game. The Core assumes stages sit on a grid:
// level.Grid = { Columns, Rows, CellSize }. Frame = grid-local metres (x right, y up, row r covers y in [-(r+1)cs, -r*cs], column 0 left-most).
// Picking is optional GameAdapter API: pick(level, compiled, x, y, opts) -> {kind, id?}|null, pickStack(...) -> [...], pickRect(level, compiled, rect, opts) -> [{kind, id?}],
// itemsRect(level, items) -> {minX,maxX,minY,maxY}|null (what "focus selection" frames). Without them nothing is pickable and the viewport still pans, zooms and plays.
import { getGameAdapter } from '../../shared/game-adapter.mjs';
export const CELL = 1;

export function gridOf(level) {
  const g = (level && level.Grid) || {};
  const cols = g.Columns || 11, rows = g.Rows || 23, cell = g.CellSize || CELL;
  return { cols, rows, cell, left: -cols * cell / 2 };
}
export const cellCenter = (c, r, g) => ({ x: g.left + (c + 0.5) * g.cell, y: -(r + 0.5) * g.cell });
export const cellOfPoint = (x, y, g) => ({ cx: Math.floor((x - g.left) / g.cell + 1e-9), cy: Math.floor(-y / g.cell + 1e-9) });
/** continuous cell coordinates (cell centres at integers) of a world point */
export const toCellSpace = (x, y, g) => ({ u: (x - g.left) / g.cell - 0.5, v: -y / g.cell - 0.5 });
export const cellRectOf = (c, r, g, w = 1, h = 1) => ({ minX: g.left + c * g.cell, maxX: g.left + (c + w) * g.cell, minY: -(r + h) * g.cell, maxY: -r * g.cell });
export const inGrid = (c, r, g) => c >= 0 && c < g.cols && r >= 0 && r < g.rows;
export const rectsOverlap = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
export const rectContains = (a, x, y) => x >= a.minX && x <= a.maxX && y >= a.minY && y <= a.maxY;
export const unionRect = (a, b) => (!a ? { ...b } : { minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) });
export const normRect = (x0, y0, x1, y1) => ({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minY: Math.min(y0, y1), maxY: Math.max(y0, y1) });


const adapterOf = () => { try { return getGameAdapter(); } catch (e) { return null; } };
export function hitTest(level, compiled, x, y, opts = {}) { const a = adapterOf(); return (a && a.pick && a.pick(level, compiled, x, y, opts)) || null; }
export function hitStack(level, compiled, x, y, opts = {}) {
  const a = adapterOf();
  if (a && a.pickStack) return a.pickStack(level, compiled, x, y, opts) || [];
  const one = hitTest(level, compiled, x, y, opts); return one ? [one] : [];
}
export function pickRect(level, compiled, rect, opts = {}) { const a = adapterOf(); return (a && a.pickRect && a.pickRect(level, compiled, rect, opts)) || []; }
export function itemsRect(level, items) { const a = adapterOf(); return (a && a.itemsRect && a.itemsRect(level, items)) || null; }
