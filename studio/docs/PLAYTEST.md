# PLAYTEST - the real ad runtime inside the studio

Module `src/app/modules/playtest` (registered by `src/app/modules/index.js`, name in `MODULE_NAMES`). It runs `PlayableGame` (the code of the export: `adapter.createPlayable` or `GenericPlayable`) on a **copy** of the current level with `exportSettingsFor(...)` (what the exporter ships) and the bank of `bankForPlaytest` (model reduction applied). The document, the history and the selection are never touched. The older viewport playtest (`src/app/viewport/playtest.js`, the sim in the editor camera) is a different thing and stays as it is.

| Part | Where |
|---|---|
| `PlayableHost` (build / destroy, mute, bot, 0.25x, debounced rebuild, event log, stats, preview tracker) | `host.js` |
| Popup: full screen, frames 9:16 / 9:19.5 / 3:4 / 16:9, restart, mute, 0.25x, bot, stats bar, log | `Popup.jsx`; top-bar button "Chơi thử" (`data-pt="topbar"`), command `playtest.toggle` (`P` / `F5`) |
| Tab "PlayTest": panel `playtest`, `defaultDock: 'left'`, 9:16, muted, rebuilds on edits | `Tab.jsx`; command `playtest.tab` (reveals it with `layout.reveal`, again closes it); the frame is `data-fs="playtest-screen"` |
| Preview tracking | `src/app/modules/publish/ptTracking.js`, called by the popup when `ad.tracking.enabled && ad.tracking.preview` |

**Several tabs and cameras** (`insts.js`): the tab header has a **camera dropdown** (the list of the video editor, service `ve.cams`, hidden without it) and a **Duplicate** button. A copy is a panel of its own `playtest@2` ... (`MAX_INSTS` 4: each tab is a WebGL context), floating at first, dockable anywhere. **One run, several angles:** a copy has NO game of its own (`viewer.js` `ViewerHost`): it draws the game of the first tab with its own camera (`game.view.addView(playtestSettings('tab', camId))` -> `{ camera, resize, dispose }`, the renderer moves that camera with the same snapshots) into its own canvas, so it is silent and in step; a game without `view.addView` shows a message instead. Its **HUD** switch (stored per copy) mirrors the first tab's HUD DOM, scaled to fit; the Video tab's Hide UI hides it too (HUD shows only when the switch is on AND Hide UI is off). Restart in a copy restarts the run; speed, bot and log live in the first tab. Copies and their cameras are kept in `localStorage` `templateproject.playtest.v1` and come back at start; closing a copy unregisters its panel. Every frame is `data-fs="playtest-screen"` plus `data-inst="<panel id>"`.

**Device mode** (2026-12-01, `docs/adr/0004`, Unity "Simulator" habit): the tab's frame list also holds device presets (`devices.mjs`: CSS viewport, corner radius, cutout notch / Dynamic Island / punch hole, safe-area insets in portrait). With a device: **rotate** (landscape = the device turned anticlockwise, cutout on the left), **scale** (Fit, 50 to 150 %; 100 % = the device CSS size, the stage scrolls), **Cutout** (drawn over the running ad) and **Safe area** (green outline, the unsafe band tinted red). The screen is sized device x scale directly (the ad runtime measures its container, no CSS transform); the HUD lays out by aspect, so what shows is what the device shows. The choice of the first tab is a studio preference (`localStorage` `templateproject.playtest.device.v1`), never part of the project. Topic `playtest.device {id?}` switches the first tab to device mode (the Scene camera preview sends it; a tab that mounts later reads it from the stored preference). The device insets are set on the screen as `--su-safe-*` (2026-12-02), so the UI document's `safe` elements lay out as on the device (`docs/UI_EDITOR.md`). Limits: landscape insets follow one rule per device class. Test: `tools/tests/devices_test.mjs`.

**Keyboard:** a click inside a PlayTest frame hands the keyboard to the game (`shell/shortcuts.js`): W A S D ... no longer reach the editor shortcuts (Move, Fit ...); only `Esc` and `F5` are still answered. A click elsewhere gives the shortcuts back. A tab detached into its own window never reached the main window's shortcuts anyway.

When the game exposes `docUi.mirror(clone, width, height)`, a copy lays out its
document HUD for its own frame size/aspect instead of scaling the primary frame's
layout. The live HUD is unchanged. Other overlays (joystick, tutorial hand) still
use the primary frame's picture, scaled with letterboxing. Detached windows share
styles and loaded fonts through `shell/layout/docsync.js`.

`roles`: button, commands, panel = `ve`, `ua`, `dev`. The Scene toolbar button that opens the tab belongs to the Scene module: it only runs `playtest.tab`.

## Log
A list of the run's events in the vocabulary of `window.__playable.events` (`src/playable/entry.js`): `ready`, `start`, `first-interaction`, `end {win}`, `end-card {win}`, `cta {source}`, `restart`. The studio has no `window.__playable` (that handle lives inside an exported ad), so the host derives them from the `PlayableGame` hooks; `t` is the time since the build (the ad's own `t` is the page clock). The same events feed the tracker with the mapping of `src/playable/tracking.js`.

## Tracking
`ad.tracking.enabled` with `preview` on: the popup creates the analytics client (same wire format as the ad) with `creative_id = <ad.tracking.creativeId or the level id>_preview`, so the backend tells studio sessions from real ones. Off, or `preview` off: nothing is sent. The tab never sends (it rebuilds on every edit).

## Optional adapter hooks (`src/shared/game-adapter.mjs`, `docs/EDITOR_CONTRACT.md` section 7)
- `playtestStats(snapshot, game) -> [{icon?, label, value}]`: items after the time in the popup's stats bar (`snapshot = game.sim.snapshot()`; label / value are display text). Without it the bar shows the time only.
- `liveSettingPaths: string[]` + `game.setLiveSettings(settings) -> boolean`: an edit of a settings path starting with one of the prefixes calls the running game first; `true` = applied, no rebuild. Any other edit, a `false` answer or a game without the method rebuilds after 700 ms (150 ms after a `false`). Level, settings and asset edits are watched. A copy tab (`viewer.js`) takes a camera edit in place through `view.set(settings)` when the game's `addView` returns one.
- `sim.setBot({ interval: 0.7 })` is what the bot button passes (a sim reads what it knows), then `game.begin()`.

## Slot `playtest.settings` (data)
`registerSlot({ id, slot: 'playtest.settings', settings(s) -> s | void, when?(ctx) })`, `ctx = { kind: 'popup' | 'tab' }`: transforms the settings of each run after `exportSettingsFor` (a copy: mutate or return). A throwing item is logged and skipped. The video editor uses it for its local camera override (`docs/VIDEOEDITOR.md`). An item whose input changes emits the topic `playtest.refresh { paths? }`: the tab handles `paths` like a settings edit (live when they match `liveSettingPaths`, else a rebuild; no `paths` = rebuild).

## Tests
`node tools/playtest_ui_test.mjs` (mock game, `test_all` suite `playtest-ui`): popup open / close, frames, log events, stats, restart, bot, tracking creative id, tab dock and `layout.visible`, live settings, the slot, roles. `tools/tests/tracking_test.mjs` covers `playtestTracker` in node.
