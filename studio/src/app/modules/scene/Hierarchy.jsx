// Hierarchy (Unity style): the entries the game lists (scene.entries), grouped by `group`; icon, colour chip, id, issue dot; click = select (Ctrl toggles, Shift = range from the last
// clicked row, Ctrl+Shift adds the range), double-click = frame it; the eye hides an entry in the scene view only (view state, never saved into the level). Search by label / id / group.
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { TextField, Empty } from '../../ui/kit.jsx';
import { Icon } from '../../ui/icons.jsx';
import { hidden, toggleHidden, keyOf, sceneHook } from './store.js';
import { issuesOf } from './edit.js';

let query = '', anchor = null;   // anchor: the row a Shift-click ranges from
const closed = {};

function Row({ it, e, on, issue, pick }) {
  const hid = hidden.has(keyOf(it));
  const frame = () => { editor.selectItems([it], 'set'); const sc = editor.service('scene'); if (sc && sc.frame) sc.frame([it]); };
  return (
    <div class={'sc-h-row' + (on ? ' on' : '') + (hid ? ' hid' : '')} onClick={(ev) => pick(it, ev)} onMouseDown={(ev) => { if (ev.shiftKey) ev.preventDefault(); }} onDblClick={frame} data-sc-h={keyOf(it)}>
      <Icon name={e.icon || 'cube'} size={13} />
      {e.color ? <i class="sc-h-sw" style={{ '--c': e.color }} /> : <i class="sc-h-sw none" />}
      <span class="sc-h-n mono">{e.kind === 'spawn' ? '●' : e.kind === 'waypoint' ? e.index : e.id}</span>
      <span class="sc-h-t ellipsis" title={e.description || e.label}>{e.label}</span>
      {issue && <i class="sc-h-bad" data-tip={String(issue)} data-sc="issue" />}
      <button type="button" class="sc-h-eye" data-tip={t(hid ? 'scn.h.show' : 'scn.h.hide')} data-sc="eye" onClick={(ev) => { ev.stopPropagation(); toggleHidden(it); }}><Icon name={hid ? 'eyeOff' : 'eye'} size={13} /></button>
    </div>
  );
}

export function HierarchyPanel() {
  useTopic('level', 'selection', 'scene', 'settings');
  const [q, setQ] = useState(query), [, force] = useState(0), list = useRef(null);
  query = q;
  useEffect(() => { const el = list.current && list.current.querySelector('.sc-h-row.on'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); });
  const A = sceneHook(), L = editor.level;
  if (!A || !L) return <Empty icon="layers" title={t('scn.hier')} />;
  const entries = A.entries(L) || [], issues = issuesOf(L), s = q.trim().toLowerCase(), on = new Set(editor.selectedItems().map(keyOf));
  const match = (e) => !s || String(e.label).toLowerCase().includes(s) || String(e.id).toLowerCase() === s || String(e.group || '').toLowerCase().includes(s);
  const groups = new Map();
  for (const e of entries) { const g = e.group || t('scn.h.all'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
  for (const [id, rows] of groups) if (!(id in closed) && rows[0].collapsed) closed[id] = true;   // a long group the game wants folded at first (entry.collapsed): the user's choice wins afterwards
  const shown = [...groups].map(([id, rows]) => ({ id, rows: rows.filter(match) })).filter((g) => g.rows.length);
  const order = [];   // visible rows top to bottom (filtered, open groups): the Shift range runs over this list
  for (const g of shown) if (!closed[g.id]) for (const e of g.rows) order.push({ kind: e.kind, id: e.id });
  const pick = (it, ev) => {
    const k = keyOf(it), add = ev.ctrlKey || ev.metaKey, i0 = anchor ? order.findIndex((o) => keyOf(o) === keyOf(anchor)) : -1, i1 = order.findIndex((o) => keyOf(o) === k);
    if (ev.shiftKey && i0 >= 0 && i1 >= 0) { editor.selectItems(order.slice(Math.min(i0, i1), Math.max(i0, i1) + 1), add ? 'add' : 'set'); return; }
    anchor = it; editor.selectItems([it], add ? 'toggle' : 'set');
  };
  const toggle = (id) => { closed[id] = !closed[id]; force((x) => x + 1); };
  return (
    <div class="sc-hier-panel" data-sc="hierarchy">
      <div class="sc-hier-head">
        <TextField value={q} placeholder={t('scn.h.search')} commit="input" onChange={setQ} />
        <div class="hint">{t('scn.h.count', { n: entries.length })}{issues.size ? <b class="sc-h-badn"> · {t('scn.h.issues', { n: issues.size })}</b> : null}</div>
      </div>
      <div class="sc-hier-list" ref={list}>
        {!shown.length && <Empty icon="search" title={t('scn.h.nomatch', { q })} />}
        {shown.map((g) => (
          <div class="sc-h-grp">
            <div class="sc-h-gh" onClick={() => toggle(g.id)}><Icon name="chevDown" size={12} class={closed[g.id] ? 'sc-h-closed' : ''} /><b>{g.id}</b><span class="muted">{g.rows.length}</span></div>
            {!closed[g.id] && g.rows.map((e) => <Row key={keyOf(e)} it={{ kind: e.kind, id: e.id }} e={e} on={on.has(keyOf(e))} issue={issues.get(keyOf(e))} pick={pick} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
