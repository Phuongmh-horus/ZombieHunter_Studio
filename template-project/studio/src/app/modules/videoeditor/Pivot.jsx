// Pivot popup (like the Unity sprite editor): drag the dot on the hand image or type X / Y (0..1, from the top-left corner). Resolves the new [x, y] or null.
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { Button, Field, NumberField } from '../../ui/kit.jsx';
import { openModal } from '../../ui/overlay.jsx';

const clamp = (v) => Math.min(1, Math.max(0, v));

function PivotDialog({ src, pivot, close }) {
  const [p, setP] = useState(pivot), box = useRef(null);
  useEffect(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }, []);   // the dialog focuses the X field: its stale text would overwrite a dragged dot
  const drag = (e) => { const r = box.current.getBoundingClientRect(); setP([+clamp((e.clientX - r.left) / r.width).toFixed(3), +clamp((e.clientY - r.top) / r.height).toFixed(3)]); };
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); };
  return (
    <div class="ve-pivot" data-ve="pivot">
      <div class="ve-pivot-box" ref={box} onPointerDown={down} onPointerMove={(e) => e.buttons && drag(e)}>
        <img src={src} draggable={false} alt="" />
        <i class="ve-pivot-dot" style={{ left: p[0] * 100 + '%', top: p[1] * 100 + '%' }} />
      </div>
      {/* NumberField commits its text on blur: keyed by value, so a dragged dot remounts the fields instead of being overwritten */}
      <Field label="X"><NumberField key={'x' + p[0]} value={p[0]} min={0} max={1} step={0.01} precision={3} onChange={(v) => setP([clamp(v), p[1]])} /></Field>
      <Field label="Y"><NumberField key={'y' + p[1]} value={p[1]} min={0} max={1} step={0.01} precision={3} onChange={(v) => setP([p[0], clamp(v)])} /></Field>
      <div class="hint">{t('ve.pivot.hint')}</div>
      <div class="ve-pivot-btns"><Button onClick={() => close(null)}>{t('ve.pivot.cancel')}</Button><Button variant="primary" data-ve="pivot-ok" onClick={() => close(p)}>{t('ve.pivot.ok')}</Button></div>
    </div>
  );
}

export const editPivot = (src, pivot) => openModal(PivotDialog, { src, pivot }, { title: t('ve.pivot.title'), size: 'sm' });
