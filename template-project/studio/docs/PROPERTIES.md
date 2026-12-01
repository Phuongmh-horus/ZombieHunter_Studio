# Properties module (`src/app/modules/properties`)

A panel (`id: 'properties'`, slot `inspector` = dock Right, roles `ve, ua, dev`) whose sections plug in through the slot `properties.section`
(`registerSlot({ id, slot: 'properties.section', order, roles, component, when? })`; every item sits in its own error boundary and follows `roles`).

| Section (order) | Writes | Hook it needs |
|---|---|---|
| Stage (10) | nothing itself: renders the slot `properties.stage`, hides while it is empty | none (a game plugs its stage form in) |
| Background (20) | `settings.backgroundMode` (`default \| image \| color`), `settings.background`, `settings.backgroundImage` | none; `properties.background.extra` for game controls |
| Audio (30) | `settings.audio.{bgm, masterVolume, bgmVolume, sfxVolume}`, uploaded BGM `audio.bgmData` + `bgmName` (3 MB at most), `audio.sfx[id]` | per-SFX list: `adapter.audioEvents` |
| Camera (40) | the camera through `adapter.camera` (default `settings.camera`) | `adapter.camera`; hidden without it and when `adapter.camera.readOnly` |

- **Object sections** (2026-12-01, `docs/adr/0002`): a section item may declare `selected(editor) -> boolean`. While one answers true (the inspector of the picked object), Stage / Background / Audio / Camera hide, like Unity's Inspector; with nothing picked they come back.
- **`adapter.camera.readOnly`**: the game owns its camera (Zombie Hunter: the Unity pose of each map). The Camera section hides, `syncCamera` never writes it or rebuilds the renderer; the Scene can still look through `renderer.gameCamera()`.
- Every field edit is one undo step (`editor.patch` / `patchMany`; scrubbing the same field within 900 ms merges).
- Background: `BackgroundEditor` (`Background.jsx`) is the only editor of the three background keys. The UI editor's Background tab renders it too. The mode is resolved by `exportSettingsFor`, so the ad runtime is unchanged and an export without `backgroundMode` is byte for byte what it was.
- Camera: the UI edits a normalized `Cam` (`camera.mjs`). The module listens to `settings` and calls `renderer.setCamera(cam)` on the viewport's renderer; `false` makes the viewport dispose and recreate it (`Viewport.rebuildRenderer`). Linking the camera to the Scene view belongs to the scene module.
- The Core host applies none of `settings.audio.*`, `settings.camera`: the game reads them (contract: `docs/EDITOR_CONTRACT.md` section 7).
- Test game: `src/game-mock` declares `camera` and `audioEvents` and a renderer with `gameCamera` / `setCamera`. Tests: `tools/tests/camera_math_test.mjs`, `tools/properties_ui_test.mjs`, the Properties block of `tools/tests/publish_test.mjs`.
