// The role switch of the top bar (VE / UA / Dev, core/role.js) and the first-visit picker. The picker shows once; the choice is remembered.
import { editor } from '../core/editor.js';
import { t } from '../core/i18n.js';
import { ROLES, setRole, useRole, hasStoredRole } from '../core/role.js';
import { Icon } from '../ui/icons.jsx';
import { useTopic } from '../core/hooks.js';
import { moveChoice } from '../ui/choice-keys.mjs';
import { openModal } from '../ui/overlay.jsx';

const ICON = { ve: 'camera', ua: 'flag', dev: 'sliders' };

export const canSwitchRole = () => editor.service('role.switchAllowed')?.() !== false;

export function RoleSwitch() {
  useTopic('ve', 'services');
  const r = useRole(), allowed = canSwitchRole();
  return (
    <div class="seg role-switch" role="radiogroup" aria-label={t('role.title')} data-tip={t(allowed ? 'role.tip' : 'role.recording')} onKeyDown={(e) => moveChoice(e, '[role=radio]')} data-testid="role" data-role={r} data-tour="role-switch">
      {ROLES.map((x) => <button type="button" role="radio" disabled={!allowed} tabIndex={r === x ? 0 : -1} aria-checked={r === x} key={x} class={r === x ? 'on' : ''} data-role-opt={x} onClick={() => setRole(x)}>{t('role.' + x)}</button>)}
    </div>
  );
}

function Picker({ close }) {
  return (
    <div class="role-picker" data-testid="role-picker">
      <p>{t('role.ask')}</p>
      <div class="role-cards">
        {ROLES.map((x) => (
          <button type="button" key={x} class="role-card" data-role-pick={x} data-initial-focus={x === ROLES[0] ? '' : undefined} onClick={() => { setRole(x); close(x); }}>
            <Icon name={ICON[x]} size={28} /><b>{t('role.' + x + '.name')}</b><span>{t('role.' + x + '.desc')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** the picker; editor.emit('role.picked', { role }) once a role was chosen (the tour starts after it) */
export const pickRole = () => canSwitchRole() && openModal(Picker, {}, { title: t('role.pick'), size: 'lg', dismissible: false }).then((role) => { editor.emit('role.picked', { role }); return role; });

/** the first visit (no role stored yet): ask once, a moment after the shell is on screen; automated browsers (tests) are not asked */
export function askRoleOnce() {
  if (hasStoredRole() || (typeof navigator !== 'undefined' && navigator.webdriver)) return;
  setTimeout(() => { if (!hasStoredRole()) pickRole(); }, 800);
}
