// UI editor (module uiedit): full-screen dialog over settings.uiDoc (studio-ui/1, src/shared/ui). Ported from the Jelly Cat Sort studio.
//   UI tab          screens of the document on a live stage (the same runtime as the ad, mode editable): click / drag = move, 8 handles = resize, top knob = rotate,
//                   layer list (drag a row onto another = reorder / reparent, eye, up / down), Unity-like inspector, aspect presets with per-aspect overrides,
//                   image import (WebP data URL), keys Delete / Ctrl+D / arrows (Shift x10) / Esc / Ctrl+Z / Ctrl+Shift+Z
//   Background tab  settings.backgroundImage (bank image / upload / none) + settings.background colour
// Every write is an undoable editor.patch('settings', ...); a stage drag is previewed locally and saved as ONE undo step on release.
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useRole } from '../../core/role.js';
import { previewBank, previewUiDoc } from '../../core/preview.js';
import { useTopic } from '../../core/hooks.js';
import { Button, IconButton, Field, NumberField, TextField, Select, Toggle, Segmented, Tabs, Section, Chip } from '../../ui/kit.jsx';
import { Icon } from '../../ui/icons.jsx';
import { createUi } from '../../../shared/ui/runtime.js';
import { findElement, validateDoc, resolveUiDoc, defaultUiDoc, SCALE_MODES, IDLE_ANIMS, IN_ANIMS, ACTIONS, TEXT_ALIGNS, IMAGE_FITS, isColor } from '../../../shared/ui/doc.mjs';
import * as U from '../../../shared/ui/ops.mjs';
import { moveDrag, rotateDrag, resizeDrag, HANDLES } from '../../../shared/ui/stage.mjs';
import { pickImage } from './webp.js';
import { snapLines, snapMove, alignDeltas, distributeDeltas, inRect, copyElements, pasteElements } from './align.mjs';
import { BackgroundEditor, useBackgroundStyle as useBgStyle } from '../properties/Background.jsx';   // one editor for settings.background*, shared with the Properties panel

const tOr = (k, d) => { const s = t(k); return s === k ? d : s; };
const opts = (list) => list.map((v) => ({ value: v, label: v }));
const ASPECTS = { portrait: [9, 16], landscape: [16, 9], square: [1, 1] };
const ANCH = [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]];
const ANCH_NAME = { '0,0': 'tl', '0.5,0': 'tc', '1,0': 'tr', '0,0.5': 'ml', '0.5,0.5': 'mc', '1,0.5': 'mr', '0,1': 'bl', '0.5,1': 'bc', '1,1': 'br' };
const ANCH_XY = Object.fromEntries(Object.entries(ANCH_NAME).map(([k, v]) => [v, k.split(',').map(Number)]));
const anchorXY = (a) => (Array.isArray(a) ? a : ANCH_XY[a] || [0.5, 0.5]);
const anchorVal = (x, y) => ANCH_NAME[x + ',' + y] || [x, y];   // keep the named form when it is one of the 9 points
const isTypingIn = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
const scaleOf = (v) => [v.scaleX ?? v.scale ?? 1, v.scaleY ?? v.scale ?? 1];

/** the document being edited: settings.uiDoc over the game's default */
export const currentDoc = () => resolveUiDoc(editor.adapter, editor.settings || {}) || defaultUiDoc();
/** one undo step per call, except `co` keys: edits with the same key within 900 ms merge (number scrubbing, typing) */
export function saveUi(doc, label = t('ue.edit'), co) {
  editor.patch('settings', 'uiDoc', doc, co ? { label, coalesce: co } : { label });
}

/** natural size of an image asset (bank path or data URL), null when it cannot be decoded */
async function imageSize(src) {
  try {
    const im = new Image();
    im.src = /^(data:|blob:|https?:)/.test(src) ? src : await editor.assets.bank.url(src);
    await im.decode();
    return [im.naturalWidth, im.naturalHeight];
  } catch (e) { return null; }
}
/** the element with this id in the game's own default UI (what "reset" goes back to), or null for an element the user added */
function defaultOf(id) { try { const d = editor.adapter.ui && editor.adapter.ui.defaultDoc; const hit = d && findElement(typeof d === 'function' ? d() : d, id); return hit ? hit.el : null; } catch (e) { return null; } }
const SIDE_KEY = 'templateproject.uiedit.side.v1';
let clipboard = [];   // Ctrl+C / Ctrl+V between screens of this session (element snapshots)
const ALIGN = [['left', '⇤'], ['hcenter', '↔'], ['right', '⇥'], ['top', '⤒'], ['vcenter', '↕'], ['bottom', '⤓']];   // layer column width: a studio preference
const walkIds = (list, out) => { for (const e of list) { out.add(e.id); if (e.children) walkIds(e.children, out); } };
const TRANSFORM_KEYS = ['anchor', 'pivot', 'x', 'y', 'w', 'h', 'rot', 'scale', 'scaleX', 'scaleY', 'scaleMode'];

/** first 9-slice borders of an image asset (bank path or data URL): a quarter of its smaller side in every direction, 8 px when it cannot be decoded */
async function defaultSlice(src) {
  try {
    const im = new Image();
    im.src = /^(data:|blob:|https?:)/.test(src) ? src : await editor.assets.bank.url(src);
    await im.decode();
    const n = Math.max(1, Math.floor(Math.min(im.naturalWidth, im.naturalHeight) / 4));
    return [n, n, n, n];
  } catch (e) { return [8, 8, 8, 8]; }
}

function Stage({ doc, screen, aspect, sel, multi = [], onSelect, onEdit, onEnd, zoom = 1, setZoom, shot, grid, stageApi }) {
  const box = useRef(null), wrap = useRef(null), ui = useRef(null), drag = useRef(null), [tick, setTick] = useState(0), space = useRef(false);
  const [guides, setGuides] = useState([]), [marq, setMarq] = useState(null);
  /** stage-pixel boxes of the elements on screen: [{ id, box }] (axis-aligned DOM rects relative to the stage) */
  const boxesOf = (ids) => { const b = box.current.getBoundingClientRect(); return ids.map((id) => { const r = ui.current && ui.current.element(id); if (!r) return null; const q = r.node.getBoundingClientRect(); return { id, box: { x: q.left - b.left, y: q.top - b.top, w: q.width, h: q.height } }; }).filter((x) => x && (x.box.w || x.box.h)); };
  const allIds = () => [...box.current.querySelectorAll('.su-el[data-id]')].map((n) => n.dataset.id);
  if (stageApi) stageApi.current = { boxesOf, size: () => { const b = box.current.getBoundingClientRect(); return { x: 0, y: 0, w: b.width, h: b.height }; }, unitOf: (id) => unitOf(id) };
  const bg = useBgStyle(), role = useRole();
  useEffect(() => {
    ui.current = createUi({ container: box.current, doc: previewUiDoc(doc), bank: previewBank(), editable: true });
    const ro = new ResizeObserver(() => { if (ui.current) { ui.current.layout(); setTick((n) => n + 1); } }); ro.observe(box.current);
    return () => { ro.disconnect(); ui.current.destroy(); ui.current = null; };
  }, [role]);
  useEffect(() => {
    const u = ui.current; if (!u) return;
    u.ready.then(() => u.setDoc(previewUiDoc(doc))).then(() => {
      if (ui.current !== u) return;
      for (const s of u.screens()) if (s !== screen && s !== 'hud') u.hide(s);
      u.show('hud'); u.show(screen); u.layout();
      const A = editor.adapter && editor.adapter.ui;
      const sample = (A && A.sample) || {};
      u.update(1, { time: 42, phase: 'running', canRetry: true, progress: 0.45, ...sample, texts: { cta: 'INSTALL', win: 'YOU WIN', lose: 'TRY AGAIN', retry: 'RETRY', tap: 'TAP TO PLAY', ...(sample.texts || {}), ...((editor.settings.ui && editor.settings.ui.texts) || {}) } });
      setTick((n) => n + 1);
    });
  }, [doc, screen, aspect, role]);
  const unitOf = (id) => { const r = ui.current && ui.current.element(id); if (r && r.u) return r.u; const w = box.current.getBoundingClientRect(); return Math.min(w.width / 1080, w.height / 1920); };
  // drag modes: move (body, Shift locks the axis), resize (8 handles, Shift on a corner keeps the ratio), rotate (top knob, Shift snaps 15 deg); ONE undo step (onEnd)
  const begin = (ev, id, mode, hs) => {
    const hit = findElement(doc, id); if (!hit || !ui.current.element(id)) return;
    ev.preventDefault(); ev.stopPropagation();
    const v = U.viewOf(hit.el, aspect), u = unitOf(id), r = ui.current.element(id).node.getBoundingClientRect();
    // a move drags every selected element; the dragged one snaps (edges / centres of the stage and of the others, Alt = free)
    const group = mode === 'move' && multi.includes(id) ? [id, ...multi.filter((m) => m !== id)] : [id];
    const parts = group.map((g) => { const h = findElement(doc, g); return h && !h.el.locked ? { id: g, v: U.viewOf(h.el, aspect), u: unitOf(g) } : null; }).filter(Boolean);
    const self = boxesOf([id])[0], b = box.current.getBoundingClientRect();
    const lines = mode === 'move' ? snapLines({ x: 0, y: 0, w: b.width, h: b.height }, boxesOf(allIds().filter((x) => !group.includes(x))).map((x) => x.box)) : null;
    drag.current = { id, mode, hs, v, u, x0: ev.clientX, y0: ev.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, moved: false };
    const mv = (e) => {
      const d = drag.current; let dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      d.moved = true;
      if (d.mode === 'move') {
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (self && !e.altKey) { const s = snapMove(self.box, dx, dy, lines); dx = s.dx; dy = s.dy; setGuides(s.guides); } else setGuides([]);
        onEdit(parts.map((p) => [p.id, moveDrag(p.v, dx, dy, p.u)]), t('ue.move'));
      }
      else if (d.mode === 'rotate') onEdit([[id, rotateDrag(e.clientX, e.clientY, d.cx, d.cy, e.shiftKey)]], t('ue.rot'));
      else onEdit([[id, resizeDrag(d.v, d.hs, dx, dy, d.u, e.shiftKey)]], t('ue.resize'));
    };
    const up = () => { const d = drag.current; drag.current = null; setGuides([]); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (d && d.moved) onEnd(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const down = (ev) => {
    if (ev.target.closest('.ue-frame')) return;
    // the top-most UNLOCKED element under the pointer (a full-screen locked layer, e.g. a vignette, must not swallow every click)
    const under = [...new Set(document.elementsFromPoint(ev.clientX, ev.clientY).map((x) => x.closest && x.closest('.su-el')).filter((x) => x && box.current.contains(x)))];
    const n = under.find((x) => { const h = findElement(doc, x.dataset.id); return h && !h.el.locked; }) || under[0];
    if (!n) { marquee(ev); return; }
    const id = n.dataset.id, hit = findElement(doc, id);
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { onSelect(id, 'toggle'); return; }
    if (hit && hit.el.locked) { marquee(ev, id); return; }   // locked = not draggable: a drag over it selects an area, a click selects it
    if (!multi.includes(id)) onSelect(id);
    if (hit) begin(ev, id, 'move');
  };
  /** drag on empty stage: a selection rectangle (Shift / Ctrl adds to the selection); a plain click deselects */
  const marquee = (ev, clickId = null) => {
    const b = box.current.getBoundingClientRect(), x0 = ev.clientX - b.left, y0 = ev.clientY - b.top, add = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    let rect = null;
    const mv = (e) => { const x1 = e.clientX - b.left, y1 = e.clientY - b.top; rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; setMarq(rect); };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setMarq(null);
      if (!rect || rect.w + rect.h < 4) { if (clickId) onSelect(clickId); else if (!add) onSelect(null); return; }
      const mine = new Set(); walkIds(doc.screens[screen] || [], mine);
      onSelect(inRect(rect, boxesOf(allIds())).map((x) => x.id).filter((i) => mine.has(i)), add ? 'add' : 'set');   // only the edited screen (the HUD stays visible under the others)
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  // selection frame: centre from the DOM (rotation keeps it), size / angle from the document
  let frame = null;
  const hit = sel && ui.current && ui.current.element(sel) && findElement(doc, sel);
  if (hit && box.current) {
    void tick;
    const v = U.viewOf(hit.el, aspect), u = unitOf(sel), r = ui.current.element(sel).node.getBoundingClientRect(), b = box.current.getBoundingClientRect(), [ssx, ssy] = scaleOf(v);
    if (r.width || r.height) frame = { cx: r.left + r.width / 2 - b.left, cy: r.top + r.height / 2 - b.top, w: v.w * ssx * u, h: v.h * ssy * u, rot: v.rot || 0, locked: !!hit.el.locked };
  }
  const [aw, ah] = ASPECTS[aspect];
  // zoom = a multiple of the fitted size (Ctrl + wheel around the cursor, the toolbar); pan = middle drag or Space + drag (the wrapper scrolls)
  useEffect(() => {
    const k = (e) => { if (e.code === 'Space' && !isTypingIn(e.target)) { space.current = e.type === 'keydown'; if (e.type === 'keydown') e.preventDefault(); } };
    addEventListener('keydown', k, true); addEventListener('keyup', k, true);
    return () => { removeEventListener('keydown', k, true); removeEventListener('keyup', k, true); };
  }, []);
  const wheel = (e) => {
    if (!(e.ctrlKey || e.metaKey) || !setZoom) return;
    e.preventDefault();
    const w = wrap.current, r = w.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const z1 = Math.min(8, Math.max(0.25, zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))), f = z1 / zoom;
    setZoom(z1);
    requestAnimationFrame(() => { w.scrollLeft = (w.scrollLeft + mx) * f - mx; w.scrollTop = (w.scrollTop + my) * f - my; });   // the point under the cursor stays put
  };
  const pan = (e) => {
    if (!(e.button === 1 || (e.button === 0 && space.current))) return;
    e.preventDefault(); e.stopPropagation();
    const w = wrap.current, x0 = e.clientX, y0 = e.clientY, sl = w.scrollLeft, st = w.scrollTop;
    const mv = (m) => { w.scrollLeft = sl - (m.clientX - x0); w.scrollTop = st - (m.clientY - y0); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const back = shot ? `background:url(${shot}) center / cover no-repeat;` : bg;
  return (
    <div class={'ue-stagewrap' + (zoom > 1 ? ' zoomed' : '')} ref={wrap} onWheel={wheel} onPointerDownCapture={pan} onAuxClick={(e) => e.preventDefault()} data-ue="stagewrap">
      <div class="ue-stage" ref={box} onPointerDown={down} style={`aspect-ratio:${aw}/${ah};width:calc(min(100cqw - 32px, (100cqh - 32px) * ${aw / ah}) * ${zoom});${back}`} data-ue="stage">
        {grid && <div class="ue-grid" style={`background-size:${100 / 12}% ${(100 / 12) * (aw / ah)}%`} data-ue="grid" />}
        {box.current && multi.filter((m) => m !== sel).length > 0 && boxesOf(multi.filter((m) => m !== sel)).map(({ id, box: q }) => <div class="ue-also" key={id} style={`left:${q.x}px;top:${q.y}px;width:${q.w}px;height:${q.h}px`} data-ue="also" />)}
        {guides.map((g, i) => <div key={i} class={'ue-guide ' + g.axis} style={g.axis === 'x' ? `left:${g.at}px` : `top:${g.at}px`} data-ue="guide" />)}
        {marq && <div class="ue-marq" style={`left:${marq.x}px;top:${marq.y}px;width:${marq.w}px;height:${marq.h}px`} data-ue="marquee" />}
        {frame && (
          <div class={'ue-frame' + (frame.locked ? ' locked' : '')} data-ue="frame" style={`left:${frame.cx - frame.w / 2}px;top:${frame.cy - frame.h / 2}px;width:${frame.w}px;height:${frame.h}px;transform:rotate(${frame.rot}deg)`}>
            {!frame.locked && HANDLES.map(([k, sx, sy]) => <i class="ue-h" data-h={k} style={`left:${(sx + 1) * 50}%;top:${(sy + 1) * 50}%;cursor:${k.length === 2 ? (k === 'nw' || k === 'se' ? 'nwse' : 'nesw') : sx ? 'ew' : 'ns'}-resize`} onPointerDown={(ev) => begin(ev, sel, 'resize', [sx, sy])} />)}
            {!frame.locked && <i class="ue-h ue-rot" data-h="rot" onPointerDown={(ev) => begin(ev, sel, 'rotate')} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** Unity-like inspector of one element: General, Position and size, then Image / Text / Bar / Animation as the type needs */
function ElementProps({ doc, id, aspect, set, setSel }) {
  const [lockWH, setLockWH] = useState(false);
  const hit = findElement(doc, id); if (!hit) return null;
  const el = hit.el, e = U.viewOf(el, aspect), p = (k) => (v) => set({ [k]: v }), co = (k) => (v) => set({ [k]: v }, 'p:' + id + ':' + k);
  const assetOpts = [{ value: '', label: t('ue.none') }, ...Object.keys(doc.assets || {}).map((k) => ({ value: k, label: k }))];
  const upload = async (field) => {
    const r = await pickImage(); if (!r) return;
    const key = U.assetKey(doc, r.name);
    saveUi(U.patchElement(U.addAsset(doc, key, r.dataUrl), id, { [field]: key }), t('ue.upload'));
  };
  const overridden = aspect !== 'portrait' && el.responsive && el.responsive[aspect];
  const [ax, ay] = anchorXY(e.anchor), [px, py] = e.pivot || [0.5, 0.5], [sx, sy] = scaleOf(e);
  const Pair = (label, a, b) => <Field label={label}><div class="ue-pair">{a}{b}</div></Field>;
  const N = (value, onChange, o = {}) => <NumberField value={value} step={o.step ?? 1} precision={o.precision} min={o.min} max={o.max} unit={o.unit} scrub={o.scrub} onChange={onChange} />;
  const order = (dir) => saveUi(U.reorderElement(doc, id, dir), t('ue.reorder'));
  const isText = e.text !== undefined;
  // image / colour of a field: asset key, uploaded image, or a CSS colour
  const Paint = (label, field) => {
    const v = e[field] || '', col = isColor(v);
    return (
      <Field label={label}>
        <Select value={col ? '#color' : v} options={[...assetOpts, { value: '#color', label: t('ue.colorFill') }]} onChange={(x) => set({ [field]: x === '#color' ? '#ffffff' : x || undefined })} />
        {col && <input type="color" class="ue-color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'} onInput={(ev) => set({ [field]: ev.currentTarget.value }, 'p:' + id + ':' + field)} />}
        <IconButton icon="upload" tip={t('ue.upload')} onClick={() => upload(field)} data-ue={'upload-' + field} />
      </Field>
    );
  };
  return (
    <div class="ue-props ue-insp" data-ue="inspector" data-el={id}>
      <div class="ue-insp-head"><b class="grow ellipsis">{e.name || id}</b>
        {e.type === 'group' ? <Chip>{t('ue.add.group')}</Chip> : <span data-ue="type"><Select value={e.type} options={['image', 'text', 'button', 'progress'].map((ty) => ({ value: ty, label: t('ue.add.' + ty) }))} onChange={(ty) => set({ type: ty, ...(ty !== 'image' && ty !== 'progress' && e.text === undefined ? { text: e.name || 'Text' } : {}), ...(ty === 'image' || ty === 'progress' ? { text: undefined } : {}) })} /></span>}
        {overridden && <Chip color="var(--warn)">{aspect}</Chip>}</div>
      <Section id="ue-gen" title={t('ue.sec.general')}>
        <Field label={t('ue.name')}><TextField value={e.name || ''} onChange={p('name')} /></Field>
        <Field label="id"><TextField value={id} mono onChange={(v) => { const d = U.renameId(doc, id, v); if (d === doc) { editor.toast(t('ue.idTaken', { id: v }), { kind: 'warning' }); return; } saveUi(d, t('ue.rename')); setSel(String(v).trim()); }} /></Field>
        <Field label={t('ue.visible')}><Toggle value={e.visible !== false} onChange={p('visible')} /><span class="muted" style="margin-left:10px">{t('ue.locked')}</span><Toggle value={!!el.locked} onChange={(v) => set({ locked: v || undefined })} /></Field>
        <Field label={t('ue.opacity')}>{N(e.opacity ?? 1, co('opacity'), { step: 0.05, precision: 2, min: 0, max: 1 })}</Field>
        {e.type !== 'group' && <Field label={t('ue.action')}><Select value={e.action || 'none'} options={[...new Set([...ACTIONS, ...(e.action ? [e.action] : [])])].map((a) => ({ value: a, label: tOr('ue.act.' + a, a) }))} onChange={p('action')} /></Field>}
        <Field label={t('ue.when')} tip={t('ue.when.tip')}><TextField value={e.when || ''} mono placeholder="—" onChange={(v) => set({ when: v.trim() || undefined })} /></Field>
      </Section>
      <Section id="ue-pos" title={t('ue.sec.transform')} actions={overridden ? <Button size="sm" onClick={() => saveUi(U.clearResponsive(doc, id, aspect), t('ue.resetAspect'))} data-ue="reset-aspect">{t('ue.resetAspect')}</Button>
        : defaultOf(id) ? <Button size="sm" icon="undo" tip={t('ue.resetTf.tip')} data-ue="reset-transform" onClick={() => { const d = defaultOf(id); set(Object.fromEntries(TRANSFORM_KEYS.map((k) => [k, d[k] === undefined ? undefined : JSON.parse(JSON.stringify(d[k]))]))); }}>{t('ue.resetTf')}</Button> : null}>
        {aspect !== 'portrait' && <div class="hint">{t('ue.aspectHint', { a: t('ue.' + aspect) })}</div>}
        <Field label={t('ue.anchor')}>
          <div class="ue-anch" data-ue="anchor">{ANCH.map(([x, y]) => <button type="button" title={ANCH_NAME[x + ',' + y]} data-a={ANCH_NAME[x + ',' + y]} class={ax === x && ay === y ? 'on' : ''} onClick={() => set({ anchor: anchorVal(x, y) })} />)}</div>
          <div class="ue-col">{N(ax, (v) => set({ anchor: anchorVal(v, ay) }, 'p:' + id + ':ax'), { step: 0.05, precision: 2, scrub: 'x' })}{N(ay, (v) => set({ anchor: anchorVal(ax, v) }, 'p:' + id + ':ay'), { step: 0.05, precision: 2, scrub: 'y' })}</div>
        </Field>
        {Pair(t('ue.pivot'), N(px, (v) => set({ pivot: [v, py] }, 'p:' + id + ':px'), { step: 0.05, precision: 2, scrub: 'x' }), N(py, (v) => set({ pivot: [px, v] }, 'p:' + id + ':py'), { step: 0.05, precision: 2, scrub: 'y' }))}
        {Pair(t('ue.position'), N(e.x || 0, co('x'), { scrub: 'x' }), N(e.y || 0, co('y'), { scrub: 'y' }))}
        <Field label={t('ue.sizeWH')}><div class="ue-pair ue-wh">
          {N(e.w, (v) => set(lockWH && e.w ? { w: v, h: Math.max(1, Math.round(v * e.h / e.w)) } : { w: v }, 'p:' + id + ':w'), { min: 1, scrub: 'w' })}
          <IconButton size="sm" icon={lockWH ? 'lock' : 'unlock'} on={lockWH} tip={t('ue.lockWH')} onClick={() => setLockWH(!lockWH)} data-ue="lock-wh" />
          {N(e.h, (v) => set(lockWH && e.h ? { h: v, w: Math.max(1, Math.round(v * e.w / e.h)) } : { h: v }, 'p:' + id + ':h'), { min: 1, scrub: 'h' })}
        </div></Field>
        {e.img && !isColor(e.img) && <Field label=""><Button size="sm" icon="image" data-ue="native-size" onClick={async () => { const s = await imageSize((doc.assets || {})[e.img] || e.img); if (s) set({ w: s[0], h: s[1] }); else editor.toast(t('ue.nativeFail'), { kind: 'warning' }); }}>{t('ue.nativeSize')}</Button></Field>}
        {Pair(t('ue.scale'), N(sx, (v) => set({ scaleX: v, scaleY: sy, scale: undefined }, 'p:' + id + ':sx'), { step: 0.05, precision: 2, scrub: 'x' }), N(sy, (v) => set({ scaleX: sx, scaleY: v, scale: undefined }, 'p:' + id + ':sy'), { step: 0.05, precision: 2, scrub: 'y' }))}
        <Field label={t('ue.rot')}>{N(e.rot || 0, co('rot'), { unit: '°' })}</Field>
        <Field label={t('ue.scaleMode')} tip={t('ue.scaleMode.tip')}><Select value={e.scaleMode || ''} options={[{ value: '', label: t('ue.inherit') }, ...SCALE_MODES.map((m) => ({ value: m, label: t('ue.sm.' + m) }))]} onChange={(v) => set({ scaleMode: v || undefined })} /></Field>
        <Field label={t('ue.order')}>
          {[['back', -Infinity], ['backward', -1], ['forward', 1], ['front', Infinity]].map(([k, dir]) => <IconButton size="sm" icon="chevDown" class={dir > 0 ? 'ue-flip' : ''} tip={t('ue.order.' + k)} onClick={() => order(dir)} data-ue={'order-' + k} />)}
        </Field>
      </Section>
      {(e.type === 'image' || e.type === 'button') && (
        <Section id="ue-img" title={t('ue.sec.image')}>
          {Paint(t('ue.image'), e.img || !e.fill ? 'img' : 'fill')}
          <Field label={t('ue.radius')}>{N(e.radius || 0, co('radius'), { min: 0 })}</Field>
          {e.img && !isColor(e.img) && <Field label={t('ue.fit')} tip={t('ue.fit.tip')}><Segmented value={e.fit || 'stretch'} options={IMAGE_FITS.map((f) => ({ value: f, label: t('ue.fit.' + f) }))} onChange={(v) => set({ fit: v === 'stretch' ? undefined : v })} /></Field>}
          {e.img && (() => {
            const k = e.img, ns = (doc.nineSlice || {})[k];
            const toggle = async (on) => {
              const next = { ...(doc.nineSlice || {}) };
              if (on) next[k] = ns || await defaultSlice((doc.assets || {})[k] || k); else delete next[k];
              saveUi({ ...doc, nineSlice: next }, t('ue.nine'));
            };
            return (
              <Field label={t('ue.nine')}>
                <span data-ue="nine"><Toggle value={!!ns} onChange={toggle} /></span>
                {ns && <div class="hint">{t('ue.sliced', { s: ns.join(' ') })}</div>}
              </Field>
            );
          })()}
        </Section>
      )}
      {e.type === 'progress' && (
        <Section id="ue-bar" title={t('ue.sec.bar')}>
          <Field label={t('ue.bind')} tip={t('ue.bind.tip')}><TextField value={e.bind || 'progress'} mono onChange={(v) => set({ bind: v.trim() || undefined })} /></Field>
          {Paint(t('ue.frame'), 'frame')}
          {Paint(t('ue.fill'), 'fill')}
          <Field label={t('ue.radius')}>{N(e.radius || 0, co('radius'), { min: 0 })}</Field>
        </Section>
      )}
      {isText && (
        <Section id="ue-text" title={t('ue.sec.text')}>
          <Field label={t('ue.text')} tip={t('ue.text.tip')}><TextField value={e.text} onChange={p('text')} data-ue="text" /></Field>
          <Field label={t('ue.font')}><Select value={e.font || Object.keys(doc.fonts || {})[0] || ''} options={Object.keys(doc.fonts || {}).map((f) => ({ value: f, label: doc.fonts[f].family || f }))} onChange={p('font')} /></Field>
          <Field label={t('ue.fontSize')}>{N(e.size || 40, co('size'), { min: 6, max: 400 })}</Field>
          <Field label={t('ue.color')}><input type="color" class="ue-color" value={e.color || '#ffffff'} onInput={(ev) => set({ color: ev.currentTarget.value }, 'p:' + id + ':color')} /><span class="mono muted">{e.color || '#ffffff'}</span></Field>
          <Field label={t('ue.align')}><Segmented value={e.align || 'center'} options={TEXT_ALIGNS.map((a) => ({ value: a, label: t('ue.align.' + a) }))} onChange={(v) => set({ align: v === 'center' ? undefined : v })} /></Field>
          <Field label={t('ue.bold')}><Toggle value={e.bold !== false} onChange={(v) => set({ bold: v ? undefined : false })} /><span class="muted" style="margin-left:10px">{t('ue.shadow')}</span><Toggle value={!!e.shadow} onChange={(v) => set({ shadow: v || undefined })} /></Field>
          <Field label={t('ue.stroke')}>{N(e.stroke || 0, co('stroke'), { min: 0, max: 20 })}<input type="color" class="ue-color" value={e.strokeColor || '#000000'} onInput={(ev) => set({ strokeColor: ev.currentTarget.value }, 'p:' + id + ':strokeColor')} /></Field>
        </Section>
      )}
      <Section id="ue-anim" title={t('ue.sec.anim')} defaultOpen={false}>
        <Field label={t('ue.animIn')}><Select value={(e.anim && e.anim.in) || 'none'} options={opts(IN_ANIMS)} onChange={(v) => set({ anim: { ...(el.anim || {}), in: v } })} /></Field>
        <Field label={t('ue.animDelay')}>{N((e.anim && e.anim.delay) || 0, (v) => set({ anim: { ...(el.anim || {}), delay: v } }, 'p:' + id + ':delay'), { step: 0.05, precision: 2, min: 0, unit: 's' })}</Field>
        <Field label={t('ue.animIdle')}><Select value={(e.anim && e.anim.idle) || 'none'} options={opts(IDLE_ANIMS)} onChange={(v) => set({ anim: { ...(el.anim || {}), idle: v } })} /></Field>
      </Section>
      <div class="ue-row" style="margin:8px 0 16px">
        <Button size="sm" icon="duplicate" onClick={() => { const r = U.duplicateElement(doc, id); saveUi(r.doc, t('ue.dup')); setSel(r.id); }} data-ue="dup">{t('ue.dup')}</Button>
        <Button size="sm" icon="trash" onClick={() => { saveUi(U.removeElement(doc, id), t('ue.del')); setSel(null); }} data-ue="del">{t('ue.del')}</Button>
      </div>
    </div>
  );
}

/** layer list: top-most first (later in the document = drawn on top); drag a row onto another to put it right above that one (onto a group: into it) */
const TYPE_ICON = { image: 'image', button: 'cursor', progress: 'activity', group: 'folder' };
function Layers({ doc, screen, sel, sels = [], onSelect, q = '' }) {
  const dragId = useRef(null), [over, setOver] = useState(null), [ren, setRen] = useState(null);
  const rename = (e, name) => { setRen(null); const n = String(name).trim(); if (n && n !== (e.name || e.id)) saveUi(U.patchElement(doc, e.id, { name: n }), t('ue.renameLayer')); };
  const rows = [];
  const rec = (list, depth) => { for (const e of [...list].reverse()) { rows.push({ e, depth, top: e === list[list.length - 1], bottom: e === list[0] }); if (e.children) rec(e.children, depth + 1); } };
  rec(doc.screens[screen] || [], 0);
  const needle = q.trim().toLowerCase(), shown = needle ? rows.filter(({ e }) => `${e.name || ''} ${e.id} ${e.type}`.toLowerCase().includes(needle)) : rows;
  const drop = (id, target) => saveUi(target.type === 'group' && !(target.children || []).length ? U.moveIntoGroup(doc, id, target.id) : U.moveElementTo(doc, id, target.id), t('ue.reorder'));
  return (
    <div class="ue-layers" data-ue="layers">
      {needle && !shown.length && <div class="hint">{t('ue.find.none')}</div>}
      {shown.map(({ e, depth, top, bottom }) => (
        <div class={'ue-layer' + (e.id === sel ? ' on' : sels.includes(e.id) ? ' on2' : '') + (over === e.id ? ' over' : '') + (e.visible === false ? ' off' : '')} data-id={e.id} style={`padding-left:${8 + depth * 14}px`} draggable
          onClick={(ev) => onSelect(e.id, ev.shiftKey || ev.ctrlKey || ev.metaKey ? 'toggle' : 'set')} onDragStart={(ev) => { dragId.current = e.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.id); }}
          onDragOver={(ev) => { ev.preventDefault(); setOver(e.id); }} onDragLeave={() => setOver(null)}
          onDrop={(ev) => { ev.preventDefault(); setOver(null); const id = dragId.current || ev.dataTransfer.getData('text/plain'); dragId.current = null; if (id && id !== e.id) drop(id, e); }}>
          <span class="ue-grip">⋮⋮</span>
          <span class="ue-ty" title={e.type}>{TYPE_ICON[e.type] ? <Icon name={TYPE_ICON[e.type]} size={12} /> : 'T'}</span>
          {ren === e.id
            ? <input class="ue-ren" value={e.name || e.id} ref={(el) => el && el !== document.activeElement && (el.focus(), el.select())} onClick={(ev) => ev.stopPropagation()}
              onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') rename(e, ev.currentTarget.value); else if (ev.key === 'Escape') setRen(null); }} onBlur={(ev) => rename(e, ev.currentTarget.value)} data-ue="rename" />
            : <span class="grow" title={`${e.name || e.id} · ${e.type}`} onDblClick={(ev) => { ev.stopPropagation(); setRen(e.id); }}>{e.name || e.id}</span>}
          <IconButton size="xs" icon={e.visible === false ? 'eyeOff' : 'eye'} tip={t('ue.visible')} onClick={(ev) => { ev.stopPropagation(); saveUi(U.patchElement(doc, e.id, { visible: e.visible === false }), t('ue.visible')); }} />
          <IconButton size="xs" icon={e.locked ? 'lock' : 'unlock'} on={!!e.locked} tip={t('ue.lock')} onClick={(ev) => { ev.stopPropagation(); saveUi(U.patchElement(doc, e.id, { locked: !e.locked || undefined }), t('ue.lock')); }} data-ue="lock" />
          <IconButton size="xs" icon="chevDown" class="ue-flip" tip={t('ue.order.forward')} disabled={top} onClick={(ev) => { ev.stopPropagation(); saveUi(U.reorderElement(doc, e.id, 1), t('ue.reorder')); }} />
          <IconButton size="xs" icon="chevDown" tip={t('ue.order.backward')} disabled={bottom} onClick={(ev) => { ev.stopPropagation(); saveUi(U.reorderElement(doc, e.id, -1), t('ue.reorder')); }} />
        </div>
      ))}
    </div>
  );
}

function UiTab() {
  useTopic('settings');
  const base = currentDoc(), [live, setLive] = useState(null), [aspect, setAspect] = useState('portrait'), [sels, setSels] = useState([]);
  const sel = sels.length ? sels[sels.length - 1] : null;   // the primary: the inspector shows it, a drag of it moves all
  const setSel = (id) => setSels(id ? [id] : []);
  /** id | ids, mode 'set' (default) | 'toggle' | 'add' */
  const onSelect = (ids, mode = 'set') => {
    const list = ids == null ? [] : [].concat(ids);
    if (mode === 'toggle') setSels((s) => (s.includes(list[0]) ? s.filter((x) => x !== list[0]) : [...s, list[0]]));
    else if (mode === 'add') setSels((s) => [...s.filter((x) => !list.includes(x)), ...list]);
    else setSels(list);
  };
  const stageApi = useRef(null), [grid, setGrid] = useState(false);
  const doc = live || base, screens = Object.keys(doc.screens);
  const [screen, setScreen] = useState('hud');
  const [q, setQ] = useState(''), [zoom, setZoom] = useState(1), [shot, setShot] = useState(null), [sideW, setSideW] = useState(() => { try { return +localStorage.getItem(SIDE_KEY) || 300; } catch (e) { return 300; } });
  const set = (patch, co) => sel && saveUi(U.patchElement(doc, sel, patch, aspect), t('ue.edit'), co);
  const S = useRef(null); S.current = { doc, sel, sels, aspect, screen };
  const dragRef = useRef(null);   // { start, cur, label } of the stage drag in progress: previewed locally, saved once on release
  // keyboard (the modal blocks the global shortcuts): Delete / Backspace, Ctrl+D, arrows nudge (Shift x10), Esc
  useEffect(() => {
    const key = (e) => {
      if (isTypingIn(e.target)) return;
      const { sels: all, aspect: a, screen: scr } = S.current, d = currentDoc(), k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 'v' && clipboard.length) { const r = pasteElements(d, scr, clipboard); saveUi(r.doc, t('ue.paste')); setSels(r.ids); e.preventDefault(); e.stopImmediatePropagation(); return; }
      const ids = all.filter((x) => findElement(d, x)); if (!ids.length) return;   // the stored doc: two quick presses before a re-render must both count
      const step = e.shiftKey ? 10 : 1;
      const nudge = (dx, dy) => saveUi(ids.reduce((dd, id) => { const v = U.viewOf(findElement(dd, id).el, a); return U.patchElement(dd, id, { x: (v.x || 0) + dx, y: (v.y || 0) + dy }, a); }, d), t('ue.move'), 'nudge:' + ids.join());
      if (mod && k === 'c') { clipboard = copyElements(d, ids); editor.toast(t('ue.copied', { n: clipboard.length }), { kind: 'info' }); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { saveUi(ids.reduce((dd, id) => U.removeElement(dd, id), d), t('ue.del')); setSel(null); }
      else if (mod && k === 'd') { let dd = d; const out = []; for (const id of ids) { const r = U.duplicateElement(dd, id); dd = r.doc; out.push(r.id); } saveUi(dd, t('ue.dup')); setSels(out); }
      else if (e.key === 'ArrowLeft') nudge(-step, 0); else if (e.key === 'ArrowRight') nudge(step, 0); else if (e.key === 'ArrowUp') nudge(0, -step); else if (e.key === 'ArrowDown') nudge(0, step);
      else if (e.key === 'Escape') setSel(null);
      else return;
      e.preventDefault(); e.stopImmediatePropagation();   // immediate: the modal's own window listener would close the dialog on Esc
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  /** items = [[id, patch]]: a live preview of the drag, saved once by onEnd */
  const onEdit = (items, label) => {
    const g = dragRef.current || (dragRef.current = { start: S.current.doc });
    g.cur = items.reduce((d, [id, patch]) => U.patchElement(d, id, patch, S.current.aspect), g.start); g.label = label; setLive(g.cur);
  };
  /** align / distribute the selection in stage pixels, ONE undo step */
  const arrange = (fn, label) => {
    const api = stageApi.current; if (!api) return;
    const bx = api.boxesOf(sels), ds = fn(bx.map((x) => x.box), api.size());
    saveUi(bx.reduce((d, { id }, i) => { const h = findElement(d, id); return h && !h.el.locked ? U.patchElement(d, id, moveDrag(U.viewOf(h.el, aspect), ds[i].dx, ds[i].dy, api.unitOf(id)), aspect) : d; }, doc), label);
  };
  const onEnd = () => { const g = dragRef.current; dragRef.current = null; if (g && g.cur) saveUi(g.cur, g.label); setLive(null); };
  const importImg = async () => {
    const r = await pickImage(); if (!r) return;
    const key = U.assetKey(doc, r.name), add = U.addElement(U.addAsset(doc, key, r.dataUrl), screen, 'image');
    const k = Math.min(1, 600 / Math.max(r.w, r.h));
    saveUi(U.patchElement(add.doc, add.id, { img: key, fill: undefined, name: r.name, w: Math.round(r.w * k), h: Math.round(r.h * k) }), t('ue.importImg')); setSel(add.id);
  };
  const v = validateDoc(doc);
  const sideDrag = (e) => {
    const x0 = e.clientX, w0 = sideW; e.preventDefault();
    const mv = (m) => setSideW(Math.max(200, Math.min(520, w0 + m.clientX - x0)));
    const up = (u) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); try { localStorage.setItem(SIDE_KEY, String(Math.max(200, Math.min(520, w0 + u.clientX - x0)))); } catch (err) { /* private mode */ } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  /** the running PlayTest as the stage backdrop: one extra frame drawn and read in the same task (no preserveDrawingBuffer needed) */
  const takeShot = () => {
    if (shot) { setShot(null); return; }
    const game = editor.service('playtest')?.runtime?.();
    if (!game || !game.gl) { editor.toast(t('ue.shot.none'), { kind: 'warn' }); editor.run('layout.panel.playtest'); return; }
    try { game.gl.render(game.scene, game.camera); setShot(game.gl.domElement.toDataURL('image/jpeg', 0.85)); } catch (err) { editor.toast(t('ue.shot.fail'), { kind: 'error' }); }
  };
  const nEl = (() => { let n = 0; const rec = (l) => { for (const e of l) { n++; if (e.children) rec(e.children); } }; rec(doc.screens[screen] || []); return n; })();
  return (
    <div class="ue-ui" style={{ gridTemplateColumns: `${sideW}px 1fr 320px` }}>
      <div class="ue-side">
        <div class="ue-sidesplit" onPointerDown={sideDrag} onDblClick={() => { setSideW(300); try { localStorage.removeItem(SIDE_KEY); } catch (err) { /* */ } }} data-ue="side-split" />
        <Segmented block value={aspect} onChange={setAspect} options={Object.keys(ASPECTS).map((a) => ({ value: a, label: t('ue.' + a) }))} />
        <Select value={screen} options={screens.map((s) => ({ value: s, label: tOr('ue.screen.' + s, s) }))} onChange={(s) => { setScreen(s); setSel(null); }} />
        <TextField value={q} onChange={setQ} placeholder={t('ue.find')} commit="input" data-ue="find" />
        <Layers doc={doc} screen={screen} sel={sel} sels={sels} onSelect={onSelect} q={q} />
        <div class="ue-row" style="flex-wrap:wrap">
          {['text', 'button', 'image', 'progress', 'group'].map((ty) => <Button size="sm" icon="plus" onClick={() => { const r = U.addElement(doc, screen, ty); saveUi(r.doc, t('ue.add')); setSel(r.id); }} data-ue={'add-' + ty}>{t('ue.add.' + ty)}</Button>)}
          <Button size="sm" icon="upload" onClick={importImg} data-ue="import">{t('ue.importImg')}</Button>
        </div>
        {[...v.errors, ...v.warnings].map((x) => <div class="hint">⚠ {x.message}</div>)}
        <Button size="sm" variant="ghost" icon="restart" onClick={() => { if (confirm(t('ue.resetAll.confirm'))) { editor.patch('settings', 'uiDoc', undefined, { label: t('ue.resetAll') }); setSel(null); } }} data-ue="reset-all">{t('ue.resetAll')}</Button>
      </div>
      <div class="ue-stagecol">
        <div class="ue-stagebar" data-ue="stagebar">
          <IconButton size="sm" icon="zoomOut" tip={t('ue.zoomOut')} onClick={() => setZoom(Math.max(0.25, zoom / 1.25))} data-ue="zoom-out" />
          <span class="mono ue-zoomv" data-ue="zoom">{Math.round(zoom * 100)}%</span>
          <IconButton size="sm" icon="zoomIn" tip={t('ue.zoomIn')} onClick={() => setZoom(Math.min(8, zoom * 1.25))} data-ue="zoom-in" />
          <Button size="sm" variant="ghost" onClick={() => setZoom(1)} data-ue="zoom-fit">{t('ue.zoomFit')}</Button>
          <span class="ue-sep" />
          <Button size="sm" variant="ghost" on={grid} onClick={() => setGrid(!grid)} tip={t('ue.grid.tip')} data-ue="grid-toggle">{t('ue.grid')}</Button>
          {sels.length > 0 && <>
            <span class="ue-sep" />
            {ALIGN.map(([m, g]) => <Button size="sm" variant="ghost" key={m} class="ue-al" tip={t('ue.al.' + m) + (sels.length > 1 ? '' : ' ' + t('ue.al.toStage'))} onClick={() => arrange((b, st) => alignDeltas(b, m, st), t('ue.al.' + m))} data-ue={'al-' + m}>{g}</Button>)}
            {sels.length > 2 && ['h', 'v'].map((a) => <Button size="sm" variant="ghost" key={a} class="ue-al" tip={t('ue.dist.' + a)} onClick={() => arrange((b) => distributeDeltas(b, a), t('ue.dist.' + a))} data-ue={'dist-' + a}>{a === 'h' ? '⋯' : '⋮'}</Button>)}
          </>}
          <div class="grow" />
          <Button size="sm" variant="ghost" icon="camera" on={!!shot} onClick={takeShot} tip={t('ue.shot.tip')} data-ue="shot">{t('ue.shot')}</Button>
        </div>
        <Stage doc={doc} screen={screen} aspect={aspect} sel={sel} multi={sels} onSelect={onSelect} onEdit={onEdit} onEnd={onEnd} zoom={zoom} setZoom={setZoom} shot={shot} grid={grid} stageApi={stageApi} />
      </div>
      {sels.length > 1 ? (
        <div class="ue-props" data-ue="props-multi"><div style="padding:14px 16px">
          <b>{t('ue.multi', { n: sels.length })}</b>
          <div class="hint" style="margin:8px 0">{t('ue.multi.hint')}</div>
          <div class="ue-row" style="flex-wrap:wrap;gap:6px">
            <Button size="sm" icon="duplicate" onClick={() => { let dd = doc; const out = []; for (const id of sels) { const r = U.duplicateElement(dd, id); dd = r.doc; out.push(r.id); } saveUi(dd, t('ue.dup')); setSels(out); }} data-ue="multi-dup">{t('ue.dup')}</Button>
            <Button size="sm" icon="trash" onClick={() => { saveUi(sels.reduce((d, id) => U.removeElement(d, id), doc), t('ue.del')); setSel(null); }} data-ue="multi-del">{t('ue.del')}</Button>
            <Button size="sm" onClick={() => { clipboard = copyElements(doc, sels); editor.toast(t('ue.copied', { n: clipboard.length }), { kind: 'info' }); }} data-ue="multi-copy">{t('ue.copy')}</Button>
          </div>
        </div></div>
      ) : sel && findElement(doc, sel) ? <ElementProps doc={doc} id={sel} aspect={aspect} set={set} setSel={setSel} /> : (
        <div class="ue-props" data-ue="props-empty"><div style="padding:14px 16px">
          <b>{tOr('ue.screen.' + screen, screen)}</b> <span class="muted">· {t('ue.count', { n: nEl })} · {t('ue.' + aspect)}</span>
          <div class="hint" style="margin:8px 0">{t('ue.pick')}</div>
          <div class="ue-keys">{t('ue.keys.full').split('\n').map((l) => <div>{l}</div>)}</div>
        </div></div>
      )}
    </div>
  );
}

function BackgroundTab() {
  const style = useBgStyle();
  return (
    <div class="ue-pad" data-ue="bg">
      <Section id="ue-bg" title={t('ue.tab.bg')} icon="image">
        <BackgroundEditor />
        <div class="ue-bgprev" data-ue="bgprev" style={style} />
        <div class="hint">{t('ue.bg.hint')}</div>
      </Section>
    </div>
  );
}

export function UiStudio({ close, tab: tab0 = 'ui' }) {
  const [tab, setTab] = useState(tab0);
  useTopic('history');
  // undo / redo inside the modal (the shell ignores shortcuts while a modal is open); a focused text field keeps its own Ctrl+Z
  useEffect(() => {
    const key = (e) => {
      if (!(e.ctrlKey || e.metaKey) || isTypingIn(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) editor.undo(); else if ((k === 'z' && e.shiftKey) || k === 'y') editor.redo(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const H = editor.history, pub = editor.service('publish');
  return (
    <div class="pb-studio ue-studio" role="dialog" aria-modal="true" aria-label={t('ue.title')} data-ue="studio">
      <div class="pb-head">
        <Icon name="layers" size={20} />
        <div class="grow"><h2>{t('ue.title')}</h2><div class="sub">{t('ue.subtitle')}</div></div>
        <IconButton icon="undo" tip={t('ue.undo')} kbd="Ctrl+Z" disabled={!H.undoStack.length} onClick={() => editor.undo()} data-ue="undo" />
        <IconButton icon="redo" tip={t('ue.redo')} kbd="Ctrl+Shift+Z" disabled={!H.redoStack.length} onClick={() => editor.redo()} data-ue="redo" />
        {pub && <Button size="sm" icon="play" variant="primary" onClick={() => { close(); pub.open('preview'); }}>{t('ue.preview')}</Button>}
        <IconButton icon="x" tip={t('ue.close')} onClick={() => close()} data-ue="close" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'ui', label: t('ue.tab.ui'), icon: 'layers' }, { id: 'bg', label: t('ue.tab.bg'), icon: 'image' }]} />
      <div class="ue-body">
        {tab === 'ui' && <UiTab />}
        {tab === 'bg' && <BackgroundTab />}
      </div>
    </div>
  );
}
