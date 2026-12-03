// Model Lab dialog: the game's models (adapter.modelOptimize.models) with triangles / bytes before -> after and the budget of their kind, a detail slider + presets
// per model (settings.modelDetail, undoable) and a compare view: the original model (bytes of the bank) and the reduced one side by side, one camera for both (drag to orbit),
// the triangle count under each. Each side is the game's own object when it gives modelOptimize.preview, else the mesh of codec.decode() (flat shaded + wireframe, no game renderer needed).
import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { fmtNum } from '../../core/util.js';
import { Button } from '../../ui/kit.jsx';
import { formatBytes } from '../../../export/report.js';
import { ready, supported, simplifyModel, clampDetail, DETAIL_PRESETS, MIN_DETAIL, budgetStatus, modelsJsonResolver } from '../../../shared/modelopt/index.js';

const detailOf = (id) => clampDetail(((editor.settings && editor.settings.modelDetail) || {})[id] ?? 1);
const setDetail = (id, v) => { const d = clampDetail(v); editor.patch('settings', `modelDetail.${id}`, d < 1 ? d : undefined, { label: `Model detail ${id}`, coalesce: `ml:${id}` }); };
/** worst budget status of a reduced model ('over' > 'warn' > 'ok'), null without a budget for its kind */
const worstOf = (s, b) => { if (!b) return null; const v = [budgetStatus(s.trisAfter, b.tris), budgetStatus(s.bytesAfter, b.bytes)]; return v.includes('over') ? 'over' : v.includes('warn') ? 'warn' : 'ok'; };

export function ModelLab({ id: first } = {}) {
  useTopic('settings');
  const mo = editor.adapter.modelOptimize, bank = editor.assets && editor.assets.bank;
  const list = mo.models(editor);
  const [src, setSrc] = useState(null);                   // id -> original bytes
  const [wasm, setWasm] = useState(false);
  const [sel, setSel] = useState(first && list.some((m) => m.id === first) ? first : list[0] && list[0].id);
  useEffect(() => { ready.then(() => setWasm(true)); }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      const resolve = mo.resolve || modelsJsonResolver(), out = {};
      for (const m of list) { const p = bank && await resolve(bank, m.id); if (p) out[m.id] = await bank.bytes(p); }
      if (live) setSrc(out);
    })();
    return () => { live = false; };
  }, [bank]);
  if (!list.length) return <div class="ml" data-ml="empty">{t('ml.empty')}</div>;
  if (!src || !wasm) return <div class="ml">{t('ml.loading')}</div>;
  const res = (id) => (src[id] ? simplifyModel(mo.codec, src[id], detailOf(id)) : null);
  const budget = (m) => (mo.budgets && m.kind && mo.budgets[m.kind]) || null;
  const cur = list.find((m) => m.id === sel) || list[0], r = res(cur.id), d = detailOf(cur.id);
  return (
    <div class="ml" data-ml="lab">
      {!supported() && <div class="ml-warn">{t('ml.unsupported')}</div>}
      <div class="ml-body">
        <div class="ml-list">
          <table>
            <thead><tr><th>{t('ml.col.model')}</th><th>{t('ml.col.tris')}</th><th>{t('ml.col.bytes')}</th><th>{t('ml.col.detail')}</th></tr></thead>
            <tbody>
              {list.map((m) => {
                const x = res(m.id);
                if (!x) return null;
                const s = x.stats, worst = worstOf(s, budget(m));
                return (
                  <tr key={m.id} class={m.id === cur.id ? 'sel' : ''} onClick={() => setSel(m.id)} data-ml={`row-${m.id}`}>
                    <td>{m.label || m.id}{m.kind ? <span class="ml-sub"> · {m.kind}</span> : null}</td>
                    <td class={worst ? `ml-${worst}` : ''}>{fmtNum(s.trisBefore)}{s.trisAfter !== s.trisBefore ? ` → ${fmtNum(s.trisAfter)}` : ''}</td>
                    <td>{formatBytes(s.bytesBefore)}{s.bytesAfter !== s.bytesBefore ? ` → ${formatBytes(s.bytesAfter)}` : ''}</td>
                    <td>{Math.round(detailOf(m.id) * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div class="ml-side">
          <Compare mo={mo} id={cur.id} orig={src[cur.id]} bytes={r && r.bytes} stats={r && r.stats} />
          <div class="ml-row">
            <span>{t('ml.detail')}</span>
            <input type="range" min={MIN_DETAIL} max={1} step={0.01} value={d} onInput={(e) => setDetail(cur.id, +e.currentTarget.value)} data-ml="slider" />
            <b>{Math.round(d * 100)}%</b>
          </div>
          <div class="ml-row">
            {DETAIL_PRESETS.map((p) => <Button key={p} size="sm" variant={Math.abs(d - p) < 1e-6 ? 'primary' : 'ghost'} onClick={() => setDetail(cur.id, p)} data-ml={`preset-${p}`}>{Math.round(p * 100)}%</Button>)}
          </div>
          {r && (
            <div class="ml-sub" data-ml="stats">
              {fmtNum(r.stats.trisBefore)} → {fmtNum(r.stats.trisAfter)} tris · {fmtNum(r.stats.vertsBefore)} → {fmtNum(r.stats.vertsAfter)} verts · {formatBytes(r.stats.bytesBefore)} → {formatBytes(r.stats.bytesAfter)}
              {budget(cur) ? ` · ${t('ml.budget')} ${fmtNum(budget(cur).tris)} tris / ${formatBytes(budget(cur).bytes)}` : ''}
              {d < 1 && !r.reduced ? <div>{t('ml.reason.none')}</div> : null}
            </div>
          )}
          <div class="ml-sub">{t('ml.note')}</div>
        </div>
      </div>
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
