// "Ad" tab: store links, orientation, CTA behaviour, end-card texts, poster, balance knobs (settings.game) and the length presets. Every value lives in editor.ad / editor.settings (undoable).
import { useRef } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t, getLang } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Field, Segmented, Toggle, NumberField, TextField, Spinner } from '../../ui/kit.jsx';
import { GAME_KNOBS, AD_LENGTHS, STORE_DEFAULTS, isIosPlaceholder } from '../../../export/presets.js';
import { formatBytes } from '../../../export/report.js';
import * as S from './store.js';
import { Tag } from './parts.jsx';
import { rowOf } from './NetworkTab.jsx';

const setAd = (path, v, label) => editor.patch('ad', path, v, { label: label || `Ad ${path}`, coalesce: `pb:${path}` });
const setSettings = (path, v, label) => editor.patch('settings', path, v, { label: label || `Settings ${path}`, coalesce: `pb:${path}` });
const URL_OK = /^(https?:\/\/|market:\/\/|itms-apps:\/\/|itms-appss:\/\/)/i;
const TEXT_KEYS = [['cta', 'pub.ad.text.cta'], ['win', 'pub.ad.text.win'], ['lose', 'pub.ad.text.lose'], ['timeUp', 'pub.ad.text.timeUp'], ['retry', 'pub.ad.text.retry'], ['tapToPlay', 'pub.ad.text.tap']];
// default HUD texts come from the game (optional GameAdapter.hudStrings = { en: {key: text}, vi: {...} })
const hudDefault = (lang, key) => { const D = editor.adapter && editor.adapter.hudStrings; return (D && D[lang] && D[lang][key]) || (D && D.en && D.en[key]) || ''; };

function StoreLinks() {
  const ad = S.effectiveAd(), raw = editor.ad.storeUrls || {};
  const rows = [['android', 'pub.ad.android'], ['ios', 'pub.ad.ios'], ['default', 'pub.ad.default']];
  return (
    <div class="pb-card" data-pb="store">
      <h3>{t('pub.ad.store')}</h3>
      <div class="pb-fields">
        {rows.map(([k, label]) => {
          const v = ad.storeUrls[k];
          const flag = k === 'ios' && isIosPlaceholder(v);
          const bad = v && !URL_OK.test(v);
          const isDefault = !raw[k] || raw[k] === STORE_DEFAULTS[k];
          return (
            <div key={k} class={flag || bad ? 'pb-url flag' : 'pb-url'} data-pb={`url-${k}`}>
              <Field label={t(label)}>
                <TextField mono value={v} onChange={(x) => setAd(`storeUrls.${k}`, x.trim(), `Store link ${k}`)} invalid={flag || bad} />
                {!isDefault || raw[k] ? <Button size="sm" variant="ghost" icon="restart" tip={t('pub.ad.useDefault')} onClick={() => setAd(`storeUrls.${k}`, '', `Store link ${k}`)} /> : null}
              </Field>
              {flag && <div class="pb-flag" data-pb="ios-flag"><Icon name="alert" size={14} />{t('pub.ad.ios.placeholder')}</div>}
              {bad && <div class="pb-flag"><Icon name="xCircle" size={14} />{t('pub.ad.url.invalid')}</div>}
              {k === 'android' && !bad && v === STORE_DEFAULTS.android && <div class="pb-sub" style="padding-left:160px">{t('pub.ad.android.ok')}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Behaviour() {
  const net = S.selectedNetwork();
  const n = rowOf(net);
  const generic = net === 'generic';
  const a = editor.ad, st = editor.settings || {};
  const autoOn = (a.autoCtaAfterSeconds > 0) || a.ctaOnFirstEnd || (a.maxInteractionsBeforeCta > 0);
  const ui = st.ui || {};
  return (
    <div class="pb-card" data-pb="behaviour">
      <h3>{t('pub.ad.cta')}</h3>
      <div class="pb-fields">
        <Field label={t('pub.ad.orientation')}>
          <Segmented value={a.orientation || 'auto'} onChange={(v) => setAd('orientation', v, 'Orientation')} options={['auto', 'portrait', 'landscape'].map((v) => ({ value: v, label: t(`pub.ad.orient.${v}`), icon: v === 'portrait' ? 'phone' : v === 'landscape' ? 'phoneLand' : 'rotate' }))} />
        </Field>
        <div class="pb-sub pb-hint">{t('pub.ad.orient.tip')}</div>
        <Field label={t('pub.ad.lang')}>
          <Segmented value={ui.lang || 'en'} onChange={(v) => setSettings('ui.lang', v, 'Ad language')} options={[{ value: 'en', label: 'English' }, { value: 'vi', label: 'Tiếng Việt' }]} />
        </Field>
        <Field label={t('pub.ad.cta.persistent')}><Toggle value={ui.cta ? ui.cta.persistent !== false : true} onChange={(v) => setSettings('ui.cta.persistent', v, 'Persistent CTA')} /></Field>
        <Field label={t('pub.ad.cta.endcard')}><NumberField value={st.endCardDelay ?? 0.4} min={0} max={30} step={0.1} precision={1} unit="s" onChange={(v) => setSettings('endCardDelay', v, 'End-card delay')} /></Field>
        <div class="pb-sub pb-hint">{t('pub.ad.cta.endcard.tip')}</div>
        <div data-pb="timecap"><Field label={t('pub.ad.timecap')}><NumberField value={a.endCardAfterSeconds || 0} min={0} max={600} step={1} unit="s" onChange={(v) => setAd('endCardAfterSeconds', v, 'Time cap')} /></Field></div>
        <div class="pb-sub pb-hint">{t('pub.ad.timecap.tip')}</div>
        <div class="pb-note" style="display:flex;flex-direction:column;gap:8px" data-pb="auto-cta">
          <b>{t('pub.ad.cta.autoGroup')}</b>
          <Field label={t('pub.ad.cta.auto')}><NumberField value={a.autoCtaAfterSeconds || 0} min={0} max={600} step={1} unit="s" disabled={!generic} onChange={(v) => setAd('autoCtaAfterSeconds', v, 'Auto CTA seconds')} /></Field>
          <Field label={t('pub.ad.cta.onEnd')}><Toggle value={!!a.ctaOnFirstEnd} disabled={!generic} onChange={(v) => setAd('ctaOnFirstEnd', v, 'Auto CTA at end')} /></Field>
          <Field label={t('pub.ad.cta.interactions')}><NumberField value={a.maxInteractionsBeforeCta || 0} min={0} max={100} step={1} disabled={!generic} onChange={(v) => setAd('maxInteractionsBeforeCta', v, 'Auto CTA taps')} /></Field>
          {!generic && <div class="pb-sub">{t('pub.ad.cta.autoOnly')}</div>}
          {!generic && autoOn && <div class="pb-flag" data-pb="auto-blocked"><Icon name="alert" size={14} />{n.autoRedirect === 'forbidden' ? t('pub.ad.cta.autoBlocked') : t('pub.auto.discouraged')}</div>}
        </div>
        <Field label={t('pub.ad.audio')}>
          <label class="check"><Toggle value={(st.audio || {}).enabled !== false} onChange={(v) => setSettings('audio.enabled', v, 'Sound')} /> {t('pub.ad.audio.sfx')}</label>
          <label class="check"><Toggle value={(st.audio || {}).bgm !== false} disabled={(st.audio || {}).enabled === false} onChange={(v) => setSettings('audio.bgm', v, 'BGM')} /> {t('pub.ad.audio.bgm')}</label>
        </Field>
        <div class="pb-sub pb-hint">{t('pub.ad.audio.tip')}</div>
      </div>
    </div>
  );
}

function EndCardTexts() {
  const texts = editor.ad.texts || {};
  const set = (lang, key, v) => {
    const cur = { ...(texts[lang] || {}) };
    if (v && v.trim()) cur[key] = v.trim(); else delete cur[key];
    editor.patch('ad', `texts.${lang}`, cur, { label: 'End-card text', coalesce: `pb:texts.${lang}.${key}` });
  };
  return (
    <div class="pb-card" data-pb="texts">
      <h3>{t('pub.ad.texts')}</h3>
      <div class="pb-texts">
        {['vi', 'en'].map((lang) => (
          <div key={lang} data-lang={lang}>
            <h4>{t(`pub.ad.texts.${lang}`)}</h4>
            {TEXT_KEYS.map(([k, label]) => (
              <Field key={k} stack label={t(label)}><TextField value={(texts[lang] || {})[k] || ''} placeholder={hudDefault(lang, k)} onChange={(v) => set(lang, k, v)} /></Field>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Poster() {
  const fileRef = useRef(null);
  const poster = editor.ad.poster;
  const done = (url) => { if (!url) { editor.toast(t('pub.ad.poster.fail'), { kind: 'warning' }); return; } S.setPoster(url); editor.toast(t('pub.ad.poster.done', { size: formatBytes(url.length) }), { kind: 'success' }); };
  const onFile = (e) => {
    const f = e.currentTarget.files && e.currentTarget.files[0]; e.currentTarget.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { try { done(S.posterFrom(img)); } finally { URL.revokeObjectURL(url); } };
    img.onerror = () => { URL.revokeObjectURL(url); done(null); };
    img.src = url;
  };
  return (
    <div class="pb-card" data-pb="poster">
      <h3>{t('pub.ad.poster')}</h3>
      <div class="pb-poster">
        <div class="pic" style={poster ? { backgroundImage: `url(${poster})`, borderStyle: 'solid' } : null}>{!poster && <Icon name="image" size={26} />}</div>
        <div class="pb-fields" style="flex:1;min-width:220px">
          <div class="pb-sub">{poster ? t('pub.ad.poster.size', { size: formatBytes(poster.length) }) : t('pub.ad.poster.none')}</div>
          <div class="pb-row">
            <Button size="sm" icon="camera" onClick={() => done(S.capturePoster())}>{t('pub.ad.poster.capture')}</Button>
            <Button size="sm" icon="upload" onClick={() => fileRef.current && fileRef.current.click()}>{t('pub.ad.poster.upload')}</Button>
            {poster && <Button size="sm" variant="ghost" icon="trash" onClick={() => S.setPoster(null)}>{t('pub.ad.poster.clear')}</Button>}
            <input ref={fileRef} type="file" accept="image/*" style="display:none" onChange={onFile} data-pb="poster-file" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Knobs() {
  const g = S.effectiveGame(), over = (editor.settings && editor.settings.game) || {};
  const li = S.state.lenInfo;
  const cap = Number(editor.ad.endCardAfterSeconds) || 0;
  // feature 022: say what the measured completion time means for the time cap the length button wrote (or the designer typed)
  const capNote = li && !li.running && li.measured && li.seconds > 0
    ? (cap > 0 ? (li.seconds > cap ? { kind: 'late', text: t('pub.len.capnote', { s: Math.round(li.seconds), cap: Math.round(cap) }) } : null) : { kind: 'off', text: t('pub.len.capoff', { s: Math.round(li.seconds) }) })
    : null;
  const setKnob = (k, v) => editor.patch('settings', `game.${k}`, v, { label: `Ad ${k}`, coalesce: `pb:game.${k}` });
  const clearKnob = (k) => { const cur = { ...over }; delete cur[k]; editor.patch('settings', 'game', cur, { label: `Reset ${k}` }); };
  const auto = g.autoTap || { enabled: false, interval: 0.4 };
  return (
    <div class="pb-card" data-pb="knobs">
      <h3>{t('pub.ad.game')}<span class="grow" />{S.state.lenBusy && <Spinner size={13} />}</h3>
      <div class="pb-sub">{t('pub.ad.game.sub')}</div>
      <div class="pb-lens" data-pb="lengths">
        <span class="pb-sub">{t('pub.len')}</span>
        {AD_LENGTHS.map((l) => (
          <button type="button" key={l.id} class={`pb-len${li && li.id === l.id && !li.running ? ' on' : ''}`} aria-disabled={S.state.lenBusy || !S.hasLevel()} data-len={l.id} onClick={() => S.applyLengthPreset(l.id)}>
            <b>{t(l.key)}</b>
            <span>{li && li.id === l.id ? (li.running ? t('pub.len.running') : li.measured ? t('pub.len.measured', { s: Math.round(li.seconds), tier: li.tier || 'regular' }) : t('pub.len.estimate')) : ' '}</span>
          </button>
        ))}
        <Button size="sm" variant="ghost" icon="restart" onClick={() => { editor.patch('settings', 'game', {}, { label: 'Ad balance: default' }); S.state.lenInfo = null; }}>{t('pub.len.preset')}</Button>
      </div>
      {capNote && <div class={`pb-note${capNote.kind === 'late' ? ' warn' : ''}`} data-pb="cap-note" data-kind={capNote.kind}><Icon name="info" size={14} /> {capNote.text}</div>}
      <div class="pb-knobs">
        {GAME_KNOBS.map((k) => {
          const val = g[k.key] === undefined ? k.def : g[k.key];
          const ov = over[k.key] !== undefined;
          return (
            <Field key={k.key} label={t(k.label)} tip={t(k.tip)}>
              <NumberField value={val == null ? '' : val} min={k.min} max={k.max} step={k.step} onChange={(v) => setKnob(k.key, k.nullable && (v === '' || v == null) ? null : v)} />
              {ov ? <Button size="sm" variant="ghost" icon="restart" tip={t('pub.knob.auto')} onClick={() => clearKnob(k.key)} /> : <Tag>{t('pub.knob.auto')}</Tag>}
            </Field>
          );
        })}
        <Field label={t('pub.knob.gems')}><Toggle value={g.gems === true} onChange={(v) => setKnob('gems', v)} /></Field>
        <Field label={t('pub.knob.autoTap')}><Toggle value={!!auto.enabled} onChange={(v) => setKnob('autoTap', { enabled: v, interval: auto.interval || 0.4 })} /></Field>
        <Field label={t('pub.knob.autoTapInterval')}><NumberField value={auto.interval || 0.4} min={0.02} max={10} step={0.05} precision={2} unit="s" disabled={!auto.enabled} onChange={(v) => setKnob('autoTap', { enabled: !!auto.enabled, interval: v })} /></Field>
      </div>
    </div>
  );
}

export function AdTab() {
  void getLang();
  return (
    <div class="pb-pane" data-tab="ad">
      <StoreLinks />
      <div class="pb-grid2"><Behaviour /><Poster /></div>
      <EndCardTexts />
      <Knobs />
    </div>
  );
}
