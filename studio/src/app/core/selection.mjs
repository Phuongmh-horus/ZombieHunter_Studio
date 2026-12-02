// Selection model (generic): pure functions, no editor import.
//   { kind:'none' } | { kind:'stage' } | { kind, id } (one item of any game-defined kind) | { kind } (a singleton such as a start marker) | { kind:'multi', items:[{kind, id}] }
// `exists(kind, id)` (optional, the editor passes GameAdapter.hasItem) tells whether an item is still in the level; without it every id counts as present.
// Items without an id are singletons: they replace the selection instead of joining a multi selection.
export const NONE = { kind: 'none' };
const always = () => true;

function normItem(it, level, exists = always) {
  if (!it || typeof it !== 'object' || !it.kind || it.kind === 'none' || it.kind === 'stage' || it.kind === 'multi') return null;
  if (it.id == null) return exists(it.kind, undefined) ? { kind: it.kind } : null;
  return exists(it.kind, it.id) ? { kind: it.kind, id: it.id } : null;
}
export function normalizeSelection(sel, level, exists = always) {
  if (!sel || typeof sel !== 'object') return { kind: 'none' };
  const kind = sel.kind;
  if (kind === 'none') return { kind: 'none' };
  if (kind === 'stage') return { kind: 'stage' };
  if (kind === 'multi') {
    const seen = new Set(), items = [];
    for (const it of sel.items || []) {
      const n = normItem(it, level, exists);
      if (!n || n.id == null) continue;
      const k = n.kind + ':' + n.id; if (seen.has(k)) continue; seen.add(k); items.push(n);
    }
    return items.length === 0 ? { kind: 'none' } : items.length === 1 ? items[0] : { kind: 'multi', items };
  }
  return normItem(sel, level, exists) || { kind: 'none' };
}
/** flat list of the selected things: [{kind,id?}] ([] for none / stage) */
export function selectionItems(sel) {
  if (!sel) return [];
  if (sel.kind === 'multi') return (sel.items || []).map((i) => ({ kind: i.kind, id: i.id }));
  if (sel.kind === 'none' || sel.kind === 'stage' || !sel.kind) return [];
  return sel.id == null ? [{ kind: sel.kind }] : [{ kind: sel.kind, id: sel.id }];
}
export function sameSelection(a, b) {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'multi') { const x = a.items || [], y = b.items || []; return x.length === y.length && x.every((it, i) => it.kind === y[i].kind && it.id === y[i].id); }
  return a.id === b.id;
}
const key = (it) => it.kind + ':' + (it.id ?? '');
/** combine the current selection with `items` ('set' | 'add' | 'toggle' | 'remove'); singletons replace the selection */
export function mergeSelection(cur, items, mode = 'set', level, exists = always) {
  items = (items || []).map((i) => normItem(i, level, exists)).filter(Boolean);
  if (mode === 'set') return items.length === 0 ? { kind: 'none' } : normalizeSelection(items.length === 1 ? items[0] : { kind: 'multi', items }, level, exists);
  const single = items.find((i) => i.id == null);
  if (single) return mode === 'remove' ? cur : normalizeSelection(single, level, exists);
  const base = selectionItems(cur).filter((i) => i.id != null);
  const map = new Map(base.map((i) => [key(i), i]));
  for (const it of items) {
    const k = key(it);
    if (mode === 'add') map.set(k, it);
    else if (mode === 'remove') map.delete(k);
    else if (map.has(k)) map.delete(k); else map.set(k, it);        // toggle
  }
  return normalizeSelection({ kind: 'multi', items: [...map.values()] }, level, exists);
}
/** drop ids that no longer exist; returns the SAME object when nothing changed */
export function pruneSelection(sel, level, exists = always) {
  const n = normalizeSelection(sel, level, exists);
  return sameSelection(n, sel) && (sel.kind !== 'multi' || (sel.items || []).length === (n.items || []).length) ? sel : n;
}
