# Auto Test

Module `autotest` (`src/app/modules/autotest`): bots that imitate player types play every level a few times and the panel rates how hard each level is, 0 (easy) to 100 (very hard). Dock panel `autotest` (bottom band, order 40, Window menu group "tools"), roles `ua` and `dev` (not `ve`), command `autotest.open`. Service `editor.service('autotest')` = `{ run, cancel, available, state }`.

## What it does
1. Player types (profiles): `random`, `newbie`, `average`, `master`, `perfect` (`PROFILES` in `engine.mjs`: `skill` 0.1 / 0.3 / 0.6 / 0.85 / 1, `weight` 0.1 / 0.2 / 0.4 / 0.2 / 0.1). A game replaces them with its own (`adapter.autoTest.profiles`).
2. For each level and profile, `trials` runs (1..10, default 3). The seed of a run is `hashSeed(levelId:profileId:runNumber)` of the Core rng (`src/shared/rng.mjs`): the same level, profiles and trials give the identical table every time.
3. Ease of a run: lost = 0; won = `1 - 0.5 * used`, where `used` = `shots / shotsTotal` when the game reports shots, else the sim time over `MAX_TIME` (90 s). Difficulty of a level = `round(100 * (1 - weighted mean ease))` (weights of the profiles; a profile without `weight` counts 1). Rating: < 25 easy, < 50 medium, < 75 hard, else extreme.
4. Scope: "All levels" = the open level (a copy of the level as edited, taken when the run starts) followed by the shipped stages of the data pack (`editor.assets.templates()`); a stage with the open level's `levelId` is that level's source and is not played twice. "Open level" = the first only.
5. The table shows one row per level: the score bar with its rating, and the win rate of each profile (tooltip: mean time, and the actions used when the game reports shots). A level whose bot throws shows the message in its row.

## The two ways to play
**Default: the Sim contract.** `createSim(compiled, { seed, options: { mode: 'playtest', settings } })`, then `sim.setBot({ ...profile, seed, rng })` (`rng` = a Core `mulberry32` stream of its own, so a bot that draws numbers stays deterministic), then `sim.step(0.02)` until `sim.done` or 90 s of sim time; won = `sim.result === 'won'`. The sim's bot decides what to do with `profile.skill` (0..1) and `rng`; the Core does not look inside.

What the contract really says (checked, not assumed): `src/shared/game-adapter.mjs` lists `setBot?(p)` and nothing about `p`. The Core already calls it with `{ tapInterval, upgrade, shake }` (viewport bot, `src/app/viewport/playtest.js`), `{ interval }` (Playtest module) and the host's own params (`src/playable/host.js`). So the shape of `p` is the game's own. The starter game (`src/game/index.js`) and the mock only store it (`sim.bot = p`), so with the starter a bot does nothing and every run is a win at its `duration` (6 s): all levels rate "easy". The mock (`src/game-mock/index.js`) goes one step further for the tests: a bot with `{ skill, rng }` wins with probability `skill ^ (rows / 12)`, so the five profiles and the three stages rate differently.

**Own bot: `adapter.autoTest`.** For a game whose bot lives outside the sim (Pirate: `sim.shoot`, `sim.canShoot`, snapshots), declare

```js
autoTest: {
  profiles: [{ id: 'newbie', label: 'Newbie', weight: 0.2, jitter: 0.9 }, ...],   // optional; label optional (else strings at.p.<id>, else the id)
  async play(level, profile, seed, settings, compiled) { /* one run */ return { won, shots, shotsTotal, time }; },
}
```

`level` = the level JSON (the live copy), `compiled` = `compileLevel(level)` made once per level, `settings` = a copy of the studio settings, `seed` from the Core rng. `shots` and `shotsTotal` are optional. The result may be a Promise. A result that is not an object is an error shown in the row; bad numbers are normalised. `profiles` alone (no `play`) keeps the default play with the game's player types.

The module is hidden (panel, command) when there is no level, or when the adapter has neither `autoTest.play` nor a sim with `setBot`. The sim is probed once per adapter (one `createSim` on the open level). Declared in `src/shared/game-adapter.mjs` and `docs/EDITOR_CONTRACT.md` section 7.

## Performance
Everything runs on the main thread, in small batches: the engine measures the time and yields (`setTimeout`) every 12 ms, between runs and inside a long run of the default play (every 64 steps), so the UI keeps painting; the result does not depend on where it yielded. A game's own `play` is awaited as it is: keep one run short, or make it async and yield. Stop (`AbortController`) ends the run at the next batch; levels already finished keep their result, the one in progress is dropped. A Web Worker is a later option and is not built: `engine.mjs` has no DOM or editor imports, so it can move as it is.

## State and storage
`templateproject.autotest.opts.v1` = `{ off: [profile ids switched off], trials, scope }` (types a game adds later start on). The result of the last run stays in memory (`service.state`) until the next run; it is not saved, because the level changes. The run lives in `store.js`, not in the panel: it goes on while another tab of the band is shown. Topic `autotest` announces changes.

## Files
`engine.mjs` (pure: profiles, `playDefault`, `evaluateLevel`, `easeOf`, `rate`, `canAutoTest`), `store.js` (options, run, availability), `AutoTest.jsx` (panel), `strings.js` (vi + en, `at.*`), `autotest.css`, `index.js`.

## Tests
`tools/tests/autotest_test.mjs` (node: the Sim-contract calls, seeds, scoring, `autoTest` hook, batching, cancel), the `autoTest` block of `tools/tests/adapter_test.mjs`, `tools/autotest_ui_test.mjs` (browser, mock game: tab and roles, run, result table, scope, saved options, responsiveness under a heavy sim, Stop, own profiles / own play / error row, hidden without a bot). `tools/layout_ui_test.mjs` expects the Auto Test tab in the bottom band.
