// "Aa" button of the top bar (Zombie Hunter only): text size of the dock panels and the width of the label column of every property row, so a bigger text never
// runs off a narrow panel. Both are kept in this browser and applied through two CSS variables on <html> (no Core file changes). The panels themselves are resized with
// their splitters (drag the edge of a dock), floated or maximised (F11) as before.
import { useState } from 'preact/hooks';
import { openModal } from '../../ui/overlay.jsx';
import { Button, Field, IconButton, Slider } from '../../ui/kit.jsx';
import { t } from '../../core/i18n.js';
import studioConfig from '../../../../studio.config.json';

const KEY = `${studioConfig.flat}.uiScale.v1`;
export const SCALE = { zoom: { min: 0.9, max: 1.5, step: 0.05, def: 1 }, label: { min: 80, max: 220, step: 4, def: 104 } };
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const clamp = (v, r) => Math.min(r.max, Math.max(r.min, Number.isFinite(v) ? v : r.def));
let state = { zoom: SCALE.zoom.def, label: SCALE.label.def };

/** the rules (one <style>): the zoom only touches what sits INSIDE a panel (viewport, top bar and tab strips keep their size); the label column wraps instead of cutting with an ellipsis */
const CSS = `
.panel-host { zoom: var(--zh-ui-zoom, 1); }
.field > .lbl { flex: 0 0 var(--zh-lbl-w, 104px); white-space: normal; overflow-wrap: anywhere; text-overflow: clip; }
.field.stack > .lbl { flex: none; }
.panel-host .tabs { overflow-x: auto; scrollbar-width: thin; }
.panel-host .tabs .tab { white-space: nowrap; flex: none; }
`;
export function applyUiScale(patch = {}) {
  state = { ...state, ...patch };
  const r = document.documentElement.style;
  r.setProperty('--zh-ui-zoom', String(state.zoom));
  r.setProperty('--zh-lbl-w', state.label + 'px');
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the setting lasts for this page only */ }
}
export function initUiScale() {
  if (!document.getElementById('zh-ui-scale')) { const s = document.createElement('style'); s.id = 'zh-ui-scale'; s.textContent = CSS; document.head.appendChild(s); }
  const saved = read();
  state = { zoom: clamp(saved.zoom, SCALE.zoom), label: clamp(saved.label, SCALE.label) };
  const r = document.documentElement.style;
  r.setProperty('--zh-ui-zoom', String(state.zoom));
  r.setProperty('--zh-lbl-w', state.label + 'px');
}
export const uiScale = () => ({ ...state });

function ScaleBody() {
  const [v, setV] = useState(uiScale());
  const set = (patch) => { applyUiScale(patch); setV(uiScale()); };
  return (
    <div style="padding:16px 18px;display:flex;flex-direction:column;gap:12px" data-zh="ui-scale">
      <div class="hint">{t('zh.scale.hint')}</div>
      <Field label={t('zh.scale.text')} tip={t('zh.scale.text.tip')}><Slider value={v.zoom} min={SCALE.zoom.min} max={SCALE.zoom.max} step={SCALE.zoom.step} format={(x) => `${Math.round(x * 100)}%`} onInput={(x) => set({ zoom: x })} /></Field>
      <Field label={t('zh.scale.label')} tip={t('zh.scale.label.tip')}><Slider value={v.label} min={SCALE.label.min} max={SCALE.label.max} step={SCALE.label.step} unit="px" onInput={(x) => set({ label: x })} /></Field>
      <div class="row" style="justify-content:flex-end"><Button size="sm" icon="undo" onClick={() => set({ zoom: SCALE.zoom.def, label: SCALE.label.def })} data-zh="ui-scale-reset">{t('zh.scale.reset')}</Button></div>
    </div>
  );
}
/** top bar button */
export function UiScaleButton() {
  return <IconButton icon="sliders" size="sm" tip={t('zh.scale.title')} onClick={() => { openModal(ScaleBody, {}, { title: t('zh.scale.title'), size: 'sm' }); }} data-zh="ui-scale-btn" />;
}
