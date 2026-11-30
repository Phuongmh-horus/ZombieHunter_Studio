// The Publish studio (modal): left = the 15 network profiles with measured size, right = tabs Network & checks / Ad / Preview / Export.
import { useEffect, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Icon } from '../../ui/icons.jsx';
import { IconButton, Tabs, Chip } from '../../ui/kit.jsx';
import { formatBytes, networkRows } from '../../../export/report.js';
import * as S from './store.js';
import { ConfTag, Tag, useStore } from './parts.jsx';
import { NetworkTab } from './NetworkTab.jsx';
import { AdTab } from './AdTab.jsx';
import { PreviewTab } from './PreviewTab.jsx';
import { ExportTab } from './ExportTab.jsx';

const ROWS = networkRows();
const GROUP_ORDER = ['generic', 'mraid', 'bridge', 'postmessage'];

/** dot + measured size of one network profile (from its last export) */
function statusOf(id) {
  const e = S.state.results.get(id);
  if (!e) return { cls: '', row: null };
  const r = e.row;
  if (e.status === 'running' && !r) return { cls: 'run', row: null };
  if (!r) return { cls: '', row: null };
  const cls = e.status === 'running' ? 'run' : (r.error || r.errors > 0) ? 'err' : r.warnings > 0 ? 'warn' : 'ok';
  return { cls, row: r };
}

function NetItem({ n, on }) {
  const { cls, row } = statusOf(n.id);
  const ratio = row && row.limit ? Math.min(1, row.measured / row.limit) : 0;
  const lvl = row && row.limit ? (row.measured > row.limit ? 'over' : row.measured / row.limit >= 0.7 ? 'warn' : '') : '';
  return (
    <button type="button" class={`pb-net${on ? ' on' : ''}`} data-net={n.id} aria-pressed={on} onClick={() => S.selectNetwork(n.id)}>
      <span class="nm">{n.name}</span>
      <span class={`pb-st ${cls}`} />
      <span class="meta"><ConfTag conf={n.confidence} /><span class="sz">{row && !row.error ? `${formatBytes(row.measured)}${row.limit ? ' / ' + formatBytes(row.limit) : ''}` : n.limit ? formatBytes(n.limit) : ''}</span></span>
      {row && row.limit > 0 && !row.error && <span class={`mini ${lvl}`}><i style={{ '--p': ratio }} /></span>}
    </button>
  );
}

function NetList() {
  const sel = S.selectedNetwork();
  const groups = [...GROUP_ORDER, ...new Set(ROWS.map((n) => n.group).filter((g) => !GROUP_ORDER.includes(g)))];
  const nowMeasured = S.state.measureAll;
  return (
    <div class="pb-nets" data-pb="nets">
      <div class="pb-tools"><div class="pb-sub">{t('pub.net.count', { n: ROWS.length })}</div></div>
      {groups.map((g) => {
        const items = ROWS.filter((n) => n.group === g);
        if (!items.length) return null;
        return (
          <div key={g} style="display:contents">
            <div class="pb-ghead">{t(`pub.group.${g}`)}</div>
            {items.map((n) => <NetItem key={n.id} n={n} on={n.id === sel} />)}
          </div>
        );
      })}
      {nowMeasured ? <div class="pb-sub" style="padding:8px">{t('pub.measuring', { n: nowMeasured.n + 1, total: nowMeasured.total })}</div> : null}
    </div>
  );
}

/** debounced re-measure of the selected network while the studio (or the dock summary) is open */
export function useAutoMeasure(ms = 450, enabled = true) {
  const net = S.selectedNetwork();
  const key = S.inputKey(net);
  useEffect(() => {
    if (!enabled || !S.hasLevel()) return undefined;
    const h = setTimeout(() => { S.measure(net); }, ms);
    return () => clearTimeout(h);
  }, [net, key, enabled]);                                                     // eslint-disable-line react-hooks/exhaustive-deps
}

export function PublishStudio({ close, tab: tab0 = 'network' }) {
  useStore();
  const [tab, setTab] = useState(tab0);
  useAutoMeasure(450, tab !== 'preview');
  const net = S.selectedNetwork();
  const n = ROWS.find((r) => r.id === net) || ROWS[0];
  const cnt = S.countsOf(net);
  return (
    <div class="pb-studio" data-pb="studio" role="dialog" aria-modal="true" aria-label={t('pub.title')}>
      <div class="pb-head">
        <Icon name="rocket" size={20} />
        <div class="grow"><h2>{t('pub.title')}</h2><div class="sub">{t('pub.subtitle')}</div></div>
        {S.hasLevel() && <Chip>{editor.levelName}</Chip>}
        <Tag kind="grp">{n.name}</Tag>
        <IconButton icon="x" tip={t('pub.close')} onClick={() => close()} data-pb="close" />
      </div>
      {!S.hasLevel() ? (
        <div class="pb-empty"><Icon name="file" size={34} /><b>{t('pub.noLevel')}</b><div>{t('pub.noLevel.hint')}</div></div>
      ) : (
        <div class="pb-body">
          <NetList />
          <div class="pb-main">
            <Tabs value={tab} onChange={setTab} tabs={[
              { id: 'network', label: t('pub.tab.network'), icon: 'shield', badge: cnt.error ? <span class="badge err" style="margin-left:6px">{cnt.error}</span> : cnt.warning ? <span class="badge warn" style="margin-left:6px">{cnt.warning}</span> : null },
              { id: 'ad', label: t('pub.tab.ad'), icon: 'sliders' },
              { id: 'preview', label: t('pub.tab.preview'), icon: 'play' },
              { id: 'export', label: t('pub.tab.export'), icon: 'download' },
            ]} />
            {tab === 'network' && <NetworkTab />}
            {tab === 'ad' && <AdTab />}
            {tab === 'preview' && <PreviewTab />}
            {tab === 'export' && <ExportTab />}
          </div>
        </div>
      )}
    </div>
  );
}
