// "Export" tab: export the selected network, export every network as one zip (+ size table CSV / Markdown), technical options.
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { downloadText } from '../../core/util.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Field, Progress, Segmented, Spinner, Toggle } from '../../ui/kit.jsx';
import { formatBytes, sizeTableCsv, sizeTableMarkdown, networkRows } from '../../../export/report.js';
import * as S from './store.js';
import { rowOf } from './NetworkTab.jsx';
import { Slot } from '../../shell/Slot.jsx';

const NAMES = Object.fromEntries(networkRows().map((n) => [n.id, n.name]));

export function SizeTable({ rows, selected }) {
  return (
    <table class="pb-tbl" data-pb="table">
      <thead><tr><th>{t('pub.exp.col.network')}</th><th>{t('pub.exp.col.file')}</th><th class="r">{t('pub.exp.col.size')}</th><th class="r">{t('pub.exp.col.limit')}</th><th class="r">%</th><th>{t('pub.exp.col.status')}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.network} class={r.network === selected ? 'sel' : ''} data-net={r.network}>
            <td class="nm" data-tip={NAMES[r.network] || ''}>{r.network}</td>
            <td class="pb-mono">{r.file || '-'}</td>
            <td class="r">{r.error ? '-' : formatBytes(r.measured)}</td>
            <td class="r">{r.limit ? formatBytes(r.limit) : '-'}</td>
            <td class="r">{r.limit && !r.error ? `${Math.round((r.measured / r.limit) * 100)}%` : '-'}</td>
            <td class={r.error || !r.ok ? 'failc' : 'okc'}>{r.error ? `${t('pub.exp.fail')}: ${r.error}` : r.ok ? `${t('pub.exp.ok')}${r.warnings ? ` · ${r.warnings} ${t('pub.sev.warning').toLowerCase()}` : ''}` : `${t('pub.exp.fail')} (${r.errors})`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ExportTab() {
  const net = S.selectedNetwork();
  const n = rowOf(net);
  const e = S.entryOf(net);
  const rows = S.tableRows();
  const busy = S.state.allBusy, single = S.state.oneBusy;
  const errs = S.countsOf(net).error;
  const stem = S.hasLevel() ? S.exportName(net) : '-';
  const copyMd = async () => {
    const md = S.state.all ? S.state.all.md : sizeTableMarkdown(rows, { title: `# Size table - ${stem}` });
    try { await navigator.clipboard.writeText(md); editor.toast(t('pub.exp.copied'), { kind: 'success' }); } catch (err) { downloadText(md, 'sizes.md', 'text/markdown'); }
  };
  const csv = () => downloadText(S.state.all ? S.state.all.csv : sizeTableCsv(rows), 'sizes.csv', 'text/csv');
  return (
    <div class="pb-pane" data-tab="export">
      <div class="pb-grid2">
        <div class="pb-card" data-pb="export-one">
          <h3>{t('pub.exp.title')}</h3>
          <div class="pb-kv"><b>{t('pub.exp.file')}</b><span class="pb-mono">{stem}{n.output === 'zip' ? '.zip' : '.html'}</span></div>
          {(single || busy) && <div class="pb-row pb-sub" role="status"><Spinner size={14} />{t(single ? 'pub.exp.building' : 'pub.exp.waitAll')}</div>}
          {errs > 0 && <div class="pb-note err">{t('pub.exp.blocked', { n: errs })}</div>}
          <div class="pb-row">
            <Button variant="primary" icon="download" onClick={() => S.exportNow(net)} disabled={!S.hasLevel() || !!busy || !!single} aria-busy={!!single} data-pb="export-now">{t('pub.exp.one', { network: n.name })}</Button>
            {e && e.row && e.row.measured ? <span class="pb-sub">{formatBytes(e.row.measured)}{e.row.limit ? ` / ${formatBytes(e.row.limit)}` : ''}</span> : null}
          </div>
        </div>
        <div class="pb-card" data-pb="options">
          <h3>{t('pub.exp.options')}</h3>
          <div class="pb-fields">
            <Field label={t('pub.exp.encoding')} stack><Segmented block value={S.options.encoding} onChange={(v) => S.setOptions({ encoding: v })} options={[{ value: 'b64', label: t('pub.exp.enc.b64') }, { value: 'b85', label: t('pub.exp.enc.b85') }]} /></Field>
            <Field label={t('pub.exp.compress')}><Toggle value={S.options.compressRuntime} onChange={(v) => S.setOptions({ compressRuntime: v })} /></Field>
            {S.options.compressRuntime && <div class="pb-note warn" data-pb="compress-warn">{t('pub.exp.compress.warn')}</div>}
          </div>
        </div>
      </div>
      <div class="pb-card" data-pb="export-all">
        <h3>{t('pub.exp.all')}</h3>
        <div class="pb-sub">{t('pub.exp.all.sub')}</div>
        <div class="pb-row">
          {busy ? (
            <>
              <Spinner size={14} /><span class="pb-sub" data-pb="progress">{t('pub.exp.running', { n: busy.n + 1, total: busy.total, id: busy.id })}</span>
              <div style="flex:1;min-width:120px"><Progress value={busy.n / busy.total} /></div>
              <Button size="sm" onClick={S.cancelExportAll}>{t('pub.exp.cancel')}</Button>
            </>
          ) : <Button icon="download" onClick={() => S.exportEveryNetwork()} disabled={!S.hasLevel() || !!single} data-pb="export-all-btn">{t('pub.exp.all')}</Button>}
          {S.state.all && !busy && <span class="pb-sub" data-pb="all-done">{t('pub.exp.done', { n: S.state.all.rows.length, ok: S.state.all.rows.filter((r) => r.ok).length })}</span>}
        </div>
      </div>
      <Slot name="publish.export.extras" />
      <div class="pb-card" data-pb="size-table">
        <h3>{t('pub.exp.table')}<span class="grow" /><Button size="sm" icon="copy" onClick={copyMd} disabled={!rows.length}>{t('pub.exp.copyMd')}</Button><Button size="sm" icon="download" onClick={csv} disabled={!rows.length}>{t('pub.exp.csv')}</Button></h3>
        {rows.length ? <SizeTable rows={rows} selected={net} /> : <div class="pb-sub"><Icon name="info" size={13} /> {t('pub.size.none')}</div>}
      </div>
    </div>
  );
}
