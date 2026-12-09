// Play test popup (top-bar "Chơi thử", P / F5): the real ad runtime in a device frame, full screen. Restart, mute, 0.25x slow motion, bot, four frames,
// the stats bar (adapter.playtestStats) and the log of the run. ad.tracking.preview on: the events also go to the analytics backend as <creativeId>_preview.
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { hasString, t } from '../../core/i18n.js';
import { Button, IconButton, Segmented } from '../../ui/kit.jsx';
import { Icon } from '../../ui/icons.jsx';
import { FRAMES } from './host.js';
import { DeviceStage, usePlayable } from './Stage.jsx';

const detail = (e) => Object.entries(e).filter(([k]) => k !== 't' && k !== 'type').map(([k, v]) => `${k}=${v}`).join(' ');

export function Popup({ close }) {
  const { box, host, state } = usePlayable({ kind: 'popup', track: true });
  const [frame, setFrame] = useState('9:16'), [muted, setMuted] = useState(false), [slow, setSlow] = useState(false), [bot, setBot] = useState(false), [stats, setStats] = useState(null);
  const logRef = useRef(null);
  const ar = FRAMES.find((f) => f[0] === frame)[1];
  const restart = () => host.build();

  useEffect(() => {
    const key = (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'p' || k === 'f5') close(); else if (k === 'r') restart(); else if (k === 'm') setMuted((m) => !m); else if (k === 's') setSlow((s) => !s); else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener('keydown', key, true);
    const h = setInterval(() => setStats(host.stats()), 200);
    return () => { removeEventListener('keydown', key, true); clearInterval(h); };
  }, []);                                                       // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setMuted(muted); }, [muted]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setSpeed(slow ? 0.25 : 1); }, [slow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setBot(bot); }, [bot]);                // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [state.log.length]);

  const info = state.error || (state.info ? t(state.info.key, state.info.params) : '');
  return (
    <div class="pt-pop" data-pt="popup">
      <div class="pt-bar">
        <Icon name="play" size={16} /><b>{t('pt.title')}</b><span class="muted ellipsis">{editor.levelName} · {t('pt.sub')}</span>
        <div class="grow" />
        <Segmented value={frame} onChange={setFrame} options={FRAMES.map(([v, , icon, tip]) => ({ value: v, label: v, icon, tip: t(tip) }))} />
        <div class="divider v" />
        <Button size="sm" icon="restart" onClick={restart} tip={t('pt.restart')} kbd="r" data-pt="restart">{t('pt.restart')}</Button>
        <IconButton icon={muted ? 'mute' : 'volume'} size="sm" on={muted} tip={t(muted ? 'pt.unmute' : 'pt.mute')} kbd="m" onClick={() => setMuted(!muted)} data-pt="mute" />
        <Button size="sm" variant="ghost" icon="clock" on={slow} onClick={() => setSlow(!slow)} tip={t('pt.slow')} kbd="s" data-pt="slow">0.25×</Button>
        <Button size="sm" variant="ghost" icon="target" on={bot} onClick={() => setBot(!bot)} data-pt="bot">{t('pt.bot')}</Button>
        <IconButton icon="x" onClick={() => close()} tip={t('pt.close')} kbd="esc" data-pt="close" />
      </div>
      <div class="pt-main">
        <DeviceStage host={host} box={box} kind="popup" ar={ar} frame={frame} loading={state.loading} />
        <aside class="pt-log" data-pt="log">
          <div class="pt-log-head"><b>{t('pt.log')}</b><span class="muted mono">{state.log.length}</span></div>
          <div class="pt-log-list" ref={logRef}>
            {state.log.length ? state.log.map((e, i) => (
              <div class="pt-log-row" key={i} data-pt="log-row" data-type={e.type}><span class="mono muted">{(e.t / 1000).toFixed(2)}s</span><b>{hasString('pt.event.' + e.type) ? t('pt.event.' + e.type) : e.type}</b><span class="muted ellipsis">{detail(e)}</span></div>
            )) : <div class="muted pt-log-empty">{t('pt.log.empty')}</div>}
          </div>
        </aside>
      </div>
      <div class="pt-stats" data-pt="stats">
        {stats ? stats.map((s, i) => <span key={i}>{s.icon && <Icon name={s.icon} size={13} />}{s.label} <b class="mono">{s.value}</b></span>) : <span class="muted">{t('pt.loading')}</span>}
        <div class="grow" />
        {info ? <b class="pt-info" data-pt="info">{info}</b> : <span class="muted">{t('pt.hint')}</span>}
      </div>
    </div>
  );
}
