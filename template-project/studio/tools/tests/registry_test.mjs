// test_all: timeout=30
// Plug-in registry: ownership (withOwner / removeOwner / remove), slots (slotItems order, filter, throwing `when`), entries, idempotent registration.
//   node tools/tests/registry_test.mjs
import { registry, REGISTRY_KINDS, registerSlot, registerEntry, registerPanel, registerCommand } from '../../src/app/core/registry.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const ids = (arr) => arr.map((d) => d.id).join(',');
const noop = () => {};

ok(['slots', 'entries'].every((k) => REGISTRY_KINDS.includes(k) && registry[k] instanceof Map), 'slots and entries registries exist');

// ---- ownership
const changes = [];
registry.on('change', (k) => changes.push(k));
registry.withOwner('modA', () => {
  registerPanel({ id: 'a.panel', slot: 'dock', title: 't', component: noop });
  registerCommand({ id: 'a.cmd', label: 'x', run: noop });
  registerSlot({ id: 'a.item', slot: 'host.s', component: noop });
  registerEntry({ id: 'a.entry' });
});
registerPanel({ id: 'free.panel', slot: 'dock', title: 't', component: noop });
ok(registry.panels.get('a.panel').owner === 'modA' && registry.commands.get('a.cmd').owner === 'modA', 'withOwner stamps owner on panels and commands');
ok(registry.slots.get('a.item').owner === 'modA' && registry.entries.get('a.entry').owner === 'modA', 'withOwner stamps owner on slots and entries');
ok(registry.panels.get('free.panel').owner === undefined, 'outside withOwner nothing is stamped');
registry.withOwner('modB', () => registerPanel({ id: 'b.panel', slot: 'dock', title: 't', component: noop, owner: 'explicit' }));
ok(registry.panels.get('b.panel').owner === 'explicit', 'an explicit owner in the def wins');
let inner;
registry.withOwner('outer', () => {
  registry.withOwner('inner', () => registerSlot({ id: 'n.i', slot: 'host.n' }));
  inner = registry.slots.get('n.i').owner;
  registerSlot({ id: 'n.o', slot: 'host.n' });
});
ok(inner === 'inner' && registry.slots.get('n.o').owner === 'outer', 'withOwner nests and restores the previous owner');
try { registry.withOwner('thrower', () => { throw new Error('boom'); }); } catch (e) { /* expected */ }
registerSlot({ id: 'after.throw', slot: 'host.n' });
ok(registry.slots.get('after.throw').owner === undefined, 'withOwner restores the owner when fn throws');

changes.length = 0;
const n = registry.removeOwner('modA');
ok(n === 4, 'removeOwner removes all four entries of modA (got ' + n + ')');
ok(!registry.panels.has('a.panel') && !registry.slots.has('a.item') && registry.panels.has('free.panel'), 'removeOwner leaves other entries alone');
ok(['panels', 'commands', 'slots', 'entries'].every((k) => changes.includes(k)), 'removeOwner emits a change per touched kind');
ok(registry.removeOwner('modA') === 0, 'removeOwner of an already removed owner is 0');
changes.length = 0;
ok(registry.remove('panels', 'free.panel') === true && !registry.panels.has('free.panel') && changes.includes('panels'), 'remove deletes one entry and emits');
ok(registry.remove('panels', 'free.panel') === false && registry.remove('nokind', 'x') === false, 'remove of a missing entry / kind is false');

// ---- slots
registerSlot({ id: 's.c', slot: 'host.x', order: 30 });
registerSlot({ id: 's.a', slot: 'host.x', order: 10 });
registerSlot({ id: 's.b', slot: 'host.x' });
registerSlot({ id: 's.other', slot: 'host.y' });
ok(ids(registry.slotItems('host.x')) === 's.a,s.c,s.b', 'slotItems sorted by order (default 100)');
ok(ids(registry.slotItems('host.y')) === 's.other' && registry.slotItems('host.none').length === 0, 'slotItems filters by slot name');
registerSlot({ id: 'w.yes', slot: 'host.w', when: (c) => c.on });
registerSlot({ id: 'w.throws', slot: 'host.w', when: () => { throw new Error('bad'); } });
ok(ids(registry.slotItems('host.w', { on: true })) === 'w.yes' && registry.slotItems('host.w', { on: false }).length === 0, 'when(ctx) filters; a throwing when counts as false');
registerSlot({ id: 'data.opts', slot: 'host.data', options: () => ({ k: 1 }) });
ok(registry.slotItems('host.data')[0].options().k === 1, 'data slots keep their own fields');
let threw = false; try { registerSlot({ id: 'noslot' }); } catch (e) { threw = true; }
ok(threw, 'registerSlot without a slot name throws');
let threw2 = false; try { registerSlot({ slot: 'host.x' }); } catch (e) { threw2 = true; }
ok(threw2, 'registerSlot without an id throws');

// ---- idempotent registration
const before = registry.slots.size;
registerSlot({ id: 's.a', slot: 'host.x', order: 50, tag: 'second' });
ok(registry.slots.size === before && registry.slots.get('s.a').tag === 'second', 'a second registration of the same id replaces the first');
ok(ids(registry.slotItems('host.x')) === 's.c,s.a,s.b', 'the replaced item is re-sorted by its new order');

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
