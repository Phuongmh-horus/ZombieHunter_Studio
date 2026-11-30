> Carried over from the reference build (Gold Grinder Studio). The mechanisms described here are generic; numbers and examples that mention stages, machines or the sim come from that reference game.

# Publish and export - Template Project

Owner: A5 (feature 011, `specs/011-publish-export/`). Code: `src/app/modules/publish/` (the UI), `src/export/` (exporter, 15 network profiles, size report, presets), `src/playable/` (the code inside the exported ad), `src/game/assets.js` (which files an ad ships), `build/runtime.mjs` + `build/export-cli.mjs`, tests in `tools/` and `pipeline/`.
Written 2026-10-05. Every number in this file comes from a command that was run on the real game (`src/game/index.js`) that day; the commands are listed in section 9.

## 1. What this does, and what it does not prove

A designer arranges a Gold Grinder stage in the studio, opens **Publish** and gets one file per ad network (a single HTML or a zip) that plays the stage with the real simulation, renderer and HUD, with no network access.

**Honest statement of verification.** The 15 network profiles follow the networks' public documentation (`sources[]` and `notes[]` of every profile in `src/export/networks.js`; `confidence` says how far a profile can be trusted: ironSource, Mintegral zip, Meta are `low`). All tests run against **mocks** of the networks' containers (`pipeline/export/mocks.mjs`, `pipeline/networks/mocks.mjs`: MRAID 2/3, AppLovin, dapi, Mintegral, Vungle, Meta, Google ExitApi, TikTok). The mocks prove that our file calls the documented API, once, at the right moments. They do **not** prove that a network accepts the file. Before a campaign, upload each file to the network's own preview tool (section 6) and look at it on a phone. Nothing in this repository has been uploaded to a real network.

## 2. Using the Publish studio

Open it with the **Export** button in the top bar, the command palette ("Publish ...") or the Publish tab of the dock (a summary: network, size against its limit, errors). The studio has four tabs.

| tab | what it is for |
|---|---|
| Network | the 15 profiles grouped by family, the one picked with its confidence, the limit and the call the ad makes on CTA, **Notes** and **preview tools** of that network, the **size card** (shell / config / asset pack / runtime and the assets by kind, a bar against the limit with the headroom, **Measure** and **Measure all**), the **levers** card when the file is over its limit (section 5) and the **preflight** list: every error / warning of the exporter with a plain explanation and what to do |
| Ad | store links (Android default `https://play.google.com/store/apps/details?id=com.example.templateproject`; the **iOS link is a placeholder** `.../id0000000000` that stays flagged red until a real link is typed in: the Apple id is not known), orientation, language (en / vi) and the texts of the CTA / win / retry, the poster, the CTA rules (automatic store opening after N seconds, after N presses, at the first end card; a network that forbids automatic redirects shows them as blocked), the time cap (end card after N seconds of play), the game knobs with the length presets (20 / 35 / 60 s; a button also sets the time cap) |
| Preview | the real exported file in a sandboxed iframe (phone / tablet / landscape frames), reload, mute, and a log of the CTA / lifecycle events; it opens the file the way a network would, so "works in the preview" means "the export boots" |
| Export | **Export this network** (file name by the network's rule) and **Export all**: one zip with a folder per network, `sizes.csv`, `sizes.md` and a README that lists what failed; the exporter options (asset encoding, compress the runtime, prune the documents) |

The settings of the dialog live in the project (`settings`, `ad`), so reopening a project restores them. The command line (section 8) uses the same functions (`exportSettingsFor`, `effectiveAd` in `src/export/presets.js`), so a file from the dialog and one from `export-cli` are byte for byte the same for the same input.

## 3. What goes into a file

An exported ad has four parts (the Network tab shows them with the real sizes):

1. **shell**: the HTML skeleton, the loading state, the network's tags (`head` / `preScript` / `bodyEnd` of the profile).
2. **config**: `window.__PLAYABLE__ = { ad, settings, network, build }` (the ad schema of section 4, the settings of the game).
3. **asset pack**: a zip of exactly the files the stage needs, base64 (or base85) inside a `<script type="application/octet-stream">`. With the lite profile (section 5) up to 69 textures (the rest is kept as it is) and the BGM are their precomputed lite variants, stored under the original paths.
4. **runtime**: one minified script: three.js (the tree-shaken subset, the WebGLRenderer alone is 539 KB and cannot shrink; the shader library is cut to the programs the game compiles), planck.js (slim build from its own sources, 113 KB instead of 210 KB), the shared sim + level code, the renderer and HUD, the engine, the playable entry. Only the sim step is in the ad; nothing of the editor.

Stage 1, generic, measured (round 3, `tools/size_all_stages.mjs`): shell 1,036 B, config 1,202 B, pack 1,036,389 B (the zip is 777,242 B, base64 adds a third), runtime 904,565 B, total **1,943,192 B** (round 2: runtime 1,072,760 B, total 2,111,333 B).

**Which assets are in the pack** (`src/game/assets.js`, `assetManifest(compiled, settings, {bank, prune})`): exactly the files the runtime asks for, no more.
- `models/prefabs.json` and `models/materials.json` **pruned** to the prefabs, recipes and materials the stage uses; `models/<id>.bin`, `models/tex/<id>.webp` and `oracle/walltiles/<id>.bin` of those prefabs only.
- `sprites/manifest.json` + the sprites the renderer and HUD use, the HUD images `ui/*.webp` (22 files), `fonts/lilita_ui.woff2`.
- `vfx/vfx.json` pruned to the effects the stage can trigger and their textures; `audio/manifest.json` pruned to the sounds used, and the sound files.
- `level.json`.
- **Not shipped**: `rules.json`, `machines.json` and the other design documents. The sim carries the rules as generated modules (`src/shared/sim/rules.gen.mjs`, `machines/spec.gen.mjs`), so the ad never reads them. A needed file that is missing from the bank is an error that names it (`BANK_MISSING_ASSET`), never a silent hole.
- A pruned document must match the shipped files, because the engines decode **everything** the document lists (the prefab library loads every prefab of the doc, the vfx engine decodes every texture, the audio engine every sound). The tests check this (`tools/tests/assets_test.mjs`, section 9).

Stage 1 / 20 / 75, generic, by kind (files / KB): ui 22 / 447 in all three; stage 1: audio 10 / 166, data 18 / 75, models 10 / 59, sprites 3 / 63 (64 files); stage 20: audio 10 / 166, data 21 / 102, models 18 / 166, sprites 3 / 63 (75 files); stage 75: audio 11 / 173, data 30 / 267, models 23 / 196, sprites 5 / 82 (92 files). The biggest single files: `audio/bgm_ver_0.mp3` 133 KB, `ui/fx2.webp` 59 KB, `ui/progress_bar3.webp` 34 KB, `ui/ic_win.webp` 34 KB, `sprites/firefly.webp` 31 KB.

**Minimality proof (stage 1).** `node tools/export_real_e2e.mjs --minimal` exports stage 1 with `options.record = true` (the in-ad bank remembers every path the runtime asks for), plays one full session in Chromium (boot, first tap, the bot reaches the goal, stage-complete popup, end card, retry, the goal again) and compares the pack with the requests: **pack 64 files (794.1 KiB unzipped), requested 64, never requested 0 (0.0 %), requested but not in the pack 0.** The pack holds exactly what the runtime loads. The other stages are covered by the structural test (`tools/tests/assets_test.mjs`: the manifest follows the ids the runtime derives from the stage), not by a recording run.

## 4. The ad schema (`ad`, `src/playable/adcfg.js`)

| key | meaning | default |
|---|---|---|
| `storeUrls {ios, android, default}` | store pages; the adapter picks by the user agent at click time, `default` is the fallback; `https`, `market://`, `itms-apps://` are accepted | Android above, iOS **placeholder** (warning `AD_IOS_PLACEHOLDER` in every export until it is replaced), default = Android |
| `orientation` | `auto` / `portrait` / `landscape`, handed to the profile (meta tags, `config.json`); the game is responsive | `auto` |
| `autoCtaAfterSeconds` | seconds of play time (running, visible, unpaused) before the store opens by itself, once; 0 = off | 0 |
| `ctaOnFirstEnd`, `ctaOnEndDelay` | open the store `ctaOnEndDelay` s after the first end card | false, 1.6 |
| `maxInteractionsBeforeCta` | the Nth press (the one that starts the run counts) opens the store, once | 0 |
| `endCardAfterSeconds` | seconds of play (fixed sim steps of the running game: not the loading, the warm start, the wait for the first tap, a pause or the popup) after which the end card appears although the stage is not complete (title `timeUp`, the network sees `end(false)`); **not** an automatic redirect, so every network accepts it; the length buttons of the Ad tab and `--length` write it; under 5 s = warning `AD_TIMECAP_SHORT` (feature 022, `docs/AD_PACING.md` section 11) | 0 (off) |
| `ctaThrottleMs` | a second CTA inside this window is ignored (double click) | 400 |
| `poster` | `data:image/...;base64` shown behind the loading spinner | none |
| `title`, `lang` | `<title>`, `<html lang>` | level name, `en` |
| `texts` | `{vi: {cta, win, lose, timeUp, retry, tapToPlay}, en: {...}}` | the strings of `src/runtime/hud/strings.js` |
| `tracking` | opt-in analytics: `{enabled, endpoint, appId, creativeId, ...client knobs}` (`src/shared/analytics/client.js` DEFAULT_CONFIG; wire format of the AnalystPlayable backend, `POST /v1/batches`). Invalid while enabled = error `AD_TRACKING`. See below | off |

**Tracking.** With `tracking.enabled` the exporter inlines two extra scripts after the runtime (`window.__PLAYABLE_TRACKING__` + the client IIFE of `build/runtime.mjs buildTracking()`); without it the file holds no request code at all and `tracking` is not copied into `__PLAYABLE__.ad`. The profile's `rules.networkRequests` decides per network: `allowed` (generic) inlines it, `discouraged` (the default) inlines it with the warning `TRACKING_DISCOURAGED`, `forbidden` (Moloco, InMobi, TikTok) leaves it out with `TRACKING_SKIPPED`. Events come from the entry log (`window.__playable.events` / `.listeners`): `ready` -> `playable_loaded`, `start` -> `game_start`, the first press -> `first_interaction`, `end` -> `level_complete` / `level_fail` + `game_end`, `restart` -> `level_retry`, `cta` -> `cta_click`; game code may add `window.__playable.tracking.log(name, intValue)` (always safe: a no-op that returns false when tracking is off or left out). Batches go out every `sendIntervalSeconds`, on CTA / end and when the page hides; delivery is best effort and never affects the ad. `creativeId` defaults to the export name. Tests: `tools/tests/tracking_test.mjs`.

Networks whose rules forbid an automatic redirect (table in section 6) **refuse** `autoCtaAfterSeconds`, `ctaOnFirstEnd` and `maxInteractionsBeforeCta`: the adapter counts the refusals (`adapter.info.counts.ctaBlocked`) and the Ad tab shows the rule as blocked. A tap on the CTA button or the end-card button is always a real tap.

Game settings of the ad (`settings.game`, R2 `adPreset` in `src/game/settings.mjs`): the compressed ad economy (5 start charges, double refill, `cashMult` so that the goal needs about 45 chips, no gems, 120 chips at most). The Ad tab shows the preset under the designer's overrides; the length presets (20 / 35 / 60 s) take the measured row of `data/adpreset.json` for a shipped stage (feature 019: the economy and the warm start of that stage, instant), use the analysis service `analysis.autoTune` for an edited stage when it is registered and otherwise scale `cashMult` (a labelled estimate, never presented as measured). A game with no use for the balance knobs and the length buttons sets adapter.adKnobs = false: the Ad tab then hides that whole block (the time cap field stays). A length button also writes the time cap (`ad.endCardAfterSeconds`, `docs/AD_PACING.md` section 11).

## 5. Size budgets

The limit of every network is checked on **its own basis** (the file for single HTML networks, the zip for Google / TikTok / Mintegral zip, the unzipped content for Vungle / Meta zip). Sizes are decimal MB (1,000,000 B) of the real exported file; every number below was measured by a real export of the real game, none is an estimate. **Every stage fits every network without `compressRuntime`**: `docs/size_table.md` lists 1125 exports (75 stages x 15 networks), none over its limit.

```
tools/heavy.sh node tools/size_all_stages.mjs               # 75 stages x 15 networks -> docs/size_table.md (generated; --stages 1,20 --networks facebook_html for a part; about 11 min on the shared box)
tools/heavy.sh node tools/tests/export_size_test.mjs        # facebook_html on all 75 stages + the checks below (about 3 min); --quick = stages 1 / 20 / 75, --table out.md
node pipeline/export/build_lite.mjs [--check | --report]    # (re)build / verify the lite variants (data/tex-lite, data/audio-lite)
node build/export-cli.mjs --level data/levels/75.json --network facebook_html --out dist/     # the CLI pulls the same levers; --no-fit = the raw defaults
```

### What is automatic: the size loop (`options.fit`, default `auto`)

`exportPlayable` exports once. When the file is over its network's limit it re-exports with these levers, **least visible first**, keeps the ones that save bytes and stops at the first fit (`options.fit = 'off'` keeps the raw defaults):

1. **base85 pack** (`options.encoding = 'b85'`): -6.25 % of the pack, invisible; the alphabet is script safe (no `<`, `>`, `&`, quotes, `$`, backslash, backtick).
2. **lite textures** (`settings.quality.profile = 'lite'`): 69 textures of the HUD, models, VFX and sprites are replaced by same-size lossy WebP variants (`data/tex-lite/`): per file the lowest quality that keeps PSNR >= 38 dB on the colour channels, the alpha channel always lossless (a lossy alpha showed as concentric bands in the sunburst of the stage-complete popup: found in the renders), 945,910 -> 702,606 B for those files; 28 files stay as they are (no saving of 10 % or more). Same pixel size, so the HUD's nine-slice borders (source pixels) and every UV stay valid; what changes is a few grey levels of colour noise at edges; the alpha is exact, so soft rays, glows and shadows stay smooth (renders and a contact sheet of the biggest textures: `specs/021-export-size/converge.md`).
3. **lite BGM** (`settings.audio.profile = 'lite'`): the music at 24 kbps, mono, 22.05 kHz (`data/audio-lite/bgm_ver_0.mp3`, 132,668 -> 79,647 B); the sound effects are never touched. Not needed by any stage today, it is the second step before the last resort.
4. **music off** (`settings.audio.bgm = false`): the last resort, the ad loses its music. Not needed by any stage today.

Each lever that stays is an `info` finding `SIZE_LEVER_APPLIED` with the measured saving (`report.levers` has the same as data); if every lever is used and the file is still over, the `SIZE_LIMIT` error stays with an `info` `SIZE_LEVERS_EXHAUSTED`. The designer's own settings and options are never changed: the levers act on the exported copy, and every export re-fits (an edit that adds bytes pulls the next lever by itself). **`compressRuntime` is never automatic**: no network has confirmed that it accepts a script that unpacks itself, so it stays a manual, flagged lever (`COMPRESSED_RUNTIME`).

The lite files are committed, deterministic data: `manifest.json` of each folder holds the sha256 of source and variant, quality, PSNR, bytes; the exporter copies the variant under the ORIGINAL path, so the runtime is untouched and no encoder runs in the browser. `build_lite.mjs --check` verifies every file (hash, decode, same size, a source changed after its variant was built = stale). Two exports of the same input are byte-identical, also through the lever loop (checked on stages 1 / 20 / 75 by `export_size_test`).

### The runtime

The ad runtime is 904,547 B (1,073,891 B when round 3 started; 1,091,653 B on the same tree with both cuts off: `node build/runtime.mjs --no-slim-planck --no-trim-shaders`):
- **planck.js** is built from its own 1.5.0 TypeScript sources through a generated barrel (World, Settings, Vec2, Box, Circle, Polygon, WorldManifold and the three contact modules the sim needs; no joints, edge, chain, serializer, testbed): 209,725 -> 113,292 B (-96 KB). The sim digests of the slim bundle equal the stock planck's on 6 stages (3,000 steps, bot with upgrades; `export_size_test`). A name the barrel does not provide falls back to the full library with a build warning.
- **three.js shader library** cut to the programs the game compiles (basic, shadow, background, plus those of any built-in material the project starts to use) and the chunks they and the project's own shaders `#include`: -91 KB. The test resolves every `#include` of the trimmed library; the e2e compiles every shader of the real stages in Chromium.
- The MIT notices of three.js, planck.js and fflate head the file.

### The numbers

| network | limit | basis | stage 1 | stage 20 | stage 75 |
|---|---:|---|---:|---:|---:|
| generic | 5.00 | file | 1.94 | 2.02 | 2.29 |
| mraid | 5.00 | file | 1.94 | 2.02 | 2.29 |
| applovin | 5.00 | file | 1.94 | 2.02 | 2.29 |
| unity | 5.00 | file | 1.94 | 2.02 | 2.29 |
| ironsource | 5.00 | file | 1.94 | 2.02 | 2.29 |
| mintegral | 5.00 | file | 1.94 | 2.02 | 2.29 |
| mintegral_zip | 5.00 | zip | 1.07 | 1.13 | 1.33 |
| vungle | 5.00 | unzipped | 1.94 | 2.02 | 2.29 |
| liftoff | 5.00 | file | 1.94 | 2.02 | 2.29 |
| facebook | 5.00 | unzipped | 1.94 | 2.02 | 2.29 |
| facebook_html | 2.00 | file | 1.94 | 1.95 (2.02 before: base85) | 1.98 (2.29 before: base85 + lite textures) |
| google | 5.00 | zip | 1.07 | 1.12 | 1.33 |
| tiktok | 5.00 | zip | 1.07 | 1.13 | 1.33 |
| moloco | 5.00 | file | 1.94 | 2.02 | 2.29 |
| inmobi | 5.00 | file | 1.94 | 2.02 | 2.29 |

Over all 75 stages (min / median / max, MB, `docs/size_table.md`): the single-file networks 1.94 / 2.08 / 2.29; the zip networks (Google, TikTok, Mintegral zip) 1.07 / 1.17 / 1.33; `facebook_html` 1.81 / 1.94 / 2.00. Liftoff Accelerate recommends 1 MB: every export is above that (the runtime alone is 0.90 MB), so it stays an advisory warning (`NET_SIZE_ADVISORY`), never an error; the network's own limit is 5 MB.

**`facebook_html` (Meta single HTML, 2.00 MB) on all 75 stages**, real exports: before any lever 1.94 / 2.08 / 2.29 MB (58 stages over 2.00 MB, round 2: all 75); with what the loop pulled (none: 17 stages, base85: 20 stages, base85 + lite textures: 38 stages) the files are 1.81 / 1.94 / 2.00 MB and **all 75 fit, with the music**. The loop stops at the first fit, so the tightest stage (8) has 691 B of headroom (stage 9 1,807 B, stage 5 3,659 B; five stages under 10 KB; regenerated after the time cap of feature 022 added 530 B to the runtime, 905,077 B): it is the 2,000,000 B reading of "2 MB" (the binary reading is 4.8 % more). The per-stage table (what each stage needed) is in `docs/size_table.md`.

What each lever buys, measured by one real `facebook_html` export per row (bytes of the file; in brackets the change against the raw row):

| lever (one at a time, `facebook_html`, `options.fit = off`) | stage 1 | stage 20 | stage 75 |
|---|---:|---:|---:|
| raw (b64, full textures, full BGM) | 1,943,198 | 2,017,018 | 2,285,585 |
| base85 pack | 1,878,427 (-64,771) | 1,947,632 (-69,386) | 2,199,415 (-86,170) |
| lite textures | 1,754,759 (-188,439) | 1,825,595 (-191,423) | 2,056,490 (-229,095) |
| lite BGM (24 kbps mono) | 1,872,519 (-70,679) | 1,946,339 (-70,679) | 2,214,906 (-70,679) |
| BGM off | 1,766,002 (-177,196) | 1,839,822 (-177,196) | 2,108,393 (-177,192) |
| compressRuntime (manual, never automatic) | 1,417,418 (-525,780) | 1,491,238 (-525,780) | 1,759,805 (-525,780) |
| b85 + lite textures (what most stages get) | 1,701,766 (-241,432) | 1,768,174 (-248,844) | 1,984,640 (-300,945) |
| b85 + lite textures + lite BGM | 1,635,507 (-307,691) | 1,701,915 (-315,103) | 1,918,380 (-367,205) |
| b85 + lite textures + BGM off | 1,535,647 (-407,551) | 1,602,055 (-414,963) | 1,818,522 (-467,063) |

Runtime 904,547 B. The loop's order follows the visible impact, not the saving: base85 first (free), then textures (the biggest saving that keeps the look), the BGM only if the textures were not enough.

Gaps, said plainly: the lite audio quality was judged by a decode check and by ffmpeg's signal-to-distortion number, not by listening; Meta's real acceptance of a base85 pack or of the lite textures is untested (mocks only, section 1); the `facebook_html` profile itself has confidence "low" (the 2 MB figure comes from secondary sources).

## 6. The 15 network profiles and their preview tools

Each profile: what the file is, the limit and its basis, whether a redirect without a tap is allowed, the call our CTA makes, how far the profile can be trusted, where to preview. Sources, quotes and caveats: `sources[]` and `notes[]` of the profile (also in the Network tab, "Notes").

| id | file | limit (basis) | auto redirects | the CTA call we make | confidence | preview / test tool of the network |
|---|---|---:|---|---|---|---|
| generic | html | 5 MB (file) | allowed | `window.open(storeUrl, '_blank')` | high | - |
| mraid | html | 5 MB (file) | forbidden | `mraid.open(storeUrl)` | high | [Kayzen Ad Viewer](https://play.kayzen.io/ad-viewer/index.html) |
| applovin | html | 5 MB (file) | forbidden | `mraid.open(storeUrl) + ALPlayableAnalytics.trackEvent('CTA_CLICKED')` | high | [AppLovin Playable Preview](https://p.applov.in/playablePreview?create=1) |
| unity | html | 5 MB (file) | forbidden | `mraid.open(storeUrl)` | high | [Unity Ad Testing app](https://docs.unity.com/en-us/grow/acquire/creatives/creative-packs/test) |
| ironsource | html | 5 MB (file) (advice 4 MB) | forbidden | `dapi.openStoreUrl()  or  mraid.open(storeUrl)` | low | [ironSource Playable Test Tool (not fetchable)](https://demos.ironsrc.com/test-tool/?adUnitLoader=dapi&mode=testing) |
| mintegral | html | 5 MB (file) | discouraged | `window.install()` | medium | [Mindworks playable test guide / preview](https://www.mindworks-creative.com/review/doc) |
| mintegral_zip | zip | 5 MB (zip) | discouraged | `window.install()` | low | [Mindworks playable test guide / preview](https://www.mindworks-creative.com/review/doc) |
| vungle | zip | 5 MB (unzipped) | forbidden | `parent.postMessage('download','*')` | medium | [Liftoff Creative Verifier](https://support.vungle.com/hc/en-us/articles/4908908675355-Test-Your-Playable-Asset-With-Our-Creative-Verifier) |
| liftoff | html | 5 MB (file) (advice 1 MB) | forbidden | `Liftoff.open()  or  mraid.open()` | medium | - |
| facebook | zip | 5 MB (unzipped) | discouraged | `FbPlayableAd.onCTAClick()` | low | [Meta Ads Manager playable preview](https://en-gb.facebook.com/business/help/412951382532338) |
| facebook_html | html | 2 MB (file) | discouraged | `FbPlayableAd.onCTAClick()` | low | [Meta Ads Manager playable preview](https://en-gb.facebook.com/business/help/412951382532338) |
| google | zip | 5 MB (zip) | discouraged | `ExitApi.exit()` | high | [Google Ads asset upload preview (App campaigns)](https://support.google.com/google-ads/answer/9981650?hl=en) |
| tiktok | zip | 5 MB (zip) | forbidden | `window.openAppStore()` | medium | [TikTok Ads Manager preview (no store jump)](https://ads.tiktok.com/help/article/playable-ads?lang=en) |
| moloco | html | 5 MB (file) | forbidden | `FbPlayableAd.onCTAClick()` | high | - |
| inmobi | html | 5 MB (file) | forbidden | `mraid.open(storeUrl)  or  FbPlayableAd.onCTAClick()` | medium | - |

## 7. What the end-to-end test checks on the real game

`tools/export_real_e2e.mjs` exports the real game and opens the file from `file://` in headless Chromium with the network's mock, with the real sim, renderer, HUD and audio engine. Per network (stage 1; portrait and landscape and the three store platforms alternate over the matrix): the export has no errors and fits its limit; the ad reaches `ready`; the HUD is visible and fills the screen; the scene renders (draw calls, triangles > 0); the network got its documented ready calls; the persistent CTA button calls the network's CTA exactly once for a double click and once more for a later click, with the store URL of the platform; the first tap starts the run and spawns a chip; the network got its start calls; the reference bot reaches the goal (with the forced economy of the header of the file); the stage-complete popup shows, NEXT opens the end card, the end hook fires once, the end-card CTA is one network call, retry restarts the stage and the goal is reachable again; zero console errors or warnings, zero page errors, zero requests outside the file and the network's own SDK tags. Extra: pause on host / page visibility (generic, AppLovin), the three automatic redirect rules on four networks (generic, Mintegral, AppLovin, Google; `--full` = all) including the refusal on networks that forbid them, the AppLovin rule "no DOM access before the MRAID ready event" on the real export, stages 1 / 20 / 75, and a recording run of the pack.

**Last full run (2026-10-05, about 12:15-12:20Z, `tools/heavy.sh node tools/export_real_e2e.mjs`, the box at load 2-5 on 2 cores, SwiftShader, on the runtime with the time cap of feature 022): 520 / 520 checks, 24 flows, 0 failed, 312 s** (`--quick`, the variant that `tools/test_all.mjs` runs: 273 / 273). History of the one flow that is sensitive to the load, `redirects`: at 09:15Z `redirects / stage 1 / google` failed 3 checks of the wall-clock timing of the automatic CTA (`autoCtaAfterSeconds fires once: expected 1, got 0`, 513 / 516, starved by the load); at about 11:20Z the same flow failed on generic / applovin / mintegral at load 5 for a different reason (a race of the TEST: the forced economy wins the stage about one sim-second after the first tap, before the flow paused the ad, and the stage-complete popup then held the end card back), reproduced under three busy loops with a state dump and fixed in the test (the ad is paused before the presses and the flow asserts that the attempt still runs; 190 / 190 under load 5 afterwards). The flows: stage 1 on all 15 networks (15 files), stage 1 generic in the other orientation, stage 20 generic landscape, stage 75 generic portrait, the redirect rules on generic / mintegral / applovin / google (9-10 checks each), the AppLovin DOM rule on the real export (10 checks) and the recording run of the minimal pack (8 checks). Per play flow 24-35 checks (the `deep` flows of generic and applovin have more: pause / resume and the stage-complete popup). The ad reaches `ready` after 1.4-3.5 s (it warm-starts the stage since feature 019), the bot reaches the goal after 0-1.7 sim-seconds with the forced test settings (`goalCash 4`, `cashMult 100`, 8 charges: a test setting that shortens the run, NOT the balance of the game), 22 / 31 / 34 draw calls and 15,919 / 17,454 / 28,260 triangles on the first frames of stages 1 / 20 / 75 (the warmed-up numbers of a running stage are in `tools/perf_game.mjs`). The size levers are exercised in the real browser by `node tools/export_real_e2e.mjs --networks facebook_html --stages 75 --no-minimal` (10:07Z, after the lite alpha fix): stage 75 as `facebook_html` leaves the exporter with `encoding+textures` (base85 pack, lite textures, 1.98 MB) and plays: 24 / 24 checks (ready, HUD, run, popup, end card, CTA calls, no console error). Only the mocks of the networks were used, never a real network (section 1).

| stage | network | view | file | limit | ready s | win (sim s) | draw calls | triangles | levers |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | generic | landscape | 1.94 MB | 5.00 MB | 5.1 | 0.3 | 22 | 15919 | - |
| 1 | mraid | portrait | 1.94 MB | 5.00 MB | 3.2 | 0.5 | 22 | 15919 | - |
| 1 | applovin | landscape | 1.94 MB | 5.00 MB | 3.0 | 0.4 | 22 | 15919 | - |
| 1 | unity | portrait | 1.94 MB | 5.00 MB | 4.1 | 0.5 | 22 | 15919 | - |
| 1 | ironsource | landscape | 1.94 MB | 5.00 MB | 3.8 | 0.5 | 22 | 15919 | - |
| 1 | mintegral | portrait | 1.94 MB | 5.00 MB | 3.4 | 0.5 | 22 | 15919 | - |
| 1 | mintegral_zip | landscape | 1.07 MB | 5.00 MB | 3.0 | 0.5 | 22 | 15919 | - |
| 1 | vungle | portrait | 1.94 MB | 5.00 MB | 3.4 | 0.5 | 22 | 15919 | - |
| 1 | liftoff | landscape | 1.94 MB | 5.00 MB | 4.0 | 0.5 | 22 | 15919 | - |
| 1 | facebook | portrait | 1.94 MB | 5.00 MB | 3.6 | 0.5 | 22 | 15919 | - |
| 1 | facebook_html | landscape | 1.94 MB | 2.00 MB | 3.2 | 0.5 | 22 | 15919 | - |
| 1 | google | portrait | 1.07 MB | 5.00 MB | 4.4 | 0.5 | 22 | 15919 | - |
| 1 | tiktok | landscape | 1.07 MB | 5.00 MB | 4.2 | 0.4 | 22 | 15919 | - |
| 1 | moloco | portrait | 1.94 MB | 5.00 MB | 4.4 | 0.5 | 22 | 15919 | - |
| 1 | inmobi | landscape | 1.94 MB | 5.00 MB | 3.2 | 0.3 | 22 | 15919 | - |
| 1 | generic | portrait | 1.94 MB | 5.00 MB | 6.0 | 0.5 | 22 | 15919 | - |
| 20 | generic | landscape | 2.02 MB | 5.00 MB | 5.1 | 1.7 | 31 | 17454 | - |
| 75 | generic | portrait | 2.29 MB | 5.00 MB | 5.6 | 0 | 34 | 28252 | - |

## 8. Command line

```
node build/export-cli.mjs --level data/levels/1.json --network mintegral --out dist/ [--settings s.json] [--ad ad.json] [--compress] [--encoding b85]
node build/export-cli.mjs --all [--out dist/matrix] [--network a,b] [--levels 1,20,75] [--table docs/img/size_table.md]
node build/export-cli.mjs --list-networks            # id, output, limit
node build/export-cli.mjs --game mock ...            # the mock game (src/game-mock: no sim, no renderer; for tests of the pipeline itself)
  --ios <url> --android <url> --store <url>          # store links (shortcut of --ad)
  --no-prune                                         # ship the unpruned JSON documents (diagnostics)
  --no-fit                                           # do not pull the size levers by itself (section 5: the raw defaults)
  --profiler                                         # a TEST build with the profiler add-on, names end in _PROFILE, never upload it (docs/PROFILER.md)
```
The default game is the real Gold Grinder. When a file is over its network's limit the CLI pulls the size levers of section 5 (and prints each as `SIZE_LEVER_APPLIED`). The exit code is 1 when an export has errors.

## 9. Tests

| command | what it covers |
|---|---|
| `node tools/tests/publish_test.mjs` | pure logic: reports, size parts, levers, presets, validate codes, matrix zip, texts (51 checks) |
| `node tools/tests/assets_test.mjs` | the real manifest: every runtime request is in the pack, pruned documents match the files, missing files are errors (14 checks) |
| `node tools/tests/export_size_test.mjs [--quick] [--table out.md]` | feature 021: the slim runtime (planck digests equal the stock library, no shader `#include` hole), the lite variants against their manifests, 15 networks x stages 1 / 20 / 75 on the real file, `facebook_html` <= 2,000,000 B on all 75 stages with the automatic levers (`--quick` = stages 1 / 20 / 75), lever estimates vs measured savings, the pack carries the variants under the original paths, byte-identical repeat exports (slow, ~3 min; run it through `tools/heavy.sh`) |
| `node tools/tests/export_size_quick_test.mjs` | `export_size_test.mjs --quick` as a suite of its own, the one `test:all:fast` runs (49 checks, about 1-2 min) |
| `node tools/size_all_stages.mjs` | 75 stages x 15 networks -> `docs/size_table.md` (generated, ~11 min; `--shard k/n` / `--merge` / `--parallel 2`) |
| `node pipeline/export/build_lite.mjs --check` | every lite texture / audio variant against `manifest.json` (sha256, decode, same pixel size, PSNR, no stale source) |
| `node tools/publish_ui_test.mjs` | the Publish studio in Chromium (40 checks, screenshots in `scratch/a5/`) |
| `node tools/tests/profiler_test.mjs`, `profiler_export_test.mjs`, `profiler_browser_test.mjs`, `node tools/profiler_ui_test.mjs` | the profiler add-on, its exporter option, a real exported ad in Chromium, the studio card (docs/PROFILER.md section 8) |
| `node tools/export_real_e2e.mjs [--quick] [--full]` | section 7 (slow, run it through `tools/heavy.sh`) |
| `node pipeline/export/test_export.mjs --quick` | the exporter end to end against the mock game (unit part: `--no-browser`) |
| `node pipeline/networks/test_networks.mjs --export`, `test_adapters.mjs`, `test_entry.mjs` | the profiles, the adapters against the mocks, the AppLovin DOM rule |
| `node tools/tests/adapter_test.mjs --game real` | GameAdapter conformance of the real game on all 75 stages |
| `npm run test:all` / `test:all:fast` | everything; the slow suites (`export_size` = all 75 stages, `export-real-e2e`, `networks-entry`, `export-e2e`) are skipped by `:fast`, which runs `export_size_quick` instead |

## 10. Decisions and known gaps

- **Mocks only** (section 1). A real upload to each network is manual work for whoever runs the campaigns.
- **iOS store id is unknown.** The placeholder stays in the defaults and is flagged in the Ad tab, the preflight list, the export report and the CLI until a real link is set; Android is `com.example.templateproject`.
- **The preview is a `srcdoc` iframe** (`sandbox="allow-scripts allow-same-origin"`): the studio opened from `file://` has an opaque origin, so a blob URL would be cross-origin and the studio could not read the ad's status or capture the poster. `srcdoc` inherits the origin. The iframe has no `allow=` list (it produced permission-policy console errors).
- **The sim carries the rules** (generated modules), so `rules.json` and `machines.json` are never in a file.
- **The ad economy is R2's** (`adPreset`); the Publish tab only shows and overrides it.
- **Size levers are automatic, `compressRuntime` is not** (section 5): base85, lite textures, lite BGM, music off, in that order, only while the file is over its limit. The lite variants are precomputed data (`pipeline/export/build_lite.mjs`); a texture added to `data/` has no variant until that script runs again (it is then just not shrunk), and the new variants deserve a look (original | lite | difference side by side): a PSNR number alone passed a banded sunburst once (the alpha is lossless since and `--check` compares it with the source).
- **Not done:** judging the lite BGM by ear, an esbuild plugin that would cut the editor-only part of `src/game/assets.js` out of the ad runtime (about 10 KB), real iOS link, real-network acceptance (also of the base85 pack and the lite textures on Meta), a `--game real` perf run on a real GPU (the numbers of `tools/perf_game.mjs` come from SwiftShader software GL).
