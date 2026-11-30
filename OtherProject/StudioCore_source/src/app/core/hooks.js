// Preact hooks over the editor model.
import { useEffect, useReducer, useRef } from 'preact/hooks';
import { editor } from './editor.js';
import { i18n } from './i18n.js';

/** re-render the component when any of the topics fires (coalesced to one render per animation frame). Returns a counter usable in dependency arrays. */
export function useTopic(...topics) {
  const [n, force] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    let pending = 0;
    const cb = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; force(); }); };
    const offs = topics.map((t) => editor.on(t, cb));
    return () => { offs.forEach((f) => f()); if (pending) cancelAnimationFrame(pending); };
  }, topics);                                       // eslint-disable-line react-hooks/exhaustive-deps
  return n;
}
/** like useTopic but also re-renders on language changes (the shell wraps panels in a keyed fragment, so most components do not need this) */
export function useLang() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => i18n.on('lang', force), []);
}
/** value derived from the editor, re-evaluated on each topic event: const n = useEditor(() => editor.level.followSpawn.waves.length, 'level') */
export function useEditor(selector, ...topics) {
  useTopic(...topics);
  return selector(editor);
}
/** requestAnimationFrame loop while `active` */
export function useRaf(cb, active = true) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return undefined;
    let h = 0, last = performance.now();
    const loop = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; ref.current(dt, now); h = requestAnimationFrame(loop); };
    h = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(h);
  }, [active]);
}
/** run `fn` on pointer-drag: returns onPointerDown handler. fn(ev, phase:'start'|'move'|'end', startEv) */
export function useDrag(fn) {
  const ref = useRef(fn); ref.current = fn;
  return (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const start = e;
    const el = e.currentTarget;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    ref.current(e, 'start', start);
    const mv = (ev) => ref.current(ev, 'move', start);
    const up = (ev) => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); ref.current(ev, 'end', start); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    e.preventDefault();
  };
}
