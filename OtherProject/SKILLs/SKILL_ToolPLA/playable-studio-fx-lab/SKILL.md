---
name: playable-studio-fx-lab
description: >-
  Dựng lại FX Lab (tab Hiệu ứng) của Idle Farm studio cho tool/game mới: luật
  hiệu ứng theo sự kiện gameplay (điều kiện + chuỗi action), chỉnh cường độ
  juice có sẵn 0..2, bảng màu, ambience, trail, combo meter, ăn mừng end card,
  recipe/preset một bước undo, bắn thử trên sân khấu thật với bộ đếm particle.
  Toàn bộ là dữ liệu trong doc.fx, texture procedural 0 byte. Dùng khi thêm,
  chỉnh, port hiệu ứng/particle/juice hoặc giao diện chỉnh effect.
---

# FX Lab (chỉnh sửa hiệu ứng)

Bản tham chiếu: runtime `src/game/fx.js` (`Fx`, `Confetti`, `FxRules`, `ACTIONS`, `EVENT_META`, `PALETTES`, `RECIPES`, `END_PRESETS`) + studio `src/app/modules/fx/` (`FxPanel.jsx`, `strings.js`, `fx.css`, `index.js`). Tài liệu gốc: `docs/modules/fx.md`. Port = **copy hai phần này rồi thay bảng sự kiện và điểm hook**, giữ nguyên engine và UI.

## 1. Nguyên tắc

1. **Juice hard-code của game là nền, luật chỉ cộng thêm.** Một hook duy nhất: `FxRules.run(e, this)` ngay sau `this.events.push(e)` trong `_onEvent` của playable (`src/game/playable.js`). Không rải lời gọi fx khắp gameplay.
2. **Cường độ juice có sẵn qua `fx.mul`:** `run` đặt `fx.mul = builtin[event].intensity` (0 = tắt, 1 = gốc, 2 = gấp đôi) cho phần juice chạy sau nó; `Fx.update` reset về 1 mỗi frame. `install(g)` bọc idempotent (cờ `__fx_<k>`) `scene.shake`, `confetti.fire`, `ui.floater / praise / coinsToHud` để tôn trọng `mul`. Mặc định = **pixel y hệt bản trước** (kiểm bằng `fx_regress.mjs`).
3. **0 byte asset:** mọi sprite particle vẽ procedural vào một atlas canvas 4×4 (glow, drop, star, leaf, coin, dust, square, heart, ring, spark, puff, splash + 4 ô emoji). Một instanced draw call cho toàn bộ particle; `FX_MAX = 1800` là trần cứng.
4. **Tất định:** mọi ngẫu nhiên lấy từ `fx.rnd()` có seed (`chance`, phân tán). Không `Math.random` trong luật.
5. **Chất lượng:** `fx.q = (quality low ? 0.45 : 1) * optimize.particles` nhân vào mọi số lượng phát ra; ambience không vượt 60% cap. Lever particles nằm ở Optimize (`playable-studio-optimize-lab`).
6. **Document là nguồn sự thật**, mỗi cử chỉ = một bước undo; preset cả section = `replaceSection('fx', presetFx(cur, id), label)` (một bước).

## 2. Schema `doc.fx` (default trung tính trong `defaultProject().fx`, tài liệu cũ được `normalizeDoc` điền)

```js
fx.rules[] = { id, name, enabled, on: <EVENT_META key>,
               cond: { minValue, plant, by, every, chance },   // để trống = luôn chạy
               do: [ { kind, ...params } ] }
fx.builtin.<event> = { enabled, intensity: 0..2 }             // thiếu = bật, 1
fx.palette  = 'default'|'candy'|'gold'|'cozy'|'neon'|'ocean'  // màu rule tường minh thắng palette
fx.ambient  = { pollen, fireflies, leaves, clouds }  0..1
fx.trails   = { fruit, coins } 0..1
fx.meter    = { on, color, escalate }                         // combo meter trên HUD
fx.endcard  = { preset: 'none'|'cannon'|'fireworks'|'coinRain'|'goldRays' }
fx.quality  = 'high'|'low';  fx.sway; fx.shake; fx.confetti; fx.rays; fx.praise{...}  // key cũ giữ nguyên
```

**Action schema là dữ liệu** — `ACTIONS[kind] = { param: { t:'num'|'sel'|'color'|'text', def, min, max, step, opts } }`. UI tự sinh control từ bảng này (`num`→Slider, `sel`→Select, `color`→Hex picker với nút "auto", `text`→TextField). Thêm action mới = thêm một dòng `ACTIONS` + hàm trong `RUN` + chuỗi `fx.a.<kind>`, `fx.p.<param>`, `fx.pt.<param>`; không sửa panel.

15 action tham chiếu: `burst` (shape water|sparkle|leaf|dust|smoke|coin|star|heart|feather) · `emoji` · `shock` · `rays` · `confetti` · `shake` · `flash` (flash|vignette) · `slowmo` · `float` · `praise` · `sound` (`game.audio.play(key)`) · `zoomPunch` · `trail` (up|truck|hub) · `moneyRain` · `fireworks`. Tham số `at: 'target'|'screen'`.

`normalizeRule(r)` → `{ rule, errors }`: clamp số, điền default, bỏ kind lạ, trả mã lỗi `on:x`, `kind:x`, `empty`; `validateRules` thêm `id` trùng/thiếu. Runtime luôn chạy bản đã normalize — document hỏng không làm vỡ ad.

## 3. Giao diện (3 cột, `fx-root`)

```js
registerPanel({ id: 'fx', slot: 'dock', order: 7, title: 'fx.panel', icon: 'sparkle', component: FxPanel });
```

| Cột | Nội dung |
|---|---|
| **1 – Sự kiện** | Thanh nút: **Presets** (menu `RECIPES.fx`: Candy pop, Gold rush, Soft & cozy, Arcade explosive, Minimal), **+ Luật mới**, **Rule recipes** (menu `RECIPES.rules`: Harvest sparkle, Sell cash shower, Unlock fireworks, Level-up stars, Merchant whoosh). Danh sách mọi sự kiện: tên, chấm "có juice sẵn" (xám khi intensity 0/tắt), chip số luật, bộ đếm số lần sự kiện xảy ra thật (`fx.counts`) |
| **2 – Sự kiện đang chọn** | Tiêu đề + mô tả; Section **Juice có sẵn** (mô tả read-only, Toggle bật, Slider cường độ 0–2); Section **Luật tùy chỉnh (n)** danh sách luật (tên + chuỗi action); **Rule editor**: Toggle, tên, Select sự kiện, nút **Bắn thử**, nhân đôi, xóa; cảnh báo lỗi normalize; khối **Điều kiện** (min value, mỗi N lần, xác suất, gây ra bởi, loại cây); **Action stack**: thẻ kéo-thả + mũi tên lên/xuống + xóa, tham số sinh từ `ACTIONS`; nút **+ Thêm hiệu ứng** mở menu kind có icon |
| **3 – Xem trước & look** | Section **Xem trước**: *Fire event* (juice + luật), *Rules only*, *Loop 1.6 s*, *Slow-mo 0.25×* (`fx.ts`), *Clear*; Stat: particles/cap, peak, shapes, draw calls. Section **Bảng màu** (ô swatch confetti từng palette, click = áp + bắn thử harvest). **Ambience** (pollen, fireflies, leaves, clouds, trail fruit/coins, sway, quality High/Low). **Combo meter** (on, escalate, màu). **End card** (Select preset + Bắn thử) |

Chi tiết UX cần giữ:
- Lựa chọn (`sel = { ev, rule }`) là biến module → giữ khi đổi tab.
- Slider dùng `patchDoc(path, v, { label, coalesce: path })` để kéo = một bước undo; Select/Toggle không coalesce.
- Đổi thứ tự / thêm / xóa action = `replaceSection(rpath + '.do', list, label)`.
- Panel tự bump mỗi 400 ms để bộ đếm/stat sống.
- Mọi control có `data-fx="..."` (root, presets, add-rule, rule-recipes, rule-editor, fire-rule, rule-del, add-action, fire-full, fire-rules, loop, slow, stats, end-try) và `data-ev`, `data-rule`, `data-act`, `data-pal` cho test.
- Chuỗi `fx.*` dạng `[key, vi, en]` trong `strings.js` qua `registerStrings`; class prefix `fx-` trong `fx.css`; kit chung `src/app/ui/kit.jsx`.

## 4. Xem trước không làm bẩn game

`FxRules.preview(game, type, { full, rule })`:
- `rule` → chỉ chạy action của luật đó (bỏ qua điều kiện).
- `full` và sự kiện có `EVENT_META[type].full` → gọi lại `_onEvent(fakeEvent)` với `tut.event` tạm thay bằng no-op và cắt `game.events` về độ dài cũ — tutorial, sim và log không đổi.
- còn lại → `FxRules.run(e, g, true)` (chỉ luật).
`fakeEvent` chọn plot thật đang trồng / truck để hiệu ứng xuất hiện đúng chỗ. Game lấy từ `editor.service('stage').game()`; không có stage → nút disabled + ghi chú.

Sự kiện không đi qua `_onEvent` (`endcard`, `cta`) được `install` poll từ `game.events` mỗi frame. `combo` do `FxRules` tự phát mỗi bậc praise (cửa sổ 1.6 s như `_combo` của game).

## 5. Port sang game mới

1. Copy `src/game/fx.js` và `src/app/modules/fx/`; giữ `'fx'` trong `MODULE_NAMES` (build/build.mjs).
2. Thay `EVENT_META`: key = loại sự kiện game phát, `pos` = cách định vị (`plot|truck|hub|guest|bird|center` → viết lại `posOf(e, g)` theo thực thể game mới), `full: 1` nếu preview được bằng `_onEvent`, `builtin: 1` nếu game đã có juice cho nó.
3. Thêm hook `FxRules.run(e, this)` vào hàm xử lý sự kiện của playable; game cần `fx` (instance `Fx`), `scene.shake/toFarm`, `confetti`, `ui.floater/praise/coinsToHud`, `events[]`, `sim`, `doc`. Thiếu hàm nào thì bọc `w(...)` sẽ bỏ qua — nhưng `RUN` dùng nó phải có fallback.
4. Viết lại `condOk` cho điều kiện của game (ví dụ `plant`, `by` là của Idle Farm), `fakeEvent`, và chuỗi `fx.ev.<event>`, `fx.ev.<event>.d`, `fx.bi.<event>`.
5. Chỉnh `RECIPES.rules` / `RECIPES.fx` theo sự kiện mới; `presetFx` giữ nguyên logic "key không nêu → trung tính".
6. Thêm default `fx` vào `defaultProject()` sao cho **mặc định không đổi look** của game.

## 6. Kiểm chứng

- `node tools/modules/fx_test.mjs` — node: parse/normalize, điều kiện, tất định theo seed, wrapper idempotent, cap.
- `node build/build.mjs` rồi `node tools/modules/fx.mjs dist/dev_fx.html scratch/fx` — browser: mở tab, tạo luật, bắn thử, intensity 0 tắt juice, preset = một undo, fireworks/money rain 3 s không vượt cap, ảnh chụp.
- `node tools/modules/fx_regress.mjs` — so pixel look mặc định trước/sau (kịch bản 123/124 dọc). Phải bằng nhau.
- Gate chung: `node tools/test_all.mjs --fast --jobs 2`.

Bàn giao: sự kiện đã nối hook, action mới thêm, kết quả regress pixel, peak particle trong cảnh nặng nhất.
