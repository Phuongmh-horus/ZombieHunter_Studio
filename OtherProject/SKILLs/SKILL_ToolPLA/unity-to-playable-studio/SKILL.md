---
name: "unity-to-playable-studio"
description: "Build an offline Three.js stage studio plus playable ads for 15 networks from a Unity game, starting from Idle Farm. Use for tool sếp level, xuất playable ad, port Unity sang web, game mới, Idle Farm, giảm thời gian build."
---

# Unity game -> Three.js stage studio + playable ads (one skill: Idle Farm path, reference paths, schedule)

Goal: from a Unity project (or another web-portable game), produce (1) one offline HTML tool built on Three.js and Preact for arranging stages (editor, playtest, difficulty bots, generator) and (2) playable ads for 15 networks exported from that tool, without touching the source project.

This skill replaces three older ones: `unity-to-playable-ad-tool` (the DieLoop-era workflow), the previous `unity-to-playable-studio` (fast path from Gold Grinder Studio) and `idlefarm-new-game` (start from Idle Farm). Their content is merged here; delete the two old copies to avoid mis-selection.

Three builds and one extraction exist, and each is a different starting point:

| start | what it is | use it when |
|---|---|---|
| Idle Farm (2026-10-06) | the game-agnostic part of Gold Grinder Studio plus a runnable starter game; 134 files, 1.60 MB tool file | DEFAULT for any new game |
| Gold Grinder Studio (second build) | physics puzzle, 75 stages, 20 machine types, planck.js: 11.7 h wall clock, 22 agent runs in 3 rounds, source zip of 985 files, one 7.16 MB tool file | you need a finished, game-specific editor to copy patterns from (viewport tools, inspector, workspace, analysis, generator) |
| DieLoop Studio (first build) | 2.5D shooter: 5 levels, sprites, parallax, FBX models and clips, about 590 files, 5 MB tool file | shooter-like or sprite and model games (converters for FBX, clips, audio, fonts are reusable) |
| blueprint only | section 5 | none of the zips is reachable; tell the user the build starts from scratch and costs more time |

Companion skills (use when installed): `playable-studio-test-suite` (tiers, runner with `--jobs`, FIFO lane, release gate; read before Phase 3), `spec-driven-feature-loop` (specify, plan, tasks, implement, converge, agent brief skeleton; read before Phase 2), `playable-ad-network-export` (exporter design, 15 profiles, adapters, validators; read before Phase 5), `threejs-procedural-character-anim` (leg IK, spider gait, aim blending, ragdolls; read when converted clips cannot reproduce the original motion).

## 0. Where things are

- Idle Farm: `<UnityProject>/Tools/IdleFarm/` (Windows `D:\Projects\GoldGrinder\Tools\IdleFarm\`): `IdleFarm.html`, `README.md`, `docs/` (`NEW_GAME.md` first), `samples/`, `source/IdleFarm_source.zip`, `MANIFEST.json`. The claude.ai Project "Gold Grinder" mirrors `claude/idlefarm-NEW_GAME.md` and `claude/idlefarm-converge.md`.
- Gold Grinder Studio: `<UnityProject>/Tools/GoldGrinderStudio/source/GoldGrinderStudio_source.zip` (read `NOTES.md`, `docs/REUSE_MAP.md`, `docs/EDITOR_CONTRACT.md`, `docs/RELEASE.md`); the Project mirrors NOTES, RELEASE, README, RULES, SIM, PUBLISH, NETWORKS and AD_PACING as `claude/studio-*.md`.
- DieLoop: `D:/Projects/DieLoop/Tools/PlayableLevelTool/source/PlayableLevelTool_source.zip` plus README, NOTES and ANIMATION in the Project named DieLoop.
- Confirm that node 20+, esbuild, three, preact, fflate, sharp, playwright-core (and a physics library if the game needs one) install before promising a date.

## 1. Intake (ask once; skip what the user already said; unattended: pick defaults and state them at the top of your work)

1. Where is the Unity project and how can it be read (mounted folder, device shell, upload)? Force Text serialization (`ProjectSettings/EditorSettings.asset`, `m_SerializationMode: 2`)? Binary scenes need a binary reader: say what it costs.
2. Scope. Default: editor, generator, difficulty bots, in-tool playtest, playable export for every profile. New content (a new map or enemy) is a later phase, only on request.
3. Networks and store URLs. Default: every profile. Unknown store URLs stay placeholders and are flagged in every report.
4. Quality bar: section 11. Speed: sections 6 and 7.
5. What a designer arranges: are stages on a grid (`Grid {Columns, Rows, CellSize}`)? Core assumes yes.
6. UI language (the user's first, English fallback) and delivery folder (default `<UnityProject>/Tools/<ToolName>/`).
7. Reporting: this user asked for a short progress message every 30 minutes and for available skills to be used first.

## 2. Hard rules and why

- Never modify the Unity project and never write under `Assets/` (Unity would import the files and create .meta files). Write only into the delivery folder. The tool saves edited stages in its own format; a reverse export to Unity is a separate job on request, and the report says it does not exist.
- On the Unity repository use only read-only git with `git --no-optional-locks ...`; a plain `git status` can leave a `.git/index.lock` that cannot be deleted from the bridge. No commits unless asked.
- Never read, copy or stage `*.jks`, keystores, `google-services.json`, `GoogleService-Info.plist`, `.env`. `release.mjs check` also fails on them inside the shipping tree.
- Never work around a blocked web fetch (robots.txt, blocked domain): mark the source unreadable and lower the confidence.
- Work where the files live: with a device shell read and parse text there and print summaries; stage only binaries into the cloud workspace, once, and list them in the contract. Always `cd` to the work dir explicitly in every shell call and never assume a path exists.
- Every conversion has an oracle (something Unity stored that you can compare bit for bit). Deterministic everything: same input, same sim result, same exported bytes. Oracles first, then invariants, then eyes: a passing test proves only the property you wrote, so open screenshots and contact sheets.
- Report only numbers from commands you ran. Never claim a network accepts a file that only ran against mocks. Date the network specs.
- Park paused work-in-progress outside `src/` and `data/` and diff the tree against the last delivery before zipping.

## 3. The seam: GameAdapter (`src/shared/game-adapter.mjs`, pure ES module, no DOM)

A game registers an adapter with `registerGameAdapter` from `src/game/index.js`; the rest of the studio does not know the game.

- Required: `compileLevel(json)` (pure, deterministic, returns `{id, cols, rows, cell, bounds}` plus your fields), `createSim(compiled, {seed})` (fixed step 0.02 s, seeded RNG only, `step`, `snapshot`, `digest`, `done`, `result`; no DOM, no THREE, so it runs in workers), `createRenderer(ctx)` (adds objects to the host's scene; modes `edit`, `playtest`, `playable`), `assetManifest(compiled, settings, {bank, prune})` (exactly the files the level needs; `docPaths` lists required documents).
- Optional: `parseLevel`, `validateLevel`, `serializeLevel`, `defaultSettings`, `settingsSchema`, `adPreset`, `levelName`, `levelId`, `docPaths`, `thumbnail`, `createPlayable`, `hudStrings`.
- Viewport hooks, all optional (without them the viewport pans, zooms, plays and exports, only nothing is pickable): `pick`, `pickStack`, `pickRect`, `itemsRect`, `hasItem`, `dropMime` (a drop runs the command `level.drop` with `{data, col, row}`), renderer extras `layers` and `previewItem`. Selection is `{kind, id?}` with kinds you invent.
- `src/game-mock/` is a complete small game behind the same seam, and a placeholder adapter keeps the studio bootable. The exporter, the 15 profiles, the Publish module, the shell and the whole browser harness run against the mock before the real game exists, which is why the export track can start at hour 0. `src/playable/host.js` (`GenericPlayable`) is the generic host (canvas, WebGL, bounds-fit camera, fixed-step loop, phases, persistent CTA, end card, retry): the editor's playtest and the exported ad run the same runtime.

| part | status for a new game |
|---|---|
| `build/` (single-file HTML, data pack, ad runtime IIFE with tree-shaken three.js, export CLI), `tools/` harness, `release.mjs` | keep (in Core) |
| `src/export/`, `src/playable/`, `pipeline/export`, `pipeline/networks` (15 profiles, adapters, validators, mocks) | keep; they talk to the adapter only |
| `src/app/core`, `shell`, `ui`, base `viewport`, `modules/publish` | keep (registries, i18n, persistence, undo, command palette, UI kit, error boundaries) |
| Gold Grinder editor modules (viewport tools, inspector, workspace, analysis, generator) | NOT in Core; copy patterns from the Gold Grinder zip when needed |
| `src/shared/{level,sim,balance,gen}`, `src/engine/world`, `src/runtime/*`, `src/game/*` | rewrite per game |
| Unity to JSON converters, oracles, models, media, animation | rewrite; the DieLoop FBX parser, clip and audio converters are reusable (compact formats DLM1 and DLC1, audio ladder, font subset) |
| `tools/tests/*` | keep the generic suites (`adapter`, `strings`, `build`, `release`, export, networks, shell); rewrite the oracle, logic and UI suites with the same shape |

## 4. Idle Farm path (default)

What was verified on the Core (2026-10-06, every number from a command): `node tools/test_all.mjs` 18 suites (release excluded) ALL GREEN, 466 s serial and 286 s with `--jobs 2` on 2 cores; two production builds byte-identical (1,604,694 B); rebuild from the source zip identical (node_modules reused, not a clean install); `build/export-cli.mjs --all` 15 networks x 3 stages = 45 reports ok; shell test on the production file 20/20; a `new_game.mjs` trial built a renamed project. Not verified: a real second game on the Core, the claim that it takes about 5 h (an estimate, never measured), any network's own preview tool.

1. `unzip IdleFarm_source.zip`, then `node tools/new_game.mjs <id> "<Name>" [--out dir]` (copies the tree without node_modules, dist, scratch, release, .git; replaces branding tokens; rewrites `studio.config.json`), then `npm ci`.
2. Baseline BEFORE touching code: `node build/build.mjs --quiet` twice (same sha256) and `node tools/test_all.mjs --fast --jobs 2`. All green on the starter game, otherwise you are debugging the Core, not your game.
3. Spec first (`spec-driven-feature-loop`): `specs/NNN-<name>/{spec,plan,tasks,converge}.md` before code. `release.mjs` requires each file at least 200 bytes, so a placeholder converge fails the gate.
4. Write `src/game/index.js` (section 3). Stages sit on a grid: a game that is not grid based must change `src/app/viewport` and `src/app/core/editor.js` first.
5. Data: `data/levels/<id>.json` (any JSON object, only your adapter reads inside), `data/*` documents, sprites. Keep a few unused decoy assets in the bank so the lazy-bank test sees that only the level's files are fetched.
6. Known Core coupling to replace on day one (`docs/NEW_GAME.md` section 7): the Publish ad-balance knobs (`GAME_KNOBS` in `src/export/presets.js`, `GAME_SCHEMA` in `src/export/validate.js`, `fallbackLength`, the knob fields in `src/app/modules/publish/AdTab.jsx`) still carry the reference economy keys; `src/app/viewport/playtest.js` and `tools/perf_game.mjs` pass the reference bot options; the carried docs name the reference game. Replace the keys together with `tools/tests/publish_test.mjs` and `tools/publish_ui_test.mjs`.
7. Editor tools: `src/app/modules/<name>/index.js` for viewport, inspector, analysis, generator, workspace (registered in `build/build.mjs` MODULE_NAMES; a missing module becomes an empty stub). Contract: `docs/EDITOR_CONTRACT.md`.
8. Export: `node build/export-cli.mjs --all` must report ok for every profile; fix size problems with the levers in `docs/NETWORKS.md`.
9. Release: `node tools/release.mjs all --strict`, then deliver (section 10).

Traps hit while extracting the Core:

- A `sed` rename turned an alias into `export const mockAdapter = mockAdapter;`. After mass renames grep for self-assignments and run the adapter suite.
- Tests with reference-sized thresholds fail on small data: zip limit 200 KB, "files > 500" in `release_test`, stage upper bound 75, hard-coded 23 rows. Derive from `data/`.
- `package-lock.json` still listed a removed dependency and the old package name, so `npm ci` would have failed. After editing `package.json` run `npm install --package-lock-only` and `npm ci --dry-run`.
- New root files must be added to `SHIP_FILES` in `tools/release.mjs` (an allow-list); logs must not sit in the root.
- Tools that import a removed module fail only when run (`tools/ux_audit.mjs` needed `tools/sheet.mjs`). Run every suite once after pruning, not only the fast ones.
- Never `pkill -f` with a pattern that matches your own shell (exit 144); start long runs with `setsid nohup ... &` and poll the log.

## 5. Blueprint (reference paths and from-scratch)

```
data/        levels json, rules, machines or actors, sprites, models, audio, ui, fonts, derived tables (corpus, ad table)
src/shared/  pure logic: level io, sim/, balance/, gen/, rng, game-adapter     src/engine/ + src/runtime/  Three.js world, views, HUD, fx, AssetBank
src/game/    the registration point of the real game          src/game-mock/  the mock game
src/export/  exporter, 15 profiles, validators, pack/encode     src/playable/  entry, host, adapters, ad config
src/app/     editor (Preact): core, shell, ui kit, viewport, modules (viewport, inspector, workspace, analysis, generator, publish)
build/       build.mjs, runtime.mjs, worker.mjs, export-cli.mjs     pipeline/  re-runnable conversion and measuring scripts per domain
tools/       harness, tests (auto-discovered), release.mjs     docs/  CONTRACTS, EDITOR_CONTRACT, one doc per domain     specs/  NNN-name/{spec,plan,tasks,converge}.md
```

Delivered folder: `<ToolName>.html`, `README.md` (user manual in the user's language), `MANIFEST.json`, `docs/`, `samples/` (generic playables, stage 1 on every network, a size table), `source/<ToolName>_source.zip` (everything to rebuild, without node_modules, dist and scratch). Keep `NOTES.md` at the repo root, titled "read this first after any context reset" (goal, status per milestone, layout, how to build and test, known gaps, decisions) and update it at every milestone: 46 context resets happened across the 22 agents of the second build and NOTES.md plus one doc per agent absorbed them. Record real time per phase in NOTES.md too.

## 6. The schedule

Dependencies are few. The adapter contract is all that export, networks, publish UI, shell and harness need, so they start with everything else and run against the mock game.

| track | agents | needs | exit |
|---|---|---|---|
| X: scaffold + export + networks + publish + harness | 2 (already done in Idle Farm: collapses to the baseline of section 4) | the adapter contract and a reference | `adapter_test`, `test_all` green on the mock, export of the mock on 15 profiles |
| G: extraction | 4 to 5 (rules and economy, level format and geometry, models and look, media, sim) | the Unity project | oracles pass; one doc per domain |
| E: editor modules | 3 | the shell from X, level schema from G | viewport and tools, inspector and ops, workspace; node suites plus one browser suite each |
| P: polish | 3 to 4 (sim fidelity, ad pacing, UX audit, size levers) | the real game running | converge per feature |
| lead | 1 | | contracts, integration, derived data, release, delivery |

Rules that make it fast (1 to 4 rest on measurements of the second build; 5 to 8 are decisions, and 7 is untested):

1. Put pass 2 in the first brief. In round 1 five agents handed back their pass 1 after 10 minutes, then sat idle while the lead relayed the next message one at a time: idle time totalled 11.6 h and the scaffold agent waited 3.65 h for a task that needed only the contract. Write "when pass 1 is done, continue with pass 2 below without waiting; report by message, not by hand-back" into the brief. Where one agent needs another's output, tell it to wait for a named file or doc marker.
2. Launch tracks X, G and E in one message.
3. Do not run 11 agents on 2 cores. Thinking and writing are free, CPU is not: regenerating the ad table took 25 to 30 min idle and 1.5 to 2 h at round-3 load, a `build --fast` of 1.5 s waited up to 403 s in the lane. Allow at most 2 agents with browser or export jobs at a time (the FIFO lane in `playable-studio-test-suite`) and keep the others on code and docs.
4. Time boxes are ceilings: 16 agents of rounds 2 and 3 ended at 72 to 98 % of their box (mean 89 %). Write the stop rule as "stop when the acceptance checks pass", with the box as a fallback.
5. Pipeline instead of rounds: start a polish agent as soon as its inputs exist instead of waiting for a barrier.
6. Freeze the sim before the derived data. The ad table (1,142 s), the analysis corpus and the size table depend on the sim; `release.mjs check` warns `generated-data` when they are older than the sim. Decide the feature freeze first, then regenerate in the order the NOTES say, then release.
7. Use a cheaper model for mechanical agents (converters, test writing, docs) through the Agent tool's `model` override; keep the strongest for design and diagnosis. Generation was 54 % of active agent time (20.1 of 37.3 h). Untested.
8. Tests by tier (`playable-studio-test-suite`): narrow runs while editing, `--fast --jobs 2` once per feature, the full suite once at release. No sleep polling while independent work exists: 519 Bash calls with a sleep cost 7.2 h of agent time. `--jobs 2` is safe because browser suites are about 80 % idle on 2 cores (466 s to 286 s on the Core). The sandbox and the desktop VM both have 2 cores and cannot be enlarged from inside the session; most of a long build is agent time, so this saves minutes, not hours.

Timeline of the second build next to the estimates. The right columns are models, not measurements.

| step | second build, measured | third build with these rules | on Idle Farm |
|---|---|---|---|
| research, contracts, brief | 0.3 h | 0.5 h | 0.5 h |
| round 1 (extraction, scaffold) | 4.45 h | about 2 h | extraction only |
| integration | 0.3 h | 0.2 h | 0.2 h |
| round 2 (sim, runtime, editor, analysis, generator, export) | 2.2 h | about 2 h | editor and game only |
| round 3 (polish) | 2.3 h | about 0.8 h beyond round 2 | same |
| lead tail (integration, full suite, ad table, release, delivery) | 2.0 h | about 1.2 h | same |
| total | 11.7 h | about 6.5 to 7 h | about 5 h (estimate, never measured) |

## 7. Phases and exit criteria

### Phase 1: recon (lead, with the rules agent)

- Read the structure: Unity version, scripting backend, scenes, prefabs, ScriptableObjects (levels were `LevelSO` assets), scripts, sprites and atlases, FBX, animation takes, controllers, sound bank, UI, fonts. Build a GUID to path map from the `.meta` files (about 7,000 assets in DieLoop) and rebuild it when missing (device shells are fresh each call). Unity YAML carries tags (`--- !u!114 &id`): use a tolerant loader and resolve references through the GUID map.
- Read the C# of every gameplay system and write the rules down. When behaviour is ambiguous read the serialized values, not your guess; list every approximation as ASSUMPTION in the domain doc and turn assumptions into code or measured values in pass 2.
- Decide what "arranging a stage" means: what a designer actually moves (tiles, spawn points, waves, obstacles, pickups, splines, prefab placements). That decides the level schema, tools, analysis and generator.
- Exit: a one-page game brief (rules, entities, level format, what a designer arranges, asset inventory, risks), the GUID map, the list of binaries to stage.

### Phase 2: contracts and briefs

Write `docs/CONTRACTS.md` before launching anyone: ground rules (read-only Unity, how to read text and stage binaries, what is already staged, tool versions, scratch outside the repo, re-runnable scripts in `pipeline/<agent>/`, each agent writes `docs/<AGENT>.md`, agents do not talk to the user); conventions (coordinates: keep Unity values in data and map `three.z = -unity.z` in the renderer; cell math; ID normalisation; colour as 0..1 floats; degrees; seconds); schemas (level JSON, sprite manifest, actors, config, models, audio, UI); an ownership table of directories; and the numbered request protocol (R1, R2, ...: an agent that needs a change in a file it does not own files a request in its doc, the owner marks it DONE with a date; a bug found elsewhere is worked around locally and reported with a one-line fix). Write `docs/EDITOR_CONTRACT.md` (registration API of panels, tools, commands, overlays, i18n, services, and the adapter) before the editor agents start. Briefs follow `spec-driven-feature-loop`; prompt skeleton: read CONTRACTS.md, your role, directories you own, deliverables, the verification that counts as passing, final message under 350 words (what was produced, format, verification and result, gaps and decisions).

### Phase 3: extraction (track G), parallel with the baseline (track X)

| domain | output | oracle |
|---|---|---|
| levels | level JSON, level io, geometry, sprites to webp, autotile, path graph | something Unity baked (colliders 830/830 within 1e-3 m; baked path-graph assets identical; baked scenes bit-exact float32; autotile choices 100 % against stored indices), a byte-identical round trip of unedited levels |
| sim | headless deterministic sim, rules and config data, a `.NET System.Random` port when the game uses it | traces reasoned from the C#, invariants, a perfect bot that finishes every stage |
| models and look | compact bundles from FBX, palettes, vfx | contact sheets looked at, counts, bounds and clip durations against the FBX |
| media | audio ladder, UI sprites atlas, font subset, soundbank mapping, usage list | usage list so unused assets are not shipped |
| world | WorldView: tiles, decor, parallax, fog | pixel comparison with Unity screenshots when available; culled view equals whole-grid view |

Exit: every oracle passes and every doc exists. Where Unity's own data disagrees with a scene (a stale baked scene was found once), follow the asset and write it down.

### Phase 4: runtime

One code path for the editor's playtest and the exported ad (`PlayableGame`: fixed-step sim, actor views, FX, WebAudio unlocked on the first gesture, HUD, camera, fed by an `AssetBank`). For big levels draw only non-empty cells inside a camera window (view plus sprite extents plus slack plus hysteresis), in ascending cell order, and replace the instance buffer with a NEW geometry when it grows: 38,000 instances per mesh on a 298 x 127 level, frames from 1.1 s to 0.25 s with pixel-identical pictures. Playable flow: a loading shell painted before anything parses, a ready state that waits for the first touch (some networks want autoplay: ask), a short run, an end card with CTA and retry; keep the HUD out of the top corners and adapt to any aspect ratio. Do not replay clips where the original used procedural or physics animation (read the animation skill early; the first build needed an animation pass after delivery). Tests start from a fresh, reproducible sim state. Exit: every stage plays in headless Chromium with zero console errors and someone opened the screenshots.

### Phase 5: modules (tracks E and P)

Export and networks (`playable-ad-network-export`); analysis with bots of several skill tiers on a worker pool with deterministic seeds (difficulty score used so far: 100 x (1 - (0.8 x weighted win rate + 0.2 x mean progress)), bands easy, medium, hard, brutal, impossible when nobody wins; win rate per tier, deadly waves, death heatmap, minimum weapon level that wins, ghost replay; say clearly that it estimates player behaviour); generator with parameters, a validator and a bot win-rate check, one undo step reverts it; editor viewport and tools; inspector and validation; workspace; publish. Give each module its own CSS prefix (`.vx-`, `.in-`, `.an-`, `.pb-`) so parallel agents cannot collide. Editor skeleton first by the lead: editor singleton (level, settings, ad config, undo history, derived data), registries (panels, tools, commands, overlays, top bar, status bar, HUD, i18n strings, services), an error boundary around every plug-in item. Exit: node suites and one browser suite per module, a golden file for the balance engine, exported samples play.

### Phase 6: integration, QA, release (lead)

- Tier T2 `--fast --jobs 2` after every integration; T3 (full suite, shell test on the production file, `release.mjs all`) once, with nobody editing. Integration breaks between modules, not inside them: run cross-module flows (select to inspector, drag plus undo, analysis to heatmap, export then reopen from file://, save and restore, translation key scan).
- Pixel-hash regression before and after any renderer change; a performance probe (frame time, instances, triangles); software GL numbers are relative.
- Look at every state at several window sizes; zero console errors in every mode.
- Prove the source zip: unzip, `npm ci`, build, same sha256 (say so when node_modules was reused).

## 8. Orchestration facts

- One lead, agents launched in one message so they run concurrently; sequential fallback in the same order if the harness has no subagents. Agents never call user-facing tools.
- The lead reads the agent docs instead of the C#, resolves requests, integrates, and runs the cross-module checks after every round.
- Small features by the lead are fine (the time cap, feature 022, went through the full loop in 36 minutes), but adding features after "done" extends the tail: fix the freeze first.
- Times in a brief are UTC with a "Z" (agents read the clock with `date -u`).

## 9. Environment quirks (cloud workspace)

- Two CPU cores. A shell call has a time limit (about 2 minutes by default): run long jobs with `nohup ... &` (or `setsid nohup`) and poll sparingly. Full suite on the second build 1,911 s idle; export matrices up to about 25 minutes.
- Headless Chromium uses software GL (SwiftShader, about 5 to 6 fps at 1280x720 for one playable): correctness and relative timing only. The harness seeds `Math.random` in two streams because three.js draws UUIDs from it; override the browser with `CHROME_PATH` or `CHROME_CHANNEL`.
- Device shell calls are a fresh `bash -c` each time with a time limit; keep scratch outside the user's folders and results beside their sources. Stage once and batch commits.
- Conversion scripts that hard-code sandbox paths are a trap: take the Unity asset root from an environment variable and document it.

## 10. Delivery

README (user manual), docs per domain, sample exports (every stage on the generic network, stage 1 on every network), source zip, `MANIFEST.json`. Deliver to `<UnityProject>/Tools/<ToolName>/` (Cowork: SendUserFile, then `device_commit_files`, at most 50 files per call, each at most 20 MB, `expectedMtimeMs` set; compare sha256 on the device with `MANIFEST.json`). The bridge adds a C2PA chunk (+5,770 B) to every PNG it writes, so PNGs differ from the manifest: rewrite them on the device from the source zip. If the bridge is down, deliver through the outputs folder, say in one sentence what stayed in the conversation, and commit when the link returns. If the session is attached to a Project, mirror README, NOTES and the main docs there and say which copy is newer when the device copy could not be updated.

## 11. Editor product bar ("AAA")

- Single file, offline, file://-friendly; autosave to IndexedDB about 2 s after the last edit; project import and export; drag-and-drop of stage files; the user's language first with English fallback and a test that scans for missing keys.
- Viewport drawn by the real game renderer: zoom, pan, fit, 1:1, minimap, edit view and game-frame view with aspect presets, overlays (route, markers, heatmap, ghost, grid, ruler).
- Tools with handles and nudging, brush, erase, sculpt, stamps, markers, ruler; autotile exactly like the game; every stroke or drag is ONE undo step; undo, redo and a history list. A timeline with waves when the game has them (drag to retime, snapping, free placement modifier, context menu) and wave auto-generation with preview.
- Analysis: bots on workers with cancel, difficulty score, heatmap, a stale-data banner after edits, ghost replay; a validation panel whose rows jump to the problem.
- Playtest in device frames (portrait, landscape, tablet, desktop) with bot, speed, stats and screenshot; start from the playhead may be emulated and must say so.
- Publish: network picker, preflight findings, size estimate and measured size with breakdown, preview, export all networks as one zip with a size table; an ad tab for store URLs, poster, CTA behaviour and ad length.
- Command palette (Ctrl+K), shortcut sheet, tooltips, empty states, readable dark theme, layouts checked at several window sizes.

## 12. Pitfalls we hit

- A user reviewing the first tool found five animation defects that no test covered. Look at motion (contact sheets) early and add a probe for each complaint. Replaying mocap legs backwards is not a backwards walk; a straight-up ground push makes ragdolls climb stairs; corrections that move x alone add momentum (animation skill).
- Paused WIP nearly shipped inside the zip: park it outside `src/` and `data/` and diff the tree.
- A runtime bug in a file another agent owned was worked around in the exporter and reported, not silently patched.
- Derived data goes stale when the sim changes after it was generated (ad table, corpus, size table): regenerate in order after the last sim edit and check `generated-data`.
- A flow that passed idle failed under load (`redirects`: the forced economy won before the test paused the ad): reproduce under three busy loops, dump state, fix the test, not the code.
- The device bridge can drop mid-session: prepare the delivery in the outputs folder and commit when the link returns.
- When the user interrupts with defects, pause content work, fix and verify, then ask whether to resume.
- **9-Slice (Sliced Image) Chromium Seam Grid Artifact**: When rendering 9-slice textures in HTML5/CSS playable UI using `border-image: url(...) fill` over transparent border styles, subpixel rasterization and anti-aliasing in Chromium/WebKit engines cause seams between the 9 quads, exposing the underlying scene/background color as a visible grid/box. Always pair `border-image` with an underlying seamless `background-image: ${url}; background-size: 100% 100%; background-repeat: no-repeat;` (along with CSS blend mode if tinting is active) on the element. The continuous single-quad background image completely blocks subpixel gaps across the interior while `border-image` preserves corner cutouts.
- **UI Layering & Z-Index Coordination for Modal Popups, World Icons, and Tutorial Flows**: Never lock tutorial, modal, or world UI containers into fixed low or arbitrary stacking contexts (e.g. `z-index: 5` on tutorial wrapper). Enforce standard hierarchical baseline defaults (World upgrade icons at z=5, Popups/Dim at z=20/21, Tutorial elements at z=25 for ring, 28 for panel, 30 for hand) with dynamic container elevation (`z = Math.max(handZ, ringZ, panelZ)`) and expose per-element Z-Index inspector controls on all popups, world upgrade icons, and tutorial steps so elements can interleave cleanly without burying or overlapping each other.
- **Price Tag Plot-Oriented Transform in Circular/Radial Stage Studios**: When positioning unlock price tags over circular wedge plots, never apply fixed world-space offsets (`p.x + tagDx, p.y + tagDy`) as they distort and shift into neighbouring plots depending on the sector's angle, covering plants and upgrade icons of previous plots. Always transform tag coordinates into the plot's local frame using its orientation angle (`p.angle`), setting the canonical position to the left edge (tangential `+1.0 * (-sin a, cos a)`) and inward into the middle of the wedge (radial `-0.5 * (cos a, sin a)`). This keeps price tags perfectly aligned at the left edge and middle of every plot without ever obscuring previous plot assets.

## 13. Final report (short, in the user's language)

State what was delivered and where, how to open it, what was verified and how (command and counts), and the caveats the user must act on: network profiles verified only against mocks (name the low-confidence ones and the preview tool of each), size advisories, known gaps (no reverse export, Chromium only, no real second game on the Core if that is still true), assumptions, placeholder store URLs, and the hours spent per phase against the estimate in section 6. One or two sentences per point; do not recap the process.