// Dock panel "Assets" (bottom): quality of the game's images and audio. Image: WebP quality + scale with a draggable original | edited comparison. Audio: trim (drag the
// handles on the waveform), volume, mono, Opus bitrate (always .ogg and smaller), with A / B listening. Edits live in settings.assetPrefs and go straight into the bank
// (fx.js), so the viewport, the playtest and the Publish export use them. Reset puts the original back.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Segmented, Slider, Toggle, Select, Button, IconButton, TextField, Field, Empty, Chip, Check, Progress } from '../../ui/kit.jsx';
import { mimeOf } from '../../../engine/bank.js';
import { isImage, isAudio, isDataAsset, originalOf, editableImageSource, hasEditableImageSource, processImage, decodeAudio, processAudio, opusSupported, setPref, fx, KBPS, IMAGE_PRESETS, AUDIO_PRESETS, globalOf, globalImagePref, setGlobal, measureGlobal, usedFiles, assetUsageKey, ownPrefs, audioAssetKey, sharedAudioEnabled } from './fx.js';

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
  const saved = ownPrefs()[path], sig = JSON.stringify(saved || null), mine = useRef(sig);
  useEffect(() => { if (sig !== mine.current) { mine.current = sig; apply(saved || null); } }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (next) => { mine.current = JSON.stringify(next || null); };
}

function ImageEditor({ path }) {
  const locked = !!editor.adapter?.isFullQualityAsset?.(path);
  const absolute = hasEditableImageSource(path);
  const defaultImage = (p) => ({ q: p?.q ?? 80, scale: (p?.scale ?? 1) * (absolute && !p?.absolute ? 0.5 : 1) });
  const initial = defaultImage(ownPrefs()[path] || globalImagePref(path));
  const [q, setQ0] = useState(initial.q), [scale, setScale0] = useState(initial.scale), [orig, setOrig] = useState(null), [res, setRes] = useState(null), [fail, setFail] = useState(null);
  const wrote = useSavedSync(path, (p) => {
    const next = defaultImage(p || globalImagePref(path));
    setQ0(next.q);
    setScale0(next.scale);
  });
  const commit = (quality, size) => {
    const next = { q: quality, scale: size, ...(absolute ? { absolute } : {}) };
    wrote(next);
    setPref(path, next, t('al.title'));
  };
  const setQ = (v) => { setQ0(v); commit(v, scale); };
  const setScale = (v) => { setScale0(v); commit(q, v); };
  useEffect(() => {
    let live = true, u = null;
    (async () => {
      const bytes = await editableImageSource(path); u = urlOf(bytes, mimeOf(path));
      const im = new Image(); im.src = u; await im.decode().catch(() => {});
      if (live) setOrig({ bytes: bytes.length, url: u, w: im.naturalWidth, h: im.naturalHeight, src: bytes });
    })().catch(() => {});
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [path]);
  useEffect(() => () => { if (res && res.url) URL.revokeObjectURL(res.url); }, [res]);
  useDebounced(async (ok) => {
    if (!orig || locked) return;
    const r = await processImage(orig.src, { q, scale, absolute }).catch((e) => { if (ok()) setFail(String((e && e.message) || e)); return null; });
    if (ok() && r) { setFail(null); setRes({ ...r, url: urlOf(r.bytes, 'image/webp'), size: r.bytes.length }); }
  }, [orig, q, scale], 150);
  if (!orig) return <div class="muted">{t('al.loading')}</div>;
  if (locked) return <div class="al-ed" data-fs="asset-image"><Compare a={orig.url} b={orig.url} /><div class="al-side">
    <div class="al-name ellipsis" data-tip={path}>{path}</div>
    <div class="hint">{t('al.zombieFull')}</div>
    <div class="al-kv"><span>{t('al.size')}</span><b class="mono" data-fs="asset-dims">{orig.w}×{orig.h}</b></div>
  </div></div>;
  const reset = () => { const next = defaultImage(globalImagePref(path)); setQ0(next.q); setScale0(next.scale); wrote(undefined); setPref(path, undefined, t('al.reset')); };
  return (
    <div class="al-ed" data-fs="asset-image">
      <Compare a={orig.url} b={res && res.url} />
      <div class="al-side">
        <div class="al-name ellipsis" data-tip={path}>{path}</div>
        <Field label={t('al.quality')}><Slider value={q} min={1} max={100} step={1} precision={0} unit="%" onInput={setQ0} onChange={setQ} /></Field>
        <Field label={t('al.scale')}><Slider value={scale} min={0.1} max={1} step={0.05} format={(v) => Math.round(v * 100) + '%'} onInput={setScale0} onChange={setScale} /></Field>
        <div class="al-kv"><span>{t('al.size')}</span><b class="mono" data-fs="asset-dims">{orig.w}×{orig.h} → {res ? res.w + '×' + res.h : '…'}</b></div>
        <div class="al-kv"><span>{t('al.bytes')}</span><b class="mono" data-fs="asset-bytes">{kb(orig.bytes)} → {res ? kb(res.size) : '…'} {res && <i class={res.size > orig.bytes ? 'bad' : 'good'}>{pct(res.size, orig.bytes)}</i>}</b></div>
        {isDataAsset(path) && <div class="hint warn" data-fs="asset-datawarn">{t('al.datamap')}</div>}
        {(fail || fx.errors[path]) && <div class="hint warn" data-fs="asset-fail">{fail || fx.errors[path]}</div>}
        <Button size="sm" variant="ghost" icon="restart" onClick={reset} data-fs="asset-reset">{t('al.reset')}</Button>
      </div>
    </div>
  );
}

const DEF = (dur) => ({ trim: [0, dur], gain: 1, mono: sharedAudioEnabled(), kbps: 48 });
const same = (p, d) => Math.abs(p.trim[0]) < 0.001 && Math.abs(p.trim[1] - d.trim[1]) < 0.001 && p.gain === d.gain && p.mono === d.mono && p.kbps === d.kbps;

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
  const saved = ownPrefs()[path];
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
    const r = await processAudio(buf, p, !sharedAudioEnabled() && p.trim[0] === 0 && p.trim[1] === buf.duration ? orig : null).catch(() => null);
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

function Row({ path, on, changed, global, onPick }) {
  const bank = editor.assets.bank;
  return <button type="button" class={'al-row' + (on ? ' on' : '')} onClick={() => onPick(path)} data-asset={path} title={changed ? t('al.row.own') : global ? t('al.row.global') : ''}><i class={'dot' + (changed ? ' on' : global ? ' glob' : '')} /><span class="ellipsis">{path}</span><em>{kb(Math.max(0, bank.size(path)))}</em></button>;
}

const sameP = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
/** always on top of the Assets pane: one setting for every image (or audio file) the open scenario ships, with presets, a before / after check and undo */
function GlobalBox({ kind, used }) {
  useTopic('settings');
  const PRESETS = kind === 'image' ? IMAGE_PRESETS : AUDIO_PRESETS, cur = globalOf(kind);
  const [draft, setDraft] = useState(cur), [prev, setPrev] = useState([]), [m, setM] = useState(null), [busy, setBusy] = useState(null), [sample, setSample] = useState(null);
  useEffect(() => { setDraft(globalOf(kind)); setM(null); setSample(null); }, [kind, JSON.stringify(cur)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const withSource = (p) => p && kind === 'image' && [...used].some(hasEditableImageSource) ? { ...p, absolute: true } : p;
  const presetOf = (p) => Object.keys(PRESETS).find((k) => sameP(withSource(PRESETS[k]), p) || sameP(PRESETS[k], p)) || 'custom';
  const d = draft || (kind === 'image' ? { q: 100, scale: 1 } : { gain: 1, mono: false, kbps: 96 });
  const setD = (o) => { setDraft(withSource({ ...d, ...o })); setM(null); };
  const files = [...used].filter(kind === 'image' ? isImage : isAudio), own = Object.entries(ownPrefs()).filter(([p, pref]) => pref && files.includes(p)).length;
  const apply = (p) => { setPrev([...prev, cur]); setGlobal(kind, p, t('al.g.applied', { name: t('al.p.' + presetOf(p)) })); editor.toast(t('al.g.appliedToast', { n: files.length - own }), { kind: 'ok' }); };
  const undo = () => { const last = prev[prev.length - 1]; setPrev(prev.slice(0, -1)); setGlobal(kind, last, t('al.g.undo')); };
  const compare = async () => {
    setBusy([0, 1]);
    try {
      setM(await measureGlobal(kind, draft, (a, b) => setBusy([a, b])));
      if (kind === 'image') {   // the biggest image as the visual sample
        const big = files.filter((p) => !editor.adapter?.isFullQualityAsset?.(p) && !isDataAsset(p)).sort((a, b) => editor.assets.bank.size(b) - editor.assets.bank.size(a))[0];
        if (big) { const o = await originalOf(big), r = draft ? await processImage(draft.absolute ? await editableImageSource(big) : o, draft) : { bytes: o }; setSample({ path: big, a: urlOf(o, mimeOf(big)), b: urlOf(r.bytes, draft ? 'image/webp' : mimeOf(big)) }); }
      } else {
        const big = files.sort((a, b) => editor.assets.bank.size(b) - editor.assets.bank.size(a))[0];
        if (big) { const o = await originalOf(big), r = draft ? await processAudio(await decodeAudio(o), { trim: null, ...draft }, o) : { bytes: o }; setSample({ path: big, orig: o, edited: r.bytes, type: mimeOf(big) }); }
      }
    } catch (e) { editor.toast(String((e && e.message) || e), { kind: 'error' }); }
    setBusy(null);
  };
  const changed = !sameP(draft, cur);
  return (
    <div class="al-glob" data-fs="asset-global">
      <div class="al-glob-h"><b>{t(kind === 'image' ? 'al.g.titleImg' : 'al.g.titleAud', { n: files.length })}</b>
        <span class="muted">{cur ? t('al.g.now', { name: t('al.p.' + presetOf(cur)) }) : t('al.g.off')}{own ? ' · ' + t('al.g.own', { n: own }) : ''}</span></div>
      <div class="al-glob-p">{Object.keys(PRESETS).map((k) => <Chip key={k} on={presetOf(draft) === k} onClick={() => { setDraft(withSource(PRESETS[k])); setM(null); }} data-fs={'asset-preset-' + k}>{t('al.p.' + k)}</Chip>)}
        {presetOf(draft) === 'custom' && <Chip on>{t('al.p.custom')}</Chip>}</div>
      <div class="al-glob-f">
        {kind === 'image' ? <>
          <Field label={t('al.quality')}><Slider value={d.q} min={1} max={100} step={1} precision={0} unit="%" onChange={(q) => setD({ q })} /></Field>
          <Field label={t('al.scale')}><Slider value={d.scale} min={0.1} max={1} step={0.05} format={(v) => Math.round(v * 100) + '%'} onChange={(scale) => setD({ scale })} /></Field>
        </> : <>
          <Field label={t('al.rate')}><Select value={d.kbps} options={KBPS.map((v) => ({ value: v, label: v + ' kbps' }))} onChange={(v) => setD({ kbps: +v })} /></Field>
          <Field label={t('al.volume')}><Slider value={d.gain} min={0} max={2} step={0.05} format={(v) => Math.round(v * 100) + '%'} onChange={(gain) => setD({ gain })} /></Field>
          <Field label={t('al.mono')}><Toggle value={!!d.mono} onChange={(mono) => setD({ mono })} /></Field>
        </>}
      </div>
      <div class="al-glob-a">
        <Button size="sm" icon="activity" onClick={compare} disabled={!!busy || !files.length} data-fs="asset-compare-global">{t('al.g.compare')}</Button>
        <Button size="sm" variant="primary" icon="check" disabled={!changed} onClick={() => apply(draft)} data-fs="asset-apply-global">{t('al.g.apply')}</Button>
        <Button size="sm" variant="ghost" icon="undo" disabled={!prev.length} onClick={undo} data-fs="asset-undo-global">{t('al.g.undo')}</Button>
        {changed && <Button size="sm" variant="ghost" onClick={() => { setDraft(cur); setM(null); }}>{t('al.g.discard')}</Button>}
      </div>
      {busy && <div class="al-glob-busy"><Progress value={busy[0] / Math.max(1, busy[1])} /><span class="muted">{busy[0]}/{busy[1]}</span></div>}
      {m && <div class="al-kv" data-fs="asset-global-result"><span>{t('al.g.total', { n: m.files })}</span><b class="mono">{kb(m.before)} → {kb(m.after)} <i class={m.after > m.before ? 'bad' : 'good'}>{pct(m.after, m.before)}</i></b></div>}
      {m && m.skipped > 0 && <div class="hint">{t('al.g.skipped', { n: m.skipped })}</div>}
      {sample && sample.a && <div class="al-glob-s"><Compare a={sample.a} b={sample.b} /><div class="hint ellipsis">{t('al.g.sample')}: {sample.path}</div></div>}
      {sample && sample.orig && <div class="al-play"><span class="muted ellipsis">{t('al.g.sample')}: {sample.path}</span>
        <Button size="sm" icon="play" onClick={() => play(sample.orig, sample.type)}>{t('al.orig')}</Button>
        <Button size="sm" variant="primary" icon="play" onClick={() => play(sample.edited, 'audio/ogg')}>{t('al.edited')}</Button><IconButton icon="stop" size="sm" tip={t('al.stop')} onClick={stop} /></div>}
    </div>
  );
}

export function AssetLabPanel() {
  useTopic('settings', 'assetfx');
  useTopic('level');
  // server mode lists every map's files: show only what the open scenario ships by default
  const [kind, setKind] = useState(() => (fx.pick && isAudio(fx.pick) ? 'audio' : 'image')), [sel, setSel] = useState(() => fx.pick || null), [q, setQ] = useState(''), [onlyUsed, setOnlyUsed] = useState(() => !!(editor.assets && editor.assets.bank && editor.assets.bank.index)), [used, setUsed] = useState(new Set());
  const bank = editor.assets && editor.assets.bank;
  // the Optimize panel opens a file here (fx.selectAsset): read what was asked before this panel existed, then follow new requests
  useEffect(() => { fx.pick = null; return editor.on('assets.pick', (e) => { if (e && e.path) { setKind(isAudio(e.path) ? 'audio' : 'image'); setSel(e.path); fx.pick = null; } }); }, []);
  useEffect(() => { let live = true; usedFiles().then((u) => live && setUsed(u)); return () => { live = false; }; }, [assetUsageKey(), editor.settings.uiDoc, bank]);   // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => (bank ? bank.paths().filter(kind === 'image' ? isImage : isAudio) : []), [kind, bank, used]);
  const prefs = ownPrefs(), g = globalOf(kind);
  const rows = new Map();
  const assetKey = kind === 'audio' ? audioAssetKey : (path) => path;
  for (const path of all) {
    const key = assetKey(path), current = rows.get(key);
    if (!current || (used.has(path) && !used.has(current))) rows.set(key, path);
  }
  const usedRows = [...rows.values()].filter((path) => used.has(path));
  const list = [...rows.values()].filter((path) => (!onlyUsed || used.has(path)) &&
    (path.toLowerCase().includes(q.toLowerCase()) || assetKey(path).toLowerCase().includes(q.toLowerCase())));
  const cur = sel ? rows.get(assetKey(sel)) : null;
  useEffect(() => { if (cur) requestAnimationFrame(() => { const h = document.querySelector('.al-sel-h'); if (h) h.scrollIntoView({ block: 'start' }); }); }, [cur]);   // the file editor sits under the global box: bring it into a short dock's view
  if (!bank) return <Empty icon="image" title={t('panel.assets')} />;
  return (
    <div class="al" data-fs="assets">
      <div class="al-list">
        <div data-fs="asset-kind"><Segmented value={kind} onChange={(k) => { setKind(k); setSel(null); }} options={[{ value: 'image', label: t('al.images') }, { value: 'audio', label: t('al.audio') }]} /></div>
        <TextField value={q} onChange={setQ} placeholder={t('al.filter')} />
        <Check value={onlyUsed} label={t('al.onlyUsed', { n: usedRows.length })} onChange={setOnlyUsed} />
        <div class="al-rows">{list.map((p) => <Row key={p} path={p} on={p === cur} changed={!!prefs[p]} global={!!g && used.has(p) && !(kind === 'image' && isDataAsset(p))} onPick={setSel} />)}</div>
        <div class="hint" data-fs="asset-hint">{t('al.hint', { n: [...rows.values()].filter((p) => prefs[p]).length })}</div>
      </div>
      <div class="al-pane">
        <GlobalBox kind={kind} used={used} />
        <div class="al-sel-h">{cur ? t('al.selTitle') : ''}</div>
        {!cur ? <div class="muted al-empty">{t('al.pick')}</div> : kind === 'image' ? <ImageEditor key={cur} path={cur} /> : <AudioEditor key={cur} path={cur} />}
      </div>
    </div>
  );
}
