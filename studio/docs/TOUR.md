# Tour ("?" tutorial)

Module `tour` (`src/app/modules/tour`): a spotlight tour of the studio. Top-right "?" button (top-bar item `tour`, order 95), command `tour.start`, both for every role.

## Steps are data
Any module adds its own steps:

```js
registerEntry({ kind: 'tour', id: 'mymodule.tour', steps: [
  { target: 'panel-mine', title: 'my.tour.t', body: 'my.tour.b', order: 55, roles: ['ua', 'dev'] },
] });
```

- `target`: the value of a `data-tour="..."` attribute. No `target` = a centred card (the welcome step).
- `title`, `body`: i18n keys (`registerStrings`, vi + en).
- `order`: position in the tour (default 100). The core steps use 0..100: welcome 0, top bar 10, tool rail 20, scene 30, zones left 40 / top 45 / right 50 / bottom 60, window menu 70, role switch 90, "?" 100. A module's steps go in between.
- `roles`: shown for those roles only (`core/roles.mjs`, same rule as every registry entry).
- A step whose target is not on screen (zero size: an empty zone, a panel the role hides, a module left out of the build) is skipped. The list is read each time the tour starts and when the role changes, so switching role changes the step set.
- `registerEntry` entries with a `kind` are not launcher rows (`docs/EDITOR_CONTRACT.md` section 2).

## `data-tour` targets of the Core
`topbar`, `toolrail`, `view` (the scene), `dockzone-left|top|right|bottom`, `panel-<panelId>` (the body of each docked, floating or maximised panel), `window` (Window menu), `role-switch`, `tour-help` ("?"). A module puts `data-tour="..."` on its own elements for its steps.

## First run
Storage key `templateproject.tour.v1` (`1` = seen; closing or skipping marks it). The tour starts by itself once:
- on the first visit, right after the role picker (`editor` event `role.picked`, fired by `pickRole()` when a role was chosen), or
- at start when a role is already stored and the tour was never seen.

Automated browsers (`navigator.webdriver`) are never toured. Test: `tools/tour_ui_test.mjs`.
