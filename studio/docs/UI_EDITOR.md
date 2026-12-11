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
`anim:{in(none|pop|fade|slideDown|slideUp|zoom), delay, dur, idle(none|pulse|float|wiggle|tap|shine|blink)}`, `safe` (top-level only, 2026-12-02: anchor inside the device safe area = `env(safe-area-inset-*)`, overridden by the CSS variables `--su-safe-top|right|bottom|left` of a studio frame; no insets = the old layout; inert where the page has no `viewport-fit=cover`, e.g. the Mintegral viewport), `responsive:{landscape|square: {layout fields}}`, `children` (group).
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
Screens the host drives: `hud` (always), `start` (until the first tap), `win` / `lose` (instead of the built-in end card, when not empty). `loading` (2026-12-02, `src/playable/loading.js`): drawn over the CSS boot element `#pl-boot` before the asset pack is unzipped, so it can only use colours, text, animations and images stored in the document (data URLs); bank images are not readable yet and are skipped. An empty `loading` screen (the generic default) mounts nothing and the plain spinner stays. Zombie Hunter's default has the game name and a blinking `LOADING...` and no background element, so the boot colour or the Publish poster stays visible. The studio PlayTest does not boot through `entry.js`: check the page in the UI editor or in an export. Scope always has `texts time phase attempt canRetry`.
A `cta` action emits `button` during play and `endcard` on the win or lose screen. Clicking the end-card background also emits `endcard`. The `retry` action restarts the playable. Other actions go to `sim.input({type:'ui', action, id})`.

## Settings

`settings.uiDoc` (undefined = the default document), `settings.backgroundImage` (bank path or data URL; undefined = none), `settings.background` (colour). All undoable editor patches; validated by `validateSettings`.

## Editor

Command `uiedit.open` (Ctrl+Shift+U), top-bar button "UI", `uiedit.background`; hidden without `GameAdapter.ui`. Tabs: UI (aspect presets, screen picker, layers, add / import, stage, inspector), Background.
Stage toolbar (2026-12-01, U1 of `docs/UI_EDITOR_PLAN.md`): zoom out / in, the zoom as a multiple of the fitted size, **Fit**; Ctrl + wheel zooms around the cursor, middle button or Space + drag scrolls the stage; **Game shot** puts one frame of the running PlayTest tab behind the stage (view only, never saved). Layers: search, a type icon, eye, lock, double-click a name to rename, the column is resizable (drag its right edge, 200 to 520 px, saved in `localStorage`). With nothing selected the inspector shows the screen, its element count and the shortcuts.
U2 (2026-12-01): **multi-select** (Shift / Ctrl + click on the stage or in the layers, drag on empty space or over a LOCKED element = area select), a drag moves the whole selection and **snaps** the dragged element's edges / centre to the stage and the other elements (red guide lines, Alt = free), **Grid** (12 columns, view only), **align** left / centre / right / top / middle / bottom (one element: to the screen, several: to their bounds) and **distribute** (3+), **Ctrl+C / Ctrl+V** (also onto another screen, fresh ids), Delete / Ctrl+D / arrows act on the whole selection. A press takes the top-most UNLOCKED element under the pointer (a full-screen locked layer never swallows clicks). Pure maths: `src/app/modules/uiedit/align.mjs` (`tools/tests/uiedit_align_test.mjs`), browser: `tools/uiedit_u2_test.mjs`.
U3 (2026-12-02): the stage bar has a **device** picker (`playtest/devices.mjs`) + rotate: the stage takes the device aspect (edits go to the matching responsive layout), draws the cutout and the safe area, and feeds the device insets to the runtime so `safe` elements move as on the device. Inspector: **Safe area** toggle on top-level elements. Zombie Hunter's default HUD marks every edge / corner element `safe`. Test: `tools/ui_safe_test.mjs`.
U4 (2026-12-02): image fields show a **thumbnail** and a **Choose image** grid of every asset of the document; the stage bar has **Replay animation** (enter animations of the screen) and **Preview values** (view only, never saved): the game's `ui.preview` controls (`[{ key, type: 'range'|'bool', min?, max?, step?, default? }]`) feed fake values (health, tutorial / button states) to the stage; **Apply visibility conditions** makes `when` hide elements like in the game (scope key `__applyWhen`, honoured by the runtime in editor mode only). New idle animation `blink` (opacity 1 -> 0.18). Test: `tools/playable_ui_test.mjs`.
Pages (2026-12-02): the page picker names **Win screen (end card)**, **Lose screen (end card)** and **Loading (before the game)**, and each page shows a one-line explanation under the picker; the HUD stays under the start / end card pages, the loading page is shown alone (with a warning when it uses images of the asset pack). Tests: `tools/tests/uiedit_pages_test.mjs`, `tools/tests/zh_loading_test.mjs` (exported playable).
Stage: click selects, drag moves (Shift locks the axis), 8 handles resize (Shift keeps the ratio), knob rotates (Shift 15 deg); one undo step per drag. Keys: arrows (Shift x10), Delete, Ctrl+D, Esc, Ctrl+Z / Ctrl+Shift+Z.
Layers: top-most first, drag a row onto another (onto an empty group = into it), eye, up / down. In Landscape / Square, layout edits go to `responsive.<aspect>` ("Clear override").
Uploads become WebP data URLs (`> 300 KB` warns, `> 3 MB` refused).
Each image has a **9-slice** switch in the inspector: on, the document gets `nineSlice[assetKey] = [top, right, bottom, left]` (first borders: a quarter of the image's smaller side); the runtime keeps the borders at `slice * 0.5` px and shrinks them in proportion in a box smaller than they are (`nineRects` in `src/shared/ui/runtime.js`, tested in `ui_doc_test`).

## Tests

`node tools/tests/ui_doc_test.mjs` (schema, ops, stage maths, bindings, settings, export packing), `node tools/ui_runtime_test.mjs` (ad runtime), `node tools/uiedit_ui_test.mjs` (studio editor). On Windows set `CHROME_CHANNEL=msedge`.
