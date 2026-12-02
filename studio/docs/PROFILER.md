# PROFILER - an opt-in add-on that measures a playable on a device

Ported from the Endless Kicker Studio (Research_ToolPLA `_GoldenReference/Project_4`, `docs/PROFILER.md` + `PROFILER_RESEARCH.md`) and adapted to the generic runtime (`src/playable/entry.js` + `host.js`). The add-on is **off by default**: an export without the option has no byte of it, and a file that carries it anyway is refused (`AD_PROFILER_CODE`). A profiling build is a one-off test file and is **never uploaded** to a network.

| Part | Status |
|---|---|
| Add-on (hooks on the browser and on the runtime, boot / frame / RAM report, `window.__plProf`) | done (section 3) |
| Exporter / CLI option, validation (section 2) | done |
| Button and overlay inside the ad (section 6) | done |
| Studio module: box "Gắn profiler" + report reader in the Publish Export tab (section 5) | done |
| Live figures and reports from a phone through a preview server (QR, LAN, USB) | not ported (the Endless Kicker `tools/preview_server.mjs`); a report travels as a JSON file |
| Check on real Android / iOS devices | not done |

## 1. Files

| File | Role |
|---|---|
| `src/profiler/entry.js` | the recorder: boot marks, frame ring, RAM samples, markers, the report, `window.__plProf` |
| `src/profiler/hooks.js` | hooks on browser APIs: `getContext`, texture / buffer / renderbuffer bytes, shaders, `decodeAudioData`, object URLs, reads of the pack |
| `src/profiler/runtime.js` | hooks on the runtime, from the outside: `window.__playable`, the event log, bank, game (`_frame`, `init`, `sim`, `view`, `gl`, `docUi`, `start`, `setPaused`) |
| `src/profiler/overlay.js` | the PROF button and the overlay in the ad; every press on them is kept away from the ad |
| `src/profiler/stats.mjs` | the pure part: percentiles, fps / jank, the ring, the boot timeline, byte estimates |
| `build/profiler.mjs` | the IIFE bundle (es2019, ASCII, no template literal, about 31 KB); `virtual:playable-profiler` in the studio build |
| `src/app/modules/profiler/` | the studio module (section 5) |

The ad runtime (`src/playable`, `src/game`) is **not changed**.

## 2. The export option

```bash
node build/export-cli.mjs --profiler --level data/levels/1.json --network applovin --out scratch/prof
```
Open the file, play, then in the console `__plProf.report()`. Exporter: `options.profiler` + `options.profilerJs` (the string of `buildProfiler().code`). The studio sets both through the Publish slot `publish.export.options` (section 5).

| When on | Detail |
|---|---|
| Place | `<script id="pl-prof">` right after `<meta charset="utf-8">`: before the viewport, title, network markup, config, pack and runtime |
| Name | `name` + `_PROFILE`; a network that fixes the file name still gets it in the file name (`index.html` -> `index_PROFILE.html`); the html inside a zip keeps the network's name |
| Report | warning `PROFILER_BUILD`, `report.profiler.bytes`, a `breakdown` line "profiler add-on (test build, not for upload)" |

Refusals: `options.profiler` without a valid `profilerJs` -> `OPTIONS_INVALID`; a file exported with the option **off** that still contains `__plProf` (`validate.js` `scanProfiler`) -> `AD_PROFILER_CODE`. A `</script` or `<!--` inside the bundle is escaped.

## 3. How the add-on attaches (no change to the runtime)

The add-on runs first (it is in the `<head>`) and catches the objects as the runtime creates them: `window.__playable` becomes an accessor that gets the handle, `handle.game` is assigned before `game.init()` so its methods and its `sim`, `view`, `gl`, `docUi` are wrapped as they appear. A hook that cannot attach is listed in `report.self.hooks.missing` instead of leaving a figure silently empty (`view.whenReady` is not in every renderer).

The generic entry has no `handle.boot` marks, so the boot marks are derived: `script` = the handle is created, `runtime` = the first read of the pack (entry.js reads it after the network's DOM gate), `unzip` = `handle.bank` is set, `level` = `handle.game` is set, `init` = `game.init()` settled, `frame` = the first frame drawn after `game.start()`. A runtime that sets `handle.boot` itself (a game with its own entry) keeps its own marks. The runtime's event log (`handle.listeners`: ready, start, first-interaction, end, end-card, cta, restart) becomes the ad markers.

A game that wants its own systems timed in the "hud" slot lists the method names of its playable object in `hudSystems` (the generic `docUi.update` is timed anyway).

## 4. Metric ids (the ones of the code comments)

| Group | Ids |
|---|---|
| Boot | A2 html -> runtime script, A3 network gate (sdk), A5/A6 pack decode + unzip, A8 WebGL context, A10 model loads / file reads, A11 texture uploads, A12 shaders (link wait), A15 `whenReady` and the loading cap, A16 the first frame, A20 longest main-thread block in the boot |
| RAM | B1 JS heap (Chromium), B3 GPU estimate (textures, buffers, renderbuffers, drawing buffer), B4 asset bank bytes and blob URLs, B6 decoded audio, B7 pack text kept in the DOM, B8 three.js geometry / texture counts, B13 estimated total |
| Frames | C1 fps and frame interval p50 / p95 / p99 / max, C2 jank (> 33 / 50 / 100 ms), C3 work split by system (sim / view / render / hud / other), C5 sim steps per frame, E2 one sim step |
| Render | D1 draw calls and triangles per frame, D5 drawing buffer size and MSAA, D7 uploads during play, D8 lost / restored WebGL context |
| Context | G1-G4 device, cores, memory, GPU, network, build |
| Markers | E3 phase, H1 ad / runtime events, H2 errors, H3 user markers (PROF button) |

Not readable from inside a page on any platform: the real RAM of the WebView, the real GPU memory, CPU %, temperature. RAM~ is an estimate (the JS heap where the browser reports it, else the ad's own bytes, plus the GPU part counted from the texture formats). A headless or desktop report is not a phone's: read the device line first.

## 5. The studio module

`src/app/modules/profiler/` plugs into Publish through slots only (`docs/EDITOR_CONTRACT.md` section 2b); `--modules publish` leaves it out and nothing else changes.

| Slot | Item |
|---|---|
| `publish.export.options` (data) | `{ options() }` -> `{ profiler: true, profilerJs }` while the box "Gắn profiler" is on, else `null`; merged by `publish/store.js` `extraOptions()` into every export, measure and export-all; part of the cache key of a measured result |
| `publish.export.extras` (UI) | the card "Hiệu năng" in the Export tab (`expert: true`: shown in the "Chuyên gia" mode only, `docs/LAYOUT.md` section 3): the box, and the reader of one report file (the ad's "Chép JSON" button, or `__plProf.report()` saved to a file): device line, boot bar, init rows, frame stats and chart, memory, issues, markers, grades |

The box turns itself off after an export run (`publish.exported`): a profiling build is a one-off. The module offers the service `profiler` (`state`, `setAttach`, `loadText`, `available`). Grades (`perf.mjs` `LIMITS`) are a reading aid for a phone: first frame 2.5 / 5 s, fps 50 / 30, p95 33 / 50 ms, missed frames 10 / 25 %, RAM 150 / 300 MB, block 200 / 500 ms.

## 6. API and button

| Call | Result |
|---|---|
| `__plProf.report({ frames = true, last })` | the JSON report; `frames: false` drops the raw columns, `last: n` counts the newest n frames |
| `__plProf.sample()` | one RAM sample now |
| `__plProf.mark(label)` | a user marker (H3) |
| `__plProf.live()` | the figures of the overlay: fps, p95, work by system, draw calls, last RAM sample (light, builds no report) |
| `__plProf.open()` / `close()` / `toggle()` | the overlay from code |

The **PROF** button (always on screen in a profiling build: it is the visible mark that the file carries the add-on): tap = open / close the overlay, hold 0.5 s = a user marker, drag = move it off a HUD element. Overlay buttons: mark, copy JSON, close. None of these presses reaches the ad (no `first-interaction`, no CTA, no audio unlock).

## 7. Known limits and risks

- `view.whenReady` is not hooked by a renderer that does not have it; the report says so.
- `unpack` merges the pack decode and the unzip (one statement in the runtime).
- Byte GPU figures are estimates by format (3-channel formats count as 4, no driver overhead).
- The add-on wraps `canvas.getContext`, `texImage2D`, `compileShader` and a few more browser APIs, always passing the call through. A network that forbids this is not known; treat `_PROFILE` files as test files only and never put one in a campaign.
- It depends on internal names of the host (`_frame`, `init`, `view`, `gl`, `sim`, `docUi`). When a name changes, `self.hooks.missing` reports it and `profiler_browser_test` fails.
- Not checked on real Android / iOS devices.

## 8. Tests

| Test | What |
|---|---|
| `tools/tests/profiler_test.mjs` (node, ~2 s) | stats, bundle, fake WebGL, fake runtimes (generic and with `handle.boot`), late install, `perf.mjs` on a real report (`fixtures/profiler_report.json`) |
| `tools/tests/profiler_export_test.mjs` (node, mock game) | off = byte-identical, on = add-on in place + `_PROFILE`, refusals, CLI |
| `tools/tests/profiler_browser_test.mjs` (Chromium) | a real exported ad: hooks, every boot step, frames, RAM, markers, button / overlay, isolation from the ad, an ordinary build without `__plProf` |
| `tools/profiler_ui_test.mjs` (Chromium, mock game) | the card, the box, `_PROFILE` export and its auto-off, cache key, report file, module left out |
