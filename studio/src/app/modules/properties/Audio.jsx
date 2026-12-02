// Audio section: settings.audio.{bgm, masterVolume, bgmVolume, sfxVolume}, an uploaded BGM (settings.audio.bgmData, 3 MB at most) and, for a game that declares
// GameAdapter.audioEvents, one volume per sound event (settings.audio.sfx[id], 0..1: the game multiplies it into that event's volume). Every edit is one undo step.
import { useMemo } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Field, Toggle, Slider, Button, IconButton } from '../../ui/kit.jsx';
import './strings.js';

export const MAX_BGM_BYTES = 3 * 1024 * 1024;               // the ad has a size budget
const label = () => t('pr.au.title');
const put = (path, v, co) => editor.patch('settings', path, v, { label: label(), coalesce: co || path });

const pickAudio = () => new Promise((ok) => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*'; inp.style.display = 'none'; inp.dataset.pr = 'bgm-file'; document.body.appendChild(inp);
  inp.onchange = () => { inp.remove(); ok(inp.files[0] || null); };
  inp.oncancel = () => { inp.remove(); ok(null); };
  inp.click();
});
const readUrl = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });
const tOr = (k, d) => { const s = t(k); return s === k ? d : s; };

/** the game's sound events (adapter.audioEvents): [{ id, label, volume? }], [] without the hook or when it throws */
function useAudioEvents() {
  const A = editor.adapter, compiled = editor.compiled;
  return useMemo(() => {
    if (!A || typeof A.audioEvents !== 'function') return [];
    try { const r = A.audioEvents(editor.assets && editor.assets.bank, compiled); return Array.isArray(r) ? r.filter((e) => e && e.id) : []; } catch (e) { console.warn('adapter.audioEvents', e); return []; }
  }, [A, A && A.audioEvents, compiled]);
}

export function AudioSection() {
  useTopic('settings');
  const a = (editor.settings && editor.settings.audio) || {}, events = useAudioEvents(), sfx = a.sfx || {};
  const importBgm = async () => {
    const f = await pickAudio(); if (!f) return;
    if (f.size > MAX_BGM_BYTES) { editor.toast(t('pr.au.import.big', { name: f.name }), { kind: 'error' }); return; }
    editor.patchMany('settings', { 'audio.bgmData': await readUrl(f), 'audio.bgmName': f.name, ...(a.bgm === false ? { 'audio.bgm': true } : {}) }, { label: label() });
    editor.toast(t('pr.au.import.ok', { name: f.name, kb: Math.round(f.size / 1024) }), { kind: 'success' });
  };
  const vol = (k) => <Slider min={0} max={1} step={0.05} value={a[k] ?? 1} onInput={(v) => put('audio.' + k, v)} />;
  const setSfx = (id, v) => { const n = { ...sfx }; if (v === undefined) delete n[id]; else n[id] = v; editor.patch('settings', 'audio.sfx', Object.keys(n).length ? n : undefined, { label: label(), coalesce: 'sfx.' + id }); };
  return (
    <div data-pr="audio">
      <Field label={t('pr.au.bgm')} tip={t('pr.au.bgm.tip')}><Toggle value={a.bgm !== false} onChange={(v) => put('audio.bgm', v)} /></Field>
      <Field label={t('pr.au.import')} tip={t('pr.au.import.tip')}>
        <div class="pr-row">
          <span class="mono hint ellipsis" data-pr="bgm-name">{a.bgmData ? (a.bgmName || 'BGM') + ' · ' + Math.round(a.bgmData.length * 0.75 / 1024) + ' KB' : '—'}</span>
          <Button size="sm" icon="upload" onClick={importBgm} data-pr="bgm-import">{t('pr.au.import.btn')}</Button>
          {a.bgmData && <IconButton icon="trash" size="sm" onClick={() => editor.patchMany('settings', { 'audio.bgmData': undefined, 'audio.bgmName': undefined }, { label: label() })} data-pr="bgm-clear" />}
        </div>
      </Field>
      <Field label={t('pr.au.master')}>{vol('masterVolume')}</Field>
      <Field label={t('pr.au.bgmVol')}>{vol('bgmVolume')}</Field>
      <Field label={t('pr.au.sfxVol')}>{vol('sfxVolume')}</Field>
      {events.length > 0 && <div class="pr-sfx" data-pr="sfx">
        <div class="pr-sub">{t('pr.au.sfx.title')}</div>
        <div class="hint">{t('pr.au.sfx.hint')}</div>
        {events.map((e) => (
          <Field key={e.id} label={tOr(e.label, e.label || e.id)}>
            <div class="pr-row" data-pr-sfx={e.id}>
              <Slider min={0} max={1} step={0.05} value={sfx[e.id] ?? 1} onInput={(v) => setSfx(e.id, v)} />
              <IconButton icon="restart" size="sm" tip={t('pr.au.sfx.reset')} disabled={sfx[e.id] === undefined} onClick={() => setSfx(e.id, undefined)} />
            </div>
          </Field>
        ))}
      </div>}
    </div>
  );
}
