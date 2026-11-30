// Dock panel "Assets" (bottom): quality of the game's images and audio. Image: WebP quality + scale with a draggable original | edited comparison. Audio: trim (drag the
// handles on the waveform), volume, mono, Opus bitrate (always .ogg and smaller), with A / B listening. Edits live in settings.assetPrefs and go straight into the bank
// (fx.js), so the viewport, the playtest and the Publish export use them. Reset puts the original back.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Segmented, Slider, Toggle, Select, Button, IconButton, TextField, Field, Empty } from '../../ui/kit.jsx';
import { mimeOf } from '../../../engine/bank.js';
import { isImage, isAudio, isDataAsset, originalOf, processImage, decodeAudio, processAudio, opusSupported, setPref, fx, KBPS } from './fx.js';

const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 10240 ? Math.round(n / 1024) + ' KB' : (n / 1024).toFixed(1) + ' KB');
const urlOf = (bytes, type) => URL.createObjectURL(new Blob([bytes], { type }));
const pct = (a, b) => (b ? (a > b ? '+' : '') + Math.round((a / b - 1) * 100) + '%' : '');

/** run fn(isLive) 'ms' after the inputs stop changing; the result of a superseded run is ignored through isLive() */
function useDebounced(fn, deps, ms) {
  useEffect(() => { let live = true; const h = setTimeout(() => fn(() => live), ms); return () => { live = false; clearTimeout(h); }; }, deps);   // eslint-disable-line react-hooks/exhaustive-deps
}

function Compare({ a, b }) {
  const [x, setX] = useState(50), box = useRef(null);
  const at = (e) => { const r = box.current.getBoundingClientRect(); setX(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))); };
  return (
    <div class="al-cmp" ref={box} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }} onPointerMove={(e) => e.buttons && at(e)} data-fs="asset-compare">
      {b && <img src={b} draggable={false} alt="" />}
      {a && <img class="top" src={a} draggable={false} alt="" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />}
      <i class="al-split" style={{ left: x + '%' }} data-fs="asset-split" />
      <span class="al-tag l">{t('al.orig')}</span><span class="al-tag r">{t('al.edited')}</span>
    </div>
  );
}

/** keep an editor's local state in step with settings.assetPrefs[path] when it changes from outside (undo, redo, project load); the returned fn tells it what this editor is about to write */
function useSavedSync(path, apply) {
  const saved = (editor.settings.assetPrefs || {})[path], sig = JSON.stringify(saved || null), mine = useRef(sig);
  useEffect(() => { if (sig !== mine.current) { mine.current = sig; apply(saved || null); } }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (next) => { mine.current = JSON.stringify(next || null); };
}

function ImageEditor({ path }) {
  const pref = (editor.settings.assetPrefs || {})[path] || {};
  const [q, setQ0] = useState(pref.q ?? 80), [scale, setScale0] = useState(pref.scale ?? 1), [orig, setOrig] = useState(null), [res, setRes] = useState(null), [fail, setFail] = useState(null), touched = useRef(false);
  const setQ = (v) => { touched.current = true; setQ0(v); }, setScale = (v) => { touched.current = true; setScale0(v); };   // only a user edit writes the project
  const wrote = useSavedSync(path, (p) => { touched.current = false; setQ0(p ? p.q ?? 80 : 80); setScale0(p ? p.scale ?? 1 : 1); });
  useEffect(() => {
    let live = true, u = null;
    (async () => {
      const bytes = await originalOf(path); u = urlOf(bytes, mimeOf(path));
      const im = new Image(); im.src = u; await im.decode().catch(() => {});
      if (live) setOrig({ bytes: bytes.length, url: u, w: im.naturalWidth, h: im.naturalHeight, src: bytes });
    })().catch(() => {});
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [path]);
  useEffect(() => () => { if (res && res.url) URL.revokeObjectURL(res.url); }, [res]);
  useDebounced(async (ok) => {
    if (!orig) return;
    const r = await processImage(orig.src, { q, scale }).catch((e) => { if (ok()) setFail(String((e && e.message) || e)); return null; });
    if (ok() && r) { setFail(null); setRes({ ...r, url: urlOf(r.bytes, 'image/webp'), size: r.bytes.length }); }
  }, [orig, q, scale], 150);
  useDebounced((ok) => { if (ok() && orig && touched.current) { const next = q >= 100 && scale >= 1 ? undefined : { q, scale }; wrote(next); setPref(path, next, t('al.title')); } }, [q, scale, orig], 450);
  if (!orig) return <div class="muted">{t('al.loading')}</div>;
  const reset = () => { touched.current = false; setQ0(80); setScale0(1); wrote(undefined); setPref(path, undefined, t('al.reset')); };
  return (
    <div class="al-ed" data-fs="asset-image">
      <Compare a={orig.url} b={res && res.url} />
      <div class="al-side">
        <div class="al-name ellipsis" data-tip={path}>{path}</div>
        <Field label={t('al.quality')}><Slider value={q} min={1} max={100} step={1} precision={0} unit="%" onChange={setQ} /></Field>
        <Field label={t('al.scale')}><Slider value={scale} min={0.1} max={1} step={0.05} format={(v) => Math.round(v * 100) + '%'} onChange={setScale} /></Field>
        <div class="al-kv"><span>{t('al.size')}</span><b class="mono" data-fs="asset-dims">{orig.w}×{orig.h} → {res ? res.w + '×' + res.h : '…'}</b></div>
        <div class="al-kv"><span>{t('al.bytes')}</span><b class="mono" data-fs="asset-bytes">{kb(orig.bytes)} → {res ? kb(res.size) : '…'} {res && <i class={res.size > orig.bytes ? 'bad' : 'good'}>{pct(res.size, orig.bytes)}</i>}</b></div>
        {isDataAsset(path) && <div class="hint warn" data-fs="asset-datawarn">{t('al.datamap')}</div>}
        {(fail || fx.errors[path]) && <div class="hint warn" data-fs="asset-fail">{fail || fx.errors[path]}</div>}
        <Button size="sm" variant="ghost" icon="restart" onClick={reset} data-fs="asset-reset">{t('al.reset')}</Button>
      </div>
    </div>
  );
}

const DEF = (dur) => ({ trim: [0, dur], gain: 1, mono: false, kbps: 48 });
const same = (p, d) => Math.abs(p.trim[0]) < 0.001 && Math.abs(p.trim[1] - d.trim[1]) < 0.001 && p.gain === 1 && !p.mono && p.kbps === 48;

function Wave({ peaks, dur, trim, onTrim }) {
  const cv = useRef(null), drag = useRef(null);
  useEffect(() => {
    const c = cv.current, g = c.getContext('2d'), w = c.width, h = c.height;
    g.clearRect(0, 0, w, h);
    const a = (trim[0] / dur) * w, b = (trim[1] / dur) * w;
    g.fillStyle = 'rgba(70,230,255,.12)'; g.fillRect(a, 0, b - a, h);
    g.fillStyle = '#46e6ff';
    for (let x = 0; x < w; x++) { const p = peaks[Math.min(peaks.length - 1, Math.floor((x / w) * peaks.length))] || 0, y = p * h * 0.48; g.globalAlpha = x >= a && x <= b ? 1 : 0.3; g.fillRect(x, h / 2 - y, 1, Math.max(1, y * 2)); }
    g.globalAlpha = 1; g.fillStyle = '#ffd24a'; g.fillRect(a - 1, 0, 3, h); g.fillRect(b - 1, 0, 3, h);
  }, [peaks, dur, trim[0], trim[1]]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sec = (e) => { const r = cv.current.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur)); };
  const down = (e) => { const s = sec(e); drag.current = Math.abs(s - trim[0]) < Math.abs(s - trim[1]) ? 0 : 1; cv.current.setPointerCapture(e.pointerId); move(e); };
  const move = (e) => {
    if (drag.current === null || !(e.buttons || e.type === 'pointerdown')) return;
    const s = sec(e), gap = Math.min(0.02, dur / 2);
    onTrim(drag.current === 0 ? [Math.min(s, trim[1] - gap), trim[1]] : [trim[0], Math.max(s, trim[0] + gap)]);
  };
  return <canvas class="al-wave" ref={cv} width={640} height={86} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} data-fs="asset-wave" />;
}

let player = null, playerUrl = null;
function stop() { if (player) { player.pause(); player = null; } if (playerUrl) { URL.revokeObjectURL(playerUrl); playerUrl = null; } }
function play(bytes, type) { stop(); playerUrl = urlOf(bytes, type); player = new Audio(playerUrl); player.play().catch(() => {}); }

function AudioEditor({ path }) {
  const saved = (editor.settings.assetPrefs || {})[path];
  const [buf, setBuf] = useState(null), [orig, setOrig] = useState(null), [p, setP] = useState(null), [res, setRes] = useState(null), [opus, setOpus] = useState(null), [failed, setFailed] = useState(false);
  const wrote = useSavedSync(path, (s) => { if (buf) setP({ ...DEF(buf.duration), ...(s || {}) }); });
  useEffect(() => { opusSupported().then(setOpus); }, []);
  useEffect(() => {
    let live = true; stop();
    (async () => {
      const bytes = await originalOf(path), b = await decodeAudio(bytes);
      if (live) { setOrig(bytes); setBuf(b); setP({ ...DEF(b.duration), ...(saved || {}) }); }
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; stop(); };
  }, [path]);   // eslint-disable-line react-hooks/exhaustive-deps
  const peaks = useMemo(() => {
    if (!buf) return [];
    const d = buf.getChannelData(0), n = 640, step = Math.max(1, Math.floor(d.length / n)), out = [];
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < step; j += Math.max(1, step >> 5)) m = Math.max(m, Math.abs(d[i * step + j] || 0)); out.push(m); }
    return out;
  }, [buf]);
  useDebounced(async (ok) => {
    if (!buf || !p || !opus) return;
    const r = await processAudio(buf, p, orig).catch(() => null);
    if (ok() && r) setRes(r);
  }, [buf, opus, JSON.stringify(p)], 200);
  useDebounced((ok) => { if (ok() && buf && p && opus && touched(p, saved, buf)) { const next = same(p, DEF(buf.duration)) ? undefined : p; wrote(next); setPref(path, next, t('al.title')); } }, [buf, opus, JSON.stringify(p)], 450);
  if (failed) return <div class="muted">{t('al.decodeFail')}</div>;
  if (!buf || !p || opus === null) return <div class="muted">{t('al.loading')}</div>;
  const set = (o) => setP({ ...p, ...o });
  const reset = () => { setP(DEF(buf.duration)); wrote(undefined); setPref(path, undefined, t('al.reset')); };
  const rates = KBPS.map((v) => ({ value: v, label: v + ' kbps' }));
  return (
    <div class="al-ed au" data-fs="asset-audio">
      <div class="al-main">
        <Wave peaks={peaks} dur={buf.duration} trim={p.trim} onTrim={(trim) => set({ trim })} />
        <div class="al-kv"><span>{t('al.trim')}</span><b class="mono" data-fs="asset-trim">{p.trim[0].toFixed(2)} s – {p.trim[1].toFixed(2)} s ({(p.trim[1] - p.trim[0]).toFixed(2)} / {buf.duration.toFixed(2)} s)</b></div>
        <div class="al-play">
          <Button size="sm" icon="play" onClick={() => play(orig, mimeOf(path))} data-fs="asset-play-orig">{t('al.orig')}</Button>
          <Button size="sm" variant="primary" icon="play" disabled={!res} onClick={() => play(res.bytes, 'audio/ogg')} data-fs="asset-play-edit">{t('al.edited')}</Button>
          <IconButton icon="stop" size="sm" tip={t('al.stop')} onClick={stop} />
        </div>
      </div>
      <div class="al-side">
        <div class="al-name ellipsis" data-tip={path}>{path}</div>
        {!opus && <div class="hint warn" data-fs="asset-noopus">{t('al.noopus')}</div>}
        <Field label={t('al.volume')}><Slider value={p.gain} min={0} max={2} step={0.05} format={(v) => Math.round(v * 100) + '%'} onChange={(gain) => set({ gain })} disabled={!opus} /></Field>
        <Field label={t('al.rate')} tip={t('al.rate.tip')}><Select value={p.kbps} options={rates} onChange={(v) => set({ kbps: +v })} disabled={!opus} /></Field>
        <Field label={t('al.mono')}><Toggle value={p.mono} onChange={(mono) => set({ mono })} disabled={!opus} /></Field>
        <div class="al-kv"><span>{t('al.bytes')}</span><b class="mono" data-fs="asset-bytes">{kb(orig.length)} → {res ? kb(res.bytes.length) : '…'} {res && <i class={res.bytes.length > orig.length ? 'bad' : 'good'}>{pct(res.bytes.length, orig.length)}</i>}</b></div>
        {res && res.kept && <div class="hint warn" data-fs="asset-kept">{t('al.bigger')}</div>}
        {fx.errors[path] && <div class="hint warn">{fx.errors[path]}</div>}
        <Button size="sm" variant="ghost" icon="restart" onClick={reset} data-fs="asset-reset">{t('al.reset')}</Button>
      </div>
    </div>
  );
}
/** opening a file writes nothing: only a change against what the project already holds (or the defaults) is an edit */
const touched = (p, saved, buf) => JSON.stringify(p) !== JSON.stringify({ ...DEF(buf.duration), ...(saved || {}) });

function Row({ path, on, changed, onPick }) {
  const bank = editor.assets.bank;
  return <button type="button" class={'al-row' + (on ? ' on' : '')} onClick={() => onPick(path)} data-asset={path}><i class={'dot' + (changed ? ' on' : '')} /><span class="ellipsis">{path}</span><em>{kb(Math.max(0, bank.size(path)))}</em></button>;
}

export function AssetLabPanel() {
  useTopic('settings', 'assetfx');
  const [kind, setKind] = useState('image'), [sel, setSel] = useState(null), [q, setQ] = useState('');
  const bank = editor.assets && editor.assets.bank;
  const all = useMemo(() => (bank ? bank.paths().filter(kind === 'image' ? isImage : isAudio) : []), [kind, bank]);
  if (!bank) return <Empty icon="image" title={t('panel.assets')} />;
  const prefs = editor.settings.assetPrefs || {}, list = all.filter((p) => p.toLowerCase().includes(q.toLowerCase()));
  const cur = sel && all.includes(sel) ? sel : null;
  return (
    <div class="al" data-fs="assets">
      <div class="al-list">
        <div data-fs="asset-kind"><Segmented value={kind} onChange={(k) => { setKind(k); setSel(null); }} options={[{ value: 'image', label: t('al.images') }, { value: 'audio', label: t('al.audio') }]} /></div>
        <TextField value={q} onChange={setQ} placeholder={t('al.filter')} />
        <div class="al-rows">{list.map((p) => <Row key={p} path={p} on={p === cur} changed={!!prefs[p]} onPick={setSel} />)}</div>
        <div class="hint" data-fs="asset-hint">{t('al.hint', { n: Object.keys(prefs).length })}</div>
      </div>
      <div class="al-pane">{!cur ? <div class="muted al-empty">{t('al.pick')}</div> : kind === 'image' ? <ImageEditor key={cur} path={cur} /> : <AudioEditor key={cur} path={cur} />}</div>
    </div>
  );
}
