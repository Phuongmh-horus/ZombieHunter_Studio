// Compact Publish panel of the dock: selected network, measured size and status, buttons to open the studio / export now.
import { t } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Select, Spinner } from '../../ui/kit.jsx';
import { networkRows, limitBar } from '../../../export/report.js';
import * as S from './store.js';
import { useStore, LimitBar, SizeSummary } from './parts.jsx';
import { useAutoMeasure } from './PublishStudio.jsx';

const ROWS = networkRows();

export function DockSummary({ onOpen }) {
  useStore();
  useAutoMeasure(1200, true);
  const net = S.selectedNetwork();
  const e = S.entryOf(net);
  const rep = e && e.row && e.row.report;
  const cnt = S.countsOf(net);
  const fresh = S.isFresh(e, net);
  return (
    <div class="pb-dock" data-pb="dock">
      <div class="pb-sub">{t('pub.dock.hint')}</div>
      <label class="pb-sub">{t('pub.dock.net')}</label>
      <Select value={net} onChange={(v) => S.selectNetwork(v)} options={ROWS.map((n) => ({ value: n.id, label: n.name }))} />
      {!S.hasLevel() ? <div class="pb-note">{t('pub.noLevel.hint')}</div>
        : rep ? <SizeSummary report={rep} parts={e.row.parts || []} stale={!fresh} />
        : e && e.row && e.row.error ? <div class="pb-note err">{t('pub.size.fail', { msg: e.row.error })}</div>
        : <div class="pb-row"><Spinner size={14} /><span class="pb-sub">{t('pub.size.measuring')}</span></div>}
      {S.hasLevel() && rep && (
        <div class={`pb-note ${cnt.error ? 'err' : cnt.warning ? 'warn' : 'ok'}`} data-pb="dock-status">
          <Icon name={cnt.error ? 'xCircle' : cnt.warning ? 'alert' : 'checkCircle'} size={14} /> {cnt.error ? t('pub.dock.errors', { n: cnt.error }) : cnt.warning ? t('pub.dock.warnings', { n: cnt.warning }) : t('pub.dock.ready')}
        </div>
      )}
      <Button variant="accent" icon="rocket" block onClick={() => onOpen && onOpen()} data-pb="dock-open">{t('pub.dock.open')}</Button>
      <Button icon="download" block onClick={() => S.exportNow(net)} disabled={!S.hasLevel() || !!S.state.oneBusy || !!S.state.allBusy} aria-busy={!!S.state.oneBusy} data-pb="dock-export">{t(S.state.oneBusy ? 'pub.exp.building' : S.state.allBusy ? 'pub.exp.waitAll' : 'pub.dock.export')}</Button>
    </div>
  );
}
export { limitBar, LimitBar };
