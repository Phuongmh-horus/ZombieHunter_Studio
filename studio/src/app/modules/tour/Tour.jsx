// Spotlight tour of the studio: "Next" goes on, "Back" returns, "Skip" ends the whole tour (also remembered as seen). The steps come from the registry (steps.js).
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { useRole } from '../../core/role.js';
import { Button, IconButton } from '../../ui/kit.jsx';
import { tourSteps, targetRect } from './steps.js';

export const KEY = 'zombie_hunter.tour.v1';
export const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* private mode */ } };

function Tour({ close }) {
  const role = useRole(), card = useRef(null);
  useLayoutEffect(() => { card.current?.querySelector('[data-testid=tour-next]')?.focus(); }, []);
  const [i, setI] = useState(0), [, tick] = useState(0);
  const list = tourSteps(role);
  const step = list[Math.min(i, list.length - 1)];
  const r = step && step.target ? targetRect(step.target) : null, last = i >= list.length - 1;
  useEffect(() => { const f = () => tick((n) => n + 1); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Tab') {
        const buttons = [...(card.current?.querySelectorAll('button') || [])];
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement);
        if (index < 0 || (e.shiftKey ? index === 0 : index === buttons.length - 1)) {
          e.preventDefault();
          buttons[e.shiftKey ? buttons.length - 1 : 0].focus();
        }
        return;
      }
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') { if (last) close(); else setI(i + 1); }
      else if (e.key === 'ArrowLeft' && i > 0) setI(i - 1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [i, last]);
  useLayoutEffect(() => { tick((n) => n + 1); }, [i]);
  if (!step) return null;
  const W = innerWidth, H = innerHeight, cw = Math.min(340, W - 24);
  let style;
  if (!r) style = { left: (W - cw) / 2 + 'px', top: Math.max(12, H / 2 - 110) + 'px' };
  else {
    const below = r.bottom + 190 < H, right = r.right + cw + 24 < W;   // prefer under the area, else beside it, else over it
    style = below ? { left: Math.max(12, Math.min(r.left, W - cw - 12)) + 'px', top: r.bottom + 14 + 'px' }
      : right ? { left: r.right + 14 + 'px', top: Math.max(12, Math.min(r.top, H - 220)) + 'px' }
        : { left: Math.max(12, Math.min(r.left, W - cw - 12)) + 'px', top: Math.max(12, r.top - 200) + 'px' };
  }
  return (
    <div class="tour" data-testid="tour" data-step={i} data-count={list.length}>
      <div class="tour-block" />
      {r ? <div class="tour-spot" data-testid="tour-spot" style={{ left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' }} /> : <div class="tour-dim" />}
      <div class="tour-card" ref={card} role="dialog" aria-modal="true" aria-labelledby="studio-tour-title" data-testid="tour-card" data-target={step.target || ''} style={{ ...style, width: cw + 'px' }}>
        <div class="tour-n">{t('tour.step', { i: i + 1, n: list.length })}</div>
        <b id="studio-tour-title">{t(step.title)}</b>
        <p>{t(step.body)}</p>
        <div class="tour-btns">
          <Button size="sm" variant="ghost" onClick={close} data-testid="tour-skip">{t('tour.skip')}</Button>
          <div class="grow" />
          {i > 0 && <Button size="sm" onClick={() => setI(i - 1)} data-testid="tour-back">{t('tour.back')}</Button>}
          <Button size="sm" variant="primary" onClick={() => (last ? close() : setI(i + 1))} data-testid="tour-next">{t(last ? 'tour.done' : 'tour.next')}</Button>
        </div>
      </div>
    </div>
  );
}

let host = null;
export function startTour() {
  if (host) return;
  const opener = document.activeElement;
  host = document.createElement('div'); document.body.appendChild(host);
  const close = () => {
    markSeen();
    render(null, host); host.remove(); host = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  render(<Tour close={close} />, host);
}

/** the "?" button of the top bar */
export const TourButton = () => <IconButton icon="help" size="sm" tip={t('tour.tip')} onClick={startTour} data-tour="tour-help" />;
