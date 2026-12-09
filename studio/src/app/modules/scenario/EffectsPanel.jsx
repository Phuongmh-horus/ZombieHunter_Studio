import { useEffect, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Button, Check, ColorField, Field, NumberField, Section, Segmented, Select, TextField } from '../../ui/kit.jsx';
import { hexToRgba, rgbaToHex } from '../../core/util.js';
import { VFX_USED } from '../../../game/engine/provider.js';
import { SOUNDS, SOUND_CLIPS } from '../../../game/engine/audio.js';
import { PARTICLE_LIFETIME } from '../../../game/effects.mjs';
import { MECHANICS } from '../../../game/sim/scenario.mjs';

const screenIds = ['zombieOutline', 'bossWarning', 'lowHp', 'playerHit', 'glass', 'shake'];
const fields = {
  opacity: [1, 0, 1, 0.05], duration: [0.5, 0.05, 5, 0.05], strength: [1, 0, 4, 0.1],
  scale: [1, 0.1, 4, 0.1], lifetime: [1, 0.05, 30, 0.05],
  volume: [1, 0, 2, 0.05], pitch: [1, 0.5, 2, 0.05], width: [1, 0.2, 4, 0.1], maxPerSecond: [0, 0, 30, 0.1],
};
const label = (id) => t('ef.item.' + id);
const clipLabel = (id) => id.replace(/-[\da-f]{6}$/i, '').replaceAll('_', ' ');

export function EffectsPanel() {
  const [group, setGroup] = useState('screen');
  const [picks, setPicks] = useState({ screen: 'zombieOutline', particles: VFX_USED[0], sounds: 'bossStinger' });
  const [sound, setSound] = useState(null);
  useEffect(() => () => sound?.pause(), [sound]);
  const level = editor.level;
  const id = picks[group], current = level.effects?.[group]?.[id] || {};
  const items = group === 'screen' ? screenIds : group === 'particles' ? [...VFX_USED, 'rocketExhaust'] : Object.keys(SOUNDS);
  const write = (value) => {
    const fx = editor.level.effects || {}, pool = { ...fx[group] };
    if (value) pool[id] = value; else delete pool[id];
    editor.patch('level', 'effects', { ...fx, [group]: pool }, { label: label(id) });
  };
  const set = (key, value) => write({ ...current, [key]: value });
  const number = (key, initial) => {
    const [fallback, min, max, step] = fields[key];
    return <Field label={t('ef.' + key)}><NumberField value={current[key] ?? initial ?? fallback} {...{ min, max, step }} precision={2} onChange={(v) => set(key, v)} /></Field>;
  };
  const hp = { ...MECHANICS.lowHp, ...level.mechanics?.lowHp };
  const clipId = current.clip || SOUNDS[id]?.clips[0];
  async function audition() {
    sound?.pause();
    const bank = editor.assets?.bank;
    if (!bank?.has('unity/audio.json')) return;
    const meta = await bank.json('unity/audio.json');
    const file = meta.clips.find((c) => c.id === clipId)?.tiers?.ad?.file;
    if (!file || !bank.has('unity/' + file)) return;
    const audio = new Audio(await bank.url('unity/' + file));
    audio.volume = Math.min(1, current.volume ?? SOUNDS[id].vol);
    audio.playbackRate = current.pitch ?? 1;
    setSound(audio);
    await audio.play().catch(() => {});
  }
  return <Section id="sc-effect-lab" title={t('sc.tab.effects')} icon="sparkle">
    <Segmented value={group} options={['screen', 'particles', 'sounds'].map((value) => ({ value, label: t('ef.' + value) }))} onChange={setGroup} />
    <Field label={t('ef.cue')}><Select value={id} options={items.map((value) => ({ value, label: label(value) }))} onChange={(value) => setPicks({ ...picks, [group]: value })} /></Field>
    {id !== 'shake' && <Check value={current.enabled ?? (id === 'lowHp' ? hp.enabled : group === 'sounds' ? SOUNDS[id].enabled ?? true : id !== 'bossWarning')} label={t('ef.enabled')} onChange={(v) => set('enabled', v)} />}
    {group === 'screen' && <>
      {id === 'bossWarning' && <>
        <Field label={t('ef.message')}><TextField value={current.text ?? ''} onChange={(v) => set('text', v)} /></Field>
        <Button size="sm" onClick={() => { setGroup('sounds'); setPicks({ ...picks, sounds: 'bossStinger' }); }}>{t('ef.bossSound')}</Button>
      </>}
      {id === 'lowHp' && <Button size="sm" onClick={() => { setGroup('sounds'); setPicks({ ...picks, sounds: 'lowHealth' }); }}>{t('ef.lowSound')}</Button>}
      {id === 'lowHp' && <Field label={t('ef.threshold')}><NumberField value={current.threshold ?? hp.pct} min={1} max={100} unit="%" onChange={(v) => set('threshold', v)} /></Field>}
      {['lowHp', 'playerHit', 'glass', 'zombieOutline'].includes(id) && number('opacity')}
      {id === 'zombieOutline' && <>
        <Field label={t('ef.color')}><ColorField value={hexToRgba(current.color || '#fd171e')} onChange={(c) => set('color', rgbaToHex(c))} /></Field>
        {number('width')}
      </>}
      {id === 'playerHit' && number('duration')}
      {id === 'shake' && number('strength')}
    </>}
    {group === 'particles' && <>
      {number('scale')}
      {id !== 'rocketExhaust' && <Check value={current.lifetime == null} label={t('ef.prefabLifetime')} onChange={(v) => {
        const next = { ...current };
        if (v) delete next.lifetime; else next.lifetime = PARTICLE_LIFETIME[id] ?? 1;
        write(next);
      }} />}
      {current.lifetime != null && number('lifetime')}
    </>}
    {group === 'sounds' && <>
      <Field label={t('ef.clip')}><Select value={current.clip || ''} options={[{ value: '', label: t('ef.sourceClip') }, ...SOUND_CLIPS.map((value) => ({ value, label: clipLabel(value) }))]} onChange={(v) => set('clip', v || undefined)} /></Field>
      {number('volume', SOUNDS[id].vol)}
      <Field label={t('ef.maxPerSecond')} hint={t('ef.maxPerSecond.hint')}><NumberField value={current.maxPerSecond ?? SOUNDS[id].rate ?? 0} min={0} max={30} step={0.1} precision={1} onChange={(v) => set('maxPerSecond', v)} /></Field>
      {number('pitch')}
      <Button size="sm" onClick={audition}>{t('ef.listen')}</Button>
    </>}
    <div class="sc-row">
      <Button size="sm" onClick={() => write(null)}>{t('ef.reset')}</Button>
      <Button size="sm" onClick={() => editor.run('playtest.toggle')}>{t('ef.playtest')}</Button>
    </div>
  </Section>;
}
