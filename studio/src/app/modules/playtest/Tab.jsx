// PlayTestScene: the real ad runtime in a dock panel (default dock: left), so the stage can be edited and played side by side. It rebuilds (debounced) from a COPY
// of the level on level / settings / asset edits; a path in adapter.liveSettingPaths goes to game.setLiveSettings first (see host.js).
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { useTopic } from '../../core/hooks.js';
import { Button, IconButton, Select } from '../../ui/kit.jsx';
import { layout } from '../../shell/layout/store.js';
import { TAB_FRAMES, SPEEDS } from './host.js';
import { ROOT, isCopy, camOf, setCam, cloneInst, hudOf, setHud } from './insts.js';
import { DeviceStage, PlayLog, usePlayable } from './Stage.jsx';
import { DEVICES, SCALES, deviceOf, deviceView } from './devices.mjs';

// device mode prefs of the first tab (frame, orientation, scale, cutout, safe area): a studio preference, never part of the project
const PREF = 'templateproject.playtest.device.v1';
const loadPref = () => { try { return { frame: '9:16', orient: 'portrait', scale: 'fit', cut: true, safe: true, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch (e) { return { frame: '9:16', orient: 'portrait', scale: 'fit', cut: true, safe: true }; } };
const savePref = (p) => { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch (e) { /* private mode */ } };
// "show it on a device" (Scene camera preview): also for a tab that mounts after the event (the panel opens lazily) -> the stored pref
const deviceFrame = (d, cur) => 'dev:' + ((d && d.id) || (String(cur).startsWith('dev:') ? cur.slice(4) : 'pixel-7'));
editor.on('playtest.device', (d) => { const p = loadPref(); savePref({ ...p, frame: deviceFrame(d, p.frame) }); });

/** `inst` = the instance id: 'playtest' (the first) or a copy 'playtest@2' (always muted). The camera list comes from the service `ve.cams` (video editor module): [{ id, name }] */
export function PlayTestScene({ inst = ROOT }) {
  useTopic('ve', 'services', 'role');
  const { box, host, state } = usePlayable({ kind: 'tab', inst, muted: true, watch: true, camId: camOf(inst) });
  const copy = isCopy(inst), [hud, setHudOn] = useState(hudOf(inst));
  const [pref, setPrefState] = useState(() => (inst === ROOT ? loadPref() : { ...loadPref(), frame: '9:16' }));
  const setPref = (p) => setPrefState((o) => { const n = { ...o, ...p }; if (inst === ROOT) savePref(n); return n; });
  const frame = TAB_FRAMES.some((f) => f[0] === pref.frame) || deviceOf(String(pref.frame).slice(4)) ? pref.frame : '9:16', setFrame = (v) => setPref({ frame: v });
  const dev = String(frame).startsWith('dev:') ? deviceOf(frame.slice(4)) : null;
  const device = dev ? { view: deviceView(dev, pref.orient), scale: pref.scale, cut: pref.cut, safe: pref.safe } : null;
  useEffect(() => (inst === ROOT ? editor.on('playtest.device', (d) => setPrefState((o) => ({ ...o, frame: deviceFrame(d, o.frame) }))) : undefined), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const [muted, setMuted] = useState(true), [bot, setBot] = useState(false), [speed, setSpeed] = useState(1), [log, setLog] = useState(false);
  const cams = editor.service('ve.cams'), list = cams ? cams() : [], camId = list.some((c) => c.id === camOf(inst)) ? camOf(inst) : 'c1';
  useEffect(() => { if (host.camId !== camId) { host.camId = camId; host.build(); } }, [camId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setMuted(muted); }, [muted]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setBot(bot); }, [bot]);                // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!copy) host.setSpeed(speed); }, [speed]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = state.error || (state.info ? t(state.info.key, state.info.params) : '');
  return (
    <aside class="pt-tab" data-pt="tab" data-inst={inst}>
      <div class="pt-tab-bar">
        <span data-pt="frame" title={t('pt.frame')}><Select value={frame} onChange={setFrame} options={[...TAB_FRAMES.map(([v]) => ({ value: v, label: v === 'free' ? t('pt.frame.freeShort') : v })), { value: '-', label: '── ' + t('pt.dev.group') + ' ──', disabled: true }, ...DEVICES.map((d) => ({ value: 'dev:' + d.id, label: `${d.name} · ${d.w}×${d.h}` }))]} /></span>
        {dev && <>
          <IconButton icon="rotate" size="sm" on={pref.orient === 'landscape'} tip={t('pt.dev.rotate')} onClick={() => setPref({ orient: pref.orient === 'landscape' ? 'portrait' : 'landscape' })} data-pt="dev-rotate" />
          <span data-pt="dev-scale" title={t('pt.dev.scale')}><Select value={pref.scale} onChange={(v) => setPref({ scale: v === 'fit' ? 'fit' : Number(v) })} options={SCALES.map((v) => ({ value: v, label: v === 'fit' ? t('pt.dev.fit') : Math.round(v * 100) + '%' }))} /></span>
          <Button size="sm" variant="ghost" icon="phone" on={pref.cut} disabled={!device.view.cut} onClick={() => setPref({ cut: !pref.cut })} tip={t('pt.dev.cut.tip')} data-pt="dev-cut">{t('pt.dev.cut')}</Button>
          <Button size="sm" variant="ghost" icon="crop" on={pref.safe} onClick={() => setPref({ safe: !pref.safe })} tip={t('pt.dev.safe.tip')} data-pt="dev-safe">{t('pt.dev.safe')}</Button>
        </>}
        {!copy && <span data-pt="speed" title={t('pt.speed')}><Select value={speed} onChange={(v) => setSpeed(Number(v))} options={SPEEDS.map((v) => ({ value: v, label: v + '×' }))} /></span>}
        {list.length > 0 && <span data-pt="camera"><Select value={camId} options={list.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => { setCam(inst, v); editor.emit('ve'); }} /></span>}
        {copy && <Button size="sm" variant="ghost" icon="eye" on={hud} onClick={() => { setHud(inst, !hud); setHudOn(!hud); host.setHud(!hud); }} tip={t('pt.hud.tip')} data-pt="hud">{t('pt.hud')}</Button>}
        <IconButton icon="duplicate" size="sm" tip={t('pt.dup')} onClick={() => { if (!cloneInst(inst)) editor.toast(t('pt.dup.max'), { kind: 'warning' }); }} data-pt="dup" />
        <div class="grow" />
        {isCopy(inst) && <IconButton icon="x" size="sm" tip={t('common.close')} onClick={() => layout.close(inst)} data-pt="close-inst" />}
        <IconButton icon="restart" size="sm" tip={t('pt.restart')} onClick={() => host.restart()} data-pt="restart" />
        {!isCopy(inst) && <IconButton icon={muted ? 'mute' : 'volume'} size="sm" on={muted} tip={t(muted ? 'pt.unmute' : 'pt.mute')} onClick={() => setMuted(!muted)} data-pt="mute" />}
        {!copy && <Button size="sm" variant="ghost" icon="target" on={bot} onClick={() => setBot(!bot)} data-pt="bot">{t('pt.bot')}</Button>}
        {!copy && <IconButton icon="file" size="sm" on={log} tip={t('pt.log')} onClick={() => setLog(!log)} data-pt="log-toggle" badge={state.log.length || null} />}
      </div>
      <DeviceStage host={host} box={box} kind="tab" inst={inst} ar={dev ? device.view.w / device.view.h : TAB_FRAMES.find((f) => f[0] === frame)[1]} frame={frame} pad={24} loading={state.loading} device={device} />
      {log && <PlayLog log={state.log} class="pt-tab-log" />}
      {info && <div class="pt-tab-info" data-pt="info">{info}</div>}
    </aside>
  );
}
