# 003 ZOMBIE HUNTER CORE - SPECIFY
Status: draft v1, 2026-11-30 (Human Gate 1 approved with the recommended answers in docs/PHASE1_TONG_HOP.md section 8). Authority: docs/analysis/01-06, docs/CONTRACTS.md.

## Problem
The user wants a Playable Ads Studio for a first-person stand-still zombie shooter, usable by non-developers, that creates many playable scenarios from one faithful game and exports real packages for 15 ad networks (each under 5 MB, no CDN, no editor, no server). The base Core assumes grid levels; this game has none. The sample ad (Zombie Fire 3D) and the Unity projects (WorldWarZ, PLA_ZombieHunter) are three different sources: the sample defines HUD and scenario flow, the Unity projects define assets and mechanics.

## Requirements
- R1 One runtime and one scenario document (`zh-scenario/1`, docs/CONTRACTS.md section 3) serve the stage, the playtest and the exported ad.
- R2 Mechanics come only from the real games: aim by drag, hold-to-fire hitscan, reload, wave spawning, zombie types, boosters, supports, pre-lose states, soft-lose. Each is a toggle, off by default and inert (old digests unchanged). Studio-defined values (NearDeath) are labelled as such.
- R3 Assets mirror Unity (geometry, scale, pivot, material, skin, clip). Originals are kept; production and lite tiers are derived by scripts with source-to-target hashes. Every "same as Unity" claim carries numbers plus images or video and names the copy (PLA or WWZ).
- R4 Scenarios are inheriting variants (`$base` plus `$patch`) saved as reusable presets. Camera, layout, pacing, event sequence, tutorial, near-loss, surprises, funny effects and the end card or CTA transition are parameters of existing mechanics; no rule of the game changes.
- R5 At least four scenarios ship: S0 subway Vulcan (baseline), S1 hold the line, S2 protect the NPC, S3 bullet rain.
- R6 Export covers all 15 profiles in docs/PHASE1_TONG_HOP.md section 5, measured on the final files, one store URL for every scenario, reports never above `mock-pass`.
- R7 The studio is one HTML file that opens from file:// in Chrome, Vietnamese first, only essential UI, no mock buttons or coming-soon panels.
- R8 Documentation and the user manual are in Vietnamese with screenshots taken from the real studio.

## Non-goals
Changing the core rules of the game; reverse export to Unity; claiming network acceptance; reproducing the sample's own 3D assets (they are not in the Unity projects).

## Decisions
D1 Gameplay base is the stand-still first-person shooter of the sample and PLA, with WWZ supports and pre-lose states as toggles. D2 Assets come from WWZ and PLA. D3 Default store URL `com.horus.zombie.war`, one field, user confirms. D4 Scenario-project model without grid, via placeholder grid plus scene/camera/ui hooks, validated by the T1 spike. D5 Base is template-project/studio (7/7 pinned hashes).
