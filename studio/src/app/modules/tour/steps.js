// Tour steps are data: registerEntry({ kind: 'tour', id, steps: [{ target?, title, body, order?, roles? }] }). `target` is the value of a data-tour="..." attribute
// (no target = a centred card); `title` / `body` are i18n keys. The list a user walks is every step whose `roles` match the role and whose target is on screen.
import { registry } from '../../core/registry.js';
import { shownFor } from '../../core/roles.mjs';

/** the rectangle of the data-tour target when it is on screen, else null */
export function targetRect(target) {
  const el = document.querySelector(`[data-tour="${target}"]`), r = el && el.getBoundingClientRect();
  return r && r.width > 4 && r.height > 4 ? r : null;
}

/** the steps to show for `role`, ordered by `order`; a step whose target is hidden (by role, layout or mode) is skipped */
export function tourSteps(role) {
  const all = [];
  for (const e of registry.list('entries', (d) => d.kind === 'tour')) for (const s of e.steps || []) all.push(s);
  return all.filter((s) => shownFor(s, role) && (!s.target || targetRect(s.target))).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}
