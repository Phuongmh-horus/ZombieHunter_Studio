// CTA auto-redirect and Tracking cards: shared by the Ad tab of the Publish studio and the `ctatrack` panel (same editor.ad fields, same undo steps).
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { Field, Toggle, NumberField, TextField, Select } from '../../ui/kit.jsx';
import { networkRows } from '../../../export/report.js';
import { getNetwork } from '../../../export/networks.js';
import { DEFAULT_CONFIG as TRACKING_DEFAULTS, isIdentifier } from '../../../shared/analytics/client.js';
import * as S from './store.js';
import { useStore } from './parts.jsx';
import { rowOf } from './NetworkTab.jsx';

export const setAd = (path, v, label) => editor.patch('ad', path, v, { label: label || `Ad ${path}`, coalesce: `pb:${path}` });

/** automatic store redirects (after N seconds, at the first end card, after N taps): only the "generic" network accepts them; `p` prefixes the data-pb hooks so the panel and the studio can be open together */
export function CtaAuto({ p = '' }) {
  const net = S.selectedNetwork();
  const n = rowOf(net);
  const generic = net === 'generic';
  const a = editor.ad;
  const autoOn = (a.autoCtaAfterSeconds > 0) || a.ctaOnFirstEnd || (a.maxInteractionsBeforeCta > 0);
  return (
    <div class="pb-note" style="display:flex;flex-direction:column;gap:8px" data-pb={`${p}auto-cta`}>
      <b>{t('pub.ad.cta.autoGroup')}</b>
      <Field label={t('pub.ad.cta.auto')}><NumberField value={a.autoCtaAfterSeconds || 0} min={0} max={600} step={1} unit="s" disabled={!generic} onChange={(v) => setAd('autoCtaAfterSeconds', v, t('pub.ad.cta.auto'))} /></Field>
      <Field label={t('pub.ad.cta.onEnd')}><Toggle value={!!a.ctaOnFirstEnd} disabled={!generic} onChange={(v) => setAd('ctaOnFirstEnd', v, t('pub.ad.cta.onEnd'))} /></Field>
      <Field label={t('pub.ad.cta.interactions')}><NumberField value={a.maxInteractionsBeforeCta || 0} min={0} max={100} step={1} disabled={!generic} onChange={(v) => setAd('maxInteractionsBeforeCta', v, t('pub.ad.cta.interactions'))} /></Field>
      {!generic && <div class="pb-sub">{t('pub.ad.cta.autoOnly')}</div>}
      {!generic && autoOn && <div class="pb-flag" data-pb={`${p}auto-blocked`}><Icon name="alert" size={14} />{n.autoRedirect === 'forbidden' ? t('pub.ad.cta.autoBlocked') : t('pub.auto.discouraged')}</div>}
    </div>
  );
}

/** ad.tracking (opt-in analytics): on / off, endpoint, app id, creative id; the selected network's rules.networkRequests says whether it ships */
export function Tracking({ p = '' }) {
  const tr = editor.ad.tracking || {};
  const pol = getNetwork(S.selectedNetwork()).rules.networkRequests;
  const endpoint = tr.endpoint || TRACKING_DEFAULTS.endpoint;
  const invalidEndpoint = !/^https?:\/\/[^/?#\s]+/i.test(endpoint);
  const invalidApp = !isIdentifier(tr.appId);
  const invalidCreative = !!tr.creativeId && !isIdentifier(tr.creativeId);
  const hint = (key, show, text) => show && <span id={`${p}tracking-${key}-error`} class="pb-field-error">{t(text)}</span>;
  const describe = (key, invalid) => ({
    'aria-label': t('pub.ad.tracking.' + key),
    'aria-describedby': invalid ? `${p}tracking-${key}-error` : undefined,
    invalid,
  });
  const set = (k, v) => setAd(`tracking.${k}`, v, `Tracking ${k}`);
  return (
    <div class="pb-card" data-pb={`${p}tracking`}>
      <h3>{t('pub.ad.tracking')}</h3>
      <div class="pb-fields">
        <Field label={t('pub.ad.tracking.on')}><Toggle value={!!tr.enabled} onChange={(v) => editor.group(t('pub.ad.tracking.on'), () => { set('enabled', v); if (v && !tr.endpoint) set('endpoint', endpoint); })} /></Field>
        {tr.enabled && <>
          <Field label={t('pub.ad.tracking.preview')}><Toggle value={!!tr.preview} onChange={(v) => set('preview', v)} tip={t('pub.ad.tracking.preview.tip')} /></Field>
          <Field stack label={t('pub.ad.tracking.endpoint')} hint={hint('endpoint', invalidEndpoint, 'pub.ad.tracking.error.url')}><TextField mono {...describe('endpoint', invalidEndpoint)} value={endpoint} onChange={(x) => set('endpoint', x.trim())} /></Field>
          <Field stack label={t('pub.ad.tracking.appId')} hint={hint('appId', invalidApp, 'pub.ad.tracking.error.id')}><TextField mono {...describe('appId', invalidApp)} value={tr.appId || ''} onChange={(x) => set('appId', x.trim())} /></Field>
          <Field stack label={t('pub.ad.tracking.creativeId')} hint={hint('creativeId', invalidCreative, 'pub.ad.tracking.error.id')}><TextField mono {...describe('creativeId', invalidCreative)} value={tr.creativeId || ''} placeholder={t('pub.ad.tracking.creativeId.auto')} onChange={(x) => set('creativeId', x.trim())} /></Field>
          <div class={pol === 'forbidden' ? 'pb-flag' : 'pb-sub'} data-pb={`${p}tracking-policy`}>{pol === 'forbidden' && <Icon name="alert" size={14} />}{t(`pub.ad.tracking.pol.${pol}`)}</div>
        </>}
      </div>
    </div>
  );
}

const ROWS = networkRows();

/** the `ctatrack` panel: the network the policies are read from, then the two cards */
export function CtaTrackPanel() {
  useStore();
  return (
    <div class="pb-dock" data-pb="ctatrack">
      <div class="pb-sub">{t('pub.ctatrack.hint')}</div>
      <label class="pb-sub">{t('pub.dock.net')}</label>
      <Select value={S.selectedNetwork()} onChange={(v) => S.selectNetwork(v)} options={ROWS.map((n) => ({ value: n.id, label: n.name }))} />
      <div class="pb-card"><h3>{t('pub.ad.cta')}</h3><CtaAuto p="ct-" /></div>
      <Tracking p="ct-" />
    </div>
  );
}
