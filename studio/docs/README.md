# Docs index

- `STUDIO_IDENTITY.md` - identity contract, reserved namespaces, initialization and build validation.

- `PROJECT_STORAGE.md` - Saved Projects isolation by Studio identity, legacy data recovery and persistence regression tests.

- `NEW_GAME.md` - how to start a game on this Core: what to write, in which order, how to test it.
- `EDITOR_CONTRACT.md` - registration API of panels, tools, commands, overlays, i18n, services and the GameAdapter (section 7).
- `NETWORKS.md` - the 15 network profiles: sources, limits, CTA calls, lifecycle, confidence, what must be checked in each network's own preview tool.
- `LAYOUT.md` - the docking shell (zones, tabs, floating and OS-window panels) and the roles VE / UA / Dev (`roles` on registry entries, the matrix of who sees what).
- `PROPERTIES.md` - the Properties module (`properties`): Stage slot, Background, Audio (+ per-SFX volume), Camera; the adapter hooks `camera` and `audioEvents`.
- `PROFILER.md` - the opt-in profiler add-on that measures a playable on a device.
- `PUBLISH.md` - the Publish module and the export CLI.
- `PLAYTEST.md` - the Playtest module (`playtest`): popup, PlayTest tab, event log, preview tracking, `playtestStats` / `liveSettingPaths` hooks, slot `playtest.settings`.
- `UI_EDITOR.md` - the UI editor module (`uiedit`) and the UI document `studio-ui/1` (`src/shared/ui`): schema, runtime, adapter hook, settings, tests.
- `ASSETS.md` - the Assets module (`assets`): image / audio quality edits in `settings.assetPrefs`, the Ogg Opus encoder, what the studio and the command line ship, tests.
- `SCENE.md` - the Scene Editor module (`scene`): 2D (Front / Top / Side) and 3D views with Unity-style navigation, gizmos, Hierarchy, game camera link, palette drop; the adapter seam `scene` and the renderer mode `'scene'`.
- `TOUR.md` - the "?" tutorial module (`tour`): steps as registry data, `data-tour` targets, roles, first run.
- `VIDEOEDITOR.md` - the video editor module (`videoeditor`, VE role): Hide UI, local camera override, hand cursor, project background, Record to .webm (Region Capture), topic `playtest.refresh`.
- `AUTOTEST.md` - the Auto Test module (`autotest`): bots of five player types play each level, difficulty 0-100; the default play on the Sim contract (`sim.setBot`), the optional `adapter.autoTest` hook, batching and Stop.
- `SCHEMA_PANEL.md` - `SchemaPanel` (UI kit): grouped sliders from a plain schema, writes `settings.<key>` through `editor.patch`, reset per knob / group; the game registers its GameFeel / VFX / Material panels with it (no adapter hook).
- `RELEASE.md` - the release gate (`tools/release.mjs`): shipping-tree rules, deterministic builds, source zip, proof rebuild, manifest.

The four documents above come from the reference build (Gold Grinder Studio); their mechanisms are generic, their examples mention that game.
