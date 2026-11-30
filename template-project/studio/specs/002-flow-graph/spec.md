# 002 FLOW GRAPH - SPECIFY
Status: v1 decided, 2026-10-28 (lead; the open questions of the first draft are resolved in section Decisions). Authority: Endless Kicker Studio flow graph (Research_ToolPLA `_GoldenReference/Project_4/EndlessKicker`, `docs/FLOWGRAPH*.md`, `src/shared/flow/`, `src/playable/flow/`), cross-checked against Forge (`Project_3/_backup_forge`, `src/shared/project.js`, `src/runtime/{tutorial,cta}.js`) and DieLoop (`Project_1/DieLoopShootingGame`, `src/playable/adcfg.js`). Depends on the registry/Slot work and on the Basic/Expert UI mode (the graph editor is Expert, the quick controls are Basic); it does not depend on the docking layout.

## Problem
What an ad does around the game (when the store opens, when the end card comes, what a tap means, which popup shows) is hard-wired in `src/playable/entry.js` and `src/playable/host.js` and tuned with scalar `ad.*` knobs (`src/playable/adcfg.js`: `autoCtaAfterSeconds`, `ctaOnFirstEnd` + `ctaOnEndDelay`, `maxInteractionsBeforeCta`, `endCardAfterSeconds`). Every reference grew its own knobs for the same need:
- DieLoop added `ctaOnFirstTap`, `ctaOnTapCount`, `ctaOnRetry`, `ctaOnRetryCount`, `ctaOnMaxLevelUpgrade`, `ctaContinue*` and hard-coded the calls in `entry.js` / `runtime/game.js`. Two of its sources (`first_tap`, `retry_button`) escape `isAutoSource`, so a network that forbids automatic redirects may get one (guess, not tested).
- Forge has a list of CTA triggers (`when` x `action`, each once) and a linear tutorial; its "no auto redirect" network rule is prose only.
- Endless Kicker found about 40 hard-coded flow decisions, 8 Publish knobs nothing read and two play-time caps fighting each other (`docs/FLOWGRAPH_RUNTIME.md`), then replaced them with a node graph that is data: one flow per scenario, compiled to a small plan, run by a ~270-line interpreter next to the game, same plan in the studio playtest and in the export (NOTES M17).
A new rule today means new code in Core plus a new knob. With a graph it means a new arrangement of existing nodes; only a new node KIND is code.

## Concepts
- **Flow document** (`flowgraph/1`, editor format): nodes, wires, frames, positions. Saved in the project.
- **Kind**: one declarative descriptor per node type (ports, params, layer, scope, cost, dry-run). The editor palette, inspector, validator and dry run are built from descriptors only.
- **Plan** (`flowplan/1`, ad format): the compiled, pruned graph (opcodes, short ids, no positions/titles). The only thing the ad reads.
- **VM**: the in-ad interpreter. Runs NEXT TO the game: it never writes sim state, it only drives the ad layer (CTA, end card, install button) and presentation (screens, toasts).
- **Layers**: `game` (the game and its own popups), `trigger` (neutral signal sources: timers, tap counts, next tap), `ad` (CTA: store, GameEnded, end card, install button). A wire into an `ad` node is a side tap; a wire from `ad` into `game` is refused (`FLOW_CTA_DRIVES_GAME`). CTA never drives gameplay.

## Requirements
### Document and storage
- R1 Format `{ format:'flowgraph', version:1, id, name, nodes:{ <id>:{ type, x, y, params, title?, note? } }, wires:[{ id, from:[node,port], to:[node,port] }], frames:[], blocks:{} }` (EK `src/shared/flow/graph.mjs` header). A reader refuses an unknown major with `FLOW_SCHEMA_UNKNOWN`; `migrateFlow(doc)` upgrades older documents and returns the same object when nothing changed.
- R2 Stored at `ad.flow` in the project (`editor.patch('ad', 'flow', doc)`: shared undo, autosave, project file). No `ad.flow` = the derived flow of R14; nothing is written until the user edits it, so untouched projects stay byte-identical.
- R3 Built-in templates and reusable blocks (store-push rules) ship in Core as data; "my blocks" are saved per browser.

### Kinds (registry)
- R4 Descriptor shape (EK `src/shared/flow/kinds.mjs`): `{ type, cat, layer, scope:'core'|'game', icon, title:{vi,en}, desc:{vi,en}, in:[port], out:[port], params:[param], inline?, gate?, source?, inactive?, ui?, cost, run?(dry run), eval?(data) }`. Port kinds `exec | event | number | bool`; `canConnect(out,in)` = same kind, or `event -> exec` (an event starts a parallel branch). Param types `number | bool | enum | text` with `def/min/max/step/unit/options`; the inspector is generated from them.
- R5 Core kinds (no game knowledge), v1:
  - start: `core.start`, `core.loading`
  - trigger: `trigger.timer` (seconds, from `start|firstTap|gameplay`, clock `play|wall`, repeat), `trigger.taps` (at, every, max), `trigger.nextTap`, `trigger.idle` (seconds without a tap, from Forge `idle`)
  - present: `ui.tapToPlay` (hand, text), `ui.show` (screen of the `studio-ui/1` document, hide), `ui.toast`
  - game: `game.stage` (outcome `auto|win|lose`; outputs `won`, `lost`, plus one event output per game event, R8), `game.result` (the game's win/lose screen), `game.retry` (max)
  - logic: `logic.wait`, `logic.branch`, `logic.once`, `logic.random` (seeded)
  - data: `data.stat` (a stat the game declares, R8), `data.compare`
  - cta (layer `ad`): `cta.goStore` (source), `cta.endGame` (look, delayS; calls GameEnded once), `cta.button` (persistent install button: from, afterS, position)
- R6 `ui.show` is ACTIVE in Core (it is a no-op in EK): it calls the existing `studio-ui/1` runtime `show/hide(screen)` (`src/shared/ui/runtime.js`). The flow does not define screens, elements or actions; `studio-ui/1` stays their only owner. `game.result` shows the `win`/`lose` screens the same way.
- R7 Kinds marked `inactive` are shown greyed ("not working yet") and `validate()` warns `FLOW_INACTIVE_NODE`. No Core kind ships inactive.

### Game extension (GameAdapter)
- R8 New optional hook `GameAdapter.flow`:
  ```js
  flow: {
    events: [{ id, label:{vi,en} }],          // moments of the running game -> event outputs of game.stage (EK: levelUp, boss, wave; DieLoop: kill, headshot, playerDeath, ...)
    stats:  [{ id, label:{vi,en}, unit? }],   // values data.stat can read (EK: level, kills, hp, wave; DieLoop: distance, kills, headshots, earnedGold)
    outcomes: boolean,                         // true: the game can steer the fight to a forced win / lose (R23); false/absent: game.stage offers outcome 'auto' only
    stageParams: [param],                      // extra params of game.stage (EK: hero, heroLevel, skillFirst), passed to the game unchanged
    kinds: [descriptor],                       // scope 'game' kinds (EK: game.pickCard, fx.juice); type prefix 'game.' or the game id
    drain(sim) -> [eventId],                   // the events of the last step(s), read once per frame by the host
    stat(sim, id) -> number,
    run: { <type>: (node, host) => ... },      // in-ad handlers of the game's own kinds (bundled by the game, pruned by use)
    dry: { tapEvery, stageSeconds, events },   // dry-run model of a typical run (editor only)
  }
  ```
  Without `flow`, `game.stage` has only `won`/`lost`, `data.stat` offers `time` and `taps`, and the game ships no game kinds. Core never imports `src/game`; `src/shared/flow` imports nothing from `src/game` or `data/`.
- R9 Kind type ids are unique; a game kind that reuses a Core type id is a registration error.

### Validation and network rules
- R10 `validate(doc, { network, uiDoc, adapter })` returns findings with stable codes: `FLOW_NO_START`, `FLOW_NO_STORE`, `FLOW_NO_ENDGAME`, `FLOW_CTA_DRIVES_GAME`, `FLOW_CYCLE` (a cycle without a gate), `FLOW_DEAD_END`, `FLOW_UNREACHABLE`, `FLOW_INPUT`, `FLOW_PARAM`, `FLOW_TYPE`, `FLOW_AUTO_REDIRECT`, `FLOW_INACTIVE_NODE`, `FLOW_UI_SCREEN` (`ui.show` names a screen the `studio-ui/1` document does not have), `FLOW_SCHEMA_UNKNOWN`.
- R11 Every `cta.goStore` resolves to a CTA source. A store push with no player tap upstream (no `ui.tapToPlay`, `trigger.nextTap`, `trigger.taps` or `cta.button` before it, or source `auto`) reports a source that `isAutoSource` (`src/playable/ads.js`) classifies as automatic, so the existing per-network block applies at runtime too. A press on the retry button counts as a player tap (the player chose it); this is an assumption to verify on the networks' own test tools before a campaign (Decisions, D3). At export it is an error on networks whose profile forbids automatic redirects and a warning where they are discouraged (`FLOW_AUTO_REDIRECT`, `AD_FLOW_AUTO_REDIRECT`).
- R12 Export refuses a flow with errors (`AD_FLOW_*` in the pre-flight report, Publish shows them on the node).

### Compiler and runtime
- R13 `compileFlow(doc, { network, adapter }) -> { plan, errors, warnings }` is pure and deterministic (same input, same bytes). The plan keeps only nodes a trigger or the start reaches plus the data nodes feeding them; Core kinds use a fixed opcode table (`ops.mjs`, checked against the kind params by a test so the two tables cannot drift); game kinds keep their type id.
- R14 Legacy `ad.*` knobs map to a derived flow (computed on read, never written): `autoCtaAfterSeconds` -> `trigger.timer(play) -> cta.goStore(auto)`; `maxInteractionsBeforeCta` -> `trigger.taps(at) -> cta.goStore(interactions)`; `ctaOnFirstEnd` + `ctaOnEndDelay` -> `cta.endGame -> logic.wait -> cta.goStore(end)`; `endCardAfterSeconds` -> `trigger.timer(play) -> game.result(lose, kind time) -> cta.endGame`. Once `ad.flow` exists the flow is the only source of truth: the four knobs are hidden in Publish and ignored by the runtime.
- R15 The VM (`src/playable/flow/vm.js`) is pure JS (no DOM, no timers): the host calls `begin, tap, simEvent(id), stageDone(win), clock('play'|'wall', dt), buttonClick, restart`; the VM calls the host back `cta(source), gameEnded(win), showResult(win), endCard(win), button(show, position), show(screen, hide), toast(text, s), stat(id)`. The host side maps these onto the existing `doCta`, `adapter.end/endCard`, `studio-ui` runtime and `hooks` of `entry.js` / `host.js`; the flow does not add a second CTA path. Event cap and node budget per event guard against runaway graphs.
- R16 The studio playtest runs the same plan through the same VM; its sink records CTA/GameEnded instead of opening the store.
- R17 Taps: only presses on the game canvas count (`tap()`); presses on the install button, result screens and end card do not. Play clock = fixed sim steps of the running game (no loading, no pause, no popup that stops the sim).
- R18 Flow moments are logged on the existing event log (`__playable.events`: `flow-cta {source, node}`, `flow-end`), so tracking and the mocks see them without new plumbing.
- R19 Size: the only size gate is the final build < 5 MB (template policy since 2026-10-28; per-network limits such as facebook_html 2 MB stay as they are). Kinds the plan does not use are not bundled; the gzip delta of the VM plus the default plan is reported by the size test and in the editor (`cost`), not gated.

### Editor
- R20 Module `flow` (registered through the registry; Expert mode): SVG canvas with palette by category, inspector generated from params, quick-add menu when a wire is dropped on empty space (filtered by port kind), frames, minimap, templates, reusable blocks, findings drawn on the node, Undo through `editor.patch`.
- R21 Dry run (`simulate(doc, { adapter, outcome, tapEvery, horizon })`): deterministic virtual clock, draws the trace on nodes and wires and lists every store open and GameEnded with its time; the same function feeds a test.
- R23 `game.stage` param `outcome` (`auto | win | lose`) is passed to the game as a request. A game that sets `flow.outcomes: true` steers the fight so it ends that way (near-miss for `lose`); the flow never reports a result the player did not see. Without `flow.outcomes` the editor offers `auto` only.
- R22 Quick controls (Basic mode, Publish): length (the timer of the store-push rule), rule (`nextTapAfter | auto45 | tap30 | tap30every10 | none`), ending (`popup | direct`), outcome, tutorial hand. They read and write the flow; a flow they no longer recognise reads as "custom" and sends the user to the graph instead of overwriting it (EK `src/shared/flow/quick.mjs`).

## Acceptance criteria
- AC1 `node tools/tests/flow_graph_test.mjs` passes: descriptors, templates, validation codes (one fixture per code), migration fixtures, quick controls round trip, dry run of the four store-push rules (45 s auto, tap 30, from tap 30 every 10, 30 s then next tap) with the expected store-open times.
- AC2 `node tools/tests/flow_runtime_test.mjs` passes: `ops.mjs` matches the kind params; VM on scripted host calls produces the expected host-call trace for every Core kind; same plan bytes twice.
- AC3 Legacy parity: `node tools/tests/flow_parity_test.mjs` runs the starter game and game-mock with each legacy `ad.*` knob set, once through today's code path (kept behind a test flag until this passes) and once through the derived flow; the event logs (`cta` source and time, `end`, `end-card`) are equal on every network mock.
- AC4 `node build/build.mjs --quiet` twice gives the same sha256; a project without `ad.flow` exports the same bytes for every network as before this feature except the runtime bundle itself (diff limited to the VM).
- AC5 `node build/export-cli.mjs --all` with an `ad.flow` containing an automatic store push: export fails on profiles that forbid automatic redirects with `AD_FLOW_AUTO_REDIRECT`, passes elsewhere with a warning.
- AC6 `grep -rn "src/game\|data/" src/shared/flow src/playable/flow` finds nothing.
- AC7 Game extension proof: game-mock declares `flow.events`, `flow.stats`, one game kind; a test wires `game.stage.<event> -> cta.goStore` and `data.stat -> data.compare -> logic.branch` and the VM fires as declared.
- AC8 `node tools/test_all.mjs --fast` all green; `tools/studio_shell_test.mjs` opens the flow module in Expert mode, adds a node, undoes it, runs a dry run, zero console errors.
- AC9 Size: `node tools/tests/flow_size_test.mjs` reports the gzip delta of the default flow export per network profile (report only); the exports stay under their network limits and the 5 MB gate.

## Out of scope (v1)
- Tutorial steps (Forge `tutorial.steps[]`: target, spotlight shape, hand offset, bubble, input mode, wait/advance). Planned v2 as a `tutorial.step` kind whose target is a `studio-ui/1` element id or a game-declared anchor (`GameAdapter.flow.anchors`); the v1 schema reserves the `tutorial.` prefix.
- Variables, subgraphs/macros, breakpoints and "run from here".
- Gameplay-changing nodes (force level up, spawn, slow motion that changes the sim). Presentation-only juice stays a game kind.
- A flow per level or per variant (v1 has one per project; see open questions).
- Importing EK flows as they are: their game kinds and `HERO_IDS` are Endless Kicker's.

## Decisions (2026-10-28, replace the open questions of draft v1)
- D1 One flow per project (`ad.flow`). The compiler takes a document, not a path, so a later flow library (per level / variant) changes only where the document comes from. Variants override quick-control params, not whole graphs.
- D2 No `cta.pulse` kind. A pulsing call to action is a `studio-ui/1` element (`anim.idle: pulse`) that the flow shows with `ui.show`. If replaying the animation is ever needed, add a "replay" command to the `studio-ui` runtime, not a flow kind.
- D3 No `trigger.retries` kind in v1: "open the store after N retries" is `game.retry(max N) -> outOfRetries -> cta.goStore`; a Continue card is `game.retry` or `trigger.timer` -> `game.result`. The retry press is a player tap (R11). To verify: Moloco and Meta rules on a retry that leads to the store.
- D4 Plan keeps the full type id of game kinds (tens of bytes); only Core kinds use short opcodes.
- D5 `trigger.idle` starts counting after the first tap, fires once per idle stretch and re-arms on the next tap. Idle wired straight into `cta.goStore` is an automatic redirect (R11).
- D6 Forced outcome is a request to the game (R23), not `forceEnd` and not a flow-side relabel.

## Open questions (plan.md)
- ~~Q7~~ Resolved: the frozen outer `GameAdapter` schema has a closed `optionalCapabilities` enum but an open `extensionNamespaces` list. A game declares `flow` there; no schema or freeze-hash change. Only `seamSha256` of `game-adapter.mjs` is re-pinned in the Template.
- Q8 The Forge-style tutorial (v2) needs element ids from `studio-ui/1` and game anchors; decide its schema when v2 starts.
