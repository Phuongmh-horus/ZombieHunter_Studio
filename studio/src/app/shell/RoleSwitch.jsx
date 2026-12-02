// The role switch of the top bar (VE / UA / Dev, core/role.js) and the first-visit picker. The picker shows once; the choice is remembered.
import { editor } from '../core/editor.js';
import { t } from '../core/i18n.js';
import { ROLES, setRole, useRole, hasStoredRole } from '../core/role.js';
import { Icon } from '../ui/icons.jsx';
import { openModal } from '../ui/overlay.jsx';

const ICON = { ve: 'camera', ua: 'flag', dev: 'sliders' };

export function RoleSwitch() {
  const r = useRole();
  return (
    <div class="seg role-switch" role="radiogroup" aria-label={t('role.title')} data-tip={t('role.tip')} data-testid="role" data-role={r} data-tour="role-switch">
      {ROLES.map((x) => <button type="button" role="radio" aria-checked={r === x} key={x} class={r === x ? 'on' : ''} data-role-opt={x} onClick={() => setRole(x)}>{t('role.' + x)}</button>)}
    </div>
  );
}

function Picker({ close }) {
  return (
    <div class="role-picker" data-testid="role-picker">
      <p>{t('role.ask')}</p>
      <div class="role-cards">
        {ROLES.map((x) => (
          <button type="button" key={x} class="role-card" data-role-pick={x} onClick={() => { setRole(x); close(x); }}>
            <Icon name={ICON[x]} size={28} /><b>{t('role.' + x + '.name')}</b><span>{t('role.' + x + '.desc')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** the picker; editor.emit('role.picked', { role }) once a role was chosen (the tour starts after it) */
export const pickRole = () => openModal(Picker, {}, { title: t('role.pick'), size: 'lg', dismissible: false }).then((role) => { editor.emit('role.picked', { role }); return role; });

/** the first visit (no role stored yet): ask once, a moment after the shell is on screen; automated browsers (tests) are not asked */
export function askRoleOnce() {
  if (hasStoredRole() || (typeof navigator !== 'undefined' && navigator.webdriver)) return;
  setTimeout(() => { if (!hasStoredRole()) pickRole(); }, 800);
}
