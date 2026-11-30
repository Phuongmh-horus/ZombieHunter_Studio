// test_all: timeout=60
// Roles (src/app/core/roles.mjs): the pure rules behind the role switch, the UI mode and every `roles` / `expert` filter.   node tools/tests/role_test.mjs
import { ROLES, isRole, modeOfRole, roleOfMode, shownFor } from '../../src/app/core/roles.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' (got ' + JSON.stringify(a) + ')');

eq(ROLES, ['ve', 'ua', 'dev'], 'the three roles, in the order of the switch');
ok(ROLES.every(isRole) && !isRole('admin') && !isRole(undefined) && !isRole('UA'), 'isRole accepts exactly the three ids');
ok(Object.isFrozen(ROLES), 'ROLES is frozen');

// role <-> UI mode: UA is basic, VE and Dev are expert
eq(ROLES.map(modeOfRole), ['expert', 'basic', 'expert'], 'modeOfRole: ve expert, ua basic, dev expert');
eq([roleOfMode('expert'), roleOfMode('basic'), roleOfMode('whatever'), roleOfMode(undefined)], ['dev', 'ua', 'ua', 'ua'], 'roleOfMode: expert -> dev, anything else -> ua');
ok(ROLES.every((r) => (r === 've' ? true : roleOfMode(modeOfRole(r)) === r)), 'ua and dev survive the mode round trip (ve folds into dev, by design)');

const shown = (def) => ROLES.filter((r) => shownFor(def, r)).join('+') || 'none';
eq(shown(undefined), 've+ua+dev', 'no definition: shown to everyone');
eq(shown({}), 've+ua+dev', 'no flags: shown to everyone');
eq(shown({ expert: true }), 've+dev', 'expert: shown where the mode is expert (VE and Dev), not to UA');
eq(shown({ expert: false }), 've+ua+dev', 'expert false: shown to everyone');
eq(shown({ roles: ['ua', 'dev'] }), 'ua+dev', 'roles ua+dev: not for VE');
eq(shown({ roles: ['dev'] }), 'dev', 'roles dev: Dev only');
eq(shown({ roles: ['ve'] }), 've', 'roles ve: VE only');
eq(shown({ roles: ['ua'], expert: true }), 'ua', 'roles win over expert: a ua entry marked expert is still shown to UA, and not to Dev');
eq(shown({ roles: [] }), 'none', 'an empty roles list shows to nobody');
eq(shown({ roles: ['admin', 'dev'] }), 'dev', 'an unknown role id in roles is ignored');
eq(shown({ roles: 'dev' }), 've+ua+dev', 'roles that is not an array is ignored (everyone)');
eq(shown({ roles: 'dev', expert: true }), 've+dev', 'a non-array roles falls back to the expert rule');
ok(shownFor({ roles: ['ua'] }, 'nobody') === false && shownFor({ expert: true }, 'nobody') === true, 'an unknown current role: roles hide it, and it counts as expert (not "ua")');

console.log(fail ? `FAIL ${fail}/${pass + fail} checks` : `PASS ${pass}/${pass} checks`);
process.exit(fail ? 1 : 0);
