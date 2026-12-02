# Starting a new game on Template Project

## 1. Create the project

Identity setup is mandatory: follow [STUDIO_IDENTITY.md](STUDIO_IDENTITY.md).
New games get `kind: product` and private `id`/`flat` keys. Manual clones must
run the initializer before authoring; a product cannot build with sample IDs.

`node tools/new_game.mjs my-game "My Game" --out ../my-game` then `npm ci` and `node build/build.mjs`. The starter game runs from the first build: open `dist/MyGame.html`, play a stage, open Publish, export.

## 2. What you write (everything else is Core)

Each product must keep a unique, stable `studio.config.json.id`. This ID isolates
Saved Projects and autosave, including when studios share a browser origin.
Manual template clones must set their own ID before building; see
[Saved Projects isolation and existing-data recovery](PROJECT_STORAGE.md).

| piece | where | notes |
|---|---|---|
| level data | `data/levels/<id>.json` | any JSON object; the studio never reads inside it, your adapter does |
| game data | `data/*` | rules, assets; `assetManifest` lists what each level needs |
| adapter | `src/game/index.js` | `compileLevel`, `createSim`, `createRenderer`, `assetManifest` (+ optional members, see the header of `src/shared/game-adapter.mjs`) |
| studio-only parts | `src/game/studio.js` | thumbnails and anything that would only add bytes to an ad |
| playable extras | `createPlayable` hook | HUD, input, tutorial on top of `GenericPlayable` (`src/playable/host.js`); list the method names that draw your HUD in `hudSystems` so the profiler times them (docs/PROFILER.md section 3) |
| editor tools | `src/app/modules/<name>/index.js` | panels, tools, commands, overlays: `docs/EDITOR_CONTRACT.md`; the Core ships the modules in section 8 and `MODULE_NAMES` in `build/build.mjs` lists them (a name without a folder becomes an empty stub); viewport, inspector, analysis, generator, workspace are wired the same way |
| store links | `src/export/presets.js` | placeholders until the game has real ids |

## 3. Rules the Core relies on

- `createSim`: fixed step 0.02 s, only the seeded RNG (`src/shared/rng.mjs`), no DOM, no THREE, so it can run in workers.
- `compileLevel`: pure and deterministic, never mutates its input.
- Stages sit on a grid: `level.Grid = { Columns, Rows, CellSize }` and `compileLevel` returns `{ cols, rows, cell, bounds }`.
- Viewport picking, selection and drag-and-drop are optional adapter hooks (`pick`, `pickStack`, `pickRect`, `itemsRect`, `hasItem`, `dropMime`; renderer extras `layers`, `previewItem`). The Core carries no game kinds: selection is `{kind, id?}` with kinds you invent.
- `assetManifest`: exactly the files the level needs. The exporter packs those plus `level.json`.
- Every conversion from the source engine needs an oracle (something the engine stored that you can compare against).

## 4. Test as you go

`node tools/tests/adapter_test.mjs` (conformance over every stage in `data/levels`), `node tools/test_all.mjs --fast`, `node build/export-cli.mjs --all --out dist/matrix`. Keep the tiers from the skill `playable-studio-test-suite`; write feature specs as in `spec-driven-feature-loop`.

## 5. Work order that avoided waiting in the reference build

Give agents their whole job (pass 1 and pass 2) in the first brief; run extraction and editor modules in parallel from the start (the export side already works on the starter game); at most two agents with browser or export jobs at the same time; freeze the sim before regenerating derived data. The full schedule is in the skill `unity-to-playable-studio`.

## 6. Optional recipes in the reference build

Physics-library slimming (the slim planck barrel in `build/runtime.mjs` activates by itself if your game imports `planck`), difficulty analysis with bots on a worker pool, a stage generator, ad length tables, a scripted UX audit. They live in Gold Grinder Studio's source zip.

## 7. Known Core coupling (be aware when you start a game)

- The Publish tab's "ad balance" knobs (`GAME_KNOBS` in `src/export/presets.js`, `GAME_SCHEMA` in `src/export/validate.js`, the length scaling `fallbackLength`, the knob fields in `src/app/modules/publish/AdTab.jsx`) still carry the economy numbers of the reference game (cash multiplier, chip rate, start charges, goal cash, max chips, gems, auto-tap). They are settings keys the starter game ignores. Replace them with your own game's knobs (and `tools/tests/publish_test.mjs` / `tools/publish_ui_test.mjs` with them) or leave them unused and clear the preset.
- `src/app/viewport/playtest.js` and `tools/perf_game.mjs` still call a bot with the reference game's options; the starter game accepts and ignores them.
- The docs carried over from the reference build (`EDITOR_CONTRACT`, `NETWORKS`, `PUBLISH`, `RELEASE`) name the reference game in their examples.

## 8. Editor modules the Core ships and the hooks that switch them on

Every hook is optional: without it the module hides itself. Exact signatures are in the header of `src/shared/game-adapter.mjs` and in `EDITOR_CONTRACT.md` section 7.

| module (doc) | needs from your game | without it |
|---|---|---|
| `properties` (`PROPERTIES.md`) | `camera` (+ `renderer.gameCamera()` / `setCamera(cam) -> boolean`) for the Camera section; `audioEvents(bank, compiled?)` for per-SFX volume; fill the Stage section through the slot `properties.stage` | the section is hidden (Background and master / BGM volume stay) |
| `playtest` (`PLAYTEST.md`) | optional `playtestStats(snapshot, game)`; `liveSettingPaths` + `game.setLiveSettings(settings)` for edits without a rebuild | the popup and the tab work, every settings edit rebuilds the tab |
| `assets` (`ASSETS.md`) | optional `isDataAsset(path)` (normal / mask images must not be compressed hard) | the module's name regex decides |
| `scene` (`SCENE.md`) | `scene: { entries, transformEntry, ... }` and optionally a renderer mode `'scene'` | the Scene Editor is hidden; without a scene renderer the entries are drawn as boxes |
| `autotest` (`AUTOTEST.md`) | a `sim.setBot(profile)` that reads `profile.skill` and `profile.rng`, or `autoTest: { profiles?, play? }` | hidden without a bot-capable sim; the starter sim only stores the bot, so every level rates "easy" |
| `videoeditor` (`VIDEOEDITOR.md`, role VE) | nothing of its own: it uses `camera`, the slot `playtest.settings` and `data-fs="playtest-screen"` | its camera part does nothing |
| `tour` (`TOUR.md`) | steps as `registerEntry({ kind: 'tour', ... })` from your own modules | the Core steps only |
| `ctatrack`, `publish`, `uiedit`, `modellab`, `profiler` | see `PUBLISH.md`, `UI_EDITOR.md`, `PROFILER.md` | |
| `SchemaPanel` (`SCHEMA_PANEL.md`) | not a module: your GameFeel / VFX / Material panels call it with a schema | no such tabs |

Roles (VE / UA / Dev) decide who sees which panel: `LAYOUT.md`. Give your own panels `roles` the same way.

## 9. Limits to know

- The Ogg Opus encoder of the Assets module needs `AudioEncoder` (WebCodecs, Chromium); Record in the video editor needs Region Capture (Chromium). Other browsers get a message naming what is missing.
- `settings.assetPrefs` (edited images and sounds) apply inside the studio and in the playtest; `build/export-cli.mjs` still ships the original files.
- The Scene Editor, Auto Test, the video editor and `SchemaPanel` have been run against the mock game only, not against a shipped game. Treat the first real game as their foreign-shape test.
