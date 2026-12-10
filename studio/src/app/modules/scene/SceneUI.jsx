// Scene view UI: mounted from a viewport HUD (so it lives inside the Core viewport `.vp`) and portalled over the whole viewport region; the Core viewport stays untouched
// underneath. Flat mode shows only the "Flat | 2D | 3D" switch; 2D / 3D show the scene: hierarchy, tools, top bar, help. Without `adapter.scene` nothing renders.
import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { editor } from '../../core/editor.js';
import { useRole } from '../../core/role.js';
import { canAuthor, canRecord } from '../../core/roles.mjs';
import { registry } from '../../core/registry.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { IconButton, Button, Segmented } from '../../ui/kit.jsx';
import { Icon } from '../../ui/icons.jsx';
import { showMenu } from '../../ui/overlay.jsx';
import { S, setS, sceneOn, sceneAvailable, sceneHook, gizmoOn, keyOf } from './store.js';
import { autoUpdate, setAutoUpdate } from '../playtest/auto-update.js';
import { PlayableHost } from '../playtest/host.js';
import { SceneView } from './SceneView.js';
import { HierarchyPanel } from './Hierarchy.jsx';
import { PLANE_IDS } from './scene_math.mjs';
import { issuesOf } from './edit.js';

function GameCameraPreview() {
  const box = useRef(null), hostRef = useRef(null), drag = useRef(null), moved = useRef(false);
  const [position, setPosition] = useState(null);
  const [height, setHeight] = useState(null);
  const resizeDrag = useRef(null);
  const resizeTile = (tile, right, bottom, requested) => {
    const parent = tile.parentElement;
    const max = Math.min(parent.clientHeight, parent.clientWidth * 16 / 9);
    const h = Math.min(max, Math.max(120, requested));
    setHeight(h);
    setPosition({ left: Math.max(0, right - h * 9 / 16), top: Math.max(0, bottom - h) });
  };
  const pan = useRef([0, 0]);
  const applyPan = () => {
    const camera = hostRef.current?.game?.camera, frame = box.current;
    if (!camera?.setViewOffset || !frame?.clientWidth || !frame.clientHeight) return;
    const { clientWidth: w, clientHeight: h } = frame;
    if (!pan.current.some(Boolean)) camera.clearViewOffset();
    else camera.setViewOffset(w, h, pan.current[0] * w, pan.current[1] * h, w, h);
  };
  const [status, setStatus] = useState({ loading: true, error: '' });
  useEffect(() => {
    const host = new PlayableHost({ kind: 'preview', muted: true, onChange: (next) => { setStatus(next); applyPan(); } });
    hostRef.current = host;
    host.mount(box.current);
    const unwatch = host.watch();
    const size = new ResizeObserver(() => { host.resize(); applyPan(); });
    size.observe(box.current);
    return () => { size.disconnect(); unwatch(); host.destroy(); hostRef.current = null; };
  }, []);
  const startDrag = (ev) => {
    if (ev.button !== 0 && ev.button !== 2) return;
    const tile = ev.currentTarget.parentElement;
    drag.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, left: tile.offsetLeft, top: tile.offsetTop,
      tile, pan: ev.shiftKey || ev.button === 2, offset: pan.current };
    moved.current = false;
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const moveDrag = (ev) => {
    const d = drag.current;
    if (!d || d.id !== ev.pointerId) return;
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (!moved.current && Math.hypot(dx, dy) < 5) return;
    moved.current = true;
    const { offsetWidth: w, offsetHeight: h, parentElement } = d.tile;
    const clamp = (v, min, max) => Math.min(Math.max(min, max), Math.max(min, v));
    if (d.pan) {
      pan.current = [clamp(d.offset[0] - dx / w, -0.65, 0.65), clamp(d.offset[1] - dy / h, -0.65, 0.65)];
      applyPan();
    } else setPosition({ left: clamp(d.left + dx, 0, parentElement.clientWidth - w), top: clamp(d.top + dy, 0, parentElement.clientHeight - h) });
  };
  const reset = () => { pan.current = [0, 0]; applyPan(); setPosition(null); setHeight(null); };
  return <div class="sc-campv" style={{ ...(position && { ...position, right: 'auto', bottom: 'auto' }), ...(height && { height }) }}>
    <div class="sc-campv-frame" ref={box} inert />
    {(status.loading || status.error) && <div class="sc-campv-status">{status.error || t('pt.loading')}</div>}
    <button type="button" data-sc="cam-preview" title={t('scn.campv.tip')}
      onPointerDown={startDrag} onPointerMove={moveDrag} onLostPointerCapture={() => { drag.current = null; }}
      onContextMenu={(ev) => ev.preventDefault()} onKeyDown={(ev) => { if (ev.key === 'Home') { ev.preventDefault(); reset(); } }}
      onClick={(ev) => {
        if (moved.current && ev.detail) { moved.current = false; return; }
        editor.run('layout.panel.playtest'); editor.emit('playtest.device', {});
      }}><span>{t('scn.campv')}</span></button>
    <button type="button" class="sc-campv-resize" data-sc="cam-preview-resize" title={t('scn.campv.resize')} aria-label={t('scn.campv.resize')}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        const tile = ev.currentTarget.parentElement;
        resizeDrag.current = { tile, x: ev.clientX, y: ev.clientY, height: tile.offsetHeight, right: tile.offsetLeft + tile.offsetWidth, bottom: tile.offsetTop + tile.offsetHeight };
        ev.currentTarget.setPointerCapture(ev.pointerId);
      }}
      onPointerMove={(ev) => {
        const d = resizeDrag.current;
        if (d) resizeTile(d.tile, d.right, d.bottom, d.height - ((ev.clientY - d.y) + (ev.clientX - d.x) * 16 / 9) / 2);
      }}
      onLostPointerCapture={() => { resizeDrag.current = null; }}
      onKeyDown={(ev) => {
        if (!['ArrowUp', 'ArrowDown', 'Home'].includes(ev.key)) return;
        ev.preventDefault();
        if (ev.key === 'Home') { reset(); return; }
        const tile = ev.currentTarget.parentElement;
        resizeTile(tile, tile.offsetLeft + tile.offsetWidth, tile.offsetTop + tile.offsetHeight, tile.offsetHeight + (ev.key === 'ArrowUp' ? 16 : -16));
      }} />
  </div>;
}

let view = null;
const pending = [];
export const sceneView = () => view;
/** run fn with the view: now, or as soon as the scene is mounted */
export function whenView(fn) { if (view) fn(view); else pending.push(fn); }

export function ModeSwitch({ compact }) {
  useTopic('scene');
  return (
    <span class="sc-wrap" data-sc="mode-switch">
      <Segmented class={'sc-modesw' + (compact ? ' compact' : '')} value={S.mode} onChange={(m) => setS({ mode: m })} options={[
        { value: 'flat', label: t('scn.flat'), icon: 'frame', tip: t('scn.flat.tip') },
        { value: '2d', label: '2D', icon: 'grid', tip: t('scn.2d.tip') },
        { value: '3d', label: '3D', icon: 'cube', tip: t('scn.3d.tip') },
      ]} />
    </span>
  );
}

const TOOLS = [['hand', 'hand', 'q'], ['move', 'move', 'w'], ['rotate', 'rotate', 'e'], ['scale', 'crop', 'r']];
function ToolRail({ cameraOnly }) {
  useTopic('scene', 'selection');
  return (
    <div class="sc-tools glass" data-sc="tools">
      {TOOLS.filter(([id]) => !cameraOnly || id !== 'scale').map(([id, icon, k]) => <IconButton icon={icon} size="lg" on={S.tool === id} tip={t('scn.tool.' + id)} kbd={k} data-sc-tool={id} onClick={() => editor.run('scene.tool.' + id)} />)}
      <div class="divider" />
      <IconButton icon="target" size="lg" tip={t('scn.frame')} kbd="f" onClick={() => editor.run('scene.frame')} data-sc="frame" />
    </div>
  );
}

const check = (label, on, onClick, icon) => ({ label, checked: on, icon, onClick });

function TopBar() {
  useTopic('scene', 'level', 'registry', 'playtest.autoUpdate');
  const A = sceneHook(), G = S.gizmos, hasCam = !!editor.adapter.camera, canPlay = registry.commands.has('playtest.tab');
  const sceneryOn = view && view.gr && typeof view.gr.setSceneryVisible === 'function';
  const flip = (k, d) => () => setS({ gizmos: { [k]: !gizmoOn(k, d) } });
  const shading = (e) => showMenu(e.currentTarget, [{ header: t('scn.shading') }, ...['shaded', 'wire', 'both'].map((m) => check(t('scn.shade.' + m), S.shading === m, () => setS({ shading: m })))], { minWidth: 220 });
  const gizmos = (e) => showMenu(e.currentTarget, [{ header: t('scn.gizmos') },
    check(t('scn.gz.grid'), gizmoOn('grid', true), flip('grid', true)),
    ...(hasCam ? [check(t('scn.gz.frustum'), gizmoOn('frustum', true), flip('frustum', true)), check(t('scn.campv'), S.camPreview, () => setS({ camPreview: !S.camPreview }))] : []),
    ...(A && A.hierarchy && A.hierarchy.issues ? [check(t('scn.gz.issues'), gizmoOn('issues', true), flip('issues', true))] : []),
    ...(sceneryOn ? [check(t('scn.gz.scenery'), gizmoOn('scenery', true), flip('scenery', true))] : []),
    ...((A && A.gizmos) || []).map((d) => check(d.label, gizmoOn(d.id, d.default), flip(d.id, d.default)))], { minWidth: 260 });
  const snap = (e) => showMenu(e.currentTarget, [
    { header: t('scn.snap.move') }, ...[0.1, 0.25, 0.5, 1].map((v) => check(`${v} m`, S.snapMove === v, () => setS({ snapMove: v }))),
    { header: t('scn.snap.rot') }, ...[5, 15, 45, 90].map((v) => check(`${v}°`, S.snapRot === v, () => setS({ snapRot: v }))),
    { divider: true }, check(t('scn.snap.always'), S.snapAlways, () => setS({ snapAlways: !S.snapAlways })),
  ], { minWidth: 240 });
  return (
    <div class="sc-top glass" data-sc="top">
      <ModeSwitch />
      {S.mode === '2d' && <span class="sc-wrap" data-sc="plane"><Segmented value={S.plane} onChange={(p) => setS({ plane: p })} options={PLANE_IDS.map((p) => ({ value: p, label: t('scn.plane.' + p), tip: t('scn.plane.' + p + '.tip') }))} /></span>}
      <div class="divider v" />
      <Button size="sm" variant="ghost" onClick={shading} tip={`${t('scn.shading')}: ${t('scn.shade.' + S.shading)}`} data-sc="shading"><Icon name={S.shading === 'shaded' ? 'eye' : 'grid'} size={14} /><Icon name="chevDown" size={12} /></Button>
      <Button size="sm" variant="ghost" onClick={gizmos} tip={t('scn.gizmos')} data-sc="gizmos"><Icon name="layers" size={14} />{t('scn.gizmos')}<Icon name="chevDown" size={12} /></Button>
      {hasCam && <>
        <IconButton icon="camera" size="sm" tip={t('scn.align')} onClick={() => editor.run('scene.align')} data-sc="align" />
        {!editor.adapter.camera.readOnly && <>
        <IconButton icon="frame" size="sm" tip={t('scn.cam.set')} onClick={() => editor.run('scene.setCamera')} disabled={!(S.mode === '3d' && !S.iso)} data-sc="set-camera" />
        <IconButton icon="link" size="sm" on={S.link} tip={t('scn.link.tip')} onClick={() => editor.run('scene.link')} data-sc="link" />
        </>}
      </>}
      <div class="divider v" />
      <Button size="sm" variant="ghost" onClick={() => setS({ pivot: S.pivot === 'pivot' ? 'center' : 'pivot' })} tip={`${t(S.pivot === 'pivot' ? 'scn.pivot' : 'scn.center')}: ${t(S.pivot === 'pivot' ? 'scn.pivot.tip' : 'scn.center.tip')}`} data-sc="pivot"><Icon name={S.pivot === 'pivot' ? 'pin' : 'target'} size={14} /></Button>
      <Button size="sm" variant="ghost" onClick={() => setS({ space: S.space === 'global' ? 'local' : 'global' })} tip={`${t(S.space === 'global' ? 'scn.global' : 'scn.local')}: ${t('scn.space.tip')}`} data-sc="space"><Icon name={S.space === 'global' ? 'globe' : 'box'} size={14} /></Button>
      <Button size="sm" variant="ghost" on={S.snapAlways} onClick={snap} tip={t('scn.snap.tip')} data-sc="snap"><Icon name="magnet" size={14} />{S.snapMove} m · {S.snapRot}°<Icon name="chevDown" size={12} /></Button>
      <Button size="sm" variant="ghost" on={autoUpdate()} aria-pressed={autoUpdate()} onClick={() => setAutoUpdate(!autoUpdate())} data-sc="auto-update">{t('scn.autoUpdate')}</Button>
      <Button size="sm" variant="ghost" on={S.realtime} aria-pressed={!!S.realtime} onClick={() => setS({ realtime: !S.realtime })} tip={t('scn.realtime.tip')} data-sc="realtime-update">{t('scn.realtime')}</Button>
      <div class="grow" />
      <IconButton icon="menu" size="sm" on={S.hierarchy} tip={t('scn.hier')} onClick={() => editor.run('scene.hier')} data-sc="hier-toggle" />
      <IconButton icon="help" size="sm" tip={t('scn.help')} onClick={() => editor.run('scene.help')} data-sc="help" />
      {canPlay && <Button size="sm" variant="ghost" icon="play" onClick={() => editor.run('playtest.tab')} tip={t('scn.playtest.tip')} data-sc="playtest">{t('scn.playtest')}</Button>}
    </div>
  );
}

function StatusLine() {
  useTopic('selection', 'level', 'scene');
  const A = sceneHook(), L = editor.level, list = A && L ? A.entries(L) : [], by = new Map(list.map((e) => [keyOf(e), e]));
  const s = editor.selectedItems().filter((i) => by.has(keyOf(i))), e = s.length === 1 ? by.get(keyOf(s[0])) : null;
  const bad = e && issuesOf(L).get(keyOf(e));
  return (
    <div class="sc-status" data-sc="status">
      {e ? <span><b>{e.label}</b> <span class="mono">x {(+e.pos[0]).toFixed(2)} · y {(+e.pos[1]).toFixed(2)} · z {(+e.pos[2]).toFixed(2)}</span></span>
        : s.length ? <b>{t('scn.sel.n', { n: s.length })}</b> : <span class="muted">{t('scn.hint.' + S.mode)}</span>}
      {S.tool === 'scale' && s.length > 0 && !s.some((i) => by.get(keyOf(i)).scalable !== false) && <span class="sc-warn"><Icon name="info" size={12} />{t('scn.scaleOnly')}</span>}
      {bad && <span class="sc-warn"><Icon name="alert" size={12} />{String(bad)}</span>}
    </div>
  );
}

const KEYS = [['q', 'scn.tool.hand'], ['w', 'scn.tool.move'], ['e', 'scn.tool.rotate'], ['r', 'scn.tool.scale'], ['f', 'scn.frame'],
  ['scn.k.rmb', 'scn.k.look'], ['scn.k.wasd', 'scn.k.fly'], ['scn.k.alt', 'scn.k.orbit'], ['scn.k.mmb', 'scn.k.pan'], ['scn.k.wheel', 'scn.k.zoom'],
  ['scn.k.ctrl', 'scn.k.snap'], ['scn.k.dbl', 'scn.k.frameObj'], ['scn.k.drag', 'scn.k.box'], ['ctrl+z', 'cmd.undo']];
function Help({ close }) {
  return (
    <div class="sc-help glass" data-sc="help-box" onClick={close}>
      <div class="sc-help-h"><Icon name="keyboard" size={16} /><b>{t('scn.help')}</b><span class="muted">{t('scn.help.close')}</span></div>
      <div class="sc-keys">{KEYS.map(([k, l]) => <div class="sc-key"><span class="kbd">{k.startsWith('scn.') ? t(k) : k.toUpperCase()}</span><span>{t(l)}</span></div>)}</div>
    </div>
  );
}

function SceneRoot() {
  useTopic('scene', 'level');
  const host = useRef(null), [help, setHelp] = useState(false);
  const [lost, setLost] = useState(false), [generation, setGeneration] = useState(0);
  const role = useRole(), author = canAuthor(role), recording = canRecord(role);
  const on = sceneOn();
  useEffect(() => {
    if (!on || !host.current) return undefined;
    let v = null;
    setLost(false);
    try { v = view = new SceneView(host.current, setLost).init(); } catch (e) { console.error('scene view init failed', e); view = null; }
    if (v) for (const fn of pending.splice(0)) { try { fn(v); } catch (e) { console.error('scene', e); } }
    return () => { if (v) v.dispose(); if (view === v) view = null; };
  }, [on, generation]);
  useEffect(() => { if (on && view) view.resize(); }, [on, author, S.hierarchy]);
  useEffect(() => editor.on('scene.help', () => setHelp((h) => !h)), []);
  useEffect(() => {
    if (!help) return undefined;
    const k = (e) => { if (e.key === 'Escape') { setHelp(false); e.preventDefault(); e.stopPropagation(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [help]);
  return (
    <div class={'sc-root' + (on ? '' : ' off')} data-sc="root">
      {author && S.hierarchy && on && <aside class="sc-hier" style={{ flexBasis: clampHierW(S.hierW) + 'px' }}>
        <HierarchyPanel />
        <div class="sc-hsplit" data-sc="hier-split" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={t('scn.hier.resize')}
          aria-valuemin={160} aria-valuemax={560} aria-valuenow={clampHierW(S.hierW)}
          onKeyDown={resizeHierKey} onPointerDown={dragHierW} onDblClick={() => setS({ hierW: 248 })} />
      </aside>}
      <div class="sc-stage">
        <div class="sc-host" ref={host} />
        {on && lost && <div class="sc-context-recovery glass" role="status">
          <span>{t('scn.contextLost')}</span>
          <Button size="sm" onClick={() => setGeneration((n) => n + 1)}>{t('scn.restoreContext')}</Button>
        </div>}
        {on && author && <><TopBar /><ToolRail /><StatusLine /></>}
        {on && !author && recording && <>
          <div class="sc-top glass" data-sc="camera-tools">
            <ModeSwitch />
            {!!editor.adapter.camera && <IconButton icon="camera" size="sm" tip={t('scn.align')} onClick={() => editor.run('scene.align')} data-sc="align" />}
          </div>
          <ToolRail cameraOnly />
        </>}
        {on && S.camPreview && !!editor.adapter.camera && <GameCameraPreview />}
        {author && help && on && <Help close={() => setHelp(false)} />}
      </div>
    </div>
  );
}

/** registered as a viewport HUD (anchor 'tr'): the mode switch in the flat view + the portal of the scene over the whole viewport */
const clampHierW = (w) => Math.max(160, Math.min(560, +w || 248));
/** drag the Hierarchy's right edge: the width follows the pointer live, saved once on release (double-click = default) */
function resizeHierKey(ev) {
  const width = clampHierW(S.hierW);
  const next = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: 160, End: 560 }[ev.key];
  if (next === undefined) return;
  ev.preventDefault();
  ev.stopPropagation();
  setS({ hierW: clampHierW(next) });
}
function dragHierW(ev) {
  if (ev.button !== 0) return;
  const handle = ev.currentTarget, aside = handle.parentElement;
  const x0 = ev.clientX, w0 = aside.getBoundingClientRect().width;
  const widthAt = (p) => clampHierW(w0 + p.clientX - x0);
  ev.preventDefault();
  handle.focus();
  handle.setPointerCapture(ev.pointerId);
  const move = (p) => { if (p.pointerId === ev.pointerId) aside.style.flexBasis = widthAt(p) + 'px'; };
  const finish = (p) => {
    if (p.pointerId !== ev.pointerId) return;
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', finish);
    handle.removeEventListener('lostpointercapture', finish);
    if (p.type === 'pointerup') setS({ hierW: widthAt(p) });
    else aside.style.flexBasis = clampHierW(S.hierW) + 'px';
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('lostpointercapture', finish);
}

export function SceneMount() {
  useTopic('scene', 'level');
  const ref = useRef(null), [vp, setVp] = useState(null);
  useEffect(() => { setVp(ref.current ? ref.current.closest('.vp') : null); }, []);
  const role = useRole();
  const ok = sceneAvailable();
  return (
    <>
      <span ref={ref} style="display:none" />
      {ok && canRecord(role) && S.mode === 'flat' && <div class="sc-modehud glass" data-sc="mode-hud"><ModeSwitch compact /></div>}
      {ok && vp && createPortal(<SceneRoot />, vp)}
    </>
  );
}
