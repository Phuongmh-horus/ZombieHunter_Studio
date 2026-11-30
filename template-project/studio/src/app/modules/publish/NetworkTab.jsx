// "Network & checks" tab: what the selected ad network demands, the measured size (parts + limit bar), the preflight findings.
import { useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Progress, Spinner } from '../../ui/kit.jsx';
import { formatBytes, preflightRows, assetKinds, topAssets, networkRows, sizeLevers, leverPlan, limitBar } from '../../../export/report.js';
import { editor } from '../../core/editor.js';
import * as S from './store.js';
import { Tag, ConfTag, tierText, SizeSummary, Finding } from './parts.jsx';

const ROWS = networkRows();
export const rowOf = (id) => ROWS.find((n) => n.id === id) || ROWS[0];

function InfoCard({ n }) {
  const [notes, setNotes] = useState(false);
  const tests = [['static', n.tests.static], ['adapterMock', n.tests.adapterMock], ['e2eMock', n.tests.e2eMock], ['realNetwork', n.tests.realNetwork]];
  return (
    <div class="pb-card" data-pb="info">
      <h3>{n.name}<span class="grow" /><Tag kind="grp">{t(`pub.group.${n.group}`)}</Tag><ConfTag conf={n.confidence} /><Tag>{t(`pub.output.${n.output === 'zip' ? 'zip' : 'html'}`)}</Tag></h3>
      <div class="pb-kv">
        <b>{t('pub.size.title')}</b><span>{n.limit ? t('pub.limit', { size: formatBytes(n.limit), basis: t(`pub.basis.${n.basis}`) }) : t('pub.noLimit')}{n.warnBytes ? ` · ${t('pub.warnAt', { size: formatBytes(n.warnBytes) })}` : ''}</span>
        <b>{t('pub.cta.api')}</b><span class="pb-mono">{n.ctaApi || '-'}</span>
        <b>{t('pub.auto.title')}</b><span>{t(`pub.auto.${n.autoRedirect}`)}</span>
        <b>{t('pub.spec')}</b><span data-pb="tier">{tierText(n)}{n.specSource ? <span class="pb-sub pb-mono"> · {n.specSource}</span> : null}</span>
      </div>
      <div class="pb-note" data-pb="tests">
        <b>{t('pub.tests.title')}</b>
        <div class="pb-tests" style="margin-top:5px">
          {tests.map(([k, yes]) => <div key={k} class={yes ? 'yes' : 'no'}><Icon name={yes ? 'checkCircle' : 'alert'} size={14} />{t(`pub.tests.${k}`)}</div>)}
        </div>
        <div style="margin-top:6px">{t('pub.tests.note')}</div>
      </div>
      {(n.notes.length > 0 || n.preview.length > 0) && (
        <div>
          <Button size="sm" variant="ghost" icon="chevDown" onClick={() => setNotes(!notes)}>{notes ? t('pub.notes.hide') : t('pub.notes.show', { n: n.notes.length + n.preview.length })}</Button>
          {notes && (
            <div class="pb-fields" style="margin-top:6px">
              {n.notes.length > 0 && <ul class="pb-list">{n.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {n.preview.length > 0 && <div><div class="pb-sub" style="margin-bottom:3px">{t('pub.previewTools')}</div><ul class="pb-list">{n.preview.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "Make it smaller": the levers in order, with the estimated saving and a button; shown from 70% of the limit */
function Levers({ report }) {
  const lb = limitBar(report);
  if (lb.level === 'ok' || lb.level === 'none') return null;
  const lev = sizeLevers(report, { settings: editor.settings || {}, options: S.options });
  const plan = leverPlan(lev, lb.measured, lb.limit);
  return (
    <div class="pb-note" data-pb="levers" style="display:flex;flex-direction:column;gap:7px">
      <b>{t('pub.lev.title')}</b><div class="pb-sub">{t('pub.lev.sub')}</div>
      {lev.map((l) => (
        <div key={l.id} class="pb-row" data-lever={l.id}>
          <span style="flex:1;min-width:200px">{t(`pub.lev.${l.id}`)}{l.warn && !l.active ? <span class="pb-sub"> · {t('pub.lev.warn.compress')}</span> : null}</span>
          {l.saving > 0 && !l.active && <span class="pb-sub">{t('pub.lev.saves', { size: formatBytes(l.saving) })}</span>}
          {l.id !== 'prune' && (l.active ? <Tag kind="high">{t('pub.lev.active')}</Tag> : l.saving > 0 ? <Button size="sm" onClick={() => S.applyLever(l)}>{t('pub.lev.apply')}</Button> : null)}
        </div>
      ))}
      {lb.level === 'over' && (plan.fits
        ? <div class="pb-sub" data-pb="lever-fits">{t('pub.lev.fits', { ids: plan.ids.map((i) => t(`pub.lev.${i}`).split(' (')[0]).join(' + ') || '-', size: formatBytes(-plan.remaining) })}</div>
        : <div class="pb-flag"><Icon name="alert" size={14} />{t('pub.lev.nofit', { size: formatBytes(plan.remaining) })}</div>)}
    </div>
  );
}

function AssetsBlock({ report }) {
  const kinds = assetKinds(report), top = topAssets(report, 8);
  if (!kinds.length && !top.length) return null;
  return (
    <div class="pb-assets" data-pb="assets">
      <div><div class="pb-sub" style="margin-bottom:4px">{t('pub.kinds')}</div>
        <table><tbody>{kinds.map((k) => <tr key={k.kind}><td>{t(`pub.kind.${k.kind}`)}</td><td class="n">{k.count}</td><td class="n">{formatBytes(k.packed)}</td></tr>)}</tbody></table></div>
      <div><div class="pb-sub" style="margin-bottom:4px">{t('pub.top')}</div>
        <table><tbody>{top.map((a) => <tr key={a.path}><td class="p">{a.path}</td><td class="n">{formatBytes(a.packed)}</td></tr>)}</tbody></table></div>
    </div>
  );
}

export function NetworkTab() {
  const net = S.selectedNetwork();
  const n = rowOf(net);
  const e = S.entryOf(net);
  const fresh = S.isFresh(e, net);
  const running = !!e && e.status === 'running';
  const rep = e && e.row && e.row.report;
  const rows = S.preflightOf(net);
  const cnt = S.countsOf(net);
  const errMsg = e && e.status === 'error' && e.row && e.row.error;
  return (
    <div class="pb-pane" data-tab="network">
      <InfoCard n={n} />
      <div class="pb-card" data-pb="size">
        <h3>{t('pub.size.title')}<span class="grow" />{(running || (e && !fresh)) && <Spinner size={13} />}<Button size="sm" icon="activity" onClick={() => S.measure(net, { force: true })} disabled={!S.hasLevel() || running}>{t('pub.remeasure')}</Button></h3>
        {!S.hasLevel() ? <div class="pb-sub">{t('pub.noLevel.hint')}</div>
          : errMsg && !rep ? <div class="pb-note err" data-pb="size-fail">{t('pub.size.fail', { msg: errMsg })}</div>
          : rep ? (
            <>
              <SizeSummary report={rep} parts={e.row.parts || []} stale={!fresh} />
              <div class="pb-sub">{!fresh ? t('pub.size.stale') : t('pub.size.measured')}{e.ms ? ` · ${Math.round(e.ms)} ms` : ''}</div>
              <Levers report={rep} />
              <AssetsBlock report={rep} />
            </>
          ) : <div class="pb-row"><Spinner size={14} /><span class="pb-sub">{t('pub.size.measuring')}</span></div>}
      </div>
      <div class="pb-card" data-pb="preflight">
        <h3>{t('pub.pre.title')}<span class="grow" />{rows.length > 0 && <span class="pb-sub" data-pb="counts">{t('pub.pre.counts', { e: cnt.error, w: cnt.warning, i: cnt.info })}</span>}</h3>
        {!rep && !errMsg ? <div class="pb-sub">{S.hasLevel() ? t('pub.size.measuring') : t('pub.noLevel.hint')}</div>
          : rows.length === 0 ? <div class="pb-note ok"><Icon name="checkCircle" size={14} /> {t('pub.pre.ok')}</div>
          : (
            <>
              {cnt.error > 0 && <div class="pb-note err">{t('pub.pre.blocked')}</div>}
              <div class="pb-finds">{rows.map((r, i) => <Finding key={`${r.code}${i}`} r={r} />)}</div>
            </>
          )}
      </div>
      <div class="pb-row"><MeasureAll /></div>
    </div>
  );
}

function MeasureAll() {
  const m = S.state.measureAll;
  if (m) return <div class="pb-row" style="width:100%"><Spinner size={14} /><span class="pb-sub">{t('pub.measuring', { n: m.n + 1, total: m.total })}</span><div style="flex:1"><Progress value={m.n / m.total} /></div></div>;
  return <Button size="sm" icon="chart" onClick={() => S.measureEvery()} disabled={!S.hasLevel()}>{t('pub.measureAll')}</Button>;
}
export { preflightRows };
