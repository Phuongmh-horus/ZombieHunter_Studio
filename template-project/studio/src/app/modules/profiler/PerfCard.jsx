// "Hiệu năng" card of the Publish Export tab (slot publish.export.extras): the build option "Gắn profiler" and the reader of one report of the profiler
// add-on (the ad's "Chép JSON" button, or __plProf.report() saved to a file). docs/PROFILER.md section 5.
import { useEffect, useRef } from 'preact/hooks';
import { t, getLang } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Icon } from '../../ui/icons.jsx';
import { Button, Check } from '../../ui/kit.jsx';
import { reportView, frameSeries, SLOTS } from './perf.mjs';
import * as P from './store.js';

const COLORS = { sim: '#4fc3f7', view: '#81c784', render: '#ffb74d', hud: '#ce93d8', other: '#78909c' };
const STEP_COLORS = { html: '#90a4ae', sdk: '#b0bec5', paint: '#80cbc4', unpack: '#4fc3f7', level: '#9fa8da', init: '#ffb74d', wait: '#ce93d8', frame: '#e57373' };
const n1 = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10).replace('.', getLang() === 'vi' ? ',' : '.') : '–');
const n0 = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '–');
const kilo = (v) => (Number.isFinite(v) ? (v >= 1000 ? `${n1(v / 1000)}k` : n0(v)) : '–');

function Grade({ g }) { return <span class={`pf-g ${g}`} data-grade={g}>{t(`pf.g.${g}`)}</span>; }
function Stat({ label, value, sub, g }) {
  return <div class="pf-stat"><span class="pf-k">{label}</span><b>{value}</b>{g ? <Grade g={g} /> : null}{sub ? <span class="pb-sub">{sub}</span> : null}</div>;
}

/** the frames of the report: the frame interval (grey, red over 33 ms) behind the stacked CPU work of each system, lines at 16.7 / 33.3 ms */
function FrameChart({ report }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, s = frameSeries(report, 600);
    const g = cv && cv.getContext && cv.getContext('2d');
    if (!g) return;
    const W = cv.width, H = cv.height, CAP = 66.7, y = (v) => Math.min(H, (v / CAP) * H);
    g.clearRect(0, 0, W, H);
    if (!s || !s.n) return;
    const bw = W / s.n;
    for (let i = 0; i < s.n; i++) {
      const x = i * bw, w = Math.max(1, bw - (bw > 3 ? 1 : 0));
      const dt = s.dt[i];
      if (Number.isFinite(dt)) { g.fillStyle = dt > 33.4 ? 'rgba(229,115,115,.45)' : 'rgba(160,170,180,.25)'; g.fillRect(x, H - y(dt), w, y(dt)); }
      let acc = 0;
      for (const k of SLOTS) {
        const v = s[k][i] || 0;
        if (!(v > 0)) continue;
        g.fillStyle = COLORS[k];
        g.fillRect(x, H - y(acc + v), w, y(acc + v) - y(acc));
        acc += v;
      }
    }
    g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(0, H - y(1000 / 60), W, 1);
    g.fillStyle = 'rgba(229,115,115,.6)'; g.fillRect(0, H - y(1000 / 30), W, 1);
  }, [report]);
  return <canvas ref={ref} class="pf-chart" width={1200} height={180} data-pf="chart" />;
}

function Report({ r }) {
  const v = reportView(r);
  if (!v) return null;
  const B = v.boot, F = v.frames, M = v.memory, total = B.first || 0;
  const work = F.work && F.work.avg;
  return (
    <div class="pf-report" data-pf="report" data-verdict={v.verdict}>
      <div class="pf-dev" data-pf="device" title={v.device.ua}>
        <Icon name="phone" size={13} /><b>{v.device.name}</b>
        <span class="pb-sub">{[v.device.dpr ? `@${v.device.dpr}x` : '', v.device.viewport, v.device.cores ? `${v.device.cores} CPU` : '', v.device.deviceMemory ? `${v.device.deviceMemory} GB` : '', v.device.gpu, v.device.network, v.device.build].filter(Boolean).join(' · ')}</span>
      </div>
      <div class="pb-sub">{t('pf.r.headless')}</div>

      <h4>{t('pf.r.boot')} <span class="pb-sub">{t('pf.r.first', { ms: n0(total) })}</span> <Grade g={v.grades.firstFrame} /></h4>
      <div class="pf-bar" data-pf="boot">
        {B.steps.map((s) => <i key={s.id} style={{ flex: `${Math.max(0.5, s.ms)} 0 0`, background: STEP_COLORS[s.id] || '#888' }} title={`${t(`pf.step.${s.id}`)}: ${n0(s.ms)} ms`} />)}
      </div>
      <div class="pf-legend">
        {B.steps.map((s) => <span key={s.id} data-step={s.id}><i style={{ background: STEP_COLORS[s.id] || '#888' }} />{t(`pf.step.${s.id}`)} <b>{n0(s.ms)}</b> ms{s.share != null ? ` (${n1(s.share)} %)` : ''}</span>)}
      </div>
      <div class="pf-sub">{t('pf.r.init')}</div>
      <div class="pf-grid" data-pf="init">
        {B.init.map((x) => (
          <div key={x.id} data-init={x.id}><span class="pf-k">{t(`pf.init.${x.id}`)}</span>
            <b>{x.ms == null ? '–' : `${n1(x.ms)} ms`}</b>
            {x.n ? <span class="pb-sub"> ×{x.n}</span> : null}{x.mb ? <span class="pb-sub"> · {n1(x.mb)} MB</span> : null}
            {x.flag ? <span class={`pf-flag ${x.flag}`}> {t(`pf.flag.${x.flag}`)}</span> : null}</div>
        ))}
      </div>
      <div class="pb-sub">{B.block ? t('pf.r.block', { ms: n0(B.block.maxMs), at: n0(B.block.at) }) : ''} <Grade g={v.grades.block} /> · {t('pf.r.files', { n: B.files })}</div>

      <h4>{t('pf.r.frames')} <span class="pb-sub">{t('pf.f.n', { n: F.recorded || 0 })}</span></h4>
      <div class="pf-stats" data-pf="frames">
        <Stat label={t('pf.f.fps')} value={n1(F.fps)} g={v.grades.fps} />
        <Stat label={t('pf.f.p95')} value={`${n1(F.interval.p95)} ms`} sub={`p50 ${n1(F.interval.p50)} · max ${n0(F.interval.max)}`} g={v.grades.p95} />
        <Stat label={t('pf.f.jank')} value={`${n1(F.jank.missedPct)} %`} sub={t('pf.f.over', { a: F.jank.over33 || 0, b: F.jank.over50 || 0, c: F.jank.over100 || 0 })} g={v.grades.jank} />
        <Stat label={t('pf.f.draw')} value={`${n0(F.calls.avg)} · ${kilo(F.tris.avg)}`} sub={`max ${n0(F.calls.max)}`} />
        <Stat label={t('pf.f.sim')} value={`${n1(F.simStep.p95)} ms`} sub={F.stepsMax ? `≤ ${F.stepsMax} / frame` : ''} />
      </div>
      <FrameChart report={r} />
      <div class="pf-sub">{t('pf.r.cpu')}: <b>{n1(work)} ms</b></div>
      <div class="pf-bar thin" data-pf="split">{v.frames.split.map((s) => <i key={s.id} style={{ flex: `${Math.max(0.2, s.share)} 0 0`, background: COLORS[s.id] }} title={`${s.id}: ${n1(s.avg)} ms`} />)}</div>
      <div class="pf-legend">{v.frames.split.map((s) => <span key={s.id} data-slot={s.id}><i style={{ background: COLORS[s.id] }} />{s.id} <b>{n1(s.avg)}</b> ms ({n1(s.share)} %)</span>)}</div>

      <h4>{t('pf.r.memory')} <Grade g={v.grades.ram} /></h4>
      <div class="pf-stats" data-pf="memory">
        <Stat label={`RAM~ ${t('pf.m.now')}`} value={`${n1(M.now.total)} MB`} sub={M.now.cpuSource === 'heap' ? `${t('pf.m.heap')} ${n1(M.now.heap)} + ${t('pf.m.gpu')} ${n1(M.now.gpu && M.now.gpu.total)}` : `${t('pf.m.ad')} ${n1(M.now.cpu)} + ${t('pf.m.gpu')} ${n1(M.now.gpu && M.now.gpu.total)}`} />
        <Stat label={`RAM~ ${t('pf.m.peak')}`} value={`${n1(M.peak.total)} MB`} sub={M.peak.heap ? `${t('pf.m.heap')} ${n1(M.peak.heap)} MB` : ''} />
        <Stat label={t('pf.m.gpu')} value={`${n1(M.now.gpu && M.now.gpu.total)} MB`} sub={M.now.three ? `${M.now.three.geometries} geo · ${M.now.three.textures} tex` : ''} />
      </div>
      {M.now.gpu && <div class="pb-sub">{t('pf.m.parts', { tx: n1(M.now.gpu.textures), buf: n1(M.now.gpu.buffers), db: n1(M.now.gpu.drawingBuffer), pack: n1(M.now.unzipped), au: n1(M.now.audio) })}</div>}
      <div class="pb-sub">{t('pf.r.est')}</div>

      <h4>{t('pf.r.issues')}</h4>
      <ul class="pf-issues" data-pf="issues">
        {v.issues.length ? v.issues.map((x) => <li key={x.id} class={x.level} data-issue={x.id}><Icon name={x.level === 'fail' ? 'xCircle' : x.level === 'warn' ? 'alert' : 'info'} size={12} />{t(`pf.i.${x.id}`, { n: x.n, detail: x.detail || '', mb: n1(x.mb) })}</li>)
          : <li class="pass"><Icon name="checkCircle" size={12} />{t('pf.i.none')}</li>}
      </ul>

      {v.markers.length > 0 && (
        <details class="pf-marks" data-pf="markers">
          <summary>{t('pf.r.markers')} ({v.markers.length})</summary>
          <div>{v.markers.map((m, i) => <span key={i} class={`pf-mark ${m.kind}`}><span class="pf-mono">{n1(m.t / 1000)}s</span> {m.kind}: {m.name}</span>)}</div>
        </details>
      )}
    </div>
  );
}

/** the build option: one box, off after every export run (a profiling build is a one-off test file) */
function Attach() {
  const on = P.st.attach, ok = P.available();
  return (
    <div class={`pf-attach${on ? ' on' : ''}`} data-pf="attach" data-on={on ? '1' : '0'}>
      <Check value={on} disabled={!ok} onChange={(v) => P.setAttach(v)} label={t('pf.attach')} />
      <div class="pb-sub">{!ok ? t('pf.attach.na') : on ? t('pf.attach.on') : t('pf.attach.off')}</div>
    </div>
  );
}

export function PerfCard() {
  useTopic(P.TOPIC);
  const s = P.st;
  const onFile = async (e) => {
    const f = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (f) P.loadText(await f.text(), f.name);
  };
  return (
    <div class="pb-card pf" data-pb="profiler" data-pf="card">
      <h3>{t('pf.title')}</h3>
      <div class="pb-sub">{t('pf.sub')}</div>
      <Attach />
      <div class="pf-srcbar">
        <label class="btn sm ghost pf-file" data-pf="file"><Icon name="upload" size={13} />{t('pf.file')}<input type="file" accept=".json,application/json" onChange={onFile} /></label>
      </div>
      {s.fileError && <div class="pf-warn" data-pf="filebad">{t('pf.file.bad')}</div>}
      {s.report && (
        <div class="pf-src" data-pf="source">
          <span>{t('pf.src.file', { name: s.fileName || 'JSON' })}</span>
          <Button size="sm" variant="ghost" icon="x" onClick={P.clearReport} data-pf="clear">{t('pf.clear')}</Button>
        </div>
      )}
      {s.report && <Report r={s.report} />}
    </div>
  );
}
