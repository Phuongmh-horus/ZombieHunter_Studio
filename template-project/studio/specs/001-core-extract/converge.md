# 001 STUDIO CORE EXTRACT - CONVERGE
Status: done 2026-10-06 (lead). Every number below comes from a command run on the final tree.

## Acceptance criteria
- AC1 PASS. `node tools/release.mjs build --no-install`: two production builds byte-identical, sha256 4fa4add3e5557c19..., 1,604,694 B (1.60 MB, limit 8 MB).
- AC2 PASS. `node tools/test_all.mjs` (full, including the slow suites) before the last doc and comment edits: 18 of 19 suites green in 466 s, the 19th (release) failed only because this file was a placeholder. Counts: adapter 68/68, build 9/9, publish 51/51, rng 7/7, strings 243/243, shell-dev 20/20, studio-renderer 10/10, publish-ui 52/52, networks-static 1463/1463, networks-adapters 87 scenarios (581 checks), export-unit pass, perf-game, regress-editor 9 hashes, regress-game 27 hashes, networks-entry 4/4 (28 checks), export-e2e pass (277 s).
- AC3 PASS. `node build/export-cli.mjs --all --json`: 45 reports ok (15 networks x 3 stages), about 477 KB html and 139 KB zips, only the iOS placeholder store URL warning.
- AC4 PASS. `node tools/studio_shell_test.mjs dist/TemplateProject.html`: 20/20, zero console errors.
- AC5 PARTIAL, by decision. No reference game names in code. Remaining coupling (docs/NEW_GAME.md section 7): Publish ad-balance knobs (GAME_KNOBS, GAME_SCHEMA, fallbackLength, AdTab fields) carry the reference economy keys, playtest.js and perf_game.mjs pass reference bot options, the carried-over docs name the reference game.
- AC6 PASS. `node tools/new_game.mjs sample-game "Sample Game"`: 135 files copied, 28 renamed, builds SampleGame.html (1.60 MB), no old tokens in code.

## Decoupled in this feature
Picking, selection, layers, drag-and-drop and ghost placement of the base viewport are now optional GameAdapter hooks (pick, pickStack, pickRect, itemsRect, hasItem, dropMime, renderer layers and previewItem); selection kinds are game-defined.

## Not done / not proven
- A real second game has not been built on the Core; only the starter and the mock game run on it.
- The Gold Grinder editor modules (viewport tools, inspector, workspace, analysis, generator) are not in the Core.
- The 5 h estimate for a new game on the Core is not measured.
- Chromium with software WebGL only; no network preview tool was used.
