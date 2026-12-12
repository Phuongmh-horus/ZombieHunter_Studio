// Batch export UI: the picker of maps and networks (shared by two hosts) + the Publish > Export card + the Optimize tab section. Logic: ./batch.js.
import { useEffect, useReducer, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Chip, Progress, Spinner } from '../../ui/kit.jsx';
import { networkRows } from '../../../export/report.js';
import * as B from './batch.js';

function useBatch() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => B.store.on('change', () => force()), []);
  useTopic('level', 'settings', 'assetfx');
}
const en = () => /^en/.test(document.documentElement.lang || '');
const mapLabel = (m) => (m.isPreset ? '★ ' : m.setup ? '✎ ' : '') + ((en() && m.nameEn) || m.name || m.id);

/** ticked maps and networks (the selection is shared by the Export card and the Optimize section) */
export function BatchPicker() {
  useBatch();
  const [maps, setMaps] = useState(null);
  useEffect(() => { let live = true; B.allEntries().then((l) => live && setMaps(l)); return () => { live = false; }; }, []);
  const nets = networkRows(), mapSel = B.selectedMaps(), netSel = B.selectedNetworks(), nMaps = (maps || []).filter((m) => mapSel.includes(m.id)).length;
  return (
    <div class="bx-pick" data-bx="picker">
      <div class="bx-h"><b>{t('bx.maps')}</b><span class="bx-n" data-bx="map-count">{nMaps}</span>
        <Button size="sm" variant="ghost" onClick={() => B.setMaps((maps || []).filter((m) => !m.isPreset).map((m) => m.id))} data-bx="maps-all">{t('bx.all')}</Button>
        <Button size="sm" variant="ghost" onClick={() => B.setMaps([(editor.level && editor.level.map) || 'wwz02'])} data-bx="maps-current">{t('bx.current')}</Button></div>
      <div class="bx-chips" data-bx="maps">
        {(maps || []).filter((m) => !m.isPreset).map((m) => <Chip key={m.id} on={mapSel.includes(m.id)} onClick={() => B.setMaps(B.toggle(mapSel, m.id))} data-bx-map={m.id}>{mapLabel(m)}</Chip>)}
      </div>
      {(maps || []).some((m) => m.isPreset) && <><div class="bx-h"><b>{t('bx.presets')}</b><span class="hint">{t('bx.presets.hint')}</span></div>
        <div class="bx-chips" data-bx="presets">
          {(maps || []).filter((m) => m.isPreset).map((m) => <Chip key={m.id} on={mapSel.includes(m.id)} onClick={() => B.setMaps(B.toggle(mapSel, m.id))} data-bx-map={m.id}>{mapLabel(m)}</Chip>)}
        </div></>}
      <div class="bx-h"><b>{t('bx.nets')}</b><span class="bx-n" data-bx="net-count">{netSel.length}</span>
        <Button size="sm" variant="ghost" onClick={() => B.setNetworks(nets.map((n) => n.id))} data-bx="nets-all">{t('bx.all')}</Button>
        <Button size="sm" variant="ghost" onClick={() => B.setNetworks([])} data-bx="nets-none">{t('bx.none')}</Button></div>
      <div class="bx-chips" data-bx="nets">
        {nets.map((n) => <Chip key={n.id} on={netSel.includes(n.id)} onClick={() => B.setNetworks(B.toggle(netSel, n.id))} data-bx-net={n.id}>{n.name}</Chip>)}
      </div>
    </div>
  );
}

/** Publish > Export: one button for the ticked maps x networks */
export function BatchExportCard() {
  useBatch();
  const [maps, setMaps] = useState([]);
  useEffect(() => { let live = true; B.allEntries().then((l) => live && setMaps(l)); return () => { live = false; }; }, []);
  const want = B.selectedMaps(), busy = B.state.busy, last = B.state.last, nMaps = maps.filter((m) => want.includes(m.id)).length, nNets = B.selectedNetworks().length;
  return (
    <div class="pb-card bx" data-pb="export-batch" data-bx="card">
      <h3>{t('bx.title')}</h3>
      <div class="pb-sub">{t('bx.sub')}</div>
      <BatchPicker />
      <div class="pb-row">
        {busy ? (
          <>
            <Spinner size={14} /><span class="pb-sub" data-bx="progress">{t('bx.running', { n: busy.n + 1, total: busy.total, map: busy.map, net: busy.net })}</span>
            <div style="flex:1;min-width:120px"><Progress value={busy.n / busy.total} /></div>
            <Button size="sm" onClick={B.cancel} data-bx="cancel">{t('pub.exp.cancel')}</Button>
          </>
        ) : <Button variant="primary" icon="download" onClick={() => B.exportBatch()} disabled={!B.hasLevel() || !nMaps || !nNets} data-bx="export">{t('bx.go', { maps: nMaps, nets: nNets, n: nMaps * nNets })}</Button>}
        {last && !busy && <span class="pb-sub" data-bx="done">{t('bx.done', { maps: last.maps.length, nets: last.nets.length, mb: (last.zipBytes / 1e6).toFixed(1) })}{last.cancelled ? ` · ${t('bx.cancelled')}` : ''}</span>}
      </div>
    </div>
  );
}

/** Optimize tab: the generic build of every ticked map against 5,000,000 bytes (Publish > Export exports them) */
export function BatchMeasure() {
  useBatch();
  const [maps, setMaps] = useState([]);
  const ids = B.selectedMaps().join(',');
  useEffect(() => { let live = true; B.chosenMaps().then((l) => live && setMaps(l)); return () => { live = false; }; }, [ids]);
  const measuring = B.state.measuring;
  return (
    <section class="op-card bx" data-op="batch" data-bx="measure-card">
      <h3>{t('bx.opt.title')} <span class="op-sub">{t('bx.opt.hint')}</span></h3>
      <BatchPicker />
      <div class="bx-rows" data-bx="rows">
        {maps.map((m) => {
          const e = B.measureOf(m.id), fresh = B.isFresh(m), over = e && e.status === 'done' && e.bytes >= B.BUDGET;
          return (
            <div key={m.id} class={`bx-row${over ? ' over' : ''}`} data-bx-row={m.id} data-bytes={e && e.status === 'done' ? e.bytes : ''} data-stale={e && !fresh ? '1' : '0'}>
              <span class="ellipsis">{mapLabel(m)}</span>
              {!e ? <span class="op-sub">—</span> : e.status === 'running' ? <span class="op-inl"><Spinner size={12} /> {t('opt.measuring')}</span>
                : e.status === 'error' ? <span class="err">{e.error}</span>
                : <><b>{B.formatBytes(e.bytes)}</b><span class={over ? 'err' : 'ok'}>{over ? t('bx.opt.over', { n: (e.bytes - B.BUDGET + 1).toLocaleString('en-US') }) : t('bx.opt.fits')}</span>{!fresh && <i class="op-stale">{t('bx.opt.stale')}</i>}</>}
            </div>
          );
        })}
      </div>
      <div class="bx-actions"><Button size="sm" variant="primary" icon="activity" onClick={() => B.measureMaps()} disabled={!B.hasLevel() || measuring || !maps.length} data-bx="measure">{measuring ? t('opt.measuring') : t('bx.opt.measure')}</Button>
        <Button size="sm" icon="download" onClick={() => editor.run('module.publish.open')} data-bx="to-export">{t('bx.opt.toExport')}</Button></div>
      <div class="op-sub"><Icon name="info" size={13} /> {t('bx.opt.note')}</div>
    </section>
  );
}
