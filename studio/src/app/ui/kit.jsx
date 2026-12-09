// Component kit. Import what you need:  import { Button, IconButton, Field, Slider, NumberField, Select, Toggle, Segmented, Tabs, Section, ... } from '../../ui/kit.jsx'
// Conventions: controlled components, `onChange(value)`; `tip` = tooltip text, `kbd` = shortcut shown in the tooltip.
import { useEffect, useRef, useState, useMemo } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { moveChoice } from './choice-keys.mjs';
import { clamp, shortcutLabel, rgbaToHex, hexToRgba } from '../core/util.js';
import { editor } from '../core/editor.js';
import { useTopic } from '../core/hooks.js';

const cx = (...a) => a.filter(Boolean).join(' ');
export { cx };
const tipAttrs = (tip, kbd) => (tip ? { 'data-tip': tip, ...(kbd ? { 'data-kbd': shortcutLabel(kbd) } : {}) } : {});

export function Button({ variant, size, icon, iconSize, block, on, class: c, children, onClick, disabled, tip, kbd, type = 'button', ...rest }) {
  return (
    <button type={type} class={cx('btn', variant, size, block && 'block', on && 'on', c)} disabled={disabled} onClick={onClick} {...tipAttrs(tip, kbd)} {...rest}>
      {icon && <Icon name={icon} size={iconSize || (size === 'sm' ? 14 : size === 'lg' ? 20 : 16)} />}
      {children}
    </button>
  );
}
export function IconButton({ icon, size, on, tip, kbd, onClick, disabled, danger, iconSize, badge, class: c, ...rest }) {
  return (
    <button type="button" class={cx('iconbtn', size, on && 'on', danger && 'danger', c)} disabled={disabled} onClick={onClick} aria-label={tip} {...tipAttrs(tip, kbd)} {...rest}>
      <Icon name={icon} size={iconSize || (size === 'sm' ? 15 : size === 'lg' ? 22 : 18)} />
      {badge != null && badge !== false && <span class="badge acc" style="position:absolute;top:-4px;right:-4px;min-width:15px;height:15px;font-size:11.5px">{badge}</span>}
    </button>
  );
}

export function Field({ label, hint, stack, tip, children, class: c }) {
  return (
    <div class={cx('field', stack && 'stack', c)}>
      {label != null && <div class="lbl" {...tipAttrs(tip || (typeof label === 'string' && label.length > 14 ? label : ''))}>{label}</div>}
      <div class="ctl">{children}</div>
      {hint && <div class="hint">{hint}</div>}
    </div>
  );
}

const decimals = (step) => { const s = String(step); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
const snap = (v, min, step) => { const d = Math.max(decimals(step), 0); return +(Math.round((v - min) / step) * step + min).toFixed(Math.min(d + 2, 8)); };

/** Slider with a numeric box. onInput = live while dragging, onChange = commit (release / keyboard / typed). If only onChange is given it is called live. */
export function Slider({ value, min = 0, max = 1, step = 0.01, onInput, onChange, format, unit, disabled, input = true, ticks, precision, class: c }) {
  const ref = useRef(null);
  const [drag, setDrag] = useState(false);
  const prec = precision ?? decimals(step);
  const p = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
  const fromEvent = (e) => { const r = ref.current.getBoundingClientRect(); const t = clamp((e.clientX - r.left - 7) / Math.max(1, r.width - 14), 0, 1); return clamp(snap(min + t * (max - min), min, step), min, max); };
  const live = (v) => (onInput || onChange)?.(v);
  const down = (e) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault(); ref.current.setPointerCapture(e.pointerId); ref.current.focus(); setDrag(true);
    let last = fromEvent(e); live(last);
    const mv = (ev) => { const v = fromEvent(ev); if (v !== last) { last = v; live(v); } };
    const up = () => { ref.current.removeEventListener('pointermove', mv); ref.current.removeEventListener('pointerup', up); ref.current.removeEventListener('pointercancel', up); setDrag(false); if (onInput && onChange) onChange(last); };
    ref.current.addEventListener('pointermove', mv); ref.current.addEventListener('pointerup', up); ref.current.addEventListener('pointercancel', up);
  };
  const key = (e) => {
    const k = e.key; if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)) return;
    e.preventDefault();
    let v = value;
    const big = e.shiftKey ? 10 : 1;
    if (k === 'ArrowLeft' || k === 'ArrowDown') v -= step * big; else if (k === 'ArrowRight' || k === 'ArrowUp') v += step * big; else if (k === 'Home') v = min; else v = max;
    v = clamp(snap(v, min, step), min, max);
    live(v); if (onInput && onChange) onChange(v);
  };
  return (
    <div class={cx('slider', drag && 'drag', disabled && 'disabled', c)} style={{ '--p': p }}>
      <div class="track" ref={ref} tabIndex={disabled ? -1 : 0} onPointerDown={down} onKeyDown={key} role="slider" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}>
        {ticks && ticks.map((t) => <i class="tick" style={{ left: `calc(${clamp((t - min) / (max - min), 0, 1)} * (100% - 14px) + 7px)` }} />)}
        <div class="fill" /><div class="thumb" />
      </div>
      {input && (format
        ? <div class="val mono muted" style="text-align:right">{format(value)}</div>
        : <div class="val"><NumberField value={value} min={min} max={max} step={step} precision={prec} unit={unit} onChange={(v) => { live(v); if (onInput && onChange) onChange(v); }} disabled={disabled} /></div>)}
    </div>
  );
}

/** numeric text box; Enter / blur commits, ↑↓ step (Shift ×10, Alt ×0.1), drag the small label to scrub */
export function NumberField({ value, onChange, min = -Infinity, max = Infinity, step = 1, precision, unit, scrub, disabled, placeholder, class: c }) {
  const prec = precision ?? decimals(step);
  const [text, setText] = useState(null);
  const shown = text ?? (Number.isFinite(value) ? (+value).toFixed(prec) : '');
  const commit = (raw) => {
    const v = parseFloat(String(raw).replace(',', '.'));
    setText(null);
    if (Number.isFinite(v)) { const nv = clamp(+v.toFixed(Math.max(prec, 0) + 2), min, max); if (nv !== value) onChange?.(nv); }
  };
  const bump = (dir, e) => { const m = e.shiftKey ? 10 : e.altKey ? 0.1 : 1; commit(clamp((Number.isFinite(value) ? value : 0) + dir * step * m, min, max)); };
  const sd = (e) => {
    if (disabled || e.button !== 0) return;
    const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, v0 = Number.isFinite(value) ? value : 0; let moved = false;
    const mv = (ev) => { moved = true; const m = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1; const nv = clamp(+(v0 + Math.round((ev.clientX - x0) / 4) * step * m).toFixed(prec + 2), min, max); onChange?.(nv); };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); void moved;
  };
  return (
    <div class={cx('num', c)}>
      {scrub && <div class="scrub" onPointerDown={sd}>{scrub}</div>}
      <input type="text" inputMode="decimal" value={shown} disabled={disabled} placeholder={placeholder}
        onFocus={(e) => { setText(shown); e.currentTarget.select(); }} onInput={(e) => setText(e.currentTarget.value)}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.blur(); } else if (e.key === 'Escape') { setText(null); e.currentTarget.blur(); } else if (e.key === 'ArrowUp') { e.preventDefault(); bump(1, e); } else if (e.key === 'ArrowDown') { e.preventDefault(); bump(-1, e); } }} />
      {unit && <div class="unit">{unit}</div>}
    </div>
  );
}

export function TextField({ value, onChange, placeholder, mono, invalid, onEnter, type = 'text', disabled, commit = 'change', class: c, ...rest }) {
  const [text, setText] = useState(null);
  const shown = text ?? (value ?? '');
  const fire = (v) => { setText(null); if (v !== (value ?? '')) onChange?.(v); };
  return (
    <input class={cx('input', mono && 'mono', invalid && 'invalid', c)} type={type} value={shown} placeholder={placeholder} disabled={disabled}
      aria-invalid={invalid || undefined}
      onInput={(e) => { setText(e.currentTarget.value); if (commit === 'input') onChange?.(e.currentTarget.value); }}
      onBlur={(e) => fire(e.currentTarget.value)}
      onKeyDown={(e) => {
        const input = e.currentTarget;
        if (e.key === 'Enter') { const text = input.value; input.blur(); onEnter?.(text); }
        else if (e.key === 'Escape' && input.value !== String(value ?? '')) {
          e.stopPropagation();
          input.value = String(value ?? ''); setText(null); input.blur();
        }
      }} {...rest} />
  );
}
export function TextArea({ value, onChange, placeholder, rows = 3, disabled, class: c }) {
  const [text, setText] = useState(null);
  return (
    <textarea class={cx('textarea', c)} rows={rows} placeholder={placeholder} disabled={disabled} value={text ?? (value ?? '')}
      onInput={(e) => setText(e.currentTarget.value)} onBlur={(e) => { const v = e.currentTarget.value; setText(null); if (v !== (value ?? '')) onChange?.(v); }} />
  );
}
export function Select({ value, options, onChange, disabled, class: c }) {
  return (
    <select class={cx('select', c)} value={value} disabled={disabled} onChange={(e) => { const o = options.find((x) => String(x.value) === e.currentTarget.value); onChange?.(o ? o.value : e.currentTarget.value); }}>
      {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}
export function Toggle({ value, onChange, disabled, tip }) {
  return <button type="button" role="switch" aria-checked={!!value} class={cx('toggle', value && 'on')} disabled={disabled} onClick={() => onChange?.(!value)} {...tipAttrs(tip)} />;
}
export function Check({ value, onChange, label, disabled }) {
  return <label class="check"><input type="checkbox" checked={!!value} disabled={disabled} onChange={(e) => onChange?.(e.currentTarget.checked)} />{label}</label>;
}
export function Segmented({ value, options, onChange, block, class: c }) {
  return (
    <div class={cx('seg', block && 'block', c)}>
      {options.map((o) => (
        <button type="button" key={o.value} class={value === o.value ? 'on' : ''} onClick={() => onChange?.(o.value)} disabled={o.disabled} {...tipAttrs(o.tip)}>
          {o.icon && <Icon name={o.icon} size={14} />}{o.label}
        </button>
      ))}
    </div>
  );
}
export function Tabs({ tabs, value, onChange, icons, class: c }) {
  const current = tabs.some((tab) => tab.id === value) ? value : tabs[0]?.id;
  return (
    <div class={cx('tabs', icons && 'icons', c)} role="tablist" onKeyDown={(e) => moveChoice(e, '[role=tab]')}>
      {tabs.map((t) => (
        <button type="button" role="tab" key={t.id} class={cx('tab', value === t.id && 'on')} aria-selected={value === t.id} tabIndex={current === t.id ? 0 : -1} aria-label={icons && value !== t.id && typeof t.label === 'string' ? t.label : undefined} onClick={() => onChange?.(t.id)} {...tipAttrs(icons ? t.label : '')}>
          {t.icon && <Icon name={t.icon} size={16} />}
          {(!icons || value === t.id) && t.label}
          {t.badge}
        </button>
      ))}
    </div>
  );
}
export const Chip = ({ color, on, children, onClick, class: c, ...rest }) => {
  const Tag = onClick ? 'button' : 'span';
  return <Tag class={cx('chip', on && 'on', c)} onClick={onClick} {...rest}>{color && <i class="dot" style={{ '--c': color }} />}{children}</Tag>;
};
export const Badge = ({ kind, children }) => <span class={cx('badge', kind)}>{children}</span>;
export const Kbd = ({ children }) => <span class="kbd">{typeof children === 'string' ? shortcutLabel(children) : children}</span>;
export const Divider = ({ vertical }) => <div class={cx('divider', vertical && 'v')} />;
export const Spinner = ({ size = 16 }) => <div class="spinner" style={{ width: size, height: size }} />;
export const Progress = ({ value, indeterminate, class: c }) => <div class={cx('progress', indeterminate && 'indet', c)} style={{ '--p': clamp(value || 0, 0, 1) }}><i /></div>;
export const Card = ({ pad, hover, class: c, children, ...rest }) => <div class={cx('card', pad && 'pad', hover && 'hover', c)} {...rest}>{children}</div>;
export function Empty({ icon = 'info', title, hint, children }) {
  return <div class="empty"><Icon name={icon} size={32} stroke={1.4} />{title && <div class="tx2" style="font-weight:600">{title}</div>}{hint && <div class="hint">{hint}</div>}{children}</div>;
}

/** collapsible block with an uppercase header; `id` makes the open/closed state persistent */
export function Section({ id, title, icon, defaultOpen = true, actions, children, class: c }) {
  useTopic('ui');
  const closed = id && id in editor.ui.collapsed ? editor.ui.collapsed[id] : !defaultOpen;
  return (
    <div class={cx('section', closed && 'closed', c)}>
      <div class="sh" onClick={() => id && editor.toggleSection(id, !closed)}>
        <Icon name="chevDown" size={14} class="chev" />
        {icon && <Icon name={icon} size={14} />}
        <span>{title}</span>
        {actions && <div class="actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
      </div>
      {!closed && <div class="sb">{children}</div>}
    </div>
  );
}

/** canvas thumbnail of a sprite (by sprite key) */
export function SpriteThumb({ k, size = 40, class: c }) {
  const ref = useRef(null);
  useEffect(() => {
    let dead = false;
    const cv = ref.current; if (!cv) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr);
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    if (k == null) return undefined;
    editor.assets.image(k).then((im) => {
      if (dead || !im) return;
      const s = Math.min(cv.width / im.naturalWidth, cv.height / im.naturalHeight);
      const w = im.naturalWidth * s, h = im.naturalHeight * s;
      g.imageSmoothingQuality = 'high'; g.drawImage(im, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
    });
    return () => { dead = true; };
  }, [k, size]);
  return <span class={cx('thumb', c)} style={{ width: size, height: size }}><canvas ref={ref} /></span>;
}
/** grid of sprite thumbnails: keys = sprite keys (palette order); value = selected INDEX */
export function SpritePicker({ value, keys, onChange, columns = 5, none, labels = true }) {
  return (
    <div class="thumbs" style={{ '--cols': columns }}>
      {none && <button type="button" class={cx('it', value === -1 && 'on')} onClick={() => onChange(-1)} data-tip={none}><span class="center" style="height:100%;color:var(--tx-3)"><Icon name="x" /></span></button>}
      {keys.map((k, i) => (
        <button type="button" key={i} class={cx('it', value === i && 'on')} onClick={() => onChange(i)} data-tip={k.split('/').pop()}>
          <SpriteThumb k={k} size={64} /><span class="ix">{i}</span>
          {labels && <span class="nm ellipsis">{k.split('/').pop()}</span>}
        </button>
      ))}
    </div>
  );
}
/** colour as [r,g,b,a] 0..1 */
export function ColorField({ value, onChange, alpha, disabled }) {
  const hex = rgbaToHex(value);
  const a = value?.[3] ?? 1;
  return (
    <div class="row grow" style="gap:8px">
      <div class="swatch" style={{ '--c': `rgba(${Math.round((value?.[0] || 0) * 255)},${Math.round((value?.[1] || 0) * 255)},${Math.round((value?.[2] || 0) * 255)},${a})` }}>
        <i /><input type="color" value={hex} disabled={disabled} onInput={(e) => onChange?.(hexToRgba(e.currentTarget.value, a))} />
      </div>
      <span class="mono muted">{hex.toUpperCase()}</span>
      {alpha && <div style="flex:1;min-width:90px"><Slider value={a} min={0} max={1} step={0.01} onChange={(v) => onChange?.([value[0], value[1], value[2], v])} /></div>}
    </div>
  );
}

/** small stat tile: <Stat label="Chiều dài" value="96.6 u" /> */
export function Stat({ label, value, sub, color, icon }) {
  return (
    <div class="card" style="padding:9px 11px;flex:1;min-width:0">
      <div class="muted ellipsis" style="font-size:12.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:650;display:flex;gap:5px;align-items:center">{icon && <Icon name={icon} size={12} />}{label}</div>
      <div class="display" style={{ fontSize: 24, lineHeight: 1.05, color: color || 'var(--tx)' }}>{value}</div>
      {sub && <div class="hint ellipsis">{sub}</div>}
    </div>
  );
}
export function useMemoKey(fn, deps) { return useMemo(fn, deps); }
