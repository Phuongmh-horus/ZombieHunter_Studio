# LAYOUT - the docking shell and the UI mode

Ported from the Endless Kicker Studio (Research_ToolPLA `_GoldenReference/Project_4`, `docs/LAYOUT.md` and `docs/UX_PLAN_2026-10-16.md`), without its view modes, workspaces or game panels. It replaces the fixed inspector + dock of the first Core shell.

## 1. Zones and the model

The shell is `top bar | tool rail (0 px when no viewport tool is registered) | left zone | centre (top zone, viewport, bottom zone) | right zone | status bar`, plus floating windows, one maximised panel and a drop overlay (`src/app/shell/App.jsx`, `layout/layout.css`).

| Part | File |
|---|---|
| the model: zones (`left`, `right`, `top`, `bottom`), floats, maximise, `reconcile`, sizes; pure, every function returns a new state | `src/app/shell/layout/model.mjs` |
| the default dock of a panel, the Window-menu groups, the start layout | `layout/presets.mjs` |
| the store: state, localStorage, the bridge to `editor.setUi`, the public `layout` API (also `window.__layout`) | `layout/store.js` |
| zone / tab strip / float / max / drop layers, splitters | `layout/Dock.jsx`, `layout/drag.js` |
| the Window menu, the palette commands | `layout/menus.jsx`, `layout/commands.js` |

A panel is in exactly one place: a zone's tab list, the floats, or nowhere (closed). `seen` remembers the panels the layout already placed: a panel the user closed stays closed, a panel registered later is placed at its default dock, a panel that vanished from the registry is dropped from the layout. **A zone with no panel is not drawn** (no blank inspector); the bottom zone keeps its header bar when shut.

Interaction: drag a tab inside its strip (reorder), onto another zone, onto an edge strip (a closed zone opens), or out into open space (a floating window); a float moves, resizes, collapses, maximises; `Esc` restores a maximised panel; splitters resize a zone; the sizes are clamped to the window.

## 2. Registering a panel

`registerPanel({ id, slot, title, icon, order, component, defaultDock?, group?, expert?, when?, badge? })` (`docs/EDITOR_CONTRACT.md` section 2):
- `slot` `'inspector'` starts in the right zone, `'dock'` in the bottom zone, unless `defaultDock` (`left | right | bottom | top | float`) says otherwise;
- `group` (`design | tools | publish | other`, default `other`) is the panel's section in the Window menu;
- `expert: true` shows it in the "Chuyên gia" mode only (section 3); `when(editor)` hides it while false (it keeps its place).

A module may also register and remove panels **while running** (`registry.remove('panels', id)`): the layout reconciles on the `registry` event, so a new id is placed at its `defaultDock` and a removed one leaves the layout. The PlayTest module does this for its duplicated tabs `playtest@2` ... (`docs/PLAYTEST.md`); a panel may give `titleOf(editor)` for a title that is not an i18n key.

Every panel also gets the palette command `layout.panel.<id>` ("show panel"). Modules never import the layout: they register, or call `editor.run('layout.reset')` and friends; the store is reachable as `editor.service('layout.visible')` and, for tests, `window.__layout`.

## 3. UI mode "Cơ bản / Chuyên gia"

One global switch in the top bar (`src/app/core/uimode.js`, stored in `localStorage` `templateproject.uimode.v1`, a UI preference and not part of the project). **Default: Cơ bản**, for people who only want to make and export an ad.

| What | Rule |
|---|---|
| panel `expert: true` | not shown in the zones, floats, Window menu and palette in Cơ bản; its place stays in the layout state, so Chuyên gia shows it where it was |
| slot item `expert: true` | not rendered by `<Slot>` (`shell/Slot.jsx`) and not listed by `slotItems()` in Cơ bản |
| top-bar item `expert: true` | not shown in Cơ bản |
| command `expert: true` | not offered by the palette in Cơ bản (its shortcut still runs) |
| a panel revealed on purpose in Cơ bản (`layout.reveal(id)`, or `setUi({ dockTab })`) | shown until it is closed or the mode changes |

What the Core marks as expert: the Model Lab (top-bar item and command) and the profiler card of the Publish Export tab. Publish itself and the UI editor are in both modes. A game or module decides for its own panels and controls with the same flag (`isExpert()`, `useUiMode()`, `shownInMode(def)` for what it renders by itself; `editor.on('uimode', ...)`).

The test harness (`tools/studio_test.mjs` `openStudio`) starts in **expert** so the suites see every control; pass `uimode: 'basic'` to test the basic mode.

### Roles (VE / UA / Dev)

The top bar's switch is the **role**, not the mode (`src/app/core/role.js`, pure rules in `core/roles.mjs`; stored in `templateproject.role.v1`; also `<html data-role>` and `.app[data-role]` for CSS). The first visit asks once (`shell/RoleSwitch.jsx`; automated browsers are not asked). The UI mode follows the role: **UA = basic, VE and Dev = expert**; `isExpert()`, `useUiMode()` and `editor.on('uimode')` keep working, and `uimode` fires on every role change even when the mode stays "expert". `setUiMode('expert')` picks Dev, `setUiMode('basic')` picks UA.

An entry (panel, top-bar item, command, slot item) may carry `roles: ['ua', 'dev']`: it is shown for those roles only. **With `roles` the `expert` flag is ignored and nothing reveals it to another role** (a role is an audience, a mode is a level of detail); without `roles` the `expert` rule above applies and the entry is shown to every role that runs in the mode. Every filter goes through `shownInMode(def)`; a hidden panel keeps its place in the layout like an expert one. A role hides the way in (panel, button, palette entry), it is not a permission: the keyboard shortcut of a hidden command still runs, as it does for `expert` commands.

| Entry | VE | UA | Dev |
|---|:-:|:-:|:-:|
| Publish (panel, Export button, commands), UI editor (button, commands) | | x | x |
| Assets, Auto Test, CTA & Tracking (panels, commands) | | x | x |
| Video editor (panel), Record button | x | | |
| Model Lab (button, command), Profiler card | | | x |
| Properties, Playtest (button, tab, popup), Scene Editor, "?" tour | x | x | x |
| Panels a game registers with `SchemaPanel` (GameFeel / VFX / Material) | | x | x (the game sets `roles`) |
| Everything without `roles` or `expert` | x | x | x |
| `expert: true` entries | x | | x |

`tools/tests/role_test.mjs` (node, the rules), `tools/layout_ui_test.mjs` and `tools/slot_ui_test.mjs` (the shell, per role). Tests open the studio as Dev (`openStudio({ role })`).

## 4. The old UI API keeps working

`editor.setUi({ dockOpen, dockTab, dockH, inspectorOpen, inspectorTab, inspectorW })` is turned into zone changes (the bottom zone is the old dock, the right zone the old inspector), and the same keys are mirrored back into `editor.ui` without an event, so code written for the fixed shell (commands `app.toggleDock` / `app.toggleInspector`, the status bar, the viewport button) is unchanged.

## 5. Persistence and reset

The layout is saved (debounced 300 ms) in `localStorage` `templateproject.layout.v1` (`{ v, state }`); a stored layout of another version is ignored and the start layout is used. The start layout: the right zone open, the bottom zone open in a window of 760 px or more (30 % of the height, 200 to 292 px), the sides shut. "Đặt lại bố cục" (Window menu, palette `layout.reset`) goes back to it.

## 6. Tests

| Test | What |
|---|---|
| `tools/tests/layout_test.mjs` (node) | the model, the presets and the clamping rules |
| `tools/layout_ui_test.mjs` (Chromium, mock game, all modules) | start layout, panels registered later, Cơ bản hides / Chuyên gia restores in place, drag to another zone and to an edge, float / move / maximise / Esc / dock back, the old `setUi` API, Ctrl+J, splitter, restore after a reload, reset, English labels |
| `tools/slot_ui_test.mjs` | `<Slot>` hides an `expert` item in Cơ bản |
| `tools/studio_shell_test.mjs` | the shell boots, registry owners are the module ids |

## Own window (outside the browser)

`shell/layout/docsync.js` synchronizes styles and loaded FontFaces between the
main document and detached windows. Styles added after a popup opens, edited
styles and removals propagate; marked copies are never copied again. This keeps
PlayTest HUD copies and Recorder capture styled when panels move between windows.

A panel can leave the page and live in an OS window of its own, movable to another monitor, like a Unity window. Ways to do it: the **monitor** button in a
zone header or a floating window's header, or dragging a tab (or a float's header) and releasing it outside the browser window.

- `shell/layout/windows.jsx`: `detach(id, at)` opens a `window.open` popup, copies the studio CSS and renders the panel into it with its own preact root.
  The popup has a thin header with a dock-back button; closing the popup (X, dock-back, or the main window closing) docks the panel back at its default dock.
- The layout state keeps the panel as a **float**, so after a reload it returns as a floating window (a popup cannot be reopened without a click).
  `layout.close(id)` closes the popup too.
- A blocked popup (no user gesture, popup blocker) falls back to a floating window.
- Not Document Picture-in-Picture: the browser allows only one such window at a time.
- Limits: menus, modals and tooltips a panel opens render in the main window, and `document` / `window` listeners a panel adds are those of the main window
  (a panel that drags with `window.addEventListener('pointermove')` may misbehave in a popup). The viewport (canvas) is not meant to be detached.
- Test: `tools/window_ui_test.mjs`.

