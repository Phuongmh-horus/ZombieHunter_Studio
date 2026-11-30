// What the popup and the tab share: the hook that owns a PlayableHost for a component, and the device frame that fits the stage.
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { Spinner, Segmented } from '../../ui/kit.jsx';
import { PlayableHost } from './host.js';
import { ViewerHost } from './viewer.js';
import { isCopy } from './insts.js';
import { Slot } from '../../shell/Slot.jsx';

/** a host for this component's life: mounted on `box`, destroyed on unmount; `opts` = { kind, muted?, track?, watch? } */
export function usePlayable(opts) {
  const box = useRef(null), ref = useRef(null);
  const [state, setState] = useState({ loading: true, info: null, error: '', log: [] });
  if (!ref.current) ref.current = new (opts.kind === 'tab' && opts.inst && isCopy(opts.inst) ? ViewerHost : PlayableHost)({ ...opts, onChange: setState });
  const host = ref.current;
  useEffect(() => {
    const off = opts.watch ? host.watch() : null;
    host.mount(box.current);
    return () => { if (off) off(); host.destroy(); };
  }, []);                                                       // eslint-disable-line react-hooks/exhaustive-deps
  return { box, host, state };
}

/** the device frame (aspect `ar`) that fits the stage minus `pad`; `frame` is the id of FRAMES (data-frame, for tests) */
export function DeviceStage({ host, box, kind, ar, frame, pad = 48, loading, inst }) {
  const stage = useRef(null), [size, setSize] = useState({ w: 270, h: 480 });
  useEffect(() => {
    const el = stage.current; if (!el) return undefined;
    const fit = () => { const W = el.clientWidth - pad, H = el.clientHeight - pad; let w = ar ? Math.min(W, H * ar) : W - 20, h = ar ? w / ar : H - 20; if (ar && h > H) { h = H; w = h * ar; } setSize({ w: Math.max(80, Math.floor(w)), h: Math.max(80, Math.floor(h)) }); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [ar]);
  useEffect(() => { host.resize(); }, [size.w, size.h]);        // eslint-disable-line react-hooks/exhaustive-deps
  const screen = { ref: box, class: 'pt-screen', 'data-pt': `${kind}-screen`, ...(kind === 'tab' ? { 'data-fs': 'playtest-screen', 'data-inst': inst || 'playtest' } : {}) };   // data-fs: the stable hook other modules select the frame by
  return (
    <div class="pt-stage" ref={stage} data-pt="stage">
      <div class={'pt-device' + ((ar || size.w / size.h) > 1 ? ' land' : '')} data-frame={frame} style={{ width: size.w + 20 + 'px', height: size.h + 20 + 'px' }}>
        <div {...screen} />
        {kind === 'tab' && <Slot name="playtest.frame" ctx={{ box }} />}
        {loading && <div class="pt-loading"><Spinner />{t('pt.loading')}</div>}
      </div>
    </div>
  );
}

// log of the run: ready / start / first-interaction / end (win, lose) / end-card / cta / restart. Filters: everything, CTA (end card + store clicks), result (win / lose)
const LOG_KINDS = { all: null, cta: ['cta', 'end-card'], result: ['end'] };
const detail = (e) => (e.type === 'end' ? t(e.win ? 'pt.won' : 'pt.lost') + (e.kind ? ` (${e.kind})` : '') : Object.entries(e).filter(([k]) => k !== 't' && k !== 'type').map(([k, v]) => `${k}=${v}`).join(' '));

export function PlayLog({ log, class: c }) {
  const [kind, setKind] = useState('all'), list = useRef(null);
  const rows = LOG_KINDS[kind] ? log.filter((e) => LOG_KINDS[kind].includes(e.type)) : log;
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [rows.length]);
  return (
    <aside class={'pt-log ' + (c || '')} data-pt="log">
      <div class="pt-log-head"><b>{t('pt.log')}</b><Segmented value={kind} onChange={setKind} class="pt-log-filter" options={Object.keys(LOG_KINDS).map((k) => ({ value: k, label: t('pt.log.' + k) }))} /><span class="muted mono">{rows.length}</span></div>
      <div class="pt-log-list" ref={list}>
        {rows.length ? rows.map((e, i) => (
          <div class={'pt-log-row' + (e.type === 'end' ? (e.win ? ' win' : ' lose') : e.type === 'cta' ? ' cta' : '')} key={i} data-pt="log-row" data-type={e.type}><span class="mono muted">{(e.t / 1000).toFixed(2)}s</span><b>{e.type}</b><span class="muted ellipsis">{detail(e)}</span></div>
        )) : <div class="muted pt-log-empty">{t('pt.log.empty')}</div>}
      </div>
    </aside>
  );
}
