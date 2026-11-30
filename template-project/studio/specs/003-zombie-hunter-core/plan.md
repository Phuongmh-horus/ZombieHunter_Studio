# 003 ZOMBIE HUNTER CORE - PLAN
Status: draft v1, 2026-11-30. Order and rationale come from docs/PLAN_V2.md.

## Approach
1. T1 spike first: prove a gridless first-person game runs on the Core without touching core files (placeholder 1x1 grid, hooks `scene`, `adapter.camera`, `ui`). If it fails, the minimal viewport patch is recorded in core-deviations.json. Nothing else starts before this is green.
2. Data before pixels: T2a builds the asset graph per prefab (the extractor stops on the binary LightingData.asset when run per scene) plus our own readers for controller, clip, material and importer; T2b decodes WWZ protobuf and PLA YAML into data/gameplay with oracles.
3. T3 converts assets into original, production and lite tiers with evidence (contact sheets, vertex/bone/clip-length diffs, side-by-side Unity captures). TGA and EXR need a decoder; masks and emission are not compressed lossily without measuring error.
4. T5 builds the deterministic sim as an event queue (fixed step 0.02 s, seeded RNG). Every mechanic is a toggle, off and inert by default, proved by unchanged digests.
5. T6 runs one renderer for edit, playtest and playable; the HUD is a studio-ui/1 document through the existing uiedit module, buttons catch click.
6. T8 adds scenario variants, camera via the scene module, FX rules (on, cond, do), a self-written tutorial and the end card. The CTA and sequencing flow follows specs/002-flow-graph (specified in the template, not implemented there).
7. T9 to T13: Labs measured by real export, 15-network export with CLI byte parity, four scenarios, single-file studio, release gate and Vietnamese manual.

## Risks
Core viewport may leak grid assumptions (spike decides); lightmaps are 281 MB of EXR; skinned clips are split by `.meta` frame ranges so FBXLoader sees one take; Facebook HTML 2 MB and Liftoff 1 MB advice are hard to meet with 3D; template pipeline stops at Stage 7 without the upstream core, so human gates are kept by hand.

## Verification
Per task: command, counts, images opened, what is unchecked. Tests are never edited to turn green. Full suite once at release, narrow runs while editing.
