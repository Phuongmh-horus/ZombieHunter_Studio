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

/** `inst` = the instance id: 'playtest' (the first) or a copy 'playtest@2' (always muted). The camera list comes from the service `ve.cams` (video editor module): [{ id, name }] */
export function PlayTestScene({ inst = ROOT }) {
  useTopic('ve', 'services');
  const { box, host, state } = usePlayable({ kind: 'tab', inst, muted: true, watch: true, camId: camOf(inst) });
  const copy = isCopy(inst), [hud, setHudOn] = useState(hudOf(inst));
  const [muted, setMuted] = useState(true), [bot, setBot] = useState(false), [frame, setFrame] = useState('9:16'), [speed, setSpeed] = useState(1), [log, setLog] = useState(false);
  const cams = editor.service('ve.cams'), list = cams ? cams() : [], camId = list.some((c) => c.id === camOf(inst)) ? camOf(inst) : 'c1';
  useEffect(() => { if (host.camId !== camId) { host.camId = camId; host.build(); } }, [camId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setMuted(muted); }, [muted]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { host.setBot(bot); }, [bot]);                // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!copy) host.setSpeed(speed); }, [speed]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = state.error || (state.info ? t(state.info.key, state.info.params) : '');
  return (
    <aside class="pt-tab" data-pt="tab" data-inst={inst}>
      <div class="pt-tab-bar">
        <span data-pt="frame" title={t('pt.frame')}><Select value={frame} onChange={setFrame} options={TAB_FRAMES.map(([v]) => ({ value: v, label: v === 'free' ? t('pt.frame.freeShort') : v }))} /></span>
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
      <DeviceStage host={host} box={box} kind="tab" inst={inst} ar={TAB_FRAMES.find((f) => f[0] === frame)[1]} frame={frame} pad={24} loading={state.loading} />
      {log && <PlayLog log={state.log} class="pt-tab-log" />}
      {info && <div class="pt-tab-info" data-pt="info">{info}</div>}
    </aside>
  );
}
