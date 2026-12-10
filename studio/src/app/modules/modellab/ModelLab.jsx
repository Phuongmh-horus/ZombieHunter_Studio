// Dock panel "Model" (bottom band, same shape as the Assets panel): the game's models (adapter.modelOptimize.models) in a list on the left; on the right ONE global setting on top
// (presets, Fit to budget, before / after check, Apply to all, Undo) and the own setting of the picked model below it (slider + presets, original | reduced side by side in one
// camera, triangles / vertices / bytes before -> after, budget status).  settings.modelGlobal = { detail } | { fit: 'budget' } and settings.modelDetail = { [id]: 0.05..1 } are
// undoable; an own entry wins over the global one.  Both are applied by bankForExport / bankForPlaytest (src/shared/modelopt): the same bytes in the preview, the playtest and every export.
// Each compare side is the game's own object when it gives modelOptimize.preview, else the mesh of codec.decode() (flat shaded + wireframe, no game renderer needed).
import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { fmtNum } from '../../core/util.js';
import { Button, Chip, Check, Empty, Field, Progress, Select, Slider, TextField } from '../../ui/kit.jsx';
import { formatBytes } from '../../../export/report.js';
import { ready, supported, simplifyModel, DETAIL_PRESETS, MIN_DETAIL, GLOBAL_PRESETS, FIT_FLOOR, sameGlobal } from '../../../shared/modelopt/index.js';
import { pick, ownOf, globalOf, sourceOf, effectiveDetail, worstOf, setDetail, resetModel, setGlobal, sourcesOf, usedModelIds, measureGlobal } from './fx.js';

const sleep0 = () => new Promise((r) => setTimeout(r, 0));
const budgetOf = (mo, m) => (mo.budgets && m.kind && mo.budgets[m.kind]) || null;
const modelsOf = (mo) => { try { return mo.models(editor) || []; } catch (e) { console.warn('modelOptimize.models', e); return []; } };
const presetOf = (g) => Object.keys(GLOBAL_PRESETS).find((k) => sameGlobal(GLOBAL_PRESETS[k], g)) || 'custom';

/** what every model gets under the current settings, worked out in small chunks so a long list (a global fit over every map) never freezes the panel */
function useResults(mo, models, src, wasm, own, g) {
  const [res, setRes] = useState({});
  const key = `${models.map((m) => m.id).join()}|${JSON.stringify(own || {})}|${JSON.stringify(g)}`;
  useEffect(() => {
    if (!src || !wasm) return undefined;
    let live = true;
    (async () => {
      const out = {};
      let n = 0;
      for (const m of models) {
        if (!src[m.id]) continue;
        const d = effectiveDetail(mo, m, src[m.id], g);
        out[m.id] = { d, s: simplifyModel(mo.codec, src[m.id], d).stats };
        if (++n % 6 === 0) { setRes({ ...out }); await sleep0(); if (!live) return; }
      }
      if (live) setRes(out);
    })();
    return () => { live = false; };
  }, [src, wasm, key]);   // eslint-disable-line react-hooks/exhaustive-deps
  return res;
}

export function ModelLabPanel() {
  useTopic('settings', 'level');
  const mo = editor.adapter && editor.adapter.modelOptimize, bank = editor.assets && editor.assets.bank;
  if (!mo || !bank) return <Empty icon="cube" title={t('panel.modellab')} />;
  return <Lab mo={mo} bank={bank} />;
}

function Lab({ mo, bank }) {
  const list = modelsOf(mo), listKey = list.map((m) => m.id).join();
  const [src, setSrc] = useState(null);                                      // id -> original bytes
  const [wasm, setWasm] = useState(false);
  const [sel, setSel] = useState(() => pick.id), [q, setQ] = useState(''), [kind, setKind] = useState('');
  const [onlyUsed, setOnlyUsed] = useState(() => !!bank.index), [used, setUsed] = useState(undefined);
  useEffect(() => { ready.then(() => setWasm(true)); }, []);
  // the Optimize panel opens a mesh here (selectModel): read what was asked before this panel existed, then follow new requests
  useEffect(() => { pick.id = null; return editor.on('modellab.pick', (e) => { if (e && e.id) { setSel(e.id); setQ(''); setKind(''); pick.id = null; } }); }, []);
  useEffect(() => {
    let live = true;
    usedModelIds(mo, bank, list).then((ids) => { if (live) setUsed(ids); });
    return () => { live = false; };
  }, [editor.rev, editor.level && editor.level.map, JSON.stringify((editor.settings.quality || {}).assetTier || ''), listKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pickRow = (id) => { setSel(id); requestAnimationFrame(() => { const h = document.querySelector('.ml-sel-h'); if (h) h.scrollIntoView({ block: 'nearest' }); }); };   // stacked layout: bring the editor under the global box into view
  const g = globalOf(), own = (editor.settings && editor.settings.modelDetail) || {};
  const candidates = list.filter((m) => !onlyUsed || used === null || used?.has(m.id) || ownOf(m.id) !== undefined || m.id === sel);
  const candidateKey = candidates.map((m) => m.id).join();
  useEffect(() => {
    if (onlyUsed && used === undefined) return;
    let live = true;
    sourcesOf(mo, bank, candidates).then((out) => { if (live) setSrc(out); });
    return () => { live = false; };
  }, [bank, candidateKey, onlyUsed, used === undefined]);   // eslint-disable-line react-hooks/exhaustive-deps
  const res = useResults(mo, candidates, src, wasm, own, g);
  if (!list.length) return <div class="ml" data-ml="empty"><Empty icon="cube" title={t('panel.modellab')} hint={t('ml.empty')} /></div>;
  if (!src || !wasm) return <div class="ml-loading" data-ml="loading">{t('ml.loading')}</div>;

  const kinds = [...new Set(list.map((m) => m.kind).filter(Boolean))];
  // `scope` = what the global box counts and measures (the models this scenario uses when that box is ticked); `shown` = the list rows (scope + the kind / name filters, which never change the global setting)
  const scope = list.filter((m) => src[m.id] && (!onlyUsed || !used || used.has(m.id) || ownOf(m.id) !== undefined));
  const shown = scope.filter((m) => (!kind || m.kind === kind) && (m.label || m.id).toLowerCase().includes(q.toLowerCase()));
  const cur = list.find((m) => m.id === sel && src[m.id]) || shown[0] || null;
  // the picked model is worked out right here (its own edit shows at once); the rest of the list comes from the chunked results
  const curD = cur ? effectiveDetail(mo, cur, src[cur.id], g) : 1, curR = cur ? simplifyModel(mo.codec, src[cur.id], curD) : null;
  const info = (m) => (cur && m.id === cur.id ? { d: curD, s: curR.stats } : res[m.id] || null);
  return (
    <div class="ml" data-ml="lab">
      <div class="ml-list">
        <div class="ml-filters">
          {kinds.length > 1 && <div data-ml="kinds"><Select value={kind} onChange={setKind} options={[{ value: '', label: t('ml.kind.all') }, ...kinds.map((k) => ({ value: k, label: k }))]} /></div>}
          <TextField value={q} onChange={setQ} placeholder={t('ml.filter')} />
        </div>
        <Check value={onlyUsed} label={t('ml.onlyUsed', { n: used ? used.size : list.length })} onChange={setOnlyUsed} />
        <div class="ml-rows">
          {shown.map((m) => {
            const x = info(m), s = x && x.s, w = s ? worstOf(s, budgetOf(mo, m)) : null, mine = ownOf(m.id) !== undefined;
            return (
              <button type="button" key={m.id} class={'ml-row' + (cur && m.id === cur.id ? ' on' : '')} onClick={() => pickRow(m.id)} data-ml={`row-${m.id}`} title={mine ? t('ml.row.own') : g ? t('ml.row.global') : ''}>
                <i class={'dot' + (mine ? ' on' : g ? ' glob' : '')} />
                <span class="ellipsis">{m.label || m.id}{m.kind ? <span class="ml-sub"> · {m.kind}</span> : null}</span>
                {s && <em class={w ? `ml-${w}` : ''}>{fmtNum(s.trisBefore)}{s.trisAfter !== s.trisBefore ? ` → ${fmtNum(s.trisAfter)}` : ''} · {Math.round((mo.mapDetail?.(m.id) ?? mo.zombieDetail?.(m.id) ?? x.d) * 100)}%</em>}
              </button>
            );
          })}
        </div>
        <div class="hint" data-ml="hint">{t('ml.hint', { n: Object.keys(own).length })}</div>
      </div>
      <div class="ml-pane">
        {!supported() && <div class="ml-warn">{t('ml.unsupported')}</div>}
        <div class="ml-cols">
          <GlobalBox mo={mo} models={scope} src={src} own={own} g={g} />
          <div class="ml-selbox">
            <div class="ml-sel-h">{cur ? t('ml.selTitle', { name: cur.label || cur.id }) : ''}</div>
            {!cur ? <div class="muted ml-empty">{t('ml.pick')}</div> : <ModelEditor mo={mo} m={cur} src={src[cur.id]} d={curD} r={curR} g={g} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** always on top of the right pane: one setting for every model without an own entry, presets, Fit to budget, a before / after check, Apply to all and Undo */
function GlobalBox({ mo, models, src, own, g }) {
  const [draft, setDraft] = useState(g), [prev, setPrev] = useState([]), [m, setM] = useState(null), [busy, setBusy] = useState(null);
  useEffect(() => { setDraft(g); setM(null); }, [JSON.stringify(g)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const changed = !sameGlobal(draft, g), fit = !!(draft && draft.fit), nOwn = models.filter((x) => Object.prototype.hasOwnProperty.call(own, x.id)).length;
  const pick = (k) => { setDraft(GLOBAL_PRESETS[k]); setM(null); };
  const apply = () => { setPrev([...prev, g]); setGlobal(draft, t('ml.g.applied', { name: t('ml.p.' + presetOf(draft)) })); editor.toast(t('ml.g.appliedToast', { n: models.length - nOwn }), { kind: 'ok' }); };
  const undo = () => { const last = prev[prev.length - 1]; setPrev(prev.slice(0, -1)); setGlobal(last, t('ml.g.undo')); };
  const compare = async () => {
    setBusy([0, 1]);
    try { setM(await measureGlobal(mo, models, src, draft, (a, b) => setBusy([a, b]))); } catch (e) { editor.toast(String((e && e.message) || e), { kind: 'error' }); }
    setBusy(null);
  };
  const budgets = Object.entries(mo.budgets || {}).filter(([, b]) => b && b.tris > 0).map(([k, b]) => `${k} ${fmtNum(b.tris)}`).join(' · ');
  return (
    <div class="ml-glob" data-ml="global">
      <div class="ml-glob-h"><b>{t('ml.g.title', { n: models.length })}</b>
        <span class="muted">{g ? t('ml.g.now', { name: t('ml.p.' + presetOf(g)) }) : t('ml.g.off')}{nOwn ? ' · ' + t('ml.g.own', { n: nOwn }) : ''}</span></div>
      <div class="ml-glob-p">
        {Object.keys(GLOBAL_PRESETS).map((k) => <Chip key={k} on={presetOf(draft) === k} onClick={() => pick(k)} data-ml={'preset-global-' + k}>{t('ml.p.' + k)}</Chip>)}
        {presetOf(draft) === 'custom' && <Chip on>{t('ml.p.custom')}</Chip>}
      </div>
      <Field label={t('ml.detail')}>
        <Slider value={(draft && draft.detail) || 1} min={MIN_DETAIL} max={1} step={0.01} disabled={fit} format={(v) => Math.round(v * 100) + '%'} onChange={(v) => { setDraft(v >= 1 ? null : { detail: v }); setM(null); }} />
      </Field>
      {fit && <div class="hint" data-ml="fit-hint">{t('ml.g.fitHint', { floor: Math.round(FIT_FLOOR * 100), budgets: budgets || '-' })}</div>}
      <div class="ml-glob-a">
        <Button size="sm" icon="activity" onClick={compare} disabled={!!busy || !models.length} data-ml="compare-global">{t('ml.g.compare')}</Button>
        <Button size="sm" variant="primary" icon="check" disabled={!changed} onClick={apply} data-ml="apply-global">{t('ml.g.apply')}</Button>
        <Button size="sm" variant="ghost" icon="undo" disabled={!prev.length} onClick={undo} data-ml="undo-global">{t('ml.g.undo')}</Button>
        {changed && <Button size="sm" variant="ghost" onClick={() => { setDraft(g); setM(null); }} data-ml="discard-global">{t('ml.g.discard')}</Button>}
      </div>
      {busy && <div class="ml-glob-busy"><Progress value={busy[0] / Math.max(1, busy[1])} /><span class="muted">{busy[0]}/{busy[1]}</span></div>}
      {m && (
        <div class="ml-kv" data-ml="global-result">
          <span>{t('ml.g.total', { n: m.models, r: m.reduced })}</span>
          <b class="mono">{fmtNum(m.trisBefore)} → {fmtNum(m.trisAfter)} {t('ml.tris')} · {formatBytes(m.bytesBefore)} → {formatBytes(m.bytesAfter)}{(m.overBefore || m.overAfter) ? ` · ${t('ml.g.over')} ${m.overBefore} → ${m.overAfter}` : ''}</b>
        </div>
      )}
      {m && m.stuck.length > 0 && <div class="hint warn" data-ml="global-stuck">{t('ml.g.stuck', { n: m.stuck.length, ids: m.stuck.slice(0, 4).join(', ') + (m.stuck.length > 4 ? '…' : '') })}</div>}
    </div>
  );
}

/** the own setting of the picked model (wins over the global one) + the original | reduced compare view */
function ModelEditor({ mo, m, src, d, r, g }) {
  const mapDetail = mo.mapDetail?.(m.id), shownDetail = mapDetail ?? mo.zombieDetail?.(m.id) ?? d;
  const locked = !!mo.locked?.(m.id);
  const budget = budgetOf(mo, m), s = r.stats, w = worstOf(s, budget), mine = ownOf(m.id) !== undefined, from = sourceOf(m.id);
  return (
    <div class="ml-ed" data-ml="editor">
      <Compare mo={mo} id={m.id} orig={src} bytes={r.bytes} stats={s} />
      <div class="ml-row2">
        <span>{t('ml.detail')}</span>
        <input type="range" min={MIN_DETAIL} max={1} step={0.01} value={shownDetail} disabled={locked} onInput={(e) => setDetail(m.id, +e.currentTarget.value)} data-ml="slider" />
        <b>{Math.round(shownDetail * 100)}%</b>
      </div>
      <div class="ml-row2 ml-presets">
        {DETAIL_PRESETS.map((p) => <Button key={p} size="sm" disabled={locked} variant={Math.abs(shownDetail - p) < 1e-6 ? 'primary' : 'ghost'} onClick={() => setDetail(m.id, p)} data-ml={`preset-${p}`}>{Math.round(p * 100)}%</Button>)}
        {mine && <Button size="sm" variant="ghost" icon="restart" onClick={() => resetModel(m.id)} data-ml="reset">{g ? t('ml.followGlobal') : t('ml.reset')}</Button>}
      </div>
      <div class="ml-sub" data-ml="source">{locked ? (mapDetail ? t('ml.mapDetail', { pct: 100 * mapDetail }) : t('ml.zombieFull')) : from === 'own' ? t('ml.src.own', { pct: Math.round(d * 100) }) : from === 'global' ? t('ml.src.global', { pct: Math.round(d * 100) }) : t('ml.src.none')}</div>
      <div class="ml-sub" data-ml="stats">
        {fmtNum(s.trisBefore)} → {fmtNum(s.trisAfter)} {t('ml.tris')} · {fmtNum(s.vertsBefore)} → {fmtNum(s.vertsAfter)} {t('ml.verts')} · {formatBytes(s.bytesBefore)} → {formatBytes(s.bytesAfter)}
        {budget ? ` · ${t('ml.budget')} ${fmtNum(budget.tris)} ${t('ml.tris')}${budget.bytes ? ' / ' + formatBytes(budget.bytes) : ''}` : ''}
        {w ? <b class={`ml-${w}`}> · {t('ml.status.' + w)}</b> : null}
        {d < 1 && !r.reduced ? <div>{t('ml.reason.none')}</div> : null}
      </div>
      <div class="ml-sub">{t('ml.note')}</div>
    </div>
  );
}

const clear = (g) => {
  for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) m.dispose(); }); }
};
/** the generic view of a decoded mesh */
function meshView(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.position), 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.index), 1));
  g.computeVertexNormals();
  const out = new THREE.Group();
  out.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc9d4e0, flatShading: true, roughness: 0.8 })),
    new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: 0x0c1520, transparent: true, opacity: 0.35 })));
  return out;
}
/** the object of one side: the game's own (modelOptimize.preview) or the decoded mesh; a throwing hook falls back to the mesh */
function sideView(mo, id, bytes) {
  const m = mo.codec.decode(bytes);
  let obj = null, source = 'mesh';
  if (mo.preview) { try { obj = mo.preview({ THREE, bytes, id }); if (obj) source = 'game'; } catch (e) { console.warn('modelOptimize.preview', e); } }
  return { obj: obj || meshView(m), source, tris: m.index.length / 3 };
}

/** original | reduced side by side in ONE WebGL context, one camera pose for both (turntable, drag to orbit); both are framed by the ORIGINAL bounds, so a smaller model looks smaller */
function Compare({ mo, id, orig, bytes, stats }) {
  const ref = useRef(null), st = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    let r;
    try { r = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) { return undefined; }     // no WebGL: the table still works
    const mk = () => {
      const scene = new THREE.Scene(), group = new THREE.Group(), sun = new THREE.DirectionalLight(0xffffff, 1.5);
      scene.background = new THREE.Color(0x14202e); sun.position.set(2, 3, 4);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2), sun, group);
      return { scene, group };
    };
    const A = mk(), B = mk(), cam = new THREE.PerspectiveCamera(40, 1, 0.01, 1000), pose = { yaw: 0, pitch: 0, drag: null };
    r.setScissorTest(true);
    let raf = 0, W = 0, H = 0;
    const loop = () => {
      const w = canvas.clientWidth || 2, h = canvas.clientHeight || 1, half = Math.floor(w / 2);
      if (w !== W || h !== H) { W = w; H = h; r.setSize(w, h, false); cam.aspect = half / h; cam.updateProjectionMatrix(); }
      if (!pose.drag) pose.yaw += 0.01;
      for (const s of [A, B]) { s.group.rotation.y = pose.yaw; s.group.rotation.x = pose.pitch; }
      r.setViewport(0, 0, half, h); r.setScissor(0, 0, half, h); r.render(A.scene, cam);
      r.setViewport(half, 0, w - half, h); r.setScissor(half, 0, w - half, h); r.render(B.scene, cam);
      raf = requestAnimationFrame(loop);
    };
    st.current = { cam, A, B, pose }; loop();
    return () => { cancelAnimationFrame(raf); clear(A.group); clear(B.group); r.dispose(); st.current = null; };
  }, []);
  useEffect(() => {
    const s = st.current;
    if (!s || !bytes || !orig) return;
    clear(s.A.group); clear(s.B.group);
    let a, b;
    try { a = sideView(mo, id, orig); b = sideView(mo, id, bytes); } catch (e) { console.warn('model compare', e); return; }
    const bs = new THREE.Box3().setFromObject(a.obj).getBoundingSphere(new THREE.Sphere());
    for (const x of [a, b]) x.obj.position.sub(bs.center);
    s.A.group.add(a.obj); s.B.group.add(b.obj);
    Object.assign(ref.current, { __mlTris: b.tris, __mlTrisOrig: a.tris, __mlSource: b.source, __mlSourceOrig: a.source });   // test probes
    s.cam.position.set(0, bs.radius * 0.6, bs.radius * 3.4); s.cam.lookAt(0, 0, 0);
  }, [bytes, orig, id]);
  const drag = (e) => {
    const p = st.current && st.current.pose;
    if (!p || !p.drag) return;
    p.yaw += (e.clientX - p.drag.x) * 0.01; p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch + (e.clientY - p.drag.y) * 0.01)); p.drag = { x: e.clientX, y: e.clientY };
  };
  const down = (e) => { if (st.current) { e.currentTarget.setPointerCapture(e.pointerId); st.current.pose.drag = { x: e.clientX, y: e.clientY }; } };
  const up = () => { if (st.current) st.current.pose.drag = null; };
  const cut = stats && stats.trisBefore ? Math.round((1 - stats.trisAfter / stats.trisBefore) * 100) : 0;
  return (
    <div class="ml-cmp" data-ml="compare">
      <canvas ref={ref} class="ml-view" data-ml="view" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} />
      {stats && <span class="ml-tag l" data-ml="tag-orig">{t('ml.orig')} · {fmtNum(stats.trisBefore)} {t('ml.tris')}</span>}
      {stats && <span class="ml-tag r" data-ml="tag-red">{t('ml.reduced')} · {fmtNum(stats.trisAfter)} {t('ml.tris')}{cut > 0 ? ` (−${cut}%)` : ''}</span>}
    </div>
  );
}
