// Docking surfaces of the shell: dock zones (left / right / top / bottom) with draggable tabs and splitters, floating windows,
// the maximised panel and the drop overlay shown while a panel is dragged. The zones are rendered by App.jsx around the viewport.
// Class names kept from the old dock (tests and CSS): .dock-head (zone header), .dock-body (zone / window body), data-tab on tabs.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { registry } from '../../core/registry.js';
import { t, getLang } from '../../core/i18n.js';
import { useTopic, useLang } from '../../core/hooks.js';
import { Icon } from '../../ui/icons.jsx';
import { IconButton, Button, cx } from '../../ui/kit.jsx';
import { Safe } from '../Safe.jsx';
import { layout } from './store.js';
import { zoneSize } from './model.mjs';
import { beginDrag, moveDrag, endDrag, resolveDrop, dragBus, edgeRects } from './drag.js';
import { detach, isDetached } from './windows.jsx';

const ZONE_LABEL = { left: 'layout.z.left', right: 'layout.z.right', top: 'layout.z.top', bottom: 'layout.z.bottom', float: 'layout.z.float' };
const isSide = (z) => z === 'left' || z === 'right';
/** a panel's tab title (an i18n key); a game or module may hand a panel a `titleOf(editor)` to change it with the state of the editor */
const titleOf = (d) => (typeof d.titleOf === 'function' ? d.titleOf(editor) || d.title : d.title);

/** window size in CSS px, read when needed (no state: the shell re-renders on resize through App) */
const win = () => ({ w: innerWidth, h: innerHeight });

/** the zone's px size (total: header included) */
export function zonePx(z, size) { return zoneSize(z, size, win()); }

// ------------------------------------------------------------------------------------------------------------------------ tabs
/** a tab strip whose tabs can be dragged (tab drag = reorder in place, to another zone or out to a float) and clicked (= reveal) */
export function DockTabs({ zone, defs, active, icons, parentPanel, onSelect, class: className }) {
  const select = (id) => onSelect ? onSelect(id) : layout.reveal(id);
  const onDown = (e, d) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const sx = e.clientX, sy = e.clientY;
    let dragging = false;
    const pointer = e.pointerId;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore: a synthetic event */ }
    const mv = (ev) => {
      if (ev.pointerId !== pointer) return;
      if (!dragging) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        dragging = true;
        beginDrag({ id: d.id, label: t(titleOf(d)), icon: d.icon, from: zone || el.closest('[data-zone-el]')?.dataset.zoneEl || 'right', home: d.parentPanel, x: ev.clientX, y: ev.clientY });
      }
      moveDrag(ev.clientX, ev.clientY);
    };
    const finish = (ev) => {
      if (ev.pointerId !== pointer) return;
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', finish);
      el.removeEventListener('pointercancel', finish);
      el.removeEventListener('lostpointercapture', finish);
      if (ev.type !== 'pointerup') {
        if (dragging) endDrag();
        return;
      }
      if (!dragging) { select(d.id); return; }
      const target = resolveDrop(ev.clientX, ev.clientY);
      const c = endDrag();
      dropPanel(c && { ...c, target }, ev.clientX, ev.clientY);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('lostpointercapture', finish);
    e.preventDefault();
  };
  return (
    <div class={cx('tabs', icons && 'icons', className)} role="tablist" data-zone-tabs={zone} data-dock-home={parentPanel}>
      {defs.map((d) => (
        <button type="button" role="tab" key={d.id} data-tab={zone ? d.id : undefined} data-embedded-tab={parentPanel ? d.id : undefined}
          data-dock-home={zone ? d.id : undefined} data-drop={zone ? 'tab' : undefined} data-zone={zone}
          data-index={zone ? layout.get().zones[zone].tabs.indexOf(d.id) : undefined}
          class={cx('tab', active && active.id === d.id && 'on')} aria-selected={active && active.id === d.id}
          aria-label={icons ? t(titleOf(d)) : undefined}
          data-tip={`${t(titleOf(d))} · ${t('layout.dragTab')}`}
          onPointerDown={(e) => onDown(e, d)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(d.id); } }}>
          <Icon name={d.icon || 'dots'} size={16} />
          {(!icons || (active && active.id === d.id)) && t(titleOf(d))}
          {d.badge ? <Safe id={'badge.' + d.id} inline><d.badge /></Safe> : null}
        </button>
      ))}
    </div>
  );
}

/** a drop lands on a zone or float: docks the panel, or floats it at the pointer (a float that is moved keeps its size) */
function dropPanel(c, x, y) {
  if (!c) return;
  if (c.target?.home) {
    registry.panels.get(c.id)?.returnToParent?.();
    return;
  }
  if (c.target) { layout.dock(c.id, c.target.zone, c.target.index); return; }
  if (outside(x, y)) { popOut(c.id, x, y); return; }
  const app = document.querySelector('.app'), A = app ? app.getBoundingClientRect() : { left: 0, top: 0 };
  if (c.from === 'float') {
    const f = layout.get().floats.find((z) => z.id === c.id);
    if (f) layout.moveFloat(c.id, clampPos(x - c.ox - A.left, y - c.oy - A.top, f.w, f.h, A));
    return;
  }
  const w = 420, h = 380;
  layout.float(c.id, clampPos(x - 60 - A.left, y - 14 - A.top, w, h, A));
}
/** true when the pointer is outside the page (a drag released over the desktop or another window) */
const outside = (x, y) => x < 0 || y < 0 || x > innerWidth || y > innerHeight;
/** the panel in its own window, at the pointer (client px -> screen px) */
const popOut = (id, x, y) => detach(id, { x: screenX + x, y: screenY + (outerHeight - innerHeight) + y });
function clampPos(x, y, w, h, A) {
  const W = A.width || innerWidth, H = A.height || innerHeight;
  return { x: Math.max(0, Math.min(x, W - 120)), y: Math.max(0, Math.min(y, H - 40)), w, h };
}

// ------------------------------------------------------------------------------------------------------------------------ zone
/** the rendered zone of a dock: header (tabs + actions), body (active panel), splitter. Hidden when it has nothing to show. */
export function ZoneView({ zone }) {
  useTopic('layout', 'ui', 'selection', 'registry', 'tool', 'project', 'uimode');
  useLang();
  const L = layout.get();
  const zn = L && L.zones[zone];
  const defs = L ? layout.tabsOf(zone) : [];
  const head = useRef(null);
  const [icons, setIcons] = useState(false);
  const need = useRef(0);
  const lang = getLang();
  const open = !!zn && zn.open && defs.length > 0;
  const bottomShut = zone === 'bottom' && !open && defs.length > 0;   // a shut bottom band keeps its header (tabs to reopen it); an empty one disappears
  const active = open || bottomShut ? (defs.find((d) => d.id === zn.active) || defs[0]) : null;

  // narrow zones: the labelled strip is measured once (its natural width is remembered); below that the tabs show icons only
  useEffect(() => { need.current = 0; setIcons(false); }, [lang, defs.length]);
  useLayoutEffect(() => {
    const el = head.current;
    if (!el || !defs.length) return undefined;
    const fit = () => {
      const tabs = el.querySelector('.tabs'); if (!tabs) return;
      const room = el.clientWidth - 90;                                 // minus the header actions
      if (!icons) {
        const all = tabs.querySelectorAll('.tab'), last = all[all.length - 1];
        need.current = last ? last.offsetLeft + last.offsetWidth + 8 : tabs.scrollWidth;
        if (need.current > room) setIcons(true);
      } else if (need.current && room >= need.current) setIcons(false);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [icons, lang, defs.length, zn && layout.sizeOf(zone), open]);

  if (!L) return null;
  const shown = open || bottomShut;
  const size = zn ? zonePx(zone, layout.sizeOf(zone)) : 0;   // the width of the tab it shows (the character library widens the left column)
  const cls = cx('dz', 'dz-' + zone, !shown && 'hidden', bottomShut && 'shut', zone === 'bottom' && 'bottom');
  const style = isSide(zone) ? (open ? { width: size + 'px' } : null) : (zone === 'bottom' ? { height: (open ? size : 36) + 'px' } : { height: open ? size + 'px' : '0px' });
  const hide = () => (zone === 'bottom' ? layout.setZone('bottom', { open: !open }) : layout.setZone(zone, { open: false }));
  return (
    <section class={cls} data-zone-el={zone} data-zone={zone} data-tour={'dockzone-' + zone} style={shown ? style : { display: 'none' }}>
      <div class="dock-head" ref={head} data-drop="zone" data-zone={zone}>
        <DockTabs zone={zone} defs={defs} active={active} icons={icons} />
        <div class="grow" data-drop="zone" data-zone={zone} />
        <div class="dz-acts">
          {open && active && <IconButton icon="monitor" size="sm" tip={t('layout.detach')} onClick={() => detach(active.id)} />}
          {open && active && <IconButton icon="external" size="sm" tip={t('layout.float')} onClick={() => layout.float(active.id)} />}
          {open && active && <IconButton icon="fit" size="sm" tip={t('layout.maximise')} kbd="f11" onClick={() => layout.maximise(active.id)} />}
          {zone === 'bottom' && <IconButton icon={open ? 'chevDown' : 'chevUp'} size="sm" tip={open ? t('dock.collapse') : t('dock.expand')} kbd="ctrl+j" onClick={hide} />}
          {zone !== 'bottom' && open && <IconButton icon="x" size="sm" tip={t('layout.hide')} onClick={hide} />}
        </div>
      </div>
      {open && active && (
        <div class="dock-body" data-drop="zone" data-zone={zone}>
          <div class="panel-host" data-panel={active.id} data-tour={'panel-' + active.id}>
            <Safe key={active.id} id={active.id}><active.component /></Safe>
          </div>
        </div>
      )}
      {open && <Splitter zone={zone} />}
    </section>
  );
}

/** resize a zone: the size follows the pointer live (CSS variable on .app), the value is committed on release */
export function Splitter({ zone }) {
  const onDown = (e) => {
    if (e.button !== 0) return;
    const handle = e.currentTarget, el = handle.parentElement;
    const r = el.getBoundingClientRect();
    const start = isSide(zone) ? r.width : r.height;
    const sx = e.clientX, sy = e.clientY;
    const app = document.querySelector('.app');
    let next = start;
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const mv = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      const d = zone === 'left' ? dx : zone === 'right' ? -dx : zone === 'bottom' ? -dy : dy;
      next = zoneSize(zone, start + d, win());
      if (app) app.style.setProperty(VAR[zone], next + 'px');
    };
    const up = () => {
      handle.removeEventListener('pointermove', mv);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      layout.setZone(zone, { size: next });
    };
    handle.addEventListener('pointermove', mv);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
    e.preventDefault();
  };
  return <div class={cx('splitter', isSide(zone) ? 'v' : 'h', 'sp-' + zone)} onPointerDown={onDown} role="separator" aria-orientation={isSide(zone) ? 'vertical' : 'horizontal'} />;
}
export const VAR = { left: '--l-w', right: '--r-w', top: '--t-h', bottom: '--b-h' };

// ------------------------------------------------------------------------------------------------------------------------ floats
function FloatWin({ f }) {
  const ref = useRef(null);
  const def = registry.panels.get(f.id);
  if (!def) return null;
  const down = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const el = ref.current, r = el.getBoundingClientRect();
    layout.moveFloat(f.id, {});                      // raise
    beginDrag({ id: f.id, label: t(def.title), icon: def.icon, from: 'float', home: def.parentPanel, x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, el });
    const mv = (ev) => moveDrag(ev.clientX, ev.clientY);
    const up = (ev) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      const c = endDrag();
      if (c && c.target) dropPanel(c, ev.clientX, ev.clientY);
      else if (c && outside(ev.clientX, ev.clientY)) popOut(c.id, ev.clientX, ev.clientY);
      else if (c) { const A = document.querySelector('.app').getBoundingClientRect(); layout.moveFloat(f.id, { x: c.x - c.ox - A.left, y: Math.max(0, c.y - c.oy - A.top) }); }
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  const grip = (e) => {
    if (e.button !== 0) return;
    const el = ref.current, r = el.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    let w = r.width, h = r.height;
    const mv = (ev) => { w = Math.max(240, r.width + ev.clientX - sx); h = Math.max(140, r.height + ev.clientY - sy); el.style.width = w + 'px'; el.style.height = h + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); layout.moveFloat(f.id, { w, h }); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div class={cx('fw', f.min && 'min')} ref={ref} data-float={f.id} data-panel={f.id} style={{ left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.min ? 'auto' : f.h + 'px', zIndex: f.z }}
>
      <header class="fw-head" onPointerDown={down} onDblClick={() => layout.moveFloat(f.id, { min: !f.min })}>
        <Icon name={def.icon || 'dots'} size={15} />
        <span class="fw-title ellipsis">{t(def.title)}</span>
        <div class="grow" />
        <IconButton icon="monitor" size="sm" tip={t('layout.detach')} onClick={() => detach(f.id)} />
        <IconButton icon="move" size="sm" tip={t('layout.dockBack')} onClick={() => layout.reveal(f.id)} />
        <IconButton icon="fit" size="sm" tip={t('layout.maximise')} onClick={() => layout.maximise(f.id)} />
        <IconButton icon={f.min ? 'chevUp' : 'chevDown'} size="sm" tip={f.min ? t('dock.expand') : t('dock.collapse')} onClick={() => layout.moveFloat(f.id, { min: !f.min })} />
        <IconButton icon="x" size="sm" tip={t('common.close')} onClick={() => layout.close(f.id)} />
      </header>
      {!f.min && <div class="fw-body dock-body"><div class="panel-host" data-panel={f.id} data-tour={'panel-' + f.id}><Safe key={f.id} id={f.id}><def.component /></Safe></div></div>}
      {!f.min && <div class="fw-grip" onPointerDown={grip} />}
    </div>
  );
}

export function FloatLayer() {
  useTopic('layout', 'registry', 'selection', 'ui', 'uimode');
  useLang();
  const L = layout.get();
  if (!L) return null;
  // the maximised panel is shown in the max layer only (its float, if any, waits under the layer); the UI mode hides the expert floats
  return <div class="float-layer">{layout.floats().filter((f) => f.id !== L.max && !isDetached(f.id)).map((f) => <FloatWin key={f.id} f={f} />)}</div>;
}

// ------------------------------------------------------------------------------------------------------------------------ maximised panel
export function MaxLayer() {
  useTopic('layout', 'registry', 'selection', 'uimode');
  useLang();
  const L = layout.get();
  const id = L && L.max && !layout.hiddenByMode(L.max) ? L.max : null;
  // Esc restores it: the layout store's early key listener (store.js), ahead of the HUD canvas's own Esc
  const def = id && !layout.hiddenByMode(id) && registry.panels.get(id);
  if (!def) return null;
  return (
    <div class="max-layer" data-max={id}>
      <header class="max-head">
        <Icon name={def.icon || 'dots'} size={16} />
        <span class="fw-title">{t(def.title)}</span>
        <div class="grow" />
        <Button size="sm" variant="ghost" icon="fit" onClick={() => layout.maximise(id)} kbd="esc">{t('layout.restore')}</Button>
      </header>
      <div class="max-body dock-body"><div class="panel-host" data-panel={id} data-tour={'panel-' + id}><Safe key={id} id={id}><def.component /></Safe></div></div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------ drop overlay
export function DropLayer() {
  const [d, setD] = useState(null);
  useEffect(() => dragBus.on('drag', (c) => setD(c)), []);
  if (!d) return null;
  const rects = d.rects || edgeRects() || {};
  const tz = d.target ? d.target.zone : 'float';
  const home = d.target?.home && registry.panels.get(d.target.home);
  const side = d.from === 'right' ? 'bottom' : d.from === 'bottom' ? 'right' : null;
  const view = side && document.querySelector('.area.view')?.getBoundingClientRect();
  const hint = view && {
    left: side === 'right' ? view.right - 12 : view.left + view.width / 2,
    top: side === 'right' ? view.top + view.height / 2 : view.bottom - 12,
  };
  let hi = null;
  if (d.target) {
    const zel = document.querySelector(`[data-zone-el="${d.target.zone}"]`);
    const r = zel && zel.getBoundingClientRect();
    const b = r && r.width > 2 && r.height > 2 ? r : rects[d.target.zone];
    if (b) hi = b;
  }
  return (
    <div class="drop-layer" data-drag={d.id}>
      {['left', 'right', 'top', 'bottom'].map((z) => rects[z] && (
        <div key={z} class={cx('dz-edge', 'e-' + z, d.target && d.target.zone === z && 'hot')} data-drop="edge" data-zone={z}
          style={{ position: 'fixed', left: rects[z].x + 'px', top: rects[z].y + 'px', width: rects[z].w + 'px', height: rects[z].h + 'px' }} />
      ))}
      {hint && <div class={cx('dz-destination', 'to-' + side, tz === side && 'hot')} data-drop="zone" data-zone={side} style={hint}>
        {t(side === 'right' ? 'layout.dropRight' : 'layout.dropBottom')}
      </div>}
      {hi && <div class="dz-hi" style={{ position: 'fixed', left: hi.x + 'px', top: hi.y + 'px', width: hi.width + 'px', height: hi.height + 'px' }} />}
      <div class={cx('dz-ghost', tz === 'float' && 'float')} style={{ position: 'fixed', left: d.x + 16 + 'px', top: d.y + 14 + 'px' }}>
        <Icon name={d.icon || 'dots'} size={14} />
        <span>{d.label}</span>
        <i>→ {t(home ? titleOf(home) : ZONE_LABEL[tz])}</i>
      </div>
    </div>
  );
}
