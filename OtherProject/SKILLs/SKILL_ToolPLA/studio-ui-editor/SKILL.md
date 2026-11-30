---
name: studio-ui-editor
description: "Thêm trình sửa giao diện (UI editor) kiểu JellyCatSort vào studio/level editor web của playable ad: khung stage WYSIWYG kéo/resize/xoay phần tử, danh sách layer kéo thả đổi thứ tự/đổi cha, Inspector giống Unity (anchor 9 điểm, pivot, vị trí, kích thước, scale, xoay, ảnh, chữ, hiệu ứng), preset 9:16/16:9/1:1 với override riêng từng aspect, nhập ảnh → WebP, đổi nền, undo/redo, phím tắt; cùng một tài liệu UI (studio-ui/1) và một runtime DOM render y hệt trong editor, playtest và file export. Dùng khi: cần sửa UI/HUD/màn thắng-thua/CTA của playable bằng giao diện, kéo thả UI, layer UI, inspector UI, đổi nền quảng cáo, chuyển UI cứng trong code sang dữ liệu chỉnh được."
---

# UI editor kiểu JellyCatSort cho studio playable

Tách từ tính năng đã ship trong studio Jelly Cat Sort (`JellyCatSort_HTML_ToolPLA_v2.0`, nhánh `main`). Phần game-specific (tutorial, bàn tay chỉ, praise, cảnh báo timer) đã bỏ.
Bản generic cũng có sẵn trong StudioCore (Source of Truth) dưới dạng module `uiedit`. SKILL này dùng được cho **cả dự án không có StudioCore**.

## 0. Chọn nhánh

- **Dự án dùng StudioCore** (có `src/shared/game-adapter.mjs` và `build/build.mjs` với `MODULE_NAMES`):
  1. Nếu đã có `src/app/modules/uiedit/` và `src/shared/ui/` thì chỉ cần khai báo hook ở bước B5 (`GameAdapter.ui`). Xong.
  2. Nếu chưa có thì cập nhật submodule/bản copy StudioCore lên bản có `uiedit` (đọc `docs/UI_EDITOR.md` của Core). Không copy tay từng file của Core vào game.
- **Dự án không có StudioCore** thì làm toàn bộ phần B. Code lõi lấy ở `scripts/` (thuần, không phụ thuộc framework).
  UI editor lấy theo bản tham chiếu Preact ở `reference/preact/`, rồi port sang framework UI của dự án (React, Vue, vanilla...).

## 1. Bộ file

| File | Vai trò |
| :-- | :-- |
| `scripts/doc.mjs` | Schema `studio-ui/1`: `defaultUiDoc`, `normalizeDoc(doc, base)` (điền mặc định, migrate `jelly-ui/1`), `validateDoc`, `findElement`, `walkElements`, `docAssetPaths`, `resolveUiDoc(adapter, settings)`, `bindText`, `readPath` |
| `scripts/ops.mjs` | Thao tác thuần, bất biến cho editor: `patchElement` (override theo aspect), `clearResponsive`, `addElement`, `removeElement`, `duplicateElement`, `reorderElement`, `moveElementTo`, `moveIntoGroup`, `renameId`, `addAsset`, `assetKey`, `checkUpload` |
| `scripts/stage.mjs` | Toán kéo trên stage: `moveDrag`, `resizeDrag` (theo khung đã xoay, giữ cạnh đối diện theo pivot, Shift giữ tỉ lệ), `rotateDrag` (Shift bước 15°), `HANDLES` |
| `scripts/runtime.js` | `createUi({ container, doc, bank, onAction, editable })`: render DOM + CSS transform, 9-slice vẽ bằng canvas (không có đường sọc), progress bar, text template, hiệu ứng in/idle. Dùng **chung** cho stage editor, playtest và export |
| `tests/ui.test.mjs` | `node --test`: schema, ops, toán stage, binding |
| `reference/preact/` | Bản editor thật của StudioCore: `UiStudio.jsx` (Stage, Inspector, Layers, UiTab, BackgroundTab, dialog), `index.js` (command, nút top bar), `webp.js`, `strings.js` (vi/en), `uiedit.css`, `host-integration.js` (đoạn gắn vào runtime quảng cáo) |
| `reference/tests/` | Test Playwright mẫu của StudioCore: `uiedit_ui_test.mjs` (editor: mở dialog, chọn, kéo một bước undo, handle, phím, layer, override landscape, nhập ảnh, nền) và `ui_runtime_test.mjs` (runtime export). Đổi selector và cách mở studio theo dự án |
| `reference/screenshots/` | Ảnh sản phẩm mẫu để so sánh khi bàn giao: `editor_ui.png`, `editor_win.png`, `editor_bg.png`, `runtime_lose.png` |

Yêu cầu Node ≥ 20. Chạy test: `node --test tests/ui.test.mjs` ngay trong thư mục skill, hoặc sau khi copy `scripts/` + `tests/` vào dự án.

## 2. Kiến trúc (giữ đúng 6 ý này)

1. **UI là dữ liệu, không phải code.** Mọi HUD/màn hình nằm trong **một** document `studio-ui/1`, lưu trong settings của dự án (ví dụ `settings.uiDoc`).
   Giá trị `undefined` nghĩa là dùng document mặc định của game. Mở editor **không ghi** gì cả.
2. **Một runtime cho mọi nơi (WYSIWYG).** Stage của editor gọi `createUi({ editable: true })`, còn playtest và file export gọi `createUi()` với cùng document.
   Không viết renderer riêng cho editor.
3. **Mọi thao tác sửa đi qua `ops.mjs` (thuần) và hệ undo của editor.** Một cú kéo trên stage được preview cục bộ (`setLive(ops.patchElement(start, …))`),
   đến lúc nhả chuột mới ghi **một** bước undo. Ô số/slider dùng khoá coalesce (`'p:<id>:<field>'`) để gộp các sửa liên tiếp trong khoảng 900 ms.
4. **Responsive theo aspect.** Base là portrait. Khi sửa ở Landscape hoặc Square, chỉ các field layout (`LAYOUT_KEYS`) được ghi vào `el.responsive[aspect]`.
   Field nội dung (chữ, ảnh) vẫn ghi vào base. Inspector có badge aspect và nút "Bỏ chỉnh riêng".
5. **Asset**: `doc.assets[key]` là đường dẫn trong bank hoặc data URL. Ảnh upload được chuyển sang WebP data URL (trên 300 KB thì cảnh báo, trên 3 MB thì từ chối).
   Lúc export phải pack đúng `docAssetPaths(doc)` và ảnh nền.
6. **Game nói chuyện với UI qua một hook nhỏ:**
   `ui = { defaultDoc?(), hud?(snapshot, game) -> {key: value}, sample?: {key: value} }`.
   Text template đọc scope: `{texts.cta}`, `{time|time}`, `{key|pct}`, `{key|int}`. Progress dùng `bind: 'key'` (giá trị 0..1). `when: 'key'` ẩn phần tử khi giá trị rỗng hoặc false.
   Action của nút: `cta`, `retry`, `none`. Action khác thì chuyển cho game xử lý.

## 3. Phần B: triển khai trong dự án không có StudioCore

**Những chỗ bản tham chiếu dựa vào StudioCore.** Dự án B phải tự cung cấp, hoặc thay thế, các phần sau:

| Trong `reference/preact/` | Ý nghĩa | Dự án B cần |
| :-- | :-- | :-- |
| `editor.patch('settings', path, value, {label, coalesce})`, `editor.undo()/redo()`, `editor.history.undoStack/redoStack`, `useTopic('settings'\|'history')` | Ghi settings có undo, kèm hook re-render | Hệ undo của editor, hoặc tự làm như bước B2 |
| `editor.settings`, `editor.assets.bank.url(path)` / `.list(prefix)` | Settings của dự án và kho asset | Nơi lưu settings và hàm path → URL |
| `editor.adapter.ui` | Hook UI của game | Một object `ui` export từ module game (ví dụ `src/runtime/uiHook.js`), được cả editor lẫn runtime import |
| `editor.service('publish').open('preview')` | Nút "Chơi thử" | Lệnh mở preview export của dự án (có thể bỏ nút này) |
| `editor.toast`, `openModal(C, props, {size:'full', chrome:false})`, `registerCommand`, `registerTopbar`, `t()`/`registerStrings` | Toast, modal, command, i18n | Thành phần tương đương. Không có thì dùng `confirm()` và `<dialog>` |
| `Button IconButton Field NumberField TextField Select Toggle Segmented Tabs Section Chip`, `.pb-studio .pb-head` | Bộ UI kit và khung dialog | Kit của dự án. `NumberField` cần hỗ trợ `scrub` nếu có thể |

1. **Copy lõi.** Copy `scripts/*.mjs` và `scripts/runtime.js` vào thư mục shared của dự án (ví dụ `src/shared/ui/`), giữ nguyên tên file. Copy `tests/ui.test.mjs` và sửa đường import.
2. **Lưu trữ + undo.** Viết hàm `saveUi(doc, label, coalesceKey?)` ghi `settings.uiDoc` qua hệ undo của editor.
   Nếu editor chưa có undo thì làm stack snapshot đơn giản: `{before, after, label}`, kèm coalesce theo key trong 900 ms.
   Nút "Khôi phục UI mặc định" ghi `undefined` (cũng là một bước undo).
3. **Dialog toàn màn hình** (mở từ command/phím tắt `Ctrl+Shift+U` và một nút trên top bar). Có 2 tab: **Giao diện** và **Nền**.
   Header gồm: undo, redo, "Chơi thử" (mở preview export nếu dự án có), đóng.
   Tab Giao diện chia lưới 3 cột `260px | 1fr | 320px`:
   - **Trái:** segmented `Dọc | Ngang | Vuông` → select màn hình (`hud`, `start`, `win`, `lose`, cùng các màn game thêm) → danh sách layer → các nút thêm `Chữ | Nút | Ảnh | Thanh | Nhóm` → "Nhập ảnh" → dòng hint phím tắt → lỗi/cảnh báo của `validateDoc` → "Khôi phục UI mặc định".
   - **Giữa (Stage):** div `aspect-ratio` 9/16, 16/9 hoặc 1/1, nền là màu + ảnh nền của dự án, phía sau là lưới caro. Bên trong là `createUi({ editable:true })`.
     Mỗi khi doc/screen/aspect đổi thì gọi `setDoc`, hiện `hud` cùng màn hình đang chọn, rồi `update(1, sampleScope)`. Dùng `ResizeObserver` để gọi `layout()`.
     Khung chọn tính từ DOM (tâm) và document (kích thước, góc). Khung có 8 handle vuông và 1 núm tròn phía trên để xoay. Phần tử `locked` thì khung nét đứt, không có handle.
   - **Phải (Inspector kiểu Unity):** header (tên, chip type, chip aspect nếu đang override), sau đó các section:
     *Chung* (tên, id đổi được nhưng từ chối id trùng, Hiện, Khoá, Độ mờ, Khi bấm, Chỉ hiện khi) →
     *Vị trí và kích thước* (lưới anchor 3×3 cộng ô số ax/ay, pivot, x/y, w/h, scale x/y, xoay, chế độ co giãn, 4 nút thứ tự lớp) →
     *Ảnh* (chọn asset / màu đơn / upload, bo góc, hint 9-slice) → *Thanh tiến độ* (giá trị bind, khung, phần đầy) → *Chữ* (nội dung template, font, cỡ, màu, viền) →
     *Hiệu ứng* (in, delay, idle; mặc định thu gọn) → nút Nhân bản / Xoá.
4. **Tương tác.**
   - Stage: `pointerdown` trên `.su-el` sẽ chọn phần tử rồi bắt đầu kéo di chuyển. Bấm vào chỗ trống thì bỏ chọn.
     Handle dùng `resizeDrag`, núm tròn dùng `rotateDrag`, thân dùng `moveDrag`. Listener `pointermove`/`pointerup` đặt trên `window`.
   - Phím: listener đặt ở **capture phase** trên `window`, bỏ qua khi focus đang ở INPUT/TEXTAREA/SELECT. Delete/Backspace để xoá, Ctrl+D nhân bản, mũi tên dịch 1 px (Shift 10 px), Esc bỏ chọn.
     Trong dialog cần tự xử lý Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, vì shell thường chặn phím tắt khi đang mở modal.
   - Layer: phần tử vẽ sau nằm trên. Danh sách hiển thị đảo ngược, con thụt lề 14 px. Dùng HTML5 drag&drop: thả lên một hàng thì `moveElementTo` (nằm ngay trên hàng đó, đổi được cha hoặc màn hình),
     thả lên nhóm rỗng thì `moveIntoGroup`. Mỗi hàng có nút mắt (visible), lên/xuống một bậc và icon khoá.
5. **Hook game + runtime export.** Xem `reference/preact/host-integration.js`:
   - Lúc init: `doc = resolveUiDoc(adapter, settings)`, rồi `createUi({ container, doc, bank, onAction })` đặt trên canvas. Sau đó `show('hud')`, `show('start')`, và ẩn các widget UI cứng cũ.
   - Mỗi frame: `ui.update(dt, { texts, time, phase, attempt, canRetry, ...adapter.ui.hud(snapshot, game) })`. `snapshot` là dữ liệu thuần mà sim/game trả về mỗi frame (ở StudioCore là `sim.snapshot()`, `null` trước khi chơi).
     Host được thêm giá trị riêng vào scope (ví dụ `hudTop`, `lives`). Mọi tên mà template, `bind` hoặc `when` dùng đều phải có ở đây, và có cả trong `ui.sample` để stage của editor hiện được.
   - `ui.sample` cũng có thể có `texts: {key: text}` cho các khoá text riêng của game. Nếu không có, stage chỉ biết `cta win lose retry tap` và các khoá khác sẽ hiện trống.
   - Khi bắt đầu chơi: `hide('start')`. Khi kết thúc: `show('win' | 'lose')` thay cho end card cũ. Khi retry: ẩn `win` và `lose`. Khi resize: `layout()`. Khi dispose: `destroy()`.
   - `onAction`: `cta` gọi CTA của network với source `'button'` (trên màn thắng/thua thì `'endcard'`). Không dùng source tự động, vì network sẽ chặn. `retry` gọi restart. Action khác thì chuyển cho game.
   - Ảnh nền: canvas WebGL `alpha:true` với clear alpha 0, container dùng `background: <màu> url(...) center/cover`.
     `settings.background` là số nguyên RGB `0xRRGGBB`. Mặc định phải là màu clear hiện tại của game (StudioCore dùng `0x101820`), để stage của editor và game ra cùng một màu.
   - Nút của document phải bắt sự kiện `click`, **không** dùng `pointerdown`. Trên điện thoại, touch `pointerdown` không được tính là user gesture, nên store popup bị chặn (runtime trong `scripts/` đã xử lý đúng).
6. **Export:** thêm `docAssetPaths(resolveUiDoc(...))` và ảnh nền (nếu là đường dẫn bank) vào danh sách file pack. File thiếu thì báo warning, không fail.
   Giữ `settings.uiDoc` trong config của quảng cáo. Nếu exporter có validate settings thì thêm `uiDoc` (gọi `validateDoc`) và `backgroundImage` (string). Cả hai đều chấp nhận `undefined`.
7. **Strings vi + en** cho mọi nhãn và tooltip (lấy `reference/preact/strings.js`, prefix `ue.*`).

## 4. Bẫy đã gặp ở JellyCatSort (đừng lặp lại)

- **9-slice bằng CSS `border-image` để lại đường sọc** khi kích thước lẻ hoặc khi có transform. Phải vẽ bằng canvas với cạnh pixel nguyên (`nine()` trong runtime). Progress bar cho border scale theo chiều cao, để đầu bo tròn không méo.
- **Kéo một lần mà sinh hàng chục bước undo.** Phải preview cục bộ rồi ghi một lần khi `pointerup`.
- **Resize lệch** khi phần tử đang xoay hoặc pivot khác tâm. Luôn tính trong khung đã xoay và dời x/y theo phần của pivot (`resizeDrag`).
- **Ctrl+Z không chạy trong modal**, vì shell bỏ qua phím tắt. Dialog phải tự bắt phím. Ô text đang focus thì giữ Ctrl+Z của chính nó.
- **Animation `in`** chạy trên `.su-in` bằng inline `animation`, chạy xong mới trả class idle lại. Nếu không, idle (pulse) sẽ đè animation in.
- **Ở editor (`editable`) tắt animation và action.** Mọi phần tử đều pick được, và `when` không ẩn phần tử, để vẫn sửa được.
- **Id đổi tên phải duy nhất.** `renameId` trả về đúng doc cũ khi id bị trùng, lúc đó hiện toast cảnh báo.
- **Ảnh lớn làm nặng quảng cáo** (thường giới hạn 2–5 MB). Phải chuyển WebP và áp ngưỡng 300 KB / 3 MB.
- **Đừng phá DOM contract cũ** mà test hoặc network đang dùng (ví dụ nút CTA cứng). Ẩn đi (`display:none`), không xoá.
  Test Playwright cũ đang click vào widget bị ẩn sẽ fail. Chuyển chúng sang phần tử mới (ví dụ `.su-el[data-id=cta]`), và ghi rõ trong báo cáo những test nào **đã fail từ trước** khi thay đổi.
- **Stage landscape bị méo** nếu stage dùng `height:100%` + `max-width:100%`. Wrapper cần `container-type:size`, stage dùng `width:min(100cqw - 32px, (100cqh - 32px) * aw/ah)` + `aspect-ratio`.
- **Phím dịch bị mất** khi bấm nhanh hai lần trước lần re-render, nếu handler đọc doc của lần render trước. Phải đọc doc đang lưu trong settings.
- **Esc đóng luôn dialog**: listener của modal cũng nằm trên `window`. Khi Esc dùng để bỏ chọn thì gọi `stopImmediatePropagation()`. Khi không có gì đang chọn thì để Esc đóng dialog.
- 9-slice giữ viền theo pixel cố định (slice × 0.5 px CSS), không scale theo màn. Nếu UI cũ của game scale viền, nên chọn ảnh nhỏ hơn hoặc đặt `nineSlice` nhỏ hơn. Khi khung nhỏ hơn tổng hai viền, các góc co theo tỉ lệ (hàm thuần `nineRects()` export từ `runtime.js`, không còn vẽ rỗng). Editor có công tắc 9-slice cho từng ảnh; viền ban đầu bằng một phần tư cạnh nhỏ của ảnh (`UiStudio.jsx`, chuỗi `ue.nine`).
- `reference/` và `scripts/runtime.js` là bản sao từng byte của StudioCore (bản StudioCore `feature/g2-integration`). Sau khi Core đổi `src/shared/ui/*` hoặc `src/app/modules/uiedit/*` thì chép lại; so sánh bằng cách bỏ CRLF.
- Tutorial (bàn tay chỉ, spotlight, step) **không** nằm trong skill này, vì nó phụ thuộc gameplay. Thêm sau bằng layer riêng, target lấy qua hook của game.

## 5. Kiểm chứng trước khi bàn giao (so với sản phẩm mẫu)

1. `node --test tests/ui.test.mjs` pass toàn bộ.
2. Mở editor rồi so với `reference/screenshots/editor_ui.png`: bố cục 3 cột, segmented aspect, select màn hình, layer list, inspector với các section như mục B3.
3. Thao tác:
   - Click chọn, kéo di chuyển (một bước undo), handle đông/góc resize, núm xoay (Shift 15°).
   - Mũi tên dịch 1 px và Shift dịch 10 px. Ctrl+D, Delete, Ctrl+Z / Ctrl+Shift+Z.
   - Kéo thả layer, nút mắt, lưới anchor.
   - Override ở Landscape (base giữ nguyên) và "Bỏ chỉnh riêng".
   - Nhập ảnh tạo asset WebP data URL. Tab Nền: upload thì nền hiện ở preview và trong export.
4. Playtest/export: HUD, màn start, màn thắng/thua lấy từ document. CTA gọi network với source `button` hoặc `endcard`, retry chạy lại.
   Đã đạt `maxRetries` thì ẩn retry (`when: 'canRetry'`). Quay ngang thì override landscape được áp dụng.
5. Game không khai báo `ui` thì chạy y như trước (UI cứng cũ, không có lớp `.su-ui`).
6. Viết test browser theo mẫu `reference/tests/` (Playwright; trên Windows đặt `CHROME_CHANNEL=msedge`), chỉnh selector và cách mở studio cho dự án. Mẫu đã có các check: Esc giữ dialog, hai lần nudge liên tiếp, stage 16:9.
7. Đã kiểm chứng: một agent chỉ đọc skill này đã dựng được editor trong DieLoop (dự án không dùng StudioCore), browser test 31/31, ảnh editor gần như trùng `reference/screenshots/editor_ui.png`.
