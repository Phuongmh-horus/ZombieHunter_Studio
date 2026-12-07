# Scene Editor (module `scene`)

A second view of the level over the Core viewport: a **2D** view (the three planes Front / Top / Side of the 3D scene, not a sprite editor) and a **3D** view (perspective or iso) with Unity-style navigation, selection, move / rotate / scale gizmos, snapping, shading modes, a Hierarchy, the game camera frustum and the game's own gizmos. Source: `src/app/modules/scene`. It needs the optional adapter seam `scene` (below); without it the module hides: no mode switch, no commands, no canvas.

## 1. What the user sees
- **Mode switch** `Flat | 2D | 3D` (a chip in the top right of the viewport in Flat; the first item of the Scene toolbar otherwise). Flat is the Core viewport, untouched. 2D / 3D mount a second three.js canvas over it. The canvas (and its WebGL context) exists only while a scene mode shows: going back to Flat disposes it, the camera is kept (`store.js` `cams`).
- **2D planes** (Front: X right / Y up, Top: X right / Z up, Side: Z right / Y up) are orthographic views locked to that plane; the move gizmo shows the two axes of the plane.
- **3D** perspective or Iso (click the label under the view cube).
- **Toolbar**: shading (shaded / wire / both), Gizmos menu, the camera buttons (look through the game camera, set the game camera from this view, Link), pivot / center, global / local, snap (move step, rotate step, "always"), Hierarchy toggle, shortcuts, **PlayTest** (opens the PlayTest tab of the Playtest module, left dock; shown when the command `playtest.tab` exists).
- **Hierarchy** (left of the view, `data-sc=hierarchy`; drag its right edge to resize, 160 to 560 px, double-click resets 248 px, saved as `hierW`): the entries grouped by `group`, search, click / Ctrl / Shift selection, double-click frames, the eye hides an entry in the view only (never saved), a red dot for an issue the game flags. There is no separate dock tab: it exists where the Scene exists.

## 2. Navigation and keys
The shortcuts of this section (and every other editor shortcut except `Esc` / `F5`) are paused after a click inside a PlayTest frame, so the game gets W A S D; click anywhere else to get them back (`docs/PLAYTEST.md`).

| Input | Action |
|---|---|
| Right drag | look around (3D) / pan (2D); with **W A S D Q E** held: fly (Shift = faster) |
| Alt + left drag | orbit the pivot (3D) |
| Middle drag, hand tool + left drag | pan |
| Wheel | zoom (2D zooms around the cursor) |
| Double-click an entry | select and frame it |
| View cube (top right of 3D) | snap the view to an axis; the label toggles Persp / Iso |
| Click / Shift / Ctrl | select / add / toggle; drag on empty space = box select |
| Drag an entry (move tool) | move it on the view plane (3D: the horizontal plane through the grab point) |
| Gizmo handles | move / rotate / scale; **Ctrl** snaps (move step 0.1 / 0.25 / 0.5 / 1 m, rotate 5 / 15 / 45 / 90 deg) |
| **Q W E R** | hand / move / rotate / scale |
| **F** | frame the selection (the whole level when nothing is selected) |

**Key conflicts with the Core.** The Core binds `w` (fit width), `f` (fit level) and `1` (game zoom). The shell runs the first command whose `when()` is true, in `order`; the scene commands have `order: 1` and `when: sceneOn`, so `w` and `f` mean "move tool" and "frame" only while a scene mode shows and are the Core's again in Flat. `q`, `e`, `r` are free in the Core. While the right button is held `scene.tool.*` stay "on" but do nothing, so W does not reach the Core's `w`. The module does not claim `1 / 2 / 3`: a game with its own use of them (a Spawn Mode, hold-to-pick lists) registers its commands with a `when` (the Core's `view.gameZoom` can be replaced the same way). `tools/scene_ui_test.mjs` checks who owns each key in Flat and in 3D.

## 3. Undo
Every edit is ONE undo step: a gizmo or body drag calls `scene.transformEntry` many times while the pointer moves (`editor.changed()`, no history) and records one `editor.commit` on release (`edit.js` `EditSession`; undo / redo replay the start / end patches through `transformEntry`). A palette drop snapshots the level before / after (`dropEntry`). Selection is pruned after an undo through `adapter.hasItem` when the game provides it.

## 4. The seam: `GameAdapter.scene` (optional, `src/shared/game-adapter.mjs`)
```js
scene: {
  entries(level) -> [{ kind, id, label, group?, pos:[x,y,z], rot?:[x,y,z], scale?:[x,y,z], size?:[w,h,d], offset?:[x,y,z], scalable?, icon?, color? }],
  transformEntry(level, key, patch:{ pos?, rot?, scale? }),     // edits `level` IN PLACE; key = `${kind}:${id}`
  sceneRenderer?(ctx) -> Renderer,                              // default: adapter.createRenderer({ ...ctx, mode:'scene' })
  gizmos?: [{ id, label, default?, create({ THREE, editor }) -> { object?, update?(level, entries), draw?(g2d, { project(p) -> [sx, sy, depth] }), dispose? } }],
  hierarchy?: { issues?(level) -> Map|object key -> text },
  settingsAffectsScene?: string[],                              // settings path prefixes that re-create the scene renderer
  groundY?: number,                                             // height of the 3D grid (0)
  dropMime?, drop?(level, data, point:[x,y,z], { normal, hit }) -> key | null,
}
```
- Space: Unity world (x right, y up, z forward, left handed, Euler degrees Z X Y). The module converts to three with `(x, y, -z)` (`scene_math.mjs`); a scene renderer places objects the same way.
- `collapsed: true` on an entry (2026-12-02): its group starts folded in the Hierarchy (Zombie Hunter's "Điểm đường đi" group of waypoints); the user's open / close choice wins afterwards.
- Zombie Hunter entry kinds (2026-12-02): `reward`, `spawn`, `waypoint`, `player` and **`light`** (group "Ánh sáng": a movable realtime point light, `level.lighting.lights[id-1]`; moving writes its `pos`; `GameAdapter.scene.addLight(level)` adds one, `remove` / `duplicate` handle it). It lights only the dynamic objects (zombies, gun, pickups): the map's own lights are baked into its lightmaps. See ADR 0011.
- `size` is the local box (default 1 m) used for outlines, box select and framing, `scale` multiplies it, `offset` moves its centre from `pos`. `scalable: false` leaves the entry out of the scale tool.
- **Renderer in mode `'scene'`**: `createRenderer({ THREE, scene, camera, bank, settings, mode:'scene' })` builds into `ctx.scene` (the view's `world` group). `setLevel(compiled, { level, entries })` (the second argument is new, optional): put each entry's root object under `ctx.scene` with `userData.sceneKey = 'kind:id'`: picking, hiding and wire shading work on those roots. Optional: `update(dt)`, `setSceneryVisible(on)` (adds a "scenery" toggle), `gameCamera() -> Cam` (see Camera). Without a scene renderer (it returns `null`) the view draws the entries as boxes, so selection and the gizmos still work.
- **Game camera preview** (2026-12-01, `docs/adr/0004`): a 9:16 box in the corner of the view renders the world through the game camera (Gizmos menu toggles it, saved as `camPreview`); a scene renderer marks helper objects `userData.editorOnly = true` to keep them out of it. Clicking it reveals the PlayTest tab and emits `playtest.device` (device mode, `docs/PLAYTEST.md`).
- **Gizmos** replace what a game used to hard-code (spawn point, kill plane, colliders, stacking errors): `object` is added to the view (three space), `update` runs on every level change, `draw` on the 2D overlay of every frame; the Gizmos menu toggles them by `id` (default from `default`).
- **hierarchy.issues** puts a red dot in the Hierarchy, a red outline and a badge in the view, and the text in the status line.
- **settingsAffectsScene**: settings edits whose path starts with one of the prefixes (and `modelDetail` / `modelGlobal`, a full settings reload, the `assetfx` topic) re-create the scene renderer. Other edits only refresh the frustum.
- **dropMime / drop**: dragging a library card (`dataTransfer` of that mime type; JSON when it parses) over the view shows a marker on the surface under the pointer (first entry hit, else the ground plane / the 2D view plane); dropping calls `drop(level, data, point, info)`, which adds the entry to the level in place and returns its key; the module records the undo step and selects it.

## 5. Camera <-> scene (with the Properties module)
With `adapter.camera.readOnly` (2026-12-01, `docs/adr/0002`) only **Look through the game camera** and the frustum stay; Set and Link are hidden and their commands off.
The game camera is the Properties module's `Cam` (`properties/camera.mjs`, `adapter.camera`; settings first, else the scene renderer's `gameCamera()`). The Scene draws its frustum (`Gizmos > Game camera frustum`) and offers, when `adapter.camera` exists:
- **Look through the game camera** (`scene.align`, service `alignGameCamera()`): the 3D view takes its pose and FOV (opens 3D when needed).
- **Set the game camera from this view** (`scene.setCamera`, service `setGameCamera()`): ONE undo step through `camToSettings` (service `viewAsGameCamera()` returns the `Cam`, `null` outside the 3D perspective view).
- **Link** (`S.link`): (a) while the user navigates the 3D perspective view the game camera follows (position and rotation only; projection, FOV, near / far stay), throttled to 80 ms; a whole navigation burst (a drag, or wheel / fly ended by 350 ms of rest) is ONE undo step; (b) when the camera changes by any other way (Properties, undo) the view follows it, keeping its distance, and takes its FOV. Turning Link on first moves the view to the camera, never the camera to the view. Link works in the 3D perspective view only.

### 5b. Video editor cameras in the Scene (role `ve`)
In the VE role the Scene draws **every camera of the video editor's list** (one per PlayTest tab), not only the project camera (`camlist.js` `sceneCams`). Outside the VE role, or without `adapter.camera`, it is the single project camera as before.
- **Shape**: orthographic = a box of the real `orthSize` x aspect, perspective = a pyramid to its real far plane; each also draws its **footprint** on the ground plane (`groundY`), left out when a corner never reaches the ground. Each camera has a dot and a name.
- **Select**: click the dot or the name (`selectSceneCam` -> `ve.camApi.select`); the Move / Rotate gizmo then writes straight to that camera (`setSceneCam` -> `ve.camApi.set`, stored without the scene origin, `camera.sceneOrigin`). The project camera in the list is shown but not editable here.
- **No own values**: a list camera without its own values follows the project camera.
- **Reset** of a VE camera (Video editor) writes the game's own config camera (`adapter.camera.defaults`), not "remove the override".
- Service `ve.camApi` (provided by the `videoeditor` module): `{ list() -> [{ id, name, cam }], set(id, cam), select(id), selected() }`.
- Dragging a body or a gizmo does not rebuild the gizmo objects or recompute the issue list every frame: they refresh only when the data changed.

## 6. Storage and services
- `localStorage` `templateproject.scene.v1`: mode, plane, tool, shading, iso, pivot, space, snap, gizmo toggles, hierarchy, link. Hidden entries and the camera are not saved. Topic `scene` announces a change.
- Services (`editor.service('scene')`): `view()`, `state`, `set(patch)`, `frame(items?)`, `viewAsGameCamera()`, `alignGameCamera()`, `setGameCamera()`.
- Commands (group `view`, roles `ve, ua, dev`): `scene.mode.flat|2d|3d`, `scene.plane.front|top|side`, `scene.tool.hand|move|rotate|scale` (Q W E R), `scene.frame` (F), `scene.help`, `scene.hier`, `scene.align`, `scene.setCamera`, `scene.link`.

## 7. Tests
- `tools/tests/scene_math_test.mjs` (node): Unity <-> three, the view basis against the Unity Euler convention, navigation, framing, snapping, transform patches, bounds, view <-> camera round trip.
- `tools/tests/adapter_test.mjs`: the optional `scene` members of an adapter (entries, transformEntry, drop, gizmos, scene-mode renderer in node).
- `tools/scene_ui_test.mjs` (browser, mock game): modes and the single WebGL context, selection, gizmos and body drag (one undo step each), planes, navigation, shading, gizmos, `settingsAffectsScene`, Hierarchy, camera link, drop, key ownership, the PlayTest button, and the module hiding without the seam. The mock (`src/game-mock/index.js`) implements the seam with five props kept in `level.Scene3D` (the defaults are copied into the level on the first edit).

## 8. Known limits
- The module reads positions, rotations and scales; how a game turns `scale` into its own fields (a table's width / length) is its `transformEntry`.
- Context menu, "drop to the surface below", copy / paste and delete stay game commands.
- With a selection, a handle of the gizmo can sit over another entry: the gizmo takes the press, like in Unity.

### Selectable follow camera and Auto Update

An adapter may opt into a selectable `camera:game` entry with `camera.sceneOrigin(level) -> [x,y,z]`. Return the follow target in Unity world coordinates (or `[0,0,0]` for an absolute camera). Scene transforms and Align/Set/Link convert between world pose and the stored camera offset; the camera mapping stores all supported Euler components. Move/Rotate use the existing scene undo session and project settings persistence.

The Scene toolbar Auto Update toggle defaults to enabled each session. Disabling cancels queued PlayTest rebuilds and suspends level, asset and settings updates, including live settings. Re-enabling rebuilds dirty previews once. Explicit restart remains available.

## RealTime Update and Auto Update

The Scene toolbar has two independent controls. **RealTime Update** defaults off; it runs an isolated fixed-step simulation (20 ms, bounded frame catch-up), passing snapshots to `sceneRenderer.update(dt, snapshot)`. Renderer context includes `realtime: true` so games can replace authored spawn visuals with runtime actors. It uses the export settings and cloned compiled data, without modifying the authored level, history, or exported settings. Turning it off rebuilds the static editor view. Switching to Flat disposes Scene playback; reopening starts a fresh preview. Level edits or renderer rebuilds restart the preview. When the primary PlayTest tab is running, Scene draws its snapshots, including player input and progress. Without that tab it advances its own isolated preview. The optional `playtest.runtime()` service supplies this source; Scene also works without the PlayTest module.

**Auto Update** defaults on and controls automatic PlayTest rebuilds and live settings. Off holds the current PlayTest; on applies pending changes once. These controls are Studio preferences. Game-specific highlights belong in the game's Scene renderer.
