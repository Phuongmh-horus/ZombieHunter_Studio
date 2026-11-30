---
name: playable-studio-optimize-lab
description: >-
  Dựng lại tab Tối ưu (Optimize) của Idle Farm studio cho tool/game mới: đo dung
  lượng bằng export thật theo từng mạng quảng cáo, lever có ước lượng tiết kiệm,
  "Fit under limit" một bước undo, Texture Lab (so sánh gốc/đã xuất, scale,
  quality, alpha, PNG/WebP, giảm màu), Performance view (GPU, ảnh không dùng),
  preset chất lượng và xem trước đúng như export (WYSIWYG). Dùng khi thêm hoặc
  port chức năng tối ưu dung lượng/hiệu năng, giao diện Optimize, lever export.
---

# Optimize Lab (tối ưu dung lượng + hiệu năng)

Bản tham chiếu đang chạy: `src/app/modules/optimize/` (tab `optimize`) + `src/game/assets.js` (`encoders`, `imageLever`) + `assetManifest` trong `src/game/index.js`. Tài liệu gốc: `docs/modules/audio.md` (phần Optimize, Texture Lab, Performance). Khi port, **copy nguyên thư mục module rồi sửa phần gắn với game**, đừng viết lại từ đầu.

Audio Lab nằm cùng module nhưng có skill riêng: `playable-studio-audio-lab`. Model 3D: `playable-studio-model-optimization`.

## 1. Nguyên tắc không được phá

1. **Số đo là export thật.** Dung lượng hiển thị = `exportOne(...)` (src/export/matrix.js) qua cache `measure()` của Publish store, khóa theo `editor.rev` + network. Không tự cộng bytes để báo "vừa limit".
2. **Một nguồn sự thật cho asset ship:** `adapter.assetManifest(compiled, {}, { bank })` trả `{ files, reasons, replace, missing }`. Studio, CLI (`build/export-cli.mjs`) và preview đều đi qua nó. Lever nào không đi qua manifest thì export sẽ không thấy.
3. **Encoder đăng ký, không import cứng:** `encoders.image / encoders.audio` (src/game/assets.js) là slot null; studio gán bản browser (`S.registerEncoders()`), CLI gán `encoders-node.mjs`. Cả hai dùng chung `pixels.js` (alpha/levels) để CLI và studio ship cùng bytes.
4. **Giữ bản gốc nếu re-encode không nhỏ hơn** ("keep original if larger") — ở manifest và hiển thị ở Texture Lab.
5. **Mọi thay đổi là patch tài liệu có undo:** `editor.patch('level', path, value, { label, coalesce })`; thao tác nhiều path (Fit, preset, áp cho nhóm ảnh) bọc trong `editor.group(label, fn)` = **một** bước undo. Slider dùng `coalesce` để kéo liên tục chỉ ra một bước.
6. **Thiết lập nằm trong document** (`doc.optimize`, `doc.audio.mode`, `doc.fx.quality`), có default trong `defaultProject()` và được `normalizeDoc` điền cho tài liệu cũ. Không lưu lever trong localStorage.

## 2. Schema `doc.optimize` (src/game/doc.js)

```js
optimize: { textureScale: 1, webpQuality: 0.82, maxPixelRatio: 2, antialias: true,
            music: true, musicSeconds: 24, musicStart: 0, voices: true, dropUnused: true,
            particles: 1, images: {} }
// images[id] = { scale, quality, alpha:'keep'|'clean'|'hard', format:'webp'|'png', levels: 0 | 2..64 }
```

`imageLever(doc, id)` gộp per-image × global: `scale = p.scale * textureScale`, `quality = p.quality ?? webpQuality`, `plain` = không cần re-encode. Mọi chỗ (manifest, Texture Lab, cột "lever" trong bảng file) gọi cùng hàm này.

## 3. Giao diện (giữ nguyên bố cục để người dùng quen tay)

Dock tab đăng ký trong `index.js`:
```js
registerPanel({ id: 'optimize', slot: 'dock', order: 15, title: 'op.title', icon: 'bolt', component: OptimizePanel });
registerCommand({ id: 'optimize.fit', label: 'op.cmd.fit', icon: 'wand', group: 'optimize', when: () => !!editor.level, run: () => S.fitUnderLimit() });
editor.provide('optimize', { state, measure, fit, manifest, refreshManifest, setNet, applyPreset, setView, setWysiwyg, exportedOverrides });
```

Bố cục `op-root` = cột trái cố định **Budget** + vùng phải `op-main`:

| Vùng | Nội dung |
|---|---|
| **Budget** (trái) | Select mạng (`tên · limit`), số lớn `measured / limit (basis)` màu ok/warn(>90%)/over, thanh %, thanh xếp chồng theo nhóm `images audio fonts data runtime` (màu `--acc --warm --info --ok --tx-3`), nút accent **Fit under limit** (hiện bước đang thử), kết quả Fit liệt kê từng bước `→ KB`, danh sách mọi mạng có mini-bar + nút "Đo tất cả" |
| Thanh trên `op-top` | Segmented 3 view: **Levers / Files / Perf** + toggle **WYSIWYG** (xem trước như export) |
| View Levers | Mỗi `Lever` = `Field` + nhãn tiết kiệm `−KB` (hoặc nhãn "chỉ hiệu năng"): texture scale (100/75/50%), WebP quality 0.4–0.9, audio mode Clips/Synth music/Synth all, music on, music loop (0 = full), praise voices, praise images, particles 0.1–1, max pixel ratio 1/1.5/2×, antialias. Bên cạnh: khung **Perf** |
| View Files | Bảng mọi file ship (chấm màu loại, tên, KB trước, KB sau xanh nếu giảm, lever đang áp), click ảnh → **Texture Lab** bên phải |
| View Perf | `PerfAssets` (pixel, GPU ≈ w·h·4·1.33, KB, "được dùng bởi", cờ chỉ-ẩn, "Clear N references") + khung **Perf** |
| Khung Perf | FPS / draw calls / tris / particles đo bằng `useRaf` mỗi 0.5 s từ `gl.info.render`; Segmented preset **Low / Medium / High** |

**Texture Lab** (`TexturePanel.jsx`): split view kéo được (trái gốc, phải bản ship), zoom; size, quality, alpha keep/clean/hard, format, colour levels; áp cho ảnh / nhóm (`catalogue.group`) / tất cả — mỗi lần một bước undo (`setImageOverrides(ids, o, label)`); reset; **Heaviest 10** với gợi ý một click (`suggest(r)`: >1024² → 50% + clean, >512² → 75% + clean, còn lại clean + q0.7), tiết kiệm dự đoán là encode thật.

UI dùng kit chung (`src/app/ui/kit.jsx`: `Button IconButton Field Slider Segmented Toggle Select Spinner Empty Section Stat`), icon từ `ui/icons.jsx`, class prefix `op-` trong `optimize.css`, chuỗi i18n prefix `op.` (vi trước, en fallback, dạng `[key, vi, en]` qua `registerStrings`). Gắn `data-op="..."` lên mọi control để test browser bắt được.

## 4. State ngoài Preact (`store.js`)

- `state = { net, man, manBusy, sel, fit, fitBusy, cat, view, wysiwyg, aclip }` + `store` (Emitter, topic `change`). Panel re-render bằng `useOpt()` (nghe optimize store, publish store và topic `level`).
- `useAutoMeasure()`: đo khi mở tab, đo lại debounce 1.5 s sau mỗi sửa tài liệu.
- `manifestOf(level)` → rows `{path, kind, id, why, before, after, lever, w, h, gpu}` sắp nặng nhất trước, thêm dòng `level.json`.
- `packFactor(report)`: bytes text / bytes raw (base64 ≈ 1.33, base85 ≈ 1.25) — nhân vào ước lượng để `−KB` khớp file HTML.
- `saving(id)`: ước lượng nhanh từ manifest cho nhãn lever; Fit thì luôn đo thật.

## 5. Fit under limit

`FIT_STEPS` = danh sách `{ id, path, value, when(doc) }` theo thứ tự **ít thấy nhất trước**:
`q80 → loop20 → tex75 → synthMusic → synthAll → voices off → praiseImages off → q65 → loop10 → tex50 → musicOff → q50`.

Thuật toán (giữ nguyên): clone document → đo `before` → lần lượt bật bước nếu `when` đúng, đo lại; **chỉ giữ bước làm file nhỏ hơn**, dừng khi ≤ limit → ghi tất cả bước giữ lại trong **một** `editor.group('Fit under limit')`. Không bao giờ sửa document thật giữa chừng. Kết quả `{ fits, before, after, limit, steps }` hiển thị ở Budget. Mỗi `id` cần chuỗi `op.step.<id>`.

## 6. WYSIWYG và hiệu năng

- WYSIWYG: `exportedOverrides()` chạy lại `assetManifest`, biến bytes re-encode thành blob URL (memo theo bytes) → `game.res.setOverrides(map)` + `game.setDoc(level, { keepSim: true })`. Debounce 600 ms sau sửa; bỏ qua nếu chữ ký URL không đổi; hủy run cũ bằng counter.
- Preset chất lượng `PRESETS.low/medium/high` = map path→value (fx.quality, particles, maxPixelRatio, antialias); `presetOf()` nhận diện preset hiện tại để Segmented sáng đúng nút.
- Ảnh không dùng: `usage.js` `imageUsage(doc, cat, scenes)` + `dropCandidates`; chỉ xóa tham chiếu của phần tử **ẩn tường minh** (`visible:false`, `enabled:false`), ảnh ẩn do tắt mechanic chỉ báo cáo.

## 7. Port sang game mới

1. Copy `src/app/modules/optimize/` và giữ `'optimize'` trong `MODULE_NAMES` (build/build.mjs).
2. Trong adapter (`src/game/index.js`), `assetManifest` phải: liệt kê đúng file level cần, gọi `encoders.image` với `imageLever` cho từng ảnh, chỉ thay khi nhỏ hơn, bỏ clip `isSynth`, cắt nhạc bằng `encoders.audio` khi `musicSeconds > 0`. Ghi `reasons[path] = 'image <id>' | 'sound <name>'` — bảng Files và `saving()` đọc tiền tố này.
3. Thêm `optimize` default vào `defaultProject()` + `normalizeDoc`.
4. Sửa phần gắn game: `saving()` (id `bg_music`, `praise_*`, regex ảnh praise), `FIT_STEPS` (lever nào game không có thì bỏ), Levers (bỏ hàng praise nếu không có), `IMAGE_DEFAULTS`.
5. `catalogue` (`assets.json`) cần `images[id] = { file, w, h, group }`, `audio[name] = { file, bytes, dur }`.
6. Runtime đọc `maxPixelRatio`, `antialias`, `particles` (FarmPlayable `_withSettings` / renderer).

## 8. Kiểm chứng

- `node build/build.mjs` rồi `node tools/modules/optimize.mjs dist/dev_<name>.html` (browser: tab, lever, Fit một bước undo, Texture Lab, decode ad xuất ra để chắc PNG ship dưới path `.webp` vẫn hiển thị).
- `node tools/modules/mp3_test.mjs` (cắt frame MP3).
- `node build/export-cli.mjs --all --out dist/matrix`: CLI phải ra cùng kích thước với số Budget báo cho cùng document.
- Gate chung: `node tools/test_all.mjs --fast --jobs 2` (xem skill `playable-studio-test-suite`).

Bàn giao: kích thước trước/sau theo mạng, các bước Fit đã giữ, lever nào chưa nối CLI.
