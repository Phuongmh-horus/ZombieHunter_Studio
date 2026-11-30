import { useEffect, useRef, useState } from 'preact/hooks';
import { editor, DEFAULT_LAYERS } from '../core/editor.js';
import { registry } from '../core/registry.js';
import { t, hasString } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { Icon } from '../ui/icons.jsx';
import { IconButton, Segmented, Button } from '../ui/kit.jsx';
import { showMenu } from '../ui/overlay.jsx';
import { Viewport, ASPECTS, aspectLabel } from './core.js';
import { Safe } from '../shell/Safe.jsx';

function ToolOptions() {
  useTopic('tool', 'registry', 'view');
  const def = registry.tools.get(editor.tool);
  if (!def || !def.options || editor.view.mode === 'game') return null;
  return <div class="vp-toolopts glass"><Safe id={'tool.' + def.id} resetKey={def.id} inline><def.options /></Safe></div>;
}
function ToolHint() {
  useTopic('tool', 'view', 'playtest');
  const k = 'vx.hint.' + editor.tool;
  if (editor.view.mode === 'game' || editor.playtest.on || !hasString(k)) return null;
  return <div class="vp-hint" key={editor.tool}>{t(k)}</div>;
}
function HudZone({ anchor }) {
  useTopic('services', 'registry');
  const items = registry.list('hud', (h) => h.anchor === anchor);
  if (!items.length) return null;
  return <div class={`vp-hud ${anchor}`}>{items.map((h) => <Safe key={h.id} id={h.id} inline><h.component /></Safe>)}</div>;
}
const layerName = (id) => (hasString('layer.' + id) ? t('layer.' + id) : id);
function ViewControls() {
  useTopic('view', 'ui', 'playtest');
  const v = editor.view, game = v.mode === 'game', vp = editor.vp, pt = editor.playtest;
  const zoom = vp ? vp.gameScale() : 1;
  const layerIds = [...new Set([...Object.keys(DEFAULT_LAYERS), ...registry.list('overlays').map((o) => o.layer).filter(Boolean)])];
  const layersMenu = (e) => showMenu(e.currentTarget, layerIds.map((id) => ({ label: layerName(id), checked: editor.layerOn(id), onClick: () => editor.setLayer(id, !editor.layerOn(id)) })), { align: 'right', minWidth: 240 });
  const aspectMenu = (e) => showMenu(e.currentTarget, ASPECTS.map(([l, a]) => ({ label: l, checked: Math.abs(a - v.aspect) < 0.005, onClick: () => editor.setFrameAspect(a) })), { align: 'right' });
  return (
    <div class="vp-ctrl glass">
      <Segmented value={v.mode} onChange={(m) => editor.setViewMode(m)} options={[{ value: 'edit', label: t('view.edit'), icon: 'cursorPlus' }, { value: 'game', label: t('view.game'), icon: 'frame', tip: t('view.gameMode') }]} />
      <Button size="sm" variant="ghost" onClick={aspectMenu} tip={t('view.aspect')}>{aspectLabel(v.aspect)}<Icon name="chevDown" size={12} /></Button>
      <div class="divider v" />
      <IconButton icon="zoomOut" size="sm" tip={t('view.zoomOut')} kbd="minus" disabled={game} onClick={() => vp && vp.zoomAt(vp.size.w / 2, vp.size.h / 2, 1 / 1.3)} />
      <button type="button" class="zoomval mono" data-tip={t('view.reset')} disabled={game} onClick={() => vp?.gameZoom()}>{zoom.toFixed(zoom < 1 ? 2 : 1)}×</button>
      <IconButton icon="zoomIn" size="sm" tip={t('view.zoomIn')} kbd="plus" disabled={game} onClick={() => vp && vp.zoomAt(vp.size.w / 2, vp.size.h / 2, 1.3)} />
      <IconButton icon="fit" size="sm" tip={t('view.fit')} kbd="f" disabled={game} onClick={() => editor.focus({ fit: 'level' })} />
      <IconButton icon="layers" size="sm" tip={t('view.layers')} onClick={layersMenu} />
      <div class="divider v" />
      <IconButton icon={pt.on ? 'stop' : 'play'} size="sm" on={pt.on} tip={t(pt.on ? 'vx.pt.stop' : 'vx.pt.play')} kbd="p" onClick={() => editor.run('playtest.toggle')} />
      <IconButton icon="sliders" size="sm" on={editor.ui.inspectorOpen} tip={t('cmd.toggleInspector')} kbd="ctrl+i" onClick={() => editor.setUi({ inspectorOpen: !editor.ui.inspectorOpen })} />
    </div>
  );
}

/** shown over the viewport while no level is loaded */
function EmptyState() {
  useTopic('level');
  if (editor.level) return null;
  return (
    <div class="vp-empty glass" data-testid="vp-empty">
      <Icon name="folder" size={34} stroke={1.4} />
      <b>{t('vx.empty.title')}</b>
      <span>{t('vx.empty.body')}</span>
      <Button onClick={() => editor.run('app.open')}>{t('vx.empty.open')}</Button>
    </div>
  );
}

export function ViewportPanel() {
  const host = useRef(null), root = useRef(null);
  const [err, setErr] = useState(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = root.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 900)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // the option bars start right of the top-left widgets (the palette chip is wider in English than in Vietnamese: a fixed 96 px let a long label run under "Nothing selected")
  useEffect(() => {
    const el = root.current; if (!el) return undefined;
    const upd = () => {
      const tl = el.querySelector('.vp-hud.tl'), b = tl && tl.getBoundingClientRect(), r = el.getBoundingClientRect();
      const v = Math.max(96, b && b.width ? Math.ceil(b.right - r.left) + 10 : 0) + 'px';
      if (el.style.getPropertyValue('--tl-end') !== v) el.style.setProperty('--tl-end', v);
    };
    upd();
    const h = setInterval(upd, 500);
    return () => clearInterval(h);
  }, []);
  useEffect(() => {
    let vp = null, dead = false;
    (async () => {
      try { vp = new Viewport(host.current); await vp.init(); if (dead) vp.dispose(); } catch (e) { console.error('viewport init failed', e); setErr(e); }
    })();
    return () => { dead = true; vp?.dispose(); };
  }, []);
  return (
    <div class={'vp' + (narrow ? ' narrow' : '')} ref={root}>
      <div class="vp-host" ref={host} />
      {err && <div class="vp-err"><Icon name="alert" size={30} /><div>{String(err.message || err)}</div></div>}
      <EmptyState />
      <ToolOptions />
      <ToolHint />
      <ViewControls />
      {['tl', 'tr', 'bl', 'br', 'top', 'bottom', 'opts', 'center'].map((a) => <HudZone key={a} anchor={a} />)}
    </div>
  );
}
