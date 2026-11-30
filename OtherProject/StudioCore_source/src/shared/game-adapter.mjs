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
//   createRenderer(ctx)                       -> Renderer | null ctx = { THREE, scene, camera, bank, settings, mode:'edit'|'playtest'|'playable' }.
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
//   adPreset(compiled, game?) -> object          the ad's `settings.game` preset (the Publish tab shows it under the designer's overrides, A5); settingsSchema: extra settings keys for validateSettings
export const REQUIRED_METHODS = ['compileLevel', 'createSim', 'createRenderer', 'assetManifest'];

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
