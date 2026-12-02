# UI editor (module `uiedit`) and the UI document `studio-ui/1`

Extracted from the Jelly Cat Sort studio (`jelly-ui/1`; its documents migrate by format name). The tutorial engine of that game is not part of the Core.

## Pieces

| file | role |
|---|---|
| `src/shared/ui/doc.mjs` | schema: `UI_FORMAT`, `defaultUiDoc()`, `normalizeDoc(doc, base)`, `validateDoc`, `walkElements`, `findElement`, `docAssetPaths`, `resolveUiDoc(adapter, settings)`, `bindText`, `readPath` (pure, node + browser) |
| `src/shared/ui/ops.mjs` | pure editor operations: `patchElement` (per-aspect overrides), `clearResponsive`, `add/remove/duplicate/reorderElement`, `moveElementTo`, `moveIntoGroup`, `renameId`, `addAsset`, `assetKey`, `checkUpload` |
| `src/shared/ui/stage.mjs` | pure stage maths: `moveDrag`, `resizeDrag` (rotated frame, pivot-aware, Shift ratio), `rotateDrag` (Shift 15 deg), `HANDLES` |
| `src/shared/ui/runtime.js` | `createUi({container, doc, bank, onAction, editable})`: DOM + CSS transforms, canvas 9-slice, bars, texts, in / idle animations. The editor stage, the playtest and the ad use it |
| `src/playable/host.js` | `GenericPlayable._buildDocUi`: with `GameAdapter.ui` the document replaces the built-in tap hint / CTA / end card (kept hidden for the DOM contract); `settings.backgroundImage` behind a transparent canvas |
| `src/export/game-hooks.js` | `collectAssets` packs the document's bank images / fonts and the background image (missing ones are warnings) |
| `src/app/modules/uiedit/` | the editor dialog (`UiStudio.jsx`), WebP import (`webp.js`), strings `ue.*` (vi + en), CSS |

## Document

`{ format:'studio-ui/1', design:{w:1080,h:1920}, assets:{key: bank path | data URL}, fonts:{id:{family, src?, fallback?}}, nineSlice:{assetKey:[t,r,b,l]}, screens:{name:[element]} }`

Element: `id type(image|text|button|progress|group) name anchor(tl..br | [ax,ay]) pivot([px,py]) x y w h rot scale|scaleX/scaleY scaleMode(fit|fill|width|height) opacity visible locked`
`img | fill` (asset key or CSS colour) `radius`, text: `text font size color stroke strokeColor bold shadow`, `action(none|cta|retry|<custom>)`, `when` (scope path), progress: `bind frame fill inset`,
`anim:{in(none|pop|fade|slideDown|slideUp|zoom), delay, dur, idle(none|pulse|float|wiggle|tap|shine)}`, `responsive:{landscape|square: {layout fields}}`, `children` (group).
Layout: the pivot sits at the anchor point of the parent box + `(x, y) * u`, `u = min(viewW/1080, viewH/1920)` unless `scaleMode`. Aspect: portrait `h >= 1.1 w`, landscape `w > 1.1 h`, else square.
Text templates: `{texts.cta}` (Publish texts), `{time|time}` (play time mm:ss), `{key|pct}`, `{key|int}`; unknown / inherited paths render empty (no eval).

## Game hook

```js
GameAdapter.ui = {
  defaultDoc() { return { format: 'studio-ui/1', ... } },   // optional: the game's own default (else the generic one = the built-in screens)
  hud(snapshot, game) { return { progress: snapshot.done / snapshot.total, timer: snapshot.left } },   // optional: scope of texts / bars / when, every frame
  sample: { progress: 0.5, timer: 42 },                     // optional: what the editor stage shows
};
```
Screens the host drives: `hud` (always), `start` (until the first tap), `win` / `lose` (instead of the built-in end card, when not empty). Scope always has `texts time phase attempt canRetry`.
Actions: `cta` -> `cta('button')` (`'endcard'` on win / lose), `retry` -> `restart()`, any other -> `sim.input({type:'ui', action, id})`.

## Settings

`settings.uiDoc` (undefined = the default document), `settings.backgroundImage` (bank path or data URL; undefined = none), `settings.background` (colour). All undoable editor patches; validated by `validateSettings`.

## Editor

Command `uiedit.open` (Ctrl+Shift+U), top-bar button "UI", `uiedit.background`; hidden without `GameAdapter.ui`. Tabs: UI (aspect presets, screen picker, layers, add / import, stage, inspector), Background.
Stage toolbar (2026-12-01, U1 of `docs/UI_EDITOR_PLAN.md`): zoom out / in, the zoom as a multiple of the fitted size, **Fit**; Ctrl + wheel zooms around the cursor, middle button or Space + drag scrolls the stage; **Game shot** puts one frame of the running PlayTest tab behind the stage (view only, never saved). Layers: search, a type icon, eye, lock, double-click a name to rename, the column is resizable (drag its right edge, 200 to 520 px, saved in `localStorage`). With nothing selected the inspector shows the screen, its element count and the shortcuts.
U2 (2026-12-01): **multi-select** (Shift / Ctrl + click on the stage or in the layers, drag on empty space or over a LOCKED element = area select), a drag moves the whole selection and **snaps** the dragged element's edges / centre to the stage and the other elements (red guide lines, Alt = free), **Grid** (12 columns, view only), **align** left / centre / right / top / middle / bottom (one element: to the screen, several: to their bounds) and **distribute** (3+), **Ctrl+C / Ctrl+V** (also onto another screen, fresh ids), Delete / Ctrl+D / arrows act on the whole selection. A press takes the top-most UNLOCKED element under the pointer (a full-screen locked layer never swallows clicks). Pure maths: `src/app/modules/uiedit/align.mjs` (`tools/tests/uiedit_align_test.mjs`), browser: `tools/uiedit_u2_test.mjs`.
Stage: click selects, drag moves (Shift locks the axis), 8 handles resize (Shift keeps the ratio), knob rotates (Shift 15 deg); one undo step per drag. Keys: arrows (Shift x10), Delete, Ctrl+D, Esc, Ctrl+Z / Ctrl+Shift+Z.
Layers: top-most first, drag a row onto another (onto an empty group = into it), eye, up / down. In Landscape / Square, layout edits go to `responsive.<aspect>` ("Clear override").
Uploads become WebP data URLs (`> 300 KB` warns, `> 3 MB` refused).
Each image has a **9-slice** switch in the inspector: on, the document gets `nineSlice[assetKey] = [top, right, bottom, left]` (first borders: a quarter of the image's smaller side); the runtime keeps the borders at `slice * 0.5` px and shrinks them in proportion in a box smaller than they are (`nineRects` in `src/shared/ui/runtime.js`, tested in `ui_doc_test`).

## Tests

`node tools/tests/ui_doc_test.mjs` (schema, ops, stage maths, bindings, settings, export packing), `node tools/ui_runtime_test.mjs` (ad runtime), `node tools/uiedit_ui_test.mjs` (studio editor). On Windows set `CHROME_CHANNEL=msedge`.
