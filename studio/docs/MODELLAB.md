# MODELLAB - mesh detail in the studio

Module `src/app/modules/modellab` (dock panel "Model", bottom band, role Dev; command `modellab.open`, top-bar button "Model", `Ctrl+Shift+M`). It has the same shape as the Assets panel ([ASSETS.md](ASSETS.md)): a list on the left, **one global setting** for every model on top of the right pane, and an **own setting** per model below it. Only games that declare `GameAdapter.modelOptimize` get the panel.

## What it does
- **List**: the game's models (`modelOptimize.models`) with triangles after the reduction and the detail share; filter by kind and name; "only models this stage uses" (the files of `adapter.assetManifest`, on by default in server mode; an empty answer counts as "unknown" = every model). A lit dot = own setting, a blue ring = follows the global setting. The list is worked out in small chunks, so a long list (a global fit over every map) never freezes the panel; the picked model is always exact at once.
- **Layout**: in a wide pane the global box and the model editor sit **side by side** (container query, >= 760 px); in a narrow pane they stack (global on top) and picking a model scrolls its editor into view. The compare view is sized to the default dock (about 30 % of the window, 104..260 px) so it and the slider / presets stay on screen together; a taller dock gets a taller view.
- **Global box** (`settings.modelGlobal`): presets Original / Balanced 75 % / Small 50 % / Tiny 25 % / **Fit to budget**, a detail slider, **Compare before / after** (triangles, bytes and models over budget for the whole set, nothing written), **Apply to all** (one undo step), **Undo** (steps back through the global values applied in this session), Discard. A preset is a draft until applied.
- **Fit to budget** (`{ fit: 'budget' }`): per model the smallest reduction that brings it under the triangle budget of its kind (`modelOptimize.budgets`, for Zombie Hunter zombie 6000 / weapon 8000 / pickup 4000 / map 12000). The plain ratio is the first guess and is corrected up to 4 times from the measured result (`fitDetail`); a model already in budget is untouched, the floor is 10 % (a model still over budget there is reported, not destroyed: the before / after check lists it), a kind without a budget is untouched. Measured on the real data (2026-12-04): of 77 meshes only the carbine arm (13,700 tris) and the LMG arm (9,816) are over budget; fit takes both to 8,000 with no correction step in about 0.2 s, and the level 3 build shrinks by 15.8 KB.
- **Own setting** (`settings.modelDetail[id]`, unchanged): slider + 100/75/50/25/10 % presets, original | reduced side by side in one camera (drag to orbit), triangles / vertices / bytes before -> after, budget and its status (ok / close / OVER). An own entry **wins over the global one**; an own `1` under a global setting means "this model stays at full detail". "Follow the global setting" drops the own entry.

## Where it is stored and applied
- `settings.modelGlobal` applies across the Studio, with a shipped default of `{ detail: 0.75 }`. Applying a change is undoable and stores it in the browser. The local server also writes it to `src/app/core/studio-defaults.json` for the next build.
- `settings.modelDetail = { [id]: 0.05..1 }` holds per-model overrides in the project. The exporter uses both settings to prepare asset bytes and strips the editor fields from the runtime configuration.
- The bytes are **not rewritten in the bank** (unlike images / audio): `bankForExport` (Publish, batch export, Optimize measurement, CLI) and `bankForPlaytest` (Play, Scene view) reduce at use time from `planDetail()` = own entries + global setting over `modelOptimize.models`, from the baseline bytes every time (no cumulative loss). The same module gives the preview, the export and the Optimize numbers.
- The reduction cache holds 256 entries keyed by content hash, detail, algorithm and codec; the fit cache another 256 keyed by content hash and target.
- The Optimize panel opens a mesh here through `selectModel(id)` (the service `modellab.open(id)`), the same way it opens a file in the Assets panel.
- The Optimize tab (`detailOf`, `applyDetail`) reads / writes the same settings; its **Quality** preset also clears `modelGlobal`. Its numbers stay the exporter's real bytes.

## Limits
- Triangle count only: bones, animation frames and textures are not changed by this panel (textures: the Assets panel).
- Fit to budget uses **triangle** budgets; the `bytes` budget of a kind is shown and judged but not fitted.
- The command-line exporter applies `modelDetail` and `modelGlobal` from `--settings` while reading the bank bytes. A global setting needs the model list: the game's `modelOptimize.models()` (Zombie Hunter reads `gameplay/meshes.json` from the bank when the studio has not replaced it with the imported list; without any `models()` a global setting has nothing to apply to and is skipped). Checked: `--settings` with `{"modelGlobal":{"detail":0.5}}` takes the level 1 build from 4,994,492 to 4,844,287 bytes.
- A browser without WebAssembly shows a warning and keeps full detail; the export then packs the original bytes.

## Files
`index.js` (register: panel, command, top-bar, service `modellab`), `fx.js` (state helpers, `setDetail` / `setGlobal` / `resetModel`, `measureGlobal`, `selectModel` for the Optimize panel), `ModelLab.jsx`, `modellab.css`, `strings.js` (`ml.*`, `panel.modellab`); core `src/shared/modelopt/index.js` (`planDetail`, `fitDetail`, `globalDetail`, `cleanGlobal`, `detailEntry`, `GLOBAL_PRESETS`).

## Tests
`node tools/tests/modelopt_test.mjs` (global detail, own wins, own 1, fit to budget, determinism, export bytes, playtest bank = export bytes), `node tools/tests/optimize_test.mjs`, `node tools/modellab_ui_test.mjs` (panel, compare, global box apply / undo / own entry / reset), `node tools/tests/zmesh_modelopt_test.mjs` (the real `.zmesh` codec).
