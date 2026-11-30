# 001 PLAN
Authority: spec.md. Decisions:
- **Q1 prune from a copy, do not rewrite.** Copy the reference tree, delete game directories, fix what the build and the suites report. Reason: the generic files were already tested; the build is the oracle of what is still coupled.
- **Q2 `src/game/` = the starter game** (the mock game promoted to a real, documented starter); `src/game-mock/` stays as the fixture the exporter/network tests use.
- **Q3 editor modules**: Core keeps shell, core, ui, base viewport (pan/zoom/fit/playtest via adapter.createRenderer), Publish. Gold Grinder tools/inspector/workspace/analysis/generator are NOT in the Core; docs/NEW_GAME.md says how to register panels/tools (EDITOR_CONTRACT).
- **Q4 config**: studio.config.json read by build, persist.js, export-cli, release.
## Files
| area | change |
| src/game/* | starter game |
| src/app/modules/index.js | publish only |
| src/app/viewport/* | drop machine files, keep core/hit/playtest/ViewportPanel |
| data/ | 3 sample stages + rules.json, machines.json (starter format) |
| tools/new_game.mjs, docs/NEW_GAME.md | new |
## Risks
Hidden coupling found only at build time -> iterate build; i18n strings of removed modules -> string suite.
