// Floating UI: menus, tooltips, modals, toasts. Hosts are mounted once by the shell; the imperative APIs below work from anywhere.
//   showMenu(anchor, items, opts)      anchor = DOM element | { x, y } | pointer event
//   openModal(Component, props, opts)  -> Promise<result>;   Component receives { close(result), ...props }
//   confirmDialog({ title, message, confirm, cancel, danger }) -> Promise<boolean>
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Emitter } from '../core/events.js';
import { editor } from '../core/editor.js';
import { t } from '../core/i18n.js';
import { Button, IconButton, cx } from './kit.jsx';

const bus = new Emitter();

// ------------------------------------------------------------------------------------------------------------------------ menus
let menuSeq = 0;
/** items: [{ label, icon, shortcut, onClick, disabled, checked, danger, divider:true, header:'Title' }] */
export function showMenu(anchor, items, opts = {}) {
  let rect;
  if (anchor && anchor.getBoundingClientRect) { const r = anchor.getBoundingClientRect(); rect = { x: r.left, y: r.bottom + 4, w: r.width, h: r.height, top: r.top }; }
  else if (anchor && 'clientX' in anchor) rect = { x: anchor.clientX, y: anchor.clientY, w: 0, h: 0, top: anchor.clientY };
  else rect = { x: anchor?.x || 0, y: anchor?.y || 0, w: 0, h: 0, top: anchor?.y || 0 };
  bus.emit('menu', { id: ++menuSeq, rect, anchor: anchor?.getBoundingClientRect ? anchor : null, items, align: opts.align || 'left', minWidth: opts.minWidth });
}
export function closeMenu() { bus.emit('menu', null); }

function MenuLayer() {
  const [m, setM] = useState(null);
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useEffect(() => bus.on('menu', (v) => { setM(v); setPos(null); }), []);
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    const w = ref.current.offsetWidth, h = ref.current.offsetHeight;
    let x = m.align === 'right' ? m.rect.x + m.rect.w - w : m.rect.x;
    let y = m.rect.y;
    const maxH = innerHeight - 16, hh = Math.min(h, maxH);          // a menu taller than the window (project menu at 640 px) scrolls instead of leaving the screen
    x = Math.max(8, Math.min(x, innerWidth - w - 8));
    if (y + hh > innerHeight - 8) y = Math.max(8, (m.rect.top ?? y) - hh - 4);
    y = Math.max(8, Math.min(y, innerHeight - hh - 8));
    setPos({ x, y, maxH });
  }, [m]);
  useEffect(() => {
    if (!m) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) closeMenu(); };
    const key = (e) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
        m.anchor?.focus({ preventScroll: true });
        closeMenu();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [...ref.current.querySelectorAll('button:not([disabled])')];
      if (!items.length) return;
      e.preventDefault(); e.stopPropagation();
      const index = items.indexOf(document.activeElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
        : index < 0 ? (e.key === 'ArrowUp' ? items.length - 1 : 0)
          : (index + items.length + (e.key === 'ArrowUp' ? -1 : 1)) % items.length;
      items[next].focus();
    };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key, true); addEventListener('resize', closeMenu); addEventListener('blur', closeMenu);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); removeEventListener('resize', closeMenu); removeEventListener('blur', closeMenu); };
  }, [m]);
  useLayoutEffect(() => { if (m && pos) ref.current?.querySelector('button:not([disabled])')?.focus({ preventScroll: true }); }, [m, pos]);
  if (!m) return null;
  return (
    <div class="menu" ref={ref} style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999, minWidth: m.minWidth, maxHeight: pos?.maxH, overflowY: 'auto', visibility: pos ? 'visible' : 'hidden' }}>
      {m.items.map((it, i) => it.divider ? <div class="sep" key={i} /> : it.header ? <div class="mh" key={i}>{it.header}</div> : (
        <button type="button" key={i} class={cx('mi', it.danger && 'danger', it.checked && 'on')} disabled={it.disabled} onClick={() => { m.anchor?.focus({ preventScroll: true }); closeMenu(); it.onClick?.(); }}>
          {it.icon ? <Icon name={it.icon} size={16} /> : <span style="width:16px">{it.checked ? <Icon name="check" size={16} /> : null}</span>}
          <span class="grow ellipsis">{it.label}</span>
          {it.shortcut && <span class="k">{it.shortcut}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------ tooltips (delegated: any element with data-tip)
function TipLayer() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer = 0, cur = null;
    const hide = () => { clearTimeout(timer); cur = null; setTip(null); };
    const over = (e) => {
      const el = e.target.closest?.('[data-tip]');
      if (el === cur) return;
      hide();
      if (!el) return;
      cur = el;
      timer = setTimeout(() => {
        if (!cur || !document.contains(cur)) return;
        const r = cur.getBoundingClientRect();
        setTip({ text: cur.getAttribute('data-tip'), kbd: cur.getAttribute('data-kbd'), x: r.left + r.width / 2, y: r.bottom + 8, top: r.top });
      }, 420);
    };
    addEventListener('focusin', over, true); addEventListener('focusout', hide, true); addEventListener('pointerover', over, true); addEventListener('pointerdown', hide, true); addEventListener('keydown', hide, true); addEventListener('wheel', hide, { passive: true, capture: true });
    return () => { removeEventListener('focusin', over, true); removeEventListener('focusout', hide, true); removeEventListener('pointerover', over, true); removeEventListener('pointerdown', hide, true); removeEventListener('keydown', hide, true); removeEventListener('wheel', hide, true); clearTimeout(timer); };
  }, []);
  const ref = useRef(null);
  const [adj, setAdj] = useState(0);
  useLayoutEffect(() => { if (tip && ref.current) { const w = ref.current.offsetWidth; setAdj(Math.max(8 - (tip.x - w / 2), Math.min(0, innerWidth - 8 - (tip.x + w / 2)))); } }, [tip]);
  if (!tip) return null;
  const below = tip.y + 34 < innerHeight;
  return <div class="tip" ref={ref} style={{ left: tip.x + adj, top: below ? tip.y : tip.top - 8, transform: `translate(-50%, ${below ? 0 : '-100%'})` }}>{tip.text}{tip.kbd && <span class="kbd">{tip.kbd}</span>}</div>;
}

// ------------------------------------------------------------------------------------------------------------------------ modals
let modalSeq = 0;
/**
 * Component receives { close(result), ...props }. opts: { title, subtitle, size:'sm'|'md'|'lg'|'xl'|'full', dismissible=true, chrome=true, footer?:Component }
 * With chrome:false the component renders everything itself (inside .modal).
 */
export function openModal(Component, props = {}, opts = {}) {
  return new Promise((resolve) => {
    const id = ++modalSeq;
    bus.emit('modal:open', { id, Component, props, opts: { size: 'md', dismissible: true, chrome: true, ...opts }, resolve });
  });
}
export function closeModal(id, result) { bus.emit('modal:close', { id, result }); }

function ModalLayer() {
  const [stack, setStack] = useState([]);
  const restore = useRef(new Map());                 // modal id -> element that had the focus before the dialog opened (recorded before anything renders)
  useEffect(() => {
    const o = bus.on('modal:open', (m) => { restore.current.set(m.id, document.activeElement); setStack((s) => [...s, m]); });
    const c = bus.on('modal:close', ({ id, result }) => setStack((s) => { const m = s.find((x) => x.id === id); if (m) m.resolve(result); return s.filter((x) => x.id !== id); }));
    return () => { o(); c(); };
  }, []);
  useLayoutEffect(() => {
    if (!stack.length) return undefined;
    const top = stack[stack.length - 1];
    const key = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !top.opts.dismissible || document.querySelector('.menu')) return;
      e.stopPropagation(); e.preventDefault(); closeModal(top.id, undefined);
    };
    // Editors and menus may consume Escape before it reaches the dialog.
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [stack]);
  // keyboard focus (UX audit, feature 020): a dialog takes the focus when it opens, Tab / Shift+Tab stay inside it, the focus goes back to where it was when it closes
  const prevIds = useRef([]);
  useLayoutEffect(() => {
    const ids = stack.map((m) => m.id);
    for (const id of ids) if (!restore.current.has(id)) restore.current.set(id, document.activeElement);
    for (const id of prevIds.current) {
      if (ids.includes(id)) continue;
      const el = restore.current.get(id); restore.current.delete(id);
      if (el && el !== document.body && document.contains(el) && !(ids.length && el.closest && !el.closest('.modal'))) { try { el.focus({ preventScroll: true }); } catch (e) { /* element gone */ } }
    }
    prevIds.current = ids;
    if (!stack.length) return undefined;
    const top = stack[stack.length - 1];
    const dlg = () => document.querySelector(`.modal-back[data-mid="${top.id}"] .modal`);
    const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((e) => e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
    const root = dlg();
    if (root && !root.contains(document.activeElement)) {
      const first = root.querySelector('[data-initial-focus], [autofocus], .mb input[type=text], .mb input[type=search], .mb textarea') || root;
      try { first.focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
    }
    const trap = (e) => {
      if (e.key !== 'Tab' || e.defaultPrevented || document.activeElement?.closest('.menu')) return;
      const r = dlg(); if (!r) return;
      const list = focusables(r);
      if (!list.length) { e.preventDefault(); r.focus({ preventScroll: true }); return; }
      const a = document.activeElement, i = list.indexOf(a);
      if (!r.contains(a)) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); return; }
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus(); } else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
    };
    addEventListener('keydown', trap, true);
    return () => removeEventListener('keydown', trap, true);
  }, [stack]);
  return stack.map((m) => {
    const close = (r) => closeModal(m.id, r);
    const { Component, props, opts } = m;
    return (
      <div class="modal-back" key={m.id} data-mid={m.id} inert={m !== stack[stack.length - 1]} onPointerDown={(e) => { if (e.target === e.currentTarget && opts.dismissible) close(undefined); }}>
        {opts.chrome === false ? <div class={cx('modal', 'bare', opts.size)} tabIndex={-1}><Component close={close} {...props} /></div> : (
          <div class={cx('modal', opts.size)} role="dialog" aria-modal="true" aria-labelledby={opts.title ? `modal-title-${m.id}` : undefined} tabIndex={-1}>
            <div class="mh">
              <div class="grow"><h2 id={`modal-title-${m.id}`}>{opts.title}</h2>{opts.subtitle && <div class="sub">{opts.subtitle}</div>}</div>
              {opts.dismissible && <IconButton icon="x" onClick={() => close(undefined)} tip={t('common.close')} />}
            </div>
            <div class="mb"><Component close={close} {...props} /></div>
            {opts.footer && <div class="mf"><opts.footer close={close} {...props} /></div>}
          </div>
        )}
      </div>
    );
  });
}
export function confirmDialog({ title, message, confirm, cancel, danger } = {}) {
  const Body = ({ close }) => {
    useEffect(() => { const k = (e) => { if (e.key === 'Enter' && e.target.matches?.('.modal')) { e.preventDefault(); e.stopPropagation(); close(true); } }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);   // Enter confirms
    return (
    <div style="padding:18px 20px">
      <div style="margin-bottom:18px;white-space:pre-line;color:var(--tx-2);font-size:15.5px">{message}</div>
      <div class="row" style="justify-content:flex-end">
        <Button onClick={() => close(false)}>{cancel || t('common.cancel')}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={() => close(true)}>{confirm || t('common.ok')} <kbd>Enter</kbd></Button>
      </div>
    </div>
    );
  };
  return openModal(Body, {}, { title: title || t('common.confirm'), size: 'sm' }).then((r) => !!r);
}

// ------------------------------------------------------------------------------------------------------------------------ toasts
const KIND_ICON = { info: 'info', success: 'checkCircle', error: 'xCircle', warn: 'alert' };
function ToastLayer() {
  const [list, setList] = useState([]);
  useEffect(() => editor.on('toast', (m) => {
    if (m.silent && m.kind === 'info') { /* undo / redo hints still show, briefly */ }
    const id = ++modalSeq;
    setList((l) => [...l.filter((x) => x.message !== m.message), { ...m, id }].slice(-4));
    setTimeout(() => setList((l) => l.map((x) => (x.id === id ? { ...x, out: true } : x))), Math.max(600, m.duration || 2600));
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), Math.max(600, m.duration || 2600) + 260);
  }), []);
  return (
    <div class="toasts">
      {list.map((m) => (
        <div class={cx('toast', m.kind, m.out && 'out')} key={m.id}>
          <Icon name={KIND_ICON[m.kind] || 'info'} size={18} /><span>{m.message}</span>
          {m.action && <Button size="sm" variant="ghost" onClick={() => { m.action.run(); }}>{m.action.label}</Button>}
        </div>
      ))}
    </div>
  );
}

export function FloatingHosts() {
  return <><MenuLayer /><TipLayer /><ModalLayer /><ToastLayer /></>;
}
