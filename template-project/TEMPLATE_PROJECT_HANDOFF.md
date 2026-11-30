# Phase V1-3 Handoff — StudioCore-derived TemplateProject Frame

> Project: `Research_ToolPLA`  
> Delivery: `dist/v1/template-project`  
> Date: 2026-10-09  
> Status: `ready-for-review`

## Delivered outcome

Phase V1-3 now inherits the real StudioCore product architecture. The generated
`studio/` tree owns editor/runtime/export behavior; the outer package owns only
Pipeline orchestration, normalized evidence and review gates.

The earlier synthetic `build/playable.js` path has been removed. Pipeline
validation, build and export now converge on the same native starter adapter and
level inside `studio/`.

## Implementation

- Generated 134 files with StudioCore's official `tools/new_game.mjs` command;
  30 branding replacements produced the `Template Project` identity.
- Installed the derived tree from its lockfile: 11 packages, 0 vulnerabilities.
- Fixed StudioCore's Windows file-URL conversion at the source-of-truth using
  Node `pathToFileURL`, synchronized it into the derived tree, and added a
  3-check regression suite.
- Added byte-identical lineage checks for editor core, viewport core,
  GameAdapter registry, playable entry, exporter, export CLI and runtime.
- Replaced synthetic build/export handlers with invocations of the inherited
  StudioCore builder and exporter.
- Normalized StudioCore `validateLevel` output into Pipeline
  `ValidationFinding` records.
- Stage 8 now emits `studio-editor-html`; Stage 9 emits `playable-html` and
  `export-job`.

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| TemplateProject suite | PASS, 14/14 | `npm test` |
| StudioCore Windows URL regression | PASS, 3/3 in source and derived tree | `tools/tests/path_url_test.mjs` |
| Derived StudioCore adapter | PASS, 68/68 | `studio/tools/tests/adapter_test.mjs` |
| Inventory and native adapter validation | `candidate-pass` | `build/validation-report.json` |
| Real inherited editor build | PASS, 1,604,805 bytes | `build/TemplateProject.html` |
| Editor SHA-256 | PASS | `3ae4cc7377fe0adbdcd87c59ea3af2d2e5c2481c92496851ad446622f581720e` |
| Real generic playable export | PASS, 488,709 bytes | `build/export/TemplateProject.html` |
| Playable SHA-256 | PASS | `eb55ff4e397253284d07a7833f2282a1eb64e923b71fba491236ea6d04b387a5` |
| Aligned Pipeline run | `candidate`, stages 7/8/9 complete | `build/pipeline-runs/runs/template-project-v1-3-studiocore-aligned/` |
| Editor browser smoke | PASS, title correct, 2 canvas, clean console | `build/browser-smoke-result.json` |
| Playable browser smoke | PASS, title correct, 1 canvas, clean console | `build/browser-smoke-result.json` |
| Pipeline v1 suite | PASS, 12/12 | `npm --prefix ../pipeline test` from `dist/v1` |
| Workflow v1 suite | PASS, 11/11 | `node ../workflow/tests/run-tests.mjs` from `dist/v1` |

## Evidence classification

- StudioCore inheritance and static lineage: `pass`.
- Native adapter validation: `candidate-pass`.
- Real local editor build and generic-profile export: `pass`.
- Local browser load/render/console smoke: `pass`.
- Visual parity against a production game: `not-assessed`.
- Foreign-shape proof: `not-executed`.
- Official network preview/acceptance: `not-tested`.
- Production promotion: `not-authorized`.

## Remaining gates

This closes the architecture mismatch raised during V1-3: TemplateProject no
longer has an independent runtime/build architecture. It does not close the
deferred-but-mandatory foreign-shape gate. The next authorized step is the A6
Turn-Gated Conduit proof, followed by A7 review and explicit G3 Human approval.
