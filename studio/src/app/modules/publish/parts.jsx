// Small shared pieces of the Publish studio: tags, the limit bar with the four size parts, one preflight finding (click to explain).
import { useEffect, useReducer, useState } from 'preact/hooks';
import { useTopic } from '../../core/hooks.js';
import * as S from './store.js';
import { t, getLang } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { cx } from '../../ui/kit.jsx';
import { formatBytes, limitBar } from '../../../export/report.js';

export const Tag = ({ kind, tip, children }) => <span class={cx('pb-tag', kind)} {...(tip ? { 'data-tip': tip } : {})}>{children}</span>;
export const ConfTag = ({ conf }) => <Tag kind={conf} tip={t('pub.conf.tip')}>{t(`pub.conf.${conf || 'low'}`)}</Tag>;

/** 'Spec: official documentation, checked 2025-..' (+ source) for a networkRows() row */
export const tierText = (n) => t(`pub.tier.${n.tier}`, { date: n.specDate || '-' });

/** limit bar: the parts of the file (shell, config, pack, runtime) scaled against the network limit; `stale` dims it while a new measurement runs */
export function LimitBar({ report, parts = [], stale }) {
  const lb = limitBar(report);
  const sum = parts.reduce((n, p) => n + p.bytes, 0) || 1;
  const k = lb.measured && sum ? lb.measured / sum : 1;                         // zip / unzipped basis: the parts are proportions of the measured number
  const scale = Math.max(lb.limit || 0, lb.measured) * 1.03 || 1;
  const l = lb.limit ? Math.min(1, lb.limit / scale) : 1;
  return (
    <div class={cx('pb-bar', stale && 'stale')} role="img" aria-label={`${formatBytes(lb.measured)}${lb.limit ? ' / ' + formatBytes(lb.limit) : ''}`}>
      {parts.map((p) => <i key={p.id} class={cx('seg', p.id)} style={{ '--w': (p.bytes * k) / scale }} data-tip={`${t('pub.part.' + p.id)}: ${formatBytes(p.bytes)}`} />)}
      {lb.limit > 0 && lb.measured > lb.limit && <i class="over" style={{ '--l': l }} />}
      {lb.limit > 0 && <i class="lim" style={{ '--l': l }} />}
    </div>
  );
}
export const PartsLegend = ({ parts }) => (
  <div class="pb-legend">{parts.map((p) => <span key={p.id} data-tip={t(`pub.part.tip.${p.id}`)}><i class={p.id} />{t(`pub.part.${p.id}`)} <b>{formatBytes(p.bytes)}</b></span>)}</div>
);

export function SizeSummary({ report, parts, stale }) {
  const lb = limitBar(report);
  const lvl = lb.level === 'none' ? '' : lb.level;
  return (
    <div class="pb-fields" style="gap:8px">
      <div class="pb-size">
        <span class={cx('big', lvl)}>{formatBytes(lb.measured)}</span>
        {lb.limit > 0 ? <span class="pb-sub">/ {formatBytes(lb.limit)} · {t('pub.limit', { size: formatBytes(lb.limit), basis: t(`pub.basis.${lb.basis}`) })}</span> : <span class="pb-sub">{t('pub.noLimit')}</span>}
        {lb.limit > 0 && (lb.headroom >= 0 ? <Tag kind="high">{t('pub.size.headroom', { size: formatBytes(lb.headroom) })}</Tag> : <Tag kind="low">{t('pub.size.over', { size: formatBytes(-lb.headroom) })}</Tag>)}
        {lb.advisory > 0 && <Tag kind="medium">{t('pub.size.advisory', { size: formatBytes(lb.advisory) })}</Tag>}
      </div>
      <LimitBar report={report} parts={parts} stale={stale} />
      <PartsLegend parts={parts} />
    </div>
  );
}

const SEV_ICON = { error: 'xCircle', warning: 'alert', info: 'info' };
/** one preflight row: translated title + explanation by code (vi / en), the original message and the English explanation on click */
export function Finding({ r }) {
  const [open, setOpen] = useState(false);
  const known = r.known;
  const title = known ? t(`pub.code.${r.code}.title`) : r.code;
  const explain = known ? t(`pub.code.${r.code}.explain`) : r.message;
  return (
    <div class={cx('pb-find', r.severity, open && 'open')} data-code={r.code}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="ic"><Icon name={SEV_ICON[r.severity] || 'info'} size={16} /></span>
        <span class="ti">{title}</span>
        <span class="ms">{r.message}</span>
        <span class="cd">{r.code}</span>
        <span class="chev"><Icon name="chevDown" size={14} /></span>
      </button>
      {open && (
        <div class="ex">
          <div><b>{t('pub.pre.explain')}</b>{explain}</div>
          {known && getLang() === 'vi' && r.english && <div><b>English</b>{r.english}</div>}
          <div><b>{t('pub.pre.raw')}</b><div class="raw">{r.message}</div></div>
        </div>
      )}
    </div>
  );
}

/** re-render when the publish store or the document (level / settings / ad) changes */
export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => S.store.on('change', () => force()), []);
  useTopic('level', 'settings', 'ad', 'ui');
}
