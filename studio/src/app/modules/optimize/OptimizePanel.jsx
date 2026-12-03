// Dock panel "Tối ưu" / "Optimize" (bottom band): the size and cost of the OPEN scenario's build. A budget header (real exporter numbers against 5,000,000 bytes), presets,
// why-is-it-big, the table of the files that are really in this build with per-file actions, and static runtime hints. Roles: UA = budget + presets + why big; Dev = everything.
// Nothing changes by itself: a build over budget is shown, never trimmed behind the user's back. docs/OPTIMIZE.md.
import { useEffect, useMemo, useReducer, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { useRole } from '../../core/role.js';
import { fmtNum } from '../../core/util.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Segmented, TextField, Spinner, Progress, Empty, cx } from '../../ui/kit.jsx';
import { formatBytes } from '../../../export/report.js';
import { selectAsset } from '../assets/fx.js';
import { BatchMeasure } from '../scenario/BatchExport.jsx';
import * as M from './model.mjs';
import * as S from './store.js';

const B = (n) => formatBytes(Math.abs(n));
const sgn = (n) => (n === 0 ? '±0' : `${n > 0 ? '+' : '−'}${B(n)}`);
const CAT_COLOR = { code: '#5aa9ff', models: '#38e58f', textures: '#ffb41f', audio: '#ff6b8b', vfx: '#c084ff', map: '#2dd4bf', ui: '#f59e0b', other: '#8b95a7' };

function useOptimize() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => S.store.on('change', () => force()), []);
  useTopic('level', 'settings', 'assetfx', 'assetfx.busy', 'role');
}

// ------------------------------------------------------------------------------------------------------------------------------------ header
function Header({ b }) {
  const c = S.st.cat, total = S.st.total, busy = S.st.status === 'running';
  const [nets, setNets] = useState(false);
  const scale = Math.max(b.limit, total) * 1.03 || 1;
  const state = S.st.report ? b.state : 'none';
  return (
    <div class={cx('op-head', `s-${state}`)} data-op="budget" data-state={state}>
      <div class="op-big">
        <b data-op="total" data-bytes={total}>{S.st.report ? B(total) : '—'}</b>
        <span class="op-lim">/ {B(b.limit)}</span>
        {S.st.report && <span class={cx('op-tag', state)} data-op="state">{t(`opt.state.${state}`)}</span>}
        {busy && <span class="op-busy" data-op="busy"><Spinner size={13} /> {t('opt.measuring')}</span>}
        {!busy && S.isStale() && S.st.report && <span class="op-stale">{t('opt.stale')}</span>}
        <span class="op-sub" data-op="exact">{S.st.report ? t('opt.exact', { n: fmtNum(total), rest: b.over ? t('opt.over.by', { n: fmtNum(b.mustSave) }) : t('opt.left', { n: fmtNum(b.remaining) }) }) : t('opt.noReport')}</span>
      </div>
      {c && (
        <>
          <div class="op-bar" role="img" aria-label={t('opt.bar')}>
            {M.CATEGORIES.filter((k) => c[k] > 0).map((k) => <i key={k} class={`c-${k}`} style={{ width: `${(c[k] / scale) * 100}%`, background: CAT_COLOR[k] }} data-tip={`${t(`opt.cat.${k}`)}: ${B(c[k])}`} />)}
            <i class="lim" style={{ left: `${(b.limit / scale) * 100}%` }} />
          </div>
          <div class="op-legend" data-op="legend">
            {M.CATEGORIES.filter((k) => c[k] > 0).map((k) => <span key={k} data-op={`cat-${k}`} data-bytes={c[k]}><i style={{ background: CAT_COLOR[k] }} />{t(`opt.cat.${k}`)} <b>{B(c[k])}</b></span>)}
            <button type="button" class="op-link" onClick={() => setNets(!nets)} aria-expanded={nets} data-op="nets-toggle"><Icon name="chevDown" size={12} /> {t('opt.nets', { n: b.networksOver, m: b.networks.length })}</button>
          </div>
          {nets && (
            <div class="op-netlist" data-op="nets">
              {b.networks.map((n) => (
                <span key={n.id} class={cx('op-net', n.state)} data-net={n.id} data-state={n.state}>{n.name} · {n.exact ? '' : '≈ '}{B(n.bytes)} / {B(n.limit)}</span>
              ))}
              <div class="op-sub">{t('opt.nets.note')}</div>
            </div>
          )}
        </>
      )}
      {S.st.status === 'error' && <div class="op-note err" data-op="error">{t('opt.error', { msg: S.st.error })}</div>}
      {S.st.report && !S.st.complete && <div class="op-note warn">{t('opt.incomplete')}</div>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ presets + why big
function Presets({ b }) {
  const now = S.presetNow();
  return (
    <section class="op-card" data-op="presets">
      <h3>{t('opt.presets')} <span class="op-sub">{t('opt.presets.hint')}</span></h3>
      <div class="op-presets">
        {S.PRESETS.map((p) => {
          const e = S.st.est[p.id], on = now === p.id, done = e && e.state === 'done', over = done && e.bytes >= b.limit;
          return (
            <div key={p.id} class={cx('op-preset', on && 'on', over && 'over')} data-op={`preset-${p.id}`} data-on={on ? '1' : '0'}>
              <div class="op-ph"><b>{t(`opt.preset.${p.id}`)}</b>{on && <span class="op-tag ok">{t('opt.preset.current')}</span>}</div>
              <div class="op-est" data-op={`est-${p.id}`} data-bytes={done ? e.bytes : ''}>
                {done ? <><b>{B(e.bytes)}</b> <span class={cx('op-d', e.saved > 0 ? 'good' : e.saved < 0 ? 'bad' : '')}>{e.saved === 0 ? '±0' : e.saved > 0 ? `−${B(e.saved)}` : `+${B(e.saved)}`}</span> <i class="op-estag">{t('opt.estimate')}</i></>
                  : e && e.state === 'run' ? <span class="op-inl"><Spinner size={12} /> {t('opt.estimating')} {e.done}/{e.total}</span> : e && e.state === 'na' ? '—' : <span class="op-sub">{S.st.report ? t('opt.waiting') : '—'}</span>}
              </div>
              {done && <div class={cx('op-sub', over && 'err')}>{over ? t('opt.preset.stillOver', { n: fmtNum(e.bytes - b.limit + 1) }) : t('opt.preset.fits')}</div>}
              <div class="op-price"><b>{t('opt.price')}</b> {t(p.price)}</div>
              <Button size="sm" variant={on ? 'ghost' : 'primary'} disabled={on || !S.st.report} onClick={() => S.applyPreset(p.id)} data-op={`apply-${p.id}`}>{on ? t('opt.preset.current') : t('opt.preset.apply')}</Button>
            </div>
          );
        })}
      </div>
      <div class="op-sub">{t('opt.presets.note')}</div>
    </section>
  );
}

function WhyBig() {
  const w = useMemo(() => (S.st.report ? M.whyBig(S.st.report, S.st.rows, 5) : null), [S.st.report]);
  if (!w) return null;
  const adviceKey = w.topKind ? `opt.tip.${w.topKind.id}` : '';
  return (
    <section class="op-card" data-op="why">
      <h3>{t('opt.why')}</h3>
      <div class="op-why">
        <div>
          {w.kinds.map((k) => (
            <div key={k.id} class="op-bar1" data-op={`why-${k.id}`}>
              <span>{t(`opt.cat.${k.id}`)}</span><i style={{ '--w': k.share, '--c': CAT_COLOR[k.id] }} /><b>{B(k.bytes)} · {Math.round(k.share * 100)}%</b>
            </div>
          ))}
        </div>
        <div>
          <div class="op-sub">{t('opt.why.files')}</div>
          {w.files.map((r) => <div key={r.path} class="op-bar1" data-op="why-file"><span class="ellipsis" data-tip={r.path}>{r.name}</span><i style={{ '--w': r.share * 4, '--c': CAT_COLOR[r.kind] }} /><b>{B(r.bytes)} · {(r.share * 100).toFixed(1)}%</b></div>)}
        </div>
      </div>
      {adviceKey && <div class="op-advice" data-op="advice"><Icon name="info" size={14} /> {t('opt.why.top', { name: t(`opt.cat.${w.topKind.id}`), pct: Math.round(w.topKind.share * 100) })} {t(adviceKey)}</div>}
    </section>
  );
}

function OverBudget({ b }) {
  if (!b.over) return null;
  const ok = S.PRESETS.filter((p) => S.st.est[p.id] && S.st.est[p.id].state === 'done' && S.st.est[p.id].bytes < b.limit);
  return (
    <div class="op-over" role="alert" data-op="over">
      <Icon name="alert" size={18} />
      <div>
        <b>{t('opt.over.title', { n: fmtNum(b.mustSave) })}</b>
        <div>{t('opt.over.body')}</div>
        <div class="op-sub" data-op="over-plan">{ok.length ? t('opt.over.fit', { names: ok.map((p) => t(`opt.preset.${p.id}`)).join(', ') }) : S.st.est.smallest && S.st.est.smallest.state === 'done' ? t('opt.over.none') : t('opt.over.wait')}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ dev: leave out, tiers, options, audit
function LeaveOut() {
  const names = { bgm: 'opt.excl.bgm', sound: 'opt.excl.sound' };
  return (
    <section class="op-card" data-op="leaveout">
      <h3>{t('opt.excl.title')}</h3>
      <div class="op-sub">{t('opt.excl.hint')}</div>
      {M.EXCLUSIONS.map((ex) => {
        const e = S.st.excl[ex.id];
        return (
          <div key={ex.id} class="op-line" data-op={`excl-${ex.id}`} data-state={e ? e.state : 'wait'}>
            <div class="grow"><b>{t(names[ex.id])}</b>
              <div class="op-sub">{!e ? t('opt.waiting') : e.state === 'already' ? t('opt.excl.already') : e.state === 'none' ? t('opt.excl.none') : t('opt.excl.drops', { n: e.dropped.length, size: B(e.bytes) })}</div>
              {e && e.state === 'ok' && <div class="op-warn"><Icon name="alert" size={13} /> {t('opt.excl.warn')}</div>}
            </div>
            <Button size="sm" disabled={!e || e.state !== 'ok'} onClick={() => S.applyExclusion(ex.id)} data-op={`excl-apply-${ex.id}`}>{t('opt.excl.apply')}</Button>
          </div>
        );
      })}
      {S.tiersOf().length > 1 && (
        <div class="op-line" data-op="tiers">
          <div class="grow"><b>{t('opt.tier.title')}</b><div class="op-sub">{t('opt.tier.hint')}</div></div>
          <Segmented value={M.tierOfSettings(editor.settings)} options={S.tiersOf().map((x) => ({ value: x, label: `${x}${S.st.tiers[x] ? ` · ${S.st.tiers[x].saved >= 0 ? '−' : '+'}${B(S.st.tiers[x].saved)}` : ''}` }))} onChange={S.setTier} />
        </div>
      )}
      {S.levers().map((l) => (
        <div key={l.id} class="op-line" data-op={`lever-${l.id}`}>
          <div class="grow"><b>{t(`opt.lever.${l.id}`)}</b><div class="op-sub">{l.active ? t('opt.lever.on') : t('opt.lever.save', { size: B(l.saving) })}{l.warn ? ` · ${t('opt.lever.risky')}` : ''}</div></div>
          <Button size="sm" disabled={l.active} onClick={() => S.applyLever(l)}>{t('opt.excl.apply')}</Button>
        </div>
      ))}
    </section>
  );
}

function Audit() {
  const a = S.st.analysis;
  if (!a) return null;
  const items = a.audit;
  return (
    <section class="op-card" data-op="audit">
      <h3>{t('opt.audit.title')}</h3>
      {!items.length ? <div class="op-sub" data-op="audit-clean"><Icon name="checkCircle" size={14} /> {t('opt.audit.clean', { n: S.st.rows.length })}</div>
        : items.map((i, k) => <div key={k} class={cx('op-audit', i.severity)} data-code={i.code}><Icon name={i.severity === 'error' ? 'xCircle' : i.severity === 'warning' ? 'alert' : 'info'} size={14} /> <b>{t(`opt.audit.${i.code}`)}</b> <span class="mono">{i.path}</span><div class="op-sub">{t(`opt.audit.${i.code}.why`)}</div></div>)}
      <div class="op-sub" data-op="packs">{t('opt.packs')}: {a.packs.slice(0, 6).map((p) => `${p.pack} ${B(p.bytes)}`).join(' · ')}</div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ dev: table
const COLS = [['name', 'opt.col.name'], ['kind', 'opt.col.kind'], ['tier', 'opt.col.tier'], ['bytes', 'opt.col.bytes'], ['share', 'opt.col.share']];

function useQuick(row, items, compute) {
  const [v, setV] = useState({});
  useEffect(() => {
    let live = true;
    (async () => { const out = {}; for (const it of items) { try { out[it.id] = await compute(it); } catch { out[it.id] = null; } if (!live) return; setV({ ...out }); } })();
    return () => { live = false; };
  }, [row.path, row.packed]);                                  // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

function Quick({ row, acts, own }) {
  const a = acts[0], image = a.kind === 'image', audio = a.kind === 'audio';
  const items = image ? M.IMAGE_QUICK : audio ? M.AUDIO_QUICK : M.DETAIL_QUICK.map((d) => ({ id: String(d), d }));
  const vals = useQuick(row, items, async (it) => (a.kind === 'detail' ? M.rowSaving(row, await S.previewDetail(row, it.d), S.st.factor) : M.rowSaving(row, await S.previewPacked(row, it.pref), S.st.factor)));
  const disabled = !!a.disabled;
  return (
    <div class="op-quick" data-op="quick">
      {items.map((it) => {
        const v = vals[it.id];
        return (
          <Button key={it.id} size="sm" disabled={disabled} onClick={() => (a.kind === 'detail' ? S.applyDetail(row, it.d) : S.applyFilePref(row, it.pref))} data-op={`q-${it.id}`}>
            {t(`opt.q.${a.kind === 'detail' ? 'detail' : it.id}`, { n: it.d ? Math.round(it.d * 100) : '' })}{v === undefined ? '' : v === null ? '' : ` · ${v >= 0 ? '−' : '+'}${B(v)}`}
          </Button>
        );
      })}
      {own && <Button size="sm" variant="ghost" icon="restart" onClick={() => S.resetFile(row)} data-op="row-reset">{t('opt.row.reset')}</Button>}
      {disabled && <span class="op-warn">{t(a.disabled)}</span>}
    </div>
  );
}

function Detail({ row }) {
  const acts = M.actionsFor(row, S.ownOf(row)), own = M.hasOwnEdit(row, S.ownOf(row)), refs = S.refsOf(row.path), why = S.reasonOf(row.path), owner = S.ownerLabel(row.path), id = S.st.models.get(row.path);
  const dropIn = M.EXCLUSIONS.find((ex) => S.st.excl[ex.id] && S.st.excl[ex.id].state === 'ok' && S.st.excl[ex.id].dropped.some((r) => r.path === row.path));
  return (
    <div class="op-detail" data-op="detail" data-path={row.path}>
      <div class="op-kv"><span>{t('opt.d.path')}</span><b class="mono">{row.path}</b></div>
      <div class="op-kv"><span>{t('opt.d.size')}</span><b data-op="d-size">{fmtNum(row.raw)} B → {fmtNum(row.packed)} B {t('opt.d.packed')} → {fmtNum(row.bytes)} B {t('opt.d.inBuild')}</b></div>
      {owner && <div class="op-kv"><span>{t('opt.d.owner')}</span><b>{owner}</b></div>}
      {why && <div class="op-kv"><span>{t('opt.d.why')}</span><b>{why}</b></div>}
      <div class="op-kv" data-op="deps"><span>{t('opt.d.deps')}</span><b>{refs.length ? refs.slice(0, 6).map((p) => p.split('/').pop()).join(', ') + (refs.length > 6 ? ` +${refs.length - 6}` : '') : t('opt.d.deps.none')}</b></div>
      {acts.length > 0 && acts[0].kind !== 'none' && <Quick key={row.path} row={row} acts={acts} own={own} />}
      {acts[0] && acts[0].kind === 'none' && <div class="op-warn">{t(acts[0].disabled)}</div>}
      {acts.length === 0 && own && <Button size="sm" variant="ghost" icon="restart" onClick={() => S.resetFile(row)} data-op="row-reset">{t('opt.row.reset')}</Button>}
      <div class="op-quick">
        {(row.kind === 'textures' || row.kind === 'ui' || row.kind === 'audio') && row.sub !== 'doc' && row.sub !== 'index' && <Button size="sm" variant="ghost" icon="external" onClick={() => { selectAsset(row.path); editor.setUi({ dockOpen: true, dockTab: 'assets' }); }} data-op="open-assets">{t('opt.open.assets')}</Button>}
        {id && editor.service('modellab') && <Button size="sm" variant="ghost" icon="cube" onClick={() => editor.service('modellab').open(id)} data-op="open-modellab">{t('opt.open.modellab')}</Button>}
      </div>
      <div class={cx('op-excl', dropIn ? 'can' : 'req')} data-op="exclude" data-can={dropIn ? '1' : '0'}>
        {dropIn ? <><span class="op-warn"><Icon name="alert" size={13} /> {t('opt.row.excl.can', { setting: t(`opt.excl.${dropIn.id}`), n: S.st.excl[dropIn.id].dropped.length })}</span>
          <Button size="sm" onClick={() => S.applyExclusion(dropIn.id)} data-op="row-exclude">{t('opt.row.excl')}</Button></>
          : <span class="op-sub"><Icon name="lock" size={13} /> {t('opt.row.excl.required')}</span>}
      </div>
    </div>
  );
}

function AssetsTab() {
  const [kind, setKind] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useState({ key: 'bytes', dir: 'desc' }), [sel, setSel] = useState(null);
  const rows = useMemo(() => M.sortRows(M.filterRows(S.st.rows, { kind, q }), sort.key, sort.dir), [S.st.rows, kind, q, sort.key, sort.dir]);
  const kinds = M.KINDS.filter((k) => S.st.rows.some((r) => r.kind === k));
  const own = editor.settings.assetPrefs || {};
  if (!S.st.report) return <div class="op-empty">{S.st.status === 'running' ? <><Spinner size={16} /> {t('opt.measuring')}</> : t('opt.noReport')}</div>;
  return (
    <div class="op-assets" data-op="assets">
      <div class="op-tools">
        <TextField value={q} onChange={setQ} placeholder={t('opt.search')} data-op="search" commit="input" />
        <div class="op-kinds" data-op="kinds">
          <button type="button" class={cx('op-k', kind === 'all' && 'on')} onClick={() => setKind('all')} data-op="kind-all">{t('opt.kind.all')} {S.st.rows.length}</button>
          {kinds.map((k) => <button key={k} type="button" class={cx('op-k', kind === k && 'on')} onClick={() => setKind(k)} data-op={`kind-${k}`}><i style={{ background: CAT_COLOR[k] }} />{t(`opt.cat.${k}`)} {S.st.rows.filter((r) => r.kind === k).length}</button>)}
        </div>
        <span class="op-sub" data-op="count">{t('opt.shown', { n: rows.length, m: S.st.rows.length })}</span>
      </div>
      <div class="op-table" role="table">
        <div class="op-tr op-th" role="row">
          {COLS.map(([k, label]) => <button key={k} type="button" role="columnheader" class={cx('op-c', `c-${k}`, sort.key === k && 'on')} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
            onClick={() => setSort(sort.key === k ? { key: k, dir: sort.dir === 'desc' ? 'asc' : 'desc' } : { key: k, dir: k === 'bytes' || k === 'share' ? 'desc' : 'asc' })} data-op={`sort-${k}`}>{t(label)}{sort.key === k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>)}
        </div>
        <div class="op-tbody" data-op="rows">
          {rows.map((r) => {
            const led = S.st.ledger.get(r.path), on = sel === r.path;
            return (
              <div key={r.path}>
                <div class={cx('op-tr', 'op-row', on && 'sel')} role="row" tabIndex={0} onClick={() => setSel(on ? null : r.path)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(on ? null : r.path); } }} data-op="row" data-path={r.path} data-kind={r.kind} data-tier={r.tier} data-bytes={r.bytes}>
                  <span class="c-name ellipsis" data-tip={r.path}>{own[r.path] || (S.st.models.get(r.path) && ((editor.settings.modelDetail || {})[S.st.models.get(r.path)] < 1)) ? <i class="op-dot" data-tip={t('opt.row.edited')} /> : null}{r.name}</span>
                  <span class="c-kind"><i style={{ background: CAT_COLOR[r.kind] }} />{t(`opt.cat.${r.kind}`)}</span>
                  <span class="c-tier">{r.tier || '—'}</span>
                  <span class="c-bytes">{B(r.bytes)}{led && S.isStale() ? <em class="op-led" data-op="ledger">{led.after < led.before ? '−' : '+'}{B(led.before - led.after)}</em> : null}</span>
                  <span class="c-share">{(r.share * 100).toFixed(1)}%</span>
                </div>
                {on && <Detail row={r} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ dev: runtime hints
function Stat({ id, label, value, tone, children }) {
  return <div class={cx('op-stat', tone)} data-op={`hint-${id}`}><div class="op-sub">{label}</div><b>{value}</b>{children && <div class="op-sub">{children}</div>}</div>;
}
function RuntimeTab() {
  const a = S.st.analysis;
  if (!a) return <div class="op-empty">{S.st.status === 'running' ? <><Spinner size={16} /> {t('opt.measuring')}</> : t('opt.noReport')}</div>;
  const h = a.hints, tone = (v, warn) => (v > warn ? 'warn' : '');
  return (
    <div class="op-runtime" data-op="runtime">
      <div class="op-note info"><Icon name="info" size={14} /> {t('opt.rt.note')}</div>
      <div class="op-stats">
        <Stat id="tris" label={t('opt.rt.tris')} value={fmtNum(h.triangles.total)} tone={tone(h.triangles.total, 150000)}>{t('opt.rt.tris.d', { map: fmtNum(h.triangles.map), ch: fmtNum(h.triangles.characters), pr: fmtNum(h.triangles.props) })}</Stat>
        <Stat id="draws" label={t('opt.rt.draws')} value={fmtNum(h.drawCalls.map + h.drawCalls.perInstance)} tone={tone(h.drawCalls.map + h.drawCalls.perInstance, 300)}>{t('opt.rt.draws.d', { map: fmtNum(h.drawCalls.map), objs: fmtNum(h.drawCalls.objects), inst: fmtNum(h.drawCalls.perInstance) })}</Stat>
        <Stat id="tex" label={t('opt.rt.tex')} value={B(h.textures.bytes)} tone={tone(h.textures.bytes, 96e6)}>{t('opt.rt.tex.d', { n: h.textures.count, top: h.textures.top[0] ? `${h.textures.top[0].path.split('/').pop()} ${h.textures.top[0].w}×${h.textures.top[0].h}` : '—' })}</Stat>
        <Stat id="audio" label={t('opt.rt.audio')} value={`${h.audio.clips}`}>{t('opt.rt.audio.d', { mem: B(h.audio.decodedBytes), s: h.audio.seconds.toFixed(0) })}</Stat>
        <Stat id="fx" label={t('opt.rt.fx')} value={`${h.particles.systems}`}>{t('opt.rt.fx.d', { fx: h.particles.effects.length, max: fmtNum(h.particles.max) })}</Stat>
        <Stat id="enemies" label={t('opt.rt.enemies')} value={h.enemies.peak === null ? '—' : fmtNum(h.enemies.peak)}>{t('opt.rt.enemies.d')}</Stat>
      </div>
      <div class="op-sub">{t('opt.rt.models')}</div>
      <div class="op-models" data-op="models">{h.triangles.models.slice(0, 8).map((m) => <span key={m.id} class="op-chip">{m.id} · {fmtNum(m.tris)} {t('opt.rt.tris.s')}{m.bones ? ` · ${m.bones} ${t('opt.rt.bones')}` : ''} · {m.draws} {t('opt.rt.draw.s')}</span>)}</div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ panel
export function OptimizePanel() {
  useOptimize();
  const role = useRole(), dev = role === 'dev';
  const [tab, setTab] = useState('overview');
  const key = S.keyNow();
  useEffect(() => {
    if (!S.hasLevel()) return undefined;
    const h = setTimeout(() => { S.measure(); }, S.st.report ? 700 : 80);
    return () => clearTimeout(h);
  }, [key]);                                                    // eslint-disable-line react-hooks/exhaustive-deps
  if (!S.hasLevel()) return <Empty icon="chart" title={t('panel.optimize')} hint={t('opt.noLevel')} />;
  const b = S.budget(), cur = !dev && tab !== 'overview' ? 'overview' : tab;
  return (
    <div class="op" data-op="panel" data-role={role}>
      <Header b={b} />
      {dev && (
        <div class="op-tabs" role="tablist" data-op="tabs">
          {['overview', 'assets', 'runtime'].map((id) => <button key={id} type="button" role="tab" aria-selected={cur === id} class={cx('op-tab', cur === id && 'on')} onClick={() => setTab(id)} data-op={`tab-${id}`}>{t(`opt.tab.${id}`)}</button>)}
        </div>
      )}
      <div class="op-pane" data-tab={cur}>
        {cur === 'overview' && <>
          <OverBudget b={b} />
          <div class="op-cols">
            <Presets b={b} />
            <WhyBig />
          </div>
          {editor.adapter.id === 'zombie-hunter' && editor.level && editor.level.format === 'zh-scenario' && <BatchMeasure />}
          {dev && <div class="op-cols"><LeaveOut /><Audit /></div>}
          <div class="op-sub" data-op="rule">{t('opt.rule')}</div>
        </>}
        {cur === 'assets' && dev && <AssetsTab />}
        {cur === 'runtime' && dev && <RuntimeTab />}
      </div>
    </div>
  );
}
