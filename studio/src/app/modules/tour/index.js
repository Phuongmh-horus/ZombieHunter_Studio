// Tour module (docs/TOUR.md): the "?" tutorial of the top bar. The steps are registry data, so any module adds its own:
//   registerEntry({ kind: 'tour', id: 'mymodule.tour', steps: [{ target: 'panel-mine', title: i18nKey, body: i18nKey, order: 55, roles: ['ua', 'dev'] }] })
// `target` = a data-tour="..." attribute of the shell or of the module's own UI; a step whose target is not on screen (hidden by role, layout or mode) is skipped.
// Runs once on the first visit (right after the role picker, or at start when a role is already stored); key zombie_hunter.tour.v1. Registered by src/app/modules/index.js.
import { registerCommand, registerEntry, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { ROLES, hasStoredRole } from '../../core/role.js';
import './strings.js';
import './tour.css';
import { TourButton, startTour, seen } from './Tour.jsx';

// core steps: the shell zones and the top bar (orders 0..100; a module's steps go in between)
const CORE_STEPS = [
  ...ROLES.map((role) => ({ title: 'tour.welcome.' + role + '.t', body: 'tour.welcome.' + role + '.b', roles: [role], order: 0 })),
  { target: 'topbar', title: 'tour.top.t', body: 'tour.top.b', order: 10 },
  { target: 'toolrail', title: 'tour.tools.t', body: 'tour.tools.b', roles: ['dev'], order: 20 },
  { target: 'pub-export', title: 'tour.export.t', body: 'tour.export.b', roles: ['ua'], order: 25 },
  { target: 've-record', title: 'tour.record.t', body: 'tour.record.b', roles: ['ve'], order: 25 },
  { target: 'view', title: 'tour.view.t', body: 'tour.view.b', roles: ['dev'], order: 30 },
  { target: 'dockzone-left', title: 'tour.left.t', body: 'tour.left.b', order: 40 },
  { target: 'dockzone-top', title: 'tour.zoneTop.t', body: 'tour.zoneTop.b', order: 45 },
  { target: 'dockzone-right', title: 'tour.right.t', body: 'tour.right.b', roles: ['dev'], order: 50 },
  { target: 'dockzone-bottom', title: 'tour.bottom.t', body: 'tour.bottom.b', roles: ['ua', 'dev'], order: 60 },
  { target: 'window', title: 'tour.window.t', body: 'tour.window.b', order: 70 },
  { target: 'role-switch', title: 'tour.role.t', body: 'tour.role.b', order: 90 },
  { target: 'tour-help', title: 'tour.help.t', body: 'tour.help.b', order: 100 },
];

// automated browsers (tests, screenshots) are never blocked by the first-run tour
const auto = (ms) => { if (!seen() && !navigator.webdriver) setTimeout(startTour, ms); };

export function register() {
  registerEntry({ id: 'tour.core', kind: 'tour', steps: CORE_STEPS });
  registerCommand({ id: 'tour.start', label: 'tour.cmd.start', icon: 'help', group: 'app', order: 11, roles: [...ROLES], run: () => startTour() });
  registerTopbar({ id: 'tour', align: 'right', order: 95, roles: [...ROLES], component: TourButton });
  editor.on('ready', () => { if (hasStoredRole()) auto(900); });   // no stored role yet: the picker comes first and fires 'role.picked'
  editor.on('role.picked', () => auto(400));
  editor.provide('tour', { start: startTour });
}
