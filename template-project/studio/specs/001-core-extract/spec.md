# 001 STUDIO CORE EXTRACT - SPECIFY
Status: v1, 2026-10-06 (lead). Authority: Gold Grinder Studio source (delivered 2026-10-05), docs/EDITOR_CONTRACT.md section 7 (GameAdapter).
## Problem
A new game currently starts from the full Gold Grinder Studio tree (433 files, ~50k lines of code excluding generated files) and the first hours go into scaffolding: removing game files, re-pointing imports, getting the generic suites green on a mock. Measured on the reference build: the scaffold/export/networks/harness/release track is 2 of the agents and the shared 2 cores are the bottleneck.
## Requirements
- R1 Core = the part of the studio that does not know the game: build, exporter, 15 network profiles + adapters + mocks, Publish module, shell/core/ui, base viewport, harness, generic suites, release gate, AssetBank, game-mock.
- R2 One registration point: `src/game/index.js` registers the GameAdapter. A new game replaces ONLY `src/game/*`, `data/`, optional editor modules. Nothing in build/, src/export, src/playable, src/app/{core,shell,ui} names the game.
- R3 Branding (id, name, project extension, IndexedDB name, output file name) comes from one file `studio.config.json`.
- R4 The starter game (`src/game/`) is runnable: the studio boots, opens sample stages, plays them, exports 15 networks.
- R5 No Gold Grinder code, data, strings, or file names remain (grep proof).
- R6 `node tools/new_game.mjs <id> "<Name>"` renames the Core into a new game project (config + package.json + docs titles).
- R7 Gold Grinder Studio as delivered is NOT touched.
## Acceptance criteria
- AC1 `node build/build.mjs --quiet` exits 0 twice with the same sha256 (output dist/<Name>.html).
- AC2 `node tools/test_all.mjs --fast` ALL GREEN (suites kept in the Core).
- AC3 `node build/export-cli.mjs --all --game real` exports every profile of the starter game, report ok on each.
- AC4 `tools/studio_shell_test.mjs dist/<Name>.html` passes: boots, zero console errors, a level opens and plays, Publish tab exports.
- AC5 `grep -rli "gold.grinder\|machine" src build tools pipeline --include=*.js --include=*.mjs --include=*.jsx` shows only generic uses of the word (state machine, "the machine has 2 cores", MRAID quotes) and the optional planck build recipe; the docs carried over from the reference may name the reference game (stated in their header). Known remaining coupling is listed in docs/NEW_GAME.md section 7.
- AC6 `node tools/new_game.mjs` on a copy produces a project that builds (AC1) with the new name.
## Out of scope
Making the Gold Grinder editor modules (viewport tools, inspector, workspace, analysis, generator) game-agnostic: they stay in the reference, Core ships hooks + docs (docs/NEW_GAME.md).
## Open questions (plan.md)
Which base-viewport files are game-free; what data the starter needs.
