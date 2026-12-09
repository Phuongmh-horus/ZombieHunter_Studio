// "Preview" tab: the exported HTML of the selected network, running in a sandboxed iframe inside a device frame (portrait / landscape), with reload, mute, poster capture and the ad log.
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Segmented, Spinner } from '../../ui/kit.jsx';
import * as S from './store.js';
import { rowOf } from './NetworkTab.jsx';

export const FRAMES = [
  { id: 'phone-p', w: 360, h: 640, tablet: false, icon: 'phone' },
  { id: 'phone-l', w: 640, h: 360, tablet: false, icon: 'phoneLand' },
  { id: 'tablet-p', w: 480, h: 640, tablet: true, icon: 'tablet' },
  { id: 'tablet-l', w: 640, h: 480, tablet: true, icon: 'monitor' },
];

function useBox(ref) {
  const [box, setBox] = useState({ w: 640, h: 560 });
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null;
    if (ro) ro.observe(el);
    return () => ro && ro.disconnect();
  }, []);                                                                  // eslint-disable-line react-hooks/exhaustive-deps
  return box;
}

const evText = (e) => { const { t: _t, type, ...rest } = e; const r = Object.keys(rest).length ? ' ' + JSON.stringify(rest) : ''; return `${type}${r}`.slice(0, 160); };

export function PreviewTab() {
  const net = S.selectedNetwork();
  const n = rowOf(net);
  const [frameId, setFrame] = useState('phone-p');
  const [muted, setMuted] = useState(true);
  const [reload, setReload] = useState(0);
  const [info, setInfo] = useState({ status: 'wait', log: [] });
  const boxRef = useRef(null), ifr = useRef(null), mutedRef = useRef(muted);
  mutedRef.current = muted;
  const box = useBox(boxRef);
  const frame = FRAMES.find((f) => f.id === frameId) || FRAMES[0];
  const key = S.inputKey(net);
  const html = S.state.html && S.state.html.network === net ? S.state.html : null;
  const e = S.entryOf(net);

  // build (or reuse) the exported file of this network for the current inputs
  useEffect(() => { S.measure(net, { keepHtml: true }); }, [net, key]);

  // srcdoc (not a blob URL): the studio is opened from file:// where the origin is opaque, and only a srcdoc frame inherits it, so the studio can read window.__playable of the preview
  // ad.tracking.preview off (default): the preview runs the exported file with its tracking config renamed, so studio sessions never reach the analytics backend
  const trackPreview = !!(editor.ad.tracking && editor.ad.tracking.preview);
  const tracked = !!html && html.text.includes('window.__PLAYABLE_TRACKING__=');
  // ...and when it does send, creative_id gets '_preview' so the backend can tell studio sessions from real ads
  const doc = !html ? null : !tracked ? html.text : !trackPreview ? html.text.replace('window.__PLAYABLE_TRACKING__=', 'window.__PLAYABLE_TRACKING_OFF__=')
    : html.text.replace(/(window\.__PLAYABLE_TRACKING__=\{[^<]*?"creativeId":")([^"]*)"/, (m0, a, id) => `${a}${id.slice(0, 92)}_preview"`);
  const frameKey = `${html ? html.key : ''}#${reload}`;

  useEffect(() => { S.state.previewWin = () => (ifr.current ? ifr.current.contentWindow : null); return () => { S.state.previewWin = null; }; }, []);

  // poll the ad handle (window.__playable): status + event log; apply the mute choice once the game exists
  useEffect(() => {
    if (!doc) { setInfo({ status: 'wait', log: [] }); return undefined; }
    let last = '', applied = false;
    const tick = () => {
      let st = 'wait', log = [];
      try {
        const w = ifr.current && ifr.current.contentWindow, p = w && w.__playable;
        if (p) {
          st = p.status || 'loading'; log = (p.events || []).slice(-80);
          if (p.game && !applied) { applied = true; setGameMute(p.game, mutedRef.current); }
        }
      } catch (err) { st = 'error'; }
      const sig = `${st}|${log.length}`;
      if (sig !== last) { last = sig; setInfo({ status: st, log }); }
    };
    const h = setInterval(tick, 400); tick();
    return () => clearInterval(h);
  }, [frameKey, !!doc]);                                                   // eslint-disable-line react-hooks/exhaustive-deps

  const setGameMute = (g, m) => { try { g.audio && g.audio.setMuted && g.audio.setMuted(m); g.ui && g.ui.setMuted && g.ui.setMuted(m); } catch (err) { /* the game decides */ } };
  const toggleMute = () => {
    const m = !muted; setMuted(m);
    try { const p = ifr.current && ifr.current.contentWindow && ifr.current.contentWindow.__playable; if (p && p.game) setGameMute(p.game, m); } catch (err) { /* ignore */ }
  };

  const s = Math.min(1, (box.w - 28) / (frame.w + 26), (box.h - 28) / (frame.h + 26));
  const busy = !html && (!e || e.status === 'running');
  const failed = !html && e && e.status === 'error';
  const capture = () => { const u = S.capturePoster(); if (!u) { editor.toast(t('pub.ad.poster.fail'), { kind: 'warning' }); return; } S.setPoster(u); editor.toast(t('pub.ad.poster.done', { size: `${Math.round(u.length / 1024)} KB` }), { kind: 'success' }); };
  const ctaLog = info.log.filter((x) => /cta/i.test(x.type));

  return (
    <div class="pb-pane" data-tab="preview">
      <div class="pb-row sp">
        <div><b>{t('pub.prev.title')}</b> <span class="pb-sub">{t('pub.prev.sub')}</span></div>
        <div class="pb-row">
          <Segmented value={frameId} onChange={setFrame} options={FRAMES.map((f) => ({ value: f.id, icon: f.icon, label: '', tip: t(`pub.prev.frame.${f.id}`) }))} />
          <Button size="sm" icon="restart" onClick={() => setReload(reload + 1)} disabled={!html}>{t('pub.prev.reload')}</Button>
          <Button size="sm" icon={muted ? 'mute' : 'volume'} on={!muted} onClick={toggleMute} data-pb="mute">{muted ? t('pub.prev.unmute') : t('pub.prev.mute')}</Button>
          <Button size="sm" icon="camera" onClick={capture} disabled={!html}>{t('pub.prev.capture')}</Button>
        </div>
      </div>
      <div class="pb-prev">
        <div class="pb-stagebox" ref={boxRef} data-pb="stage">
          <div class={`pb-device${frame.tablet ? ' tablet' : ''}`} data-frame={frame.id} style={{ width: frame.w + 24 + (frame.tablet ? 4 : 0), height: frame.h + 24 + (frame.tablet ? 4 : 0), transform: `scale(${s})` }}>
            {doc && <iframe key={frameKey} ref={ifr} title={t('pub.tab.preview')} sandbox="allow-scripts allow-same-origin" srcdoc={doc} data-pb="frame" />}
            {(busy || failed || (doc && info.status === 'wait')) && <div class="pb-wait">{failed ? <><Icon name="xCircle" size={18} />{t('pub.prev.noFile')}</> : <><Spinner size={16} />{t('pub.prev.wait')}</>}</div>}
          </div>
        </div>
        <div class="side">
          <div class="pb-card">
            <h3>{t('pub.prev.log')}</h3>
            <div class="pb-sub" data-pb="status">{t('pub.prev.status', { s: info.status })}</div>
            {tracked && <div class="pb-sub" data-pb="prev-tracking">{t(trackPreview ? 'pub.prev.track.on' : 'pub.prev.track.off')}</div>}
            <div class="pb-log" data-pb="log">
              {info.log.length === 0 ? <span class="pb-sub">{t('pub.prev.log.empty')}</span> : info.log.map((x, i) => <div key={i} class={/cta/i.test(x.type) ? 'cta' : /error|fail/i.test(x.type) ? 'err' : ''}><span class="t">{(x.t / 1000).toFixed(1)}</span><span>{evText(x)}</span></div>)}
            </div>
            {ctaLog.length > 0 && <div class="pb-note warn" data-pb="cta-count">{t('pub.prev.cta', { source: ctaLog[ctaLog.length - 1].source || ctaLog[ctaLog.length - 1].type, url: ctaLog[ctaLog.length - 1].url || `x${ctaLog.length}` })}</div>}
          </div>
          <div class="pb-note">{t('pub.prev.note')}</div>
          {n.preview.length > 0 && <div class="pb-card"><h3>{t('pub.previewTools')}</h3><ul class="pb-list">{n.preview.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        </div>
      </div>
    </div>
  );
}
