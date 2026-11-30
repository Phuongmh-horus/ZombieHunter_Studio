// <Slot name ctx/>: renders what modules registered into a host's slot (registerSlot). Every item gets its own error boundary, so a broken
// item shows a small notice instead of taking its host down. Items marked `expert` are hidden in the "Cơ bản" mode. With nothing registered
// (module off or not in this build) it renders `fallback`.
import { registry } from '../core/registry.js';
import { useTopic } from '../core/hooks.js';
import { shownInMode } from '../core/uimode.js';
import { Safe } from './Safe.jsx';

/** the items of a slot right now (no hooks: usable from stores and data slots) */
export const slotItems = (name, ctx) => registry.slotItems(name, ctx).filter(shownInMode);

export function Slot({ name, ctx, fallback = null, inline = false }) {
  useTopic('registry', 'uimode');
  const items = slotItems(name, ctx).filter((d) => typeof d.component === 'function');
  if (!items.length) return fallback;
  return items.map((d) => {
    const C = d.component;
    return <Safe key={d.id} id={d.id} inline={inline}><C {...(ctx || {})} slotId={d.id} /></Safe>;
  });
}

/** true when at least one item is registered for the slot (hosts hide a wrapper card when it would be empty) */
export function useSlotFilled(name, ctx) {
  useTopic('registry', 'uimode');
  return slotItems(name, ctx).length > 0;
}
