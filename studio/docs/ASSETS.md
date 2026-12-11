# ASSETS - image and audio quality in the studio

Module `src/app/modules/assets` (dock panel "Assets", bottom band, roles UA + Dev). It lets a designer trade bytes for quality per file, and the result is what the studio previews, plays and exports.

## What it does
- **Image** (`.webp .png .jpg .jpeg`): WebP quality 1-100 and scale 0.1-1 (canvas `toBlob`), a draggable original | edited comparison, bytes and size before -> after. A data image (normal / mask / matcap ...) shows a warning: lossy compression changes what it means. `GameAdapter.isDataAsset(path)` replaces the default name regex.
- **Audio** (`.ogg .mp3 .wav .m4a`): trim by dragging the two bars on the waveform, volume, mono, Ogg Opus bitrate. The output is always Ogg Opus (48 kHz, `OfflineAudioContext` render, WebCodecs `AudioEncoder`, the muxer in `ogg.mjs`), written under the same bank path. The bitrate steps down (96 ... 8 kbps) until the result is smaller than the original; if even 8 kbps is not smaller the original is kept (a notice says so). Original / edited buttons play both for A / B listening.
- **Opus needs Chromium** (Chrome, Edge). Firefox and Safari have no `AudioEncoder`: the panel says so and audio edits are not written; image editing needs a canvas that encodes WebP, which is also Chromium (other browsers fall back to PNG; the panel then shows "this browser cannot encode WebP" and the file keeps its original bytes).

## Where it is stored and applied
- `settings.assetPrefs = { [bankPath]: pref }` - one undoable `editor.patch` per edit (coalesced while dragging); saved with the project like every setting. `image: { q, scale }`, `audio: { trim: [s, e], gain, mono, kbps }`. `validateSettings` knows the key; `exportSettingsFor` drops it (editor-only, like `modelDetail`).
- `fx.js` `syncAssetPrefs()` runs on every settings change of that key and on every project load: it keeps the **original bytes** in memory (`originalOf(path)`), writes the edited bytes into `editor.assets.bank`, puts the originals back for entries that disappeared (undo, reset, another project), then emits the topic `assetfx`. Publish (`bankForExport` reads `editor.assets.bank`), the playtest (`bankForPlaytest`), Model Lab and the edit viewport therefore all see the edited bytes. The Publish results cache is invalidated by `assetfx`; the edit viewport recreates its game renderer on it.
- An edited image keeps its bank path (a `.png` path holds WebP bytes: `<img>`, `createImageBitmap` and three's loaders sniff the content, not the extension). An edited sound is Ogg Opus under its path.
- Opening a file in the panel writes nothing; only a change against what the project holds is an edit.

## Studio-wide quality and CLI export
- The build defaults in `src/app/core/studio-defaults.json` use image quality 80 at 50% of the source size. The first matching folder rule applies. `unity/ui/production/` uses quality 100 and 100% scale, and `unity/production/textures/` keeps its existing bytes. Per-file edits take priority, and full-quality assets are protected.
- Global quality applies to assets used by the current scenario. Images use the full-resolution source when available. The bank retains the existing bytes if applying a global image setting would make the file larger.
- The local Studio stores global settings in `studio-defaults.json` and shared clip adjustments in `data/shared-audio.json`. Offline builds embed the saved values and store later edits in the browser.
- The saved audio table checked on 11 December 2026 has 41 entries, 36 with adjustments and five set to `null`. The rifle, LMG and Minigun shot clips use their full duration at 96 kbps mono. The rocket impact and flight clips use 48 kbps mono, trimmed from 0 s to about 1.504 s and 1.199 s. All five use gain 1. The clip table stores exact trim points. [Runtime volumes and rate limits](../../Playable/Zombie_Weapon_Value.md#d-âm-lượng-sfx-và-giới-hạn-phát).
- The CLI reads `data/shared-audio.json` and per-file or global quality supplied through `--settings`. CLI exports can differ from Studio exports because the CLI does not load the browser's Studio settings or its image folder rules.
- The upload policy of the UI editor (`src/shared/ui/ops.mjs`: warn > 300 KB, refuse > 3 MB) predates the decision that only the final build size gates the ad; it is independent of this module and left as is.

## Files
`index.js` (register: panel, command `module.assets.open`, `startAssetFx()`), `fx.js` (processing, bank sync, `setPref`), `ogg.mjs` (pure Ogg Opus muxer), `AssetLab.jsx`, `assets.css`, `strings.js` (`al.*`, `panel.assets`).

## Tests
`node tools/tests/ogg_mux_test.mjs` (CRC against a bitwise implementation, page layout, lacing, a parsed round trip), `node tools/assets_ui_test.mjs` (mock game build: lists, image edit / compare / data warning / isDataAsset, audio trim / mono / Ogg Opus decodes back, bank sync on edit / undo / reset / project load, Publish size follows the bank, viewport renderer recreated, no Opus encoder = message), `publish_test` (schema key, `exportSettingsFor`).
