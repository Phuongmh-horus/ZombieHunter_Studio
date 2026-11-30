// Inspector (right) and dock (bottom) hosts: tabs from the panel registry.
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../core/editor.js';
import { registry } from '../core/registry.js';
import { t, getLang } from '../core/i18n.js';
import { useTopic, useDrag, useLang } from '../core/hooks.js';
import { Tabs, IconButton, Empty } from '../ui/kit.jsx';
import { Safe } from './Safe.jsx';

function usePanelSlot(slot, key) {
  useTopic('ui', 'selection');
  const list = registry.list('panels', (p) => p.slot === slot && (!p.when || p.when(editor)));
  let cur = editor.ui[key];
  if (!list.find((p) => p.id === cur)) cur = list[0]?.id;
  return { list, cur, set: (id) => editor.setUi({ [key]: id }) };
}

export function Inspector() {
  const { list, cur, set } = usePanelSlot('inspector', 'inspectorTab');
  useTopic('registry');
  const active = list.find((p) => p.id === cur);
  const scroller = useRef(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [cur]);
  return (
    <aside class="inspector">
      <Tabs icons value={cur} onChange={set} tabs={list.map((p) => ({ id: p.id, label: t(p.title), icon: p.icon, badge: p.badge ? <Safe id={'badge.' + p.id} inline><p.badge /></Safe> : null }))} />
      <div class="insp-body" ref={scroller}>
        {active ? <Safe key={active.id} id={active.id}><active.component /></Safe> : <Empty icon="sliders" />}
      </div>
    </aside>
  );
}

export function Dock() {
  const { list, cur, set } = usePanelSlot('dock', 'dockTab');
  useLang();
  const open = editor.ui.dockOpen;
  const active = list.find((p) => p.id === cur);
  // narrow dock (1024 px windows): when the tab labels no longer fit, the inactive tabs shrink to their icon (tooltip = label) instead of running under the collapse button. Measured, not guessed: the
  // natural width of the labelled strip is remembered, so the labels come back as soon as there is room (and the width changes with the language)
  const head = useRef(null), need = useRef(0), lang = getLang();
  const [compact, setCompact] = useState(false);
  useEffect(() => { need.current = 0; setCompact(false); }, [lang, list.length]);
  useEffect(() => {
    const el = head.current; if (!el) return undefined;
    const fit = () => {
      const tabs = el.querySelector('.tabs'); if (!tabs) return;
      const room = el.clientWidth - 44;                                 // minus the collapse button
      // natural width of the labelled strip = right edge of its last tab (tabs.scrollWidth is never below the stretched box, so it always looked too wide)
      if (!compact) { const all = tabs.querySelectorAll('.tab'), last = all[all.length - 1]; need.current = last ? last.offsetLeft + last.offsetWidth + 8 : tabs.scrollWidth; if (need.current > room) setCompact(true); } else if (need.current && room >= need.current) setCompact(false);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [compact, lang, list.length]);
  return (
    <section class="dock">
      <div class="dock-head" ref={head}>
        <Tabs icons={compact} value={cur} onChange={(id) => { set(id); if (!open) editor.setUi({ dockOpen: true }); }} tabs={list.map((p) => ({ id: p.id, label: t(p.title), icon: p.icon, badge: p.badge ? <Safe id={'badge.' + p.id} inline><p.badge /></Safe> : null }))} />
        <div class="grow" />
        <IconButton icon={open ? 'chevDown' : 'chevUp'} size="sm" tip={open ? t('dock.collapse') : t('dock.expand')} kbd="ctrl+j" onClick={() => editor.setUi({ dockOpen: !open })} />
      </div>
      {open && <div class="dock-body">{active ? <Safe key={active.id} id={active.id}><active.component /></Safe> : <Empty icon="chart" />}</div>}
    </section>
  );
}

/** splitter: dir 'v' resizes a width (drag horizontally), 'h' a height */
export function Splitter({ dir, value, onChange, min, max, invert }) {
  const start = useRef(0);
  const onDown = useDrag((e, phase, s) => {
    if (phase === 'start') { start.current = value; return; }
    const d = dir === 'v' ? e.clientX - s.clientX : e.clientY - s.clientY;
    onChange(Math.max(min, Math.min(max, start.current + (invert ? -d : d))));
  });
  return <div class={`splitter ${dir}`} onPointerDown={onDown} />;
}
