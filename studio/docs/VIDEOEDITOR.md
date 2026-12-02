# Video editor and Record (module `videoeditor`)

The tools of the **VE** role (video editor, `docs/LAYOUT.md` section 3): shape what the PlayTest frame shows and record it to a `.webm` file. Source: `src/app/modules/videoeditor`. Registered by `src/app/modules/index.js` (name in `MODULE_NAMES`). Roles: `ve` only, for the panel, the top-bar Record button and the commands. UA and Dev never see them and are never affected by what a VE stored.

It needs the Playtest module (`docs/PLAYTEST.md`): it records the frame of the PlayTest tab, `data-fs="playtest-screen"`. Without that panel, or without a level, the panel, the button and the commands hide.

## 1. What the user sees
- **Panel `videoeditor`** (dock Right, tab "Video"; command `module.videoeditor.open` shows it):
  - *Record*: **Hide UI** switch, the Record button, a hint.
  - *Recording camera*: a local camera override (below), with **Take from the Scene view**.
  - *Hand*: show switch, size, a normal image and a pressed image (each with Choose / Pivot / Use default).
  - *Background*: the Properties module's Background section (`properties/Background.jsx`), the same component: it edits the **project** (`settings.backgroundMode / background / backgroundImage`, undoable), so what the VE sets is what the ad exports.
- **Top-bar Record button** (`data-ve="record"`, next to Play test) and the command `ve.record`: start / stop. While it prepares it shows `…`, then `3`, `2`, `1`, then **Stop**.

## 2. What stays local
The Hide UI switch, the hand and the camera override live in `localStorage` key `templateproject.ve.v1` (`ve.mjs`: `{ hideUi, hand: { on, size, normal, clicked, pn, pc }, cams: [{ id, name, cam }] }`). They are **never** written to the project, so they never reach the exported ad. A broken or foreign stored value falls back to the defaults field by field (`normalizeVe`); a hand image too big for the quota is kept for the session with a warning.

### Camera list `ve.cams`
`cams[0]` is **Camera 1** (`c1`: always there, cannot be removed); more cameras are `c2`..`c8` (`MAX_CAMS` 8), added with **+** (a copy of the selected camera), renamed and removed in the panel. Each `cam` is `{}` (follows the project camera) or a complete `Cam` (`properties/camera.mjs`). An older stored `cam` becomes `cams[0].cam` (`normalizeVe`). Pure helpers in `ve.mjs`: `addCam`, `removeCam`, `renameCam`, `camById`. The panel renders the Properties module's `CameraForm` over the selected camera: the first edit copies the current project camera into it, **Reset** empties it, **Take from the Scene view** copies `editor.service('scene').viewAsGameCamera()` (the 3D view only). The list is offered to the PlayTest tabs as the service `ve.cams` (`() => [{ id, name }]`). Not drawn as frustums in the Scene view (only the project camera is).

It reaches the game through the slot `playtest.settings` (item `videoeditor.settings`, order 50): `withVeCamera(settings, ve, adapter.camera, camId)` (`camId` from the slot context `{ kind, camId }`, default `c1`) writes the paths `adapter.camera.toSettings(cam)` returns (or `settings.camera` without a mapping) into a **copy** of the run's settings. Only for the VE role; no `adapter.camera` hook = nothing to override (the camera block hides).

Changes tell the PlayTest tab through the topic **`playtest.refresh { paths? }`** (`playtest/host.js` `watch()`): it treats the paths like a settings edit, so a game that lists them in `adapter.liveSettingPaths` and offers `game.setLiveSettings` takes the camera live (no rebuild), any other game rebuilds after 700 ms. Switching the role refreshes it too. Any other module whose `playtest.settings` item reads its own state can emit the same topic.

## 3. Hide UI
Body class `ve-hideui` (VE role only): `[data-fs="playtest-screen"] > *:not(canvas) { visibility: hidden }`, so the HUD, CTA button and text of the running ad disappear and only the canvas stays; the rest of the studio is untouched. The selector uses the frame's stable hook from the Playtest module (the tab; the popup is not recorded).

## 4. Hand
Body class `ve-handon` hides the real cursor on the frame and an `<img class="ve-hand">` follows `pointermove` while the pointer is over `[data-fs="playtest-screen"]`. The pivot (`pn` / `pc`, 0..1 from the top-left corner of the image) is the point of the image placed on the pointer; the pivot popup (like Unity's sprite editor) drags a dot or takes X / Y. While the button is down the pressed image shows (the normal one at 84% when there is none). The default image is an inline SVG of 485 bytes (`HAND_SVG`).

## 5. Recorder (Unity-like, Movie recorders only)
Panel `recorder` (dock, VE role; command `recorder.open`, button "Mở Recorder" in the Video tab). State in `localStorage` `templateproject.recorder.v1` (`recorder.mjs`: `{ fps, playback, capFps, items: [{ id, name, on, source, camId, res, flipY, codec, quality, audio, fileName, take }] }`, `normalizeRecorder`).
- **Top:** START / STOP (the same button as the top bar), Playback (Constant / Variable), Target FPS (24 / 30 / 60 / 90), Cap FPS.
- **Left:** `+ Add Recorder` (only Movie Recorder: `Movie`, `Movie (1)` ...), duplicate, delete; the checkbox turns a recorder on or off.
- **Input:** Source = Game View (the first PlayTest tab) or Targeted Camera (+ Camera 1..n: the PlayTest tab that shows it; none yet -> the tab is duplicated), Output Resolution = Use Game View | 240p .. 2160p (SHORT side, the frame's aspect kept and snapped to 9:16 / 16:9 / 3:4 / 1:1 / 9:19.5 within 1 %: 2160p of a 9:16 frame = exactly 2160x3840), Flip Vertical.
- **Output Format:** Codec H.264 MP4 or WebM, Encoding quality Low / Medium / High (0.05 / 0.1 / 0.2 bit per pixel per frame, 1..80 Mbit/s), Include audio. MP4 the browser cannot encode (H.264 probed once with `VideoEncoder.isConfigSupported`) -> WebM, with a warning in the panel and a toast.
- **Output File:** File Name with wildcards `<Recorder> <Take> <Date> <Time> <Project> <Product> <Scene> <Resolution> <Camera> <Frame Rate>` (default `<Recorder>_<Take>`, `<Take>` = 3 digits), Path = a reusable output folder when the browser supports File System Access, a preview of the name, Take Number (+1 after each run). Choose Path once; the folder handle is kept in IndexedDB. Without a folder the first STOP asks for one. The panel shows the folder name (browsers do not expose the full path). Cancel, unsupported API or write failure falls back to a normal download. Existing names get a numbered suffix instead of being overwritten.

`record.js` (WebCodecs, after the portable video-recorder-4k module; Chromium). START records **every enabled recorder at once, from ONE run of the game**, one file each:
1. Feature check (`missingFeatures()`): `VideoEncoder` / `VideoFrame`. Missing: nothing is recorded, an error toast names it.
2. Finds the PlayTest frame in the main document or a detached panel window, reveals / creates a missing tab (a Targeted Camera with no tab gets a duplicated tab = a view of the same run, see PLAYTEST.md) and waits for the picture. HUD capture and pixel ratio use the frame's own document/window.
3. Picks an encoder per recorder (`pickEncoder`: H.264 High at the first AVC level this browser takes for the size, else VP8), 3 second countdown.
4. **Real resolution:** the game draws at the output size (`game.renderSize`, `src/playable/host.js`), a copy tab too (`viewer.forceSize`); the screen shows them scaled down, the HUD keeps the frame size.
5. The game loop calls the recorder tap (`game.recorder` = `{ fixedStep, gate, before, after }`): **Constant** = every drawn frame advances the game by exactly 1/fps (a slow 4K frame makes the take slower in real time, never the video), **Variable** = real time (Cap FPS = at most Target FPS). `after()` runs right after the draw: the 3D of every recorder is copied in that task (the WebGL buffer is cleared once it yields), copies are drawn then (`viewer.renderNow()`), then the HUD and `VideoEncoder.encode`.
6. **HUD** (`hud.js`): the frame's DOM (UI document, menus, joystick, hand, coins; not the game canvas) is serialized into an SVG `foreignObject` and drawn vector-sharp at the output size: hidden subtrees left out, sprites inlined once (`--rN` custom properties), fonts made with the `FontFace` API remembered from page start, running CSS animations frozen, the last image reused while nothing changed. Hide UI (Video tab) = no HUD in the files; a copy tab's HUD switch off = no HUD in its file.
7. **Sound** (`recaudio.js`): the game reports every sound (`game.audio.tap(fn)`: `{ buffer, gain, rate }`, music `{ buffer, gain, loop: true }` / `{ loop: false }`), even while the tab is muted; the recorder stamps it with the video time, mixes the log offline at STOP (`OfflineAudioContext`, 48 kHz stereo) and encodes it (`AudioEncoder`: AAC-LC in MP4, else Opus in MP4; Opus in WebM). So the sound matches the picture at any recording speed.
8. STOP: asks for the output folder from the clicking window when needed, unhooks, restores the sizes, flushes, muxes (`mux.mjs`: MP4 = avc1 + mp4a/Opus, WebM = VP8 + Opus), writes every file (`<name>.mp4|webm`) to the folder or falls back to download, Take + 1, a toast. Document HUD is laid out for each recorder's frame size; other overlays remain a scaled picture of the primary frame.

Limits: needs WebCodecs (Chrome / Edge); the encoded samples stay in memory until STOP (keep takes short); the HUD raster costs ~30-70 ms a frame on a mid GPU, so a 4K take with HUD runs at about half speed (the video is still exactly Target FPS); a game without `audio.tap` records no sound; a game without `view.addView` cannot feed a copy tab. Probe for tests: `globalThis.__recorderStats` `{ frames, gated, queue, hudMs, drawMs }`.

## 6. Optional adapter hooks

The output folder is a Studio preference scoped by `studio.config.json.id`
(`studio-recorder.v1:<id>` in IndexedDB). Different products keep separate folder
choices; use a unique, stable product ID when cloning a Studio.
Recorder: `game.recorder` / `game.renderSize` (Core ad runtime), `game.audio.tap(fn)` (sound), `game.view.addView(settings)` (copy tabs). Besides: it uses `adapter.camera` (Properties) for the override, `adapter.liveSettingPaths` + `game.setLiveSettings` (Playtest) to apply it live, and `adapter.levelId` / `levelName` for the file name.

## 7. Tests
- Hand is attached per window through the optional `playtest.frame` slot. Detached tabs share VE state with the opener but own their cursor DOM and pointer listeners. Closing/docking a frame releases its attachment; pointer cancellation, leaving the document and window blur reset the pressed state. Blurring a toolbar control does not reset a click on the stage.
- `node tools/ve_detached_test.mjs` (mock game): real detached-window pointer events, normal/pressed images and pivots, opener setting changes, role switches, enable before/after detach, dock/reopen cleanup and console errors. Use `CHROME_CHANNEL=msedge` on Windows when Chrome is unavailable.
- `node tools/tests/ve_test.mjs` (node, `test_all` suite `ve`): `normalizeVe`, storage round trip and failures, the camera merge (with and without a mapping, nested paths, no mutation, no override), `veCameraPaths`, `recordName`.
- `node tools/tests/recorder_test.mjs` (node, suite `recorder`): `normalizeRecorder`, the recorder list, `resolveSize`, `bitrate`, `pickMime` (MP4 -> WebM), `expandWildcards`.
- `ve_ui_test`: camera list, Recorder panel, two recorders at once (Game View + Targeted Camera 2 -> a duplicated tab, two files, Take counted up).
- `node tools/ve_ui_test.mjs` (mock game, `test_all` suite `ve-ui`): registration and roles (UA / Dev see neither the panel nor the button and ignore a stored override; a run-time role switch turns it on and off), Hide UI, the hand and its pivot popup, the camera override (stored locally, not in the project, reaches the tab, live path, reset, Scene link), and Record on a **faked** `getDisplayMedia` / `CropTarget` / `MediaRecorder`: countdown, crop call on the `playtest-screen` frame, start after 3 s, file name, refusal, missing Region Capture / MediaRecorder.
- Not covered: a real capture (Chromium asks a person to click "share"; the faked calls prove the sequence, not the pixels of the `.webm`).
