# SchemaPanel (game feel, VFX, material knobs)

`SchemaPanel` (`src/app/ui/SchemaPanel.jsx`) is a component of the UI kit, not a module: it draws sliders grouped by `group` from a plain description list and writes `settings.<key>` through `editor.patch`. The Core ships **no** GameFeel, VFX or Material tab: those are panels of the game that use this component. Nothing is registered, and nothing is bundled, until a game imports it (an export or a build without a schema panel is byte for byte the same as before).

## Use
```jsx
import { registerPanel } from '../../core/registry.js';
import { SchemaPanel } from '../../ui/SchemaPanel.jsx';

const FEEL = [
  { group: 'feel.shot',  key: 'game.power',  label: 'feel.power',  min: 0, max: 2,  step: 0.05, default: 1 },
  { group: 'feel.juice', key: 'game.shake',  label: 'feel.shake',  min: 0, max: 10, step: 1,    default: 3 },
  { group: 'feel.juice', key: 'game.hitstop', label: 'feel.hitstop', min: 0, max: 1, step: 1,   default: 0 },   // 0..1 step 1 = a switch
];
registerPanel({ id: 'feel', slot: 'inspector', roles: ['ua', 'dev'], title: 'feel.title', icon: 'sliders', component: () => <SchemaPanel id="feel" schema={FEEL} /> });
```
Where: in the game's own module (`src/app/modules/<game>/index.js`, `register()`) or in `src/game/studio.js`. The panel is a normal registry panel, so roles, docking and the Window menu work as for any other (`docs/EDITOR_CONTRACT.md` section 2, `docs/LAYOUT.md`). Three tabs = three `registerPanel` calls with three schemas. There is no adapter hook: the panel receives its schema directly, so the game adapter and the headless exporter are untouched.

## Schema
`[{ group, key, label?, min, max, step, default }]`

- `key`: path below `settings` (`'game.shake'`, `'vfx.glow.amount'`; missing parents are created). The value is a number.
- `default`: the value the game uses when the key is absent. Drawn as a tick on the slider and in the tooltip.
- `label`, `group`: plain text or i18n keys (a key that has a string is translated, anything else is shown as written). A knob without `label` shows its `key`; without `group` it goes to the group `other`. Groups appear in order of first use, each one a collapsible Section (state remembered per panel `id` and group).
- `min`/`max`/`step`: range of the slider; every write is clamped to the range and snapped to the step grid (from `min`).
- `min: 0, max: 1, step: 1` draws a switch (writes 0 / 1).

Props of the component: `schema`, `id` (keeps the open/closed state of the groups apart when a game has several schema panels; default `schema`), `hint` (a line above the groups).

## Behaviour
- Every edit is ONE undo step (`editor.patch`, coalesced while a slider is dragged or a number is typed repeatedly; label = the knob label).
- Reset of a knob (arrow next to it) **removes the key**, so the game falls back to its own default; it is one undo step and disabled when nothing is stored. Reset of a group (arrow in the group header) removes all the keys of the group as ONE undo step.
- A stored value that is not a number (a hand-edited project) reads as the default.
- Strings `schema.*` exist in vi and en (`src/app/ui/schema-strings.js`); the game supplies its own labels, group names and panel title.

## Relation to the Publish "Ad" knobs
`GAME_KNOBS` (`src/export/presets.js`, the Ad tab of Publish) also writes `settings.game.<key>`. They share the idea (`key`, `min`, `max`, `step`, default) but the Ad tab was **not** moved onto `SchemaPanel`: its numbers show the value resolved from the ad preset of the chosen length ("auto" tag), not a static default; `goalCash` is nullable with a 1e9 range (a slider is useless for it); it sits in a card next to a switch and the auto-tap object; its reset replaces `settings.game` as a whole. Moving it would change what the designer sees. The two tables must simply not use the same key: the Core's are `cashMult`, `chipRateMult`, `startCharges`, `goalCash`, `maxChips`. A game that has a feel table in another shape converts it with one `map` (`[k, d, min, max, step, group]` to `{ group, key: 'game.' + k, label: 'gf.' + k, min, max, step, default: d }`).

## Mock and tests
- `src/game-mock/studio.js` (the studio part of the mock game; test builds with `--game src/game-mock/index.js` use it instead of `src/game/studio.js`, see `gameSwapPlugin` in `build/runtime.mjs`) registers the example panel `mock-feel` (roles ua + dev, right column, 4 knobs in 2 groups, keys `mockFeel.*`).
- `tools/tests/schema_panel_test.mjs` (node): grouping, clamp / snap, write through `editor.patch`, one undo step per edit, reset of a knob and of a group.
- `tools/schema_ui_test.mjs` (browser, suite `schema-ui`): typed edit, slider drag, keyboard, switch, undo / redo, reset knob / group, changed count, hidden for VE and back for UA / Dev, strings, no console errors.
