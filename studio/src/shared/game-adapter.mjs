// GameAdapter: the ONLY seam between the generic studio (shell, viewport, analysis host, exporter, playable entry) and the game (your game).
// Owner of this file: A5 SCAFFOLD. The game-specific modules (src/shared/level, src/shared/sim, src/runtime, src/engine/world) are written by other
// agents and registered with `registerGameAdapter({...})` from `src/game/index.js` (created by the lead / feature 006-007; imported by main.jsx and
// src/playable/entry.js). Until then a PLACEHOLDER adapter keeps the studio bootable.  Pure ES module: no DOM, no Node APIs.
//
// Required methods (exact contract; who calls what, when: docs/EDITOR_CONTRACT.md section 7)
//   compileLevel(levelJson, opts?)            -> CompiledLevel   pure + deterministic, never mutates its input. Must contain at least
//                                                                 { id, cols, rows, cell, bounds:{minX,maxX,minY,maxY} (or minx..) } plus game fields. Called by the editor on every
//                                                                 level change (cached by editor.rev), by the exporter once per export, by the playable once per boot.
//   createSim(compiled, { seed, options })    -> Sim             fixed step 0.02 s (STEP). Sim = { step(dt), time:number, done:boolean, result:'won'|'lost'|null,
//                                                                 snapshot()  (plain data for the renderer), digest():string, input?(evt), setBot?(p), forceEnd?(win) }.
//                                                                 Seeded RNG only (src/shared/rng.mjs). No DOM, no THREE: runs in workers (analysis) and in the playable.
//   createRenderer(ctx)                       -> Renderer | null ctx = { THREE, scene, camera, bank, settings, mode:'edit'|'playtest'|'playable'|'scene' } ('scene': the Scene Editor's own canvas, see `scene` below).
//                                                                 Renderer = { setLevel(compiled) (may be async), update(dt, snapshot|null), resize?(w,h), camera?, dispose() }.
//                                                                 It only adds objects to ctx.scene (the host owns canvas, loop, GL context; the editor viewport keeps its own camera).
//                                                                 null = no renderer yet: the editor draws its placeholder grid, the playable host has nothing to show.
//   assetManifest(compiled, settings?, { bank, prune }) -> { files:string[], replace?:{path: object|string|Uint8Array}, missing?:[{kind,id,why,fatal?,code?}],
//                                                                 warnings?:[{code,message}], reasons?:{path:string} }   (may be async)
//                                                                 files = every bank path the level needs (the exporter packs exactly these, sorted); replace = pruned replacement
//                                                                 content for some of them; missing = needed but not found (fatal unless fatal:false).
// Optional methods (the shell falls back when absent)
//   parseLevel(jsonOrText) -> object             validateLevel(json, opts?) -> { ok, errors:[{code,message,path?}], warnings:[...] }
//   serializeLevel(json) -> string               (byte-compatible Unity JSON)       defaultSettings() -> object (runtime settings for the playable)
//   levelName(json) -> string                    levelId(json) -> string (file-name safe)           docPaths: string[]  (bank documents the exporter requires, e.g. 'items.json')
//   thumbnail(json, w, h) -> HTMLCanvasElement | null                                createPlayable(opts) -> game  (own HUD/loop instead of host.js)
//   hudStrings: { key: text }                    default HUD texts the Publish tab shows (CTA, title...), per game
//   Viewport / editor hooks (all optional; without them the viewport still pans, zooms, plays and exports, only nothing is pickable):
//   pick(level, compiled, x, y, opts) -> {kind,id?}|null          pickStack(...) -> [{kind,id?}] (topmost first)       pickRect(level, compiled, rect, opts) -> [{kind,id?}]
//   itemsRect(level, items) -> {minX,maxX,minY,maxY}|null         what "focus selection" frames           hasItem(level, kind, id) -> boolean   (selection pruning after edits/undo)
//   dropMime: string                                             mime type of palette cards; a drop runs the command 'level.drop' with { data, col, row } (the game registers it)
//   renderer API extras: api.layers: string[] (layer menu entries), previewItem(spec|null) (ghost while placing)
//   modelOptimize: { codec, resolve?(bank, id), models(editor) -> [{id, kind?, label?}], budgets?: {kind: {tris, bytes}}, preview?({THREE, bytes, id}) -> Object3D }   per-model triangle reduction (Model Lab
//                                                 module, settings.modelDetail; codec = { id, decode(u8) -> mesh, encode(u8, tris, partCounts) -> u8 }, src/shared/modelopt)
//   ui: { defaultDoc?() -> studio-ui/1 doc, hud?(snapshot, game) -> {key: value} (scope of text templates / bars / `when`), sample?: {key: value} (the editor stage) }
//                                                 document UI (src/shared/ui, UI editor module `uiedit`, settings.uiDoc): GenericPlayable renders it instead of the built-in widgets
//   adPreset(compiled, game?) -> object          the ad's `settings.game` preset (the Publish tab shows it under the designer's overrides, A5); settingsSchema: extra settings keys for validateSettings
//   audioEvents(bank, compiled?) -> [{ id, label, volume? }]   the sound events the game plays (Properties module, Audio section: one volume slider per event, written to the undoable
//                                                 settings.audio.sfx[id] = 0..1; the game multiplies it into that event's volume; `volume` = the game's own level, shown as a hint). Without it no list.
//   camera: { defaults?: Cam, fromSettings?(settings) -> Cam | partial Cam | null, toSettings?(cam, settings) -> { settingsPath: value } }   the game camera (Properties module, Camera section;
//                                                 Cam = { projection:'perspective'|'orthographic', position:[x,y,z], rotation:[x,y,z] (Unity Euler degrees), fov, orthSize, near, far }). Without the two functions the Cam
//                                                 lives in settings.camera; a game that keeps its camera under its own keys maps them. Without `camera` the Camera section is hidden.
//   renderer API extras: renderer.gameCamera() -> Cam (the camera as built), renderer.setCamera(cam) -> boolean (true = applied live; false = the projection changed, the viewport disposes
//                                                 the renderer and creates it again from the settings)
//   playtestStats(snapshot, game) -> [{icon?,label,value}]   extra items of the Playtest popup's stats bar (the module adds the time itself; label / value are display text, already in the UI language)
//   ui.finalize(doc) -> doc                      optional: rules the game keeps true after the designer's edits (called by resolveUiDoc on every resolved UI document)
//   liveSettingPaths: string[]                    settings paths (prefixes, 'game.cam') the running playtest tab may take without a rebuild: the game returned by createPlayable then offers
//                                                 setLiveSettings(settings) -> boolean (true = applied, false = rebuild); any other edit rebuilds the tab (Playtest module, src/app/modules/playtest)
//   isDataAsset(path) -> boolean                 Assets module: true for images that hold data (normal / mask / lookup maps) and must not be compressed hard; the panel warns. Without it the module's name regex decides
//   scene: { entries(level), transformEntry(level, key, patch), sceneRenderer?, gizmos?, hierarchy?, settingsAffectsScene?, groundY?, dropMime?, drop? }   the Scene Editor module (docs/SCENE.md): a 2D (Front / Top / Side) and
//                                                 3D view of the level with Unity-style navigation, selection, move / rotate / scale gizmos and a Hierarchy. entries(level) -> [{ kind, id, label, group?, pos:[x,y,z], rot?:[x,y,z]
//                                                 (Unity Euler), scale?:[x,y,z], size?:[w,h,d] (local box), offset?:[x,y,z], scalable?, icon?, color? }] (key = `${kind}:${id}`); transformEntry(level, key, patch:{ pos?, rot?, scale? })
//                                                 edits the level IN PLACE (the module records one undo step per drag). The view draws the game with createRenderer({ mode:'scene' }) (or scene.sceneRenderer(ctx)): its
//                                                 setLevel(compiled, { level, entries }) puts every entry's root object under ctx.scene with userData.sceneKey = key (that is what picking reads). Without `scene` the module hides.
//                                                 gizmos: [{ id, label, default?, create({THREE}) -> { object?, update?(level, entries), draw?(g2d, { project(p) -> [sx, sy, depth] }), dispose? } }] game overlays (fire point, limits, issues);
//                                                 hierarchy: { issues?(level) -> Map|object key -> text }; settingsAffectsScene: string[] settings path prefixes that re-create the scene renderer; groundY: height of the 3D grid (0);
//                                                 dropMime + drop(level, data, point:[x,y,z], { normal, hit }) -> key|null: a palette card dropped on the view (the module records the undo step)
//   autoTest: { profiles?, play?(level, profile, seed, settings, compiled) -> { won, shots?, shotsTotal?, time } | Promise }   the Auto Test module (docs/AUTOTEST.md): bots of several player types play each level, the panel rates its
//                                                 difficulty 0..100. profiles = [{ id, label?, weight?, ...whatever your bot reads }] (default: random / newbie / average / master / perfect, each with skill 0..1); play = one run of YOUR bot
//                                                 (level = the level JSON, seed from the Core rng; shots / shotsTotal optional). Without play the module drives the Sim contract: sim.setBot({ ...profile, seed, rng }) then
//                                                 sim.step(0.02) until sim.done (won = sim.result === 'won'): the sim's bot reads `skill` / `rng` itself. Without play AND a sim with setBot the module hides.
export const REQUIRED_METHODS =['compileLevel', 'createSim', 'createRenderer', 'assetManifest'];

const notImpl = (m) => () => { throw new Error(`GameAdapter.${m}: no game adapter registered (placeholder)`); };

/** Fallback so the studio boots before the game exists. Frame = 11 columns x 23 rows, CellSize 1.171003 (CONTRACTS 2). */
export const PLACEHOLDER_ADAPTER = Object.freeze({
  id: 'placeholder',
  compileLevel(json) {
    const g = (json && json.Grid) || {};
    const cols = g.Columns || 11, rows = g.Rows || 23, cell = g.CellSize || 1.171003;
    return { id: json && json.StageId != null ? json.StageId : 0, cols, rows, cell, bounds: { minX: -cols * cell / 2, maxX: cols * cell / 2, minY: -rows * cell, maxY: 0 }, level: json || null };
  },
  createSim: notImpl('createSim'),
  createRenderer() { return null; },                       // null -> the viewport draws its built-in grid + frame
  assetManifest() { return { files: [] }; },
  validateLevel() { return { ok: true, errors: [], warnings: [] }; },
  docPaths: [],
});

let current = null;
export function registerGameAdapter(adapter) {
  const missing = REQUIRED_METHODS.filter((m) => typeof adapter[m] !== 'function');
  if (missing.length) throw new Error(`GameAdapter missing: ${missing.join(', ')}`);
  current = adapter;
  return adapter;
}
export const getGameAdapter = () => current || PLACEHOLDER_ADAPTER;
export const hasGameAdapter = () => !!current;
