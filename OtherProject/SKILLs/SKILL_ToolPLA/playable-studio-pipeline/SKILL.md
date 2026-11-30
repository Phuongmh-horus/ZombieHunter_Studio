---
name: playable-studio-pipeline
description: >-
  Pipeline tổng và danh mục đầy đủ tính năng của một playable-ad studio chất lượng AAA (chuẩn
  Idle Farm PLA Studio): runtime chung cho sân khấu / chạy thử / file xuất, tài liệu dự án duy
  nhất, studio cho nhiều team (Art & UI, Gameplay, Producer & QA, UA / Marketing, Dev) với
  workspace theo vai trò, góp ý ghim trên sân khấu, brand kit, storyboard, thử thách thắng/thua,
  kịch bản hook mới, tối ưu dung lượng, xuất 15 mạng và release gate. Dùng khi dựng tool playable
  mới cho game khác, nâng cấp tool hiện có, thêm module studio, viết kịch bản playable mới, hoặc
  cần checklist "đủ tính năng chưa".
---

# Playable studio pipeline (chuẩn Idle Farm, Round 1–6)

Skill này là **bản đồ tổng**. Mỗi mảng sâu có skill riêng, xem bảng ở mục 9. Đọc mục 1–3 trước khi viết dòng code đầu tiên của một tool mới. Dùng mục 4 làm checklist tính năng, mục 6 làm quy trình làm kịch bản.

## 1. Năm nguyên tắc không được phá

1. **Một runtime, một tài liệu.**
   - Sân khấu studio (chế độ edit), Chạy thử và file quảng cáo xuất ra chạy **cùng một class** trên **cùng một document**. Ở Idle Farm đó là `FarmPlayable` trong `src/game/playable.js`, đọc `editor.level`.
   - Không có mockup, không có nút giả. Mọi control phải ghi vào document, nên preview và file xuất đổi cùng lúc.
2. **Sim tất định.**
   - Bước cố định 0.02 s, chỉ dùng RNG có seed (`src/shared/rng.mjs`), không đụng DOM hay THREE (`src/game/sim.js`).
   - Sim phát **hàng đợi sự kiện**. Runtime biến sự kiện thành hiệu ứng, âm thanh, tutorial, quest và màn kết.
   - Nhờ vậy bot, tab cân bằng, chạy khô tutorial và test đều dùng chung luật với quảng cáo.
3. **Mọi chỉnh sửa là một bước undo.**
   - Dùng `editor.patch('level', path, v, {label, coalesce})`, `editor.group(label, fn)` hoặc các helper trong `src/app/core/docedit.js`. Không bao giờ mutate trực tiếp.
   - Kéo hoặc trượt thanh chỉ tạo một bước, nhờ `coalesce`.
   - Autosave chạy sau mỗi thay đổi. Toàn bộ dự án lưu thành một file `.<game>proj.json`.
4. **Dữ liệu của team không bao giờ vào quảng cáo.**
   - `review` (góp ý) và `storyboard` (chú thích) bị xoá trong `src/export/exporter.js` trước khi đóng gói.
   - Thêm trường "chỉ studio" mới thì phải thêm vào dòng `delete` đó.
5. **Xong = đã kiểm chứng.**
   - Build chạy được.
   - Ảnh chụp đã được **mở ra xem**.
   - Không có console error.
   - Undo/redo và reload giữ được chỉnh sửa.
   - `strings_test` pass (đủ chuỗi vi + en).
   - Có `tools/modules/<module>.mjs` in ra `PASS n/n`.
   - Chỉ báo những con số do lệnh mình đã chạy in ra.

## 2. Kiến trúc (thư mục nào làm gì)

| Lớp | Thư mục | Ghi chú |
|---|---|---|
| Runtime game (chạy trong quảng cáo) | `src/game/` | `doc.js` (schema, mặc định, `normalizeDoc`, `compileDoc`) · `sim.js` · `scene.js` (Three.js) · `ui.js` (HUD DOM 886×1920, khớp theo chiều cao, dải ngang) · `tutorial.js` · `fx.js` · `audio.js` + `synth.js` (âm 0 byte) · `variant.js` (kế thừa) · `i18n.js` · `index.js` (GameAdapter + assetManifest) |
| Lớp quảng cáo | `src/playable/` | Entry, host, adapter SDK của mạng, CTA, `onEnd(win, kind)` |
| Exporter | `src/export/` | 15 profile mạng, đòn bẩy dung lượng, validator, zip / html một file |
| Studio shell | `src/app/shell/` | TopBar, Panels (slot left / inspector / dock / view), CommandPalette (Ctrl+K), Tour, Workspace, LevelBrowser, Project |
| Lõi studio | `src/app/core/` | `editor.js` (undo, selection, topic), `docedit.js`, `persist.js` (autosave, file), `registry.js`, `i18n.js`, `variants.js` |
| Module | `src/app/modules/<tên>/` | Mỗi module có `index.js` → `register()`: registerPanel / registerCommand / registerOverlay / registerStrings / `editor.provide(name, api)`. Tên module được nối dây trong `build/build.mjs` `MODULE_NAMES`. Module lỗi không làm hỏng module khác |
| Pipeline dữ liệu | `pipeline/` | Đọc Unity chỉ-đọc → `data/` (ảnh webp, mp3, font, scene.json, config.json). `pipeline/scenarios/*.mjs` tạo `data/levels/*.json` |
| Công cụ | `tools/` | `shot.mjs` (xuất + chụp quảng cáo, có tap/drag/js), `studio_test.mjs` (`openStudio`), `test_all.mjs`, `release.mjs` |

Lệnh:

- Build dev: `node build/build.mjs --fast --out dist/dev.html --quiet`
- Build thật: `node build/build.mjs`
- Xuất: `node build/export-cli.mjs --level data/levels/<id>.json --network <net> --out <dir>`
- Test: `node tools/test_all.mjs --fast --jobs 2`

## 3. Document dự án (mỗi tính năng là một nhánh dữ liệu)

```
name scenario notes · stage (camera, ring/bố cục, nền) · mechanics {bool…} · economy {bảng số, máy, cây, pests…} · start (trạng thái đầu)
picker · orders · quests · goal {type value timeLimit timerStart timeWarn lives} · world {thành phần: visible dx dy scale rot tint…} · objects[] (trang trí)
ui {elements[]} · endcard {timing triggers elements[] (showWhen won|lost)} · popups · texts · tutorial {steps[]} · fx {rules[] palette meter…}
audio {mode clips synth} · optimize {texture webp music…} · i18n {langs} · userAssets {id: data URL} · review {notes[]} · storyboard {captions}
```

Quy tắc schema:

- Mặc định nằm ở **một chỗ** (`defaultProject()`). `normalizeDoc` gộp mặc định vào tài liệu cũ, nên dự án cũ mở được mà không cần migration.
- Trường mới phải **trơ khi tắt**: digest của sim với các template cũ không được đổi. `tools/modules/r6.mjs` có test mẫu cho việc này.
- Template kịch bản lưu dạng `{ $base, $patch }` (biến thể). Sửa template gốc thì mọi biến thể nhận theo. `build_scenarios.mjs` kiểm tra round-trip.

## 4. Danh mục tính năng theo team (checklist AAA)

Đánh dấu khi port sang tool mới. Ghi chú ⚙ = cần runtime hỗ trợ, ✎ = chỉ studio.

### Chung, cho mọi team

- [ ] **Workspace theo vai trò** ✎ (`src/app/shell/workspace.js`):
  - Nút trên thanh trên và lệnh Ctrl+K "Workspace: …".
  - Lọc tab theo slot: Art & UI / Gameplay / Producer & QA / UA / Marketing / Tất cả. Sân khấu, cây cảnh, thư viện và thuộc tính luôn hiện.
  - Slot nào sắp rỗng thì hiện đủ tab.
- [ ] **Bảng lệnh Ctrl+K**, phím tắt (Ctrl+Z/Y, Ctrl+D, Del, mũi tên, F, 0, P, O, Esc, F2, N), tour 7 bước, tooltip ở mọi control kèm đơn vị và ý nghĩa trong quảng cáo.
- [ ] **Song ngữ vi/en** cho toàn bộ studio. Mỗi module có `strings.js`; `tools/tests/strings_test.mjs` kiểm tra thiếu chuỗi hoặc chuỗi không dùng.
- [ ] **Dự án:**
  - Mới / Mở / Lưu file, kéo thả để mở.
  - Biến thể (kế thừa gốc, chấm ● cho trường khác gốc, ↺ để về gốc, xem khác biệt).
  - Đổi tên, autosave, khôi phục sau crash, thư viện kịch bản có thumbnail runtime thật.

### Art & UI

- [ ] **Sân khấu:**
  - Khung thiết bị (9:16 … 21:9, W×H tuỳ ý), zoom, pan, thước, đường gióng, vùng an toàn theo thiết bị.
  - Chọn, kéo, co giãn, xoay; chọn nhiều, căn hàng, phân bố đều.
  - Kiểm tra đa màn hình (4 tỉ lệ cùng lúc), lớp phủ nút của mạng, giả lập mù màu.
- [ ] **Cây cảnh + thư viện ảnh:** ẩn/hiện, đổi lớp, nhân bản; kéo ảnh vào sân khấu hoặc thả lên phần tử để đổi ảnh; tải ảnh, phông, âm lên (`userAssets`).
- [ ] **Inspector HUD:**
  - Neo 3×3, vùng (dải/màn hình), kiểu ảnh Simple / 9-slice / Tiled / Filled, màu phủ.
  - Chữ (phông, cỡ, viền, bóng), icon, hành động, hiệu ứng nhịp, bind dữ liệu, `showWhen`, phần con (parts/children).
- [ ] **Brand kit** ✎ (`src/app/modules/brand/`):
  - Bảng mọi màu đang dùng; thay một màu ở mọi nơi trong một bước undo.
  - Đổi phông hàng loạt, đổi logo.
  - Theme 1 chạm.
  - Lưu / áp `.brandkit.json` cho dự án khác.
- [ ] **FX Lab** ⚙ (luật "khi X thì làm Y", cường độ juice, bảng màu, ambience, combo meter, ăn mừng ở màn kết). Xem skill `playable-studio-fx-lab`.
- [ ] **Chuyển động UI** ⚙ (Round 7):
  - Mỗi phần tử có `enter` (fade / pop / slide 4 hướng / zoom / drop / flip), `enterDelay`, `enterDur`; HUD chạy hiệu ứng vào ở đầu mỗi lượt, màn kết so le.
  - Pulse lặp (thêm spin / wiggle / heartbeat / swing / bounce) chạy tiếp sau hiệu ứng vào.
  - Inspector có nút Xem thử.
- [ ] **Thư viện thành phần** ✎ (`src/app/modules/library/`):
  - Lưu phần tử, bước hướng dẫn hoặc luật thành prefab; bộ khởi đầu có sẵn.
  - Chèn bằng kéo thả, id mới, một bước undo; chia sẻ bằng `.idlefarmlib.json`.
- [ ] **Ngôn ngữ:** bảng dịch 16 ngôn ngữ, xem trước theo ngôn ngữ, CSV, cảnh báo phông thiếu glyph, phông dự phòng tự động.
- [ ] **Audio Lab** ⚙: clip hoặc synth 0 byte, loop trên waveform, clip editor. Xem `playable-studio-audio-lab`.

### Gameplay / Level design

- [ ] **Bật/tắt cơ chế:** tắt một cơ chế thì vật thể và UI của nó biến mất ở cả sân khấu lẫn file xuất (`mechanics.*`, `world.*.mechanic`).
- [ ] **Kinh tế:** bảng số, preset lấy từ asset Unity, hệ số giá / chi phí / tốc độ.
- [ ] **Trạng thái đầu**, mục tiêu, đơn hàng, quest.
- [ ] **Camera người chơi** ⚙ (Round 8, `stage.camera.control`):
  - Port `CameraDragController` của game: kéo / pinch / lăn chuột, ngưỡng chạm-kéo, làm mượt, quán tính, biên thu hẹp theo footprint.
  - Lấy số từ `.asset` thật, không lấy mặc định trong code C#.
  - Chạm trên nông trại chỉ tính khi nhấc tay; khoá trong tutorial và khi camera đang chạy theo kịch bản.
- [ ] **Thử thách thắng / thua** ⚙ (Round 6):
  - `goal.timeLimit` (đồng hồ chạy từ lần chạm đầu, cảnh báo `timeWarn`) và `goal.lives`.
  - Sự kiện `clockStart` / `timeLow` / `lose` / `goal`. `sim.result` là `won` hoặc `lost`. `forceEnd(false)` tính là thua với kịch bản thử thách.
- [ ] **Kẻ phá hoại (pests / quạ)** ⚙:
  - Bay vào, mổ, ăn trộm; chạm để đuổi và nhận thưởng.
  - Tăng tốc theo đợt (interval × accel, có mức sàn), tối đa N con cùng lúc.
  - Chờ lần chạm đầu và chờ hộp thoại tutorial đóng mới bắt đầu.
  - Hình vẽ thủ tục 0 byte, hoặc ảnh tuỳ chọn.
- [ ] **Logic không cần code** ⚙ (Round 7, `docs/modules/logic.md`):
  - Luật FX có hành động gameplay/UI: hud, text, hudFx, gold, boost, camera, endcard, haptic, và `wait` cho mọi hành động.
  - Sự kiện `start`, `second`, `step`; điều kiện `once`, `after`, `before`, `id`, `maxValue`.
  - Form trong lab sinh tự động từ schema `ACTIONS`, nên thêm hành động = thêm schema + một hàm trong `RUN` + chuỗi.
- [ ] **Tutorial:**
  - Bước tạo theo sự kiện thật, bàn tay chạm / kéo, vòng sáng, spotlight, chặn input.
  - Hội thoại mascot, zoom camera, ẩn HUD, khoá cơ chế, chạy khô, gợi ý khi đứng yên.
  - Target có `pest`; sự kiện có `pest*`, `timeLow`, `lose`.
- [ ] **Nhịp chơi:** bot nhanh / thong thả, biểu đồ, mốc sự kiện. Với hook dựa trên kỹ năng (quẹt, phản xạ), viết thêm bot mô phỏng người (tốc độ quẹt, thời gian phản xạ) trong test của kịch bản.

### Producer & QA

- [ ] **Góp ý ghim trên sân khấu** ✎ (`src/app/modules/review/`):
  - Phím `N` hoặc nút để đặt ghim theo thiết bị; ghim liên kết với phần tử đang chọn.
  - Trả lời, đánh dấu xong; lọc mở / xong; nhấp để nhảy tới đúng thiết bị và phần tử.
  - Xuất Markdown / CSV; có mục riêng trong báo cáo QA.
- [ ] **Storyboard** ✎ (`src/app/modules/storyboard/`):
  - Chạy runtime thật bằng bot, chụp khung ở các nhịp (bắt đầu, từng bước tutorial, thu hoạch / bán / mở / nâng cấp đầu tiên, thắng / thua, màn kết) kèm giây và chú thích sửa được.
  - Xuất contact sheet PNG và HTML.
- [ ] **QA:**
  - 19+ kiểm tra trước xuất (CTA, vùng chạm 44 px, tương phản, vùng an toàn, bản dịch, dung lượng…).
  - Checkpoint có so sánh; ghi phiên + phễu; so sánh biến thể.
  - Báo cáo HTML / MD cho producer.

### UA / Marketing

- [ ] **Màn kết & CTA:**
  - Thời điểm hiện (lần đầu / lặp lại / tối đa), trigger sớm, hiệu ứng vào.
  - **Phần tử theo kết quả** `showWhen: won|lost` kèm xem trước **Thắng / Thua**; mẫu "Tiêu đề khi thua", "Nút Thử lại".
  - Chữ động `{score} {left} {goal} {time}`.
- [ ] **Ma trận biến thể** ✎ (`src/app/modules/matrix/`):
  - Trục: theme, bộ FX, CTA, tiêu đề, ngôn ngữ, thử thách, nhạc, hoặc trường bất kỳ.
  - Tổ hợp tích Descartes (tối đa 64), hoặc lấy mẫu có seed.
  - Biến thể kế thừa gốc; chạy lại thì thay thế.
  - Zip xuất hàng loạt kèm `manifest.csv`.
- [ ] **Xuất bản:**
  - 15 mạng, store URL, CTA tự động, giới hạn thời gian, độ dài quảng cáo (ngắn / chuẩn / dài).
  - Xuất hàng loạt (biến thể × mạng) kèm bảng dung lượng.
- [ ] **Tối ưu:**
  - Dung lượng đo bằng **export thật** theo mạng; đòn bẩy kèm ước lượng tiết kiệm; "Vừa giới hạn" một bước undo.
  - Texture Lab, preset chất lượng, xem trước đúng như bản xuất.
  - Xem skill `playable-studio-optimize-lab`.
- [ ] **Ảnh store, quay video .webm**, chụp có HUD thật.

### Dev

- [ ] **GameAdapter seam**: game mock chạy được toàn bộ studio. Xem `unity-to-playable-studio`.
- [ ] Pipeline sync từ Unity in ra những gì đã thay đổi; preflight; release gate (`tools/release.mjs`); test nhiều tầng. Xem `playable-studio-test-suite`.

## 5. Cách thêm một tính năng runtime mới (mẫu Round 6: thử thách + quạ)

1. **Schema:**
   - Thêm mặc định ở `doc.js` / `presets.js`; giá trị mặc định là TẮT.
   - Nếu có vật thể thì thêm `world.<k>` (cho cây cảnh ẩn/hiện/scale).
2. **Sim:**
   - Thêm state, lệnh (`cmd.*` trả `true` khi làm được), hàm `step*`, sự kiện, case trong `goalReached`.
   - Bot cũng phải biết chơi tính năng đó.
   - Chạy `sim_test` để chắc digest của template cũ không đổi.
3. **Scene / UI:**
   - Phần vẽ (procedural canvas texture = 0 byte), hit-test, `rectOf` cho chọn trên sân khấu.
   - HUD bind mới (`progressOf`), token chữ (`vars()`).
4. **Playable (`_onEvent`):** sự kiện → hiệu ứng, âm thanh, chữ bay, combo. Input: chạm lên canvas, HUD, DOM.
   - Lưu ý thứ tự ưu tiên hit-test (quạ đứng trước lưỡi hái).
   - Lưu ý các trạng thái chặn (hộp thoại đang mở).
5. **Tutorial:** sự kiện thêm vào `TUTORIAL_EVENTS`; target mới trong `targetPoint`.
6. **Studio:**
   - Toggle trong danh sách cơ chế (`MECHANICS`), trường số kèm tip, bind / showWhen trong Inspector, hàng mới trong cây cảnh (`WORLD_KEYS`, `WORLD_MECH`).
   - Xem trước trong panel liên quan.
   - Viết chuỗi vi + en.
7. **Test** `tools/modules/<x>.mjs`:
   - Luật sim (thắng, thua, biên).
   - Cửa sổ cân bằng.
   - Export + chơi qua UI thật (chuột / chạm), có ảnh chụp.
   - Studio mở template, control có mặt, undo, không console error.

Bẫy đã gặp:

- File CRLF làm thay chuỗi thất bại: chuẩn hoá `\r\n` trước khi patch.
- Dựng lại UI bất đồng bộ (font tải xong gọi `ui.build()`) xoá class hiển thị: luật hiển thị phải nằm trong `_vis`, không đặt trong một hàm chỉ chạy một lần.
- `Segmented` không nhận `data-*`: bọc trong `<span data-…>` để test tìm thấy.
- Bot "quét hoàn hảo" không đại diện cho người chơi trong hook kỹ năng; mô phỏng tốc độ người.
- Ảnh chụp giữa animation pop-in trông như lỗi "nút nhạt". Chụp lại sau khi animation xong trước khi kết luận.

## 6. Quy trình làm một kịch bản playable mới (từ ý tưởng tới bàn giao)

1. **Chọn hook.** Mỗi hook phải nói được điều người xem cảm nhận trong 5 giây đầu.
   - Fail-first / time attack, tap defence, chọn 1 trong 3, merge, "save the X", tiến trình đầy thanh, trước / sau nâng cấp.
   - Dùng lại tài nguyên có sẵn; thứ thiếu thì vẽ thủ tục.
2. **Viết spec trong `docs/SCENARIOS_*.md`:** mục tiêu, điều kiện thua, HUD, nhịp tutorial (bước, sự kiện, target), màn kết thắng/thua, số liệu cân bằng mong muốn.
3. **Builder thuần** trong `pipeline/scenarios/*.mjs`: không I/O, số liệu gom vào một object như `R6`. Đăng ký trong `build_scenarios.mjs` (`BASES` nếu là biến thể, `TOP` để đưa lên đầu thư viện). Chạy `node pipeline/scenarios/build_scenarios.mjs`.
4. **Cân bằng bằng sim headless:**
   - Quét tham số (tốc độ quẹt, phản xạ).
   - Chọn bộ số sao cho người chơi khá thắng sát giờ, người chơi chậm thì thua (với hook fail-first).
   - Ghi kết quả vào comment cạnh số.
5. **Xuất + chụp:** `node tools/shot.mjs data/levels/<id>.json scratch/x 540 960 --at … --tap … --drag "x,y>x2,y2@t" --js "code@t"`.
   - Ghép ảnh thành dải (sharp) rồi **xem từng ảnh**: chữ chồng, nút nhạt, HUD che vật thể, hộp thoại che mục tiêu.
6. **Mở studio:** template mở được, xem trước Thắng / Thua, chỉnh thông số trong tab Lối chơi, undo hoạt động, không console error.
7. **Test module + bộ test chung:** `node tools/test_all.mjs --fast --jobs 2`. Thêm ghi chú vào NOTES và README.

## 7. Giao diện dễ dùng (thước đo)

- Dùng được ở 1440×860 và 1280×720.
- Theme tối chuyên nghiệp; mọi danh sách rỗng đều có empty state hướng dẫn bước tiếp.
- Nhãn ngắn để không tràn Segmented (đo ở 1440 px). Mỗi trường có `tip` nói rõ tác dụng trong quảng cáo, đơn vị, khoảng hợp lệ (giá trị sai tô đỏ, dùng `bad`).
- Mọi thao tác hàng loạt (theme, thay màu, áp preset, Fit under limit) gói trong **một bước undo** và báo bằng toast đã làm gì.
- Xem trước tức thì trên sân khấu thật. Không có hộp thoại "Apply" thừa.

## 8. Bàn giao

- README (tiếng Việt, cho người dùng): bố cục, 5 bước làm quảng cáo, bảng team ↔ workspace, giới hạn đã biết.
- NOTES (cho agent sau khi mất context): quyết định, số liệu đã đo, việc còn mở.
- `docs/modules/<x>.md` cho từng module.
- Ảnh chụp minh chứng nằm trong `scratch/<round>/`.
- `tools/release.mjs` xanh trước khi đóng gói.

## 9. Skill liên quan

| Việc | Skill |
|---|---|
| Port game Unity, GameAdapter, Studio Core, lịch làm | `unity-to-playable-studio` |
| Xuất 15 mạng, SDK adapter, giới hạn dung lượng | `playable-ad-network-export` |
| Test nhiều tầng, FIFO lane, release gate | `playable-studio-test-suite` |
| Tab Tối ưu, Texture Lab, WYSIWYG | `playable-studio-optimize-lab` |
| FX Lab | `playable-studio-fx-lab` |
| Audio Lab / tối ưu âm thanh | `playable-studio-audio-lab`, `playable-studio-audio-optimization` |
| Model 3D, Model Lab | `playable-studio-model-optimization` |
| Animation nhân vật thủ tục | `threejs-procedural-character-anim` |
| Đối soát với dự án Unity gốc | `unity-project-agent-guidelines` |

Tài liệu tham chiếu trong repo: `docs/STUDIO.md` (hợp đồng làm việc), `docs/SCENARIOS_R6.md` (hai hook mẫu), `docs/modules/{workspaces,review,brand,storyboard,logic,matrix,library,fx,qa,tutorial,variants}.md`.

## 10. Bài học thực chiến (Lessons Learned)

- **Lỗi viền khung / vệt nối (Seam Artifact) ở ảnh 9-slice (Type Sliced)**:
  - *Hiện tượng*: Khi render ảnh 9-slice bằng CSS `border-image: ... fill` với border transparent, Blink/Chromium subpixel rasterization chia ảnh làm 9 quads và anti-aliasing làm lộ ra các vệt đứt đoạn / kẻ khung vuông màu nền scene xuyên qua tâm và cạnh.
  - *Khắc phục*: Luôn đệm một lớp `background-image: ${url}; background-size: 100% 100%; background-repeat: no-repeat;` (kèm blend mode nếu có tint) bên dưới `border-image`. Nền liền mạch triệt tiêu mọi khe hở subpixel ở giữa, trong khi `border-image` vẫn giữ viền và 4 góc bo chuẩn.

- **Phân tầng Z-Index cho Popups, World Icons và Tutorial Flow**:
  - *Nguyên tắc*: Không khoá container UI vào một stacking context thấp hay cứng nhắc (ví dụ hardcoded `z-index: 5` ở tutorial layer).
  - *Thang tầng chuẩn*: World upgrade icons (`z = 5`), Popup panels & Dim overlay (`z = 20 / 21`), Tutorial highlight (`z = ring - 1`), ring (`z = 25`), panel (`z = 28`), hand (`z = 30`). Container tutorial tự động co giãn `z = Math.max(handZ, ringZ, panelZ)`.
  - *Khả năng tùy biến*: Expose trường `z` (Lớp) trực quan trên Inspector cho từng Popup (`popups[id].z`), World icons (`world.upgradeIcons.z`) và từng thành phần trong Tutorial step (`hand.z`, `ring.z`, `panel.z`) để giải quyết triệt để vấn đề các layer đè che mất nhau.

- **Định vị thẻ giá (Price Tag Transform) xếp theo toạ độ ô đất (Plot-Oriented Frame)**:
  - *Hiện tượng*: Khi dùng offset toạ độ thế giới toàn cục (`p.x + tagDx, p.y + tagDy`) cho thẻ giá mở ô đất trên sân khấu hình tròn xoay, thẻ giá ở các góc khác nhau bị lệch hướng và đè lên cây / icon nâng cấp của plot trước đó.
  - *Khắc phục*: Luôn chiếu toạ độ thẻ giá vào hệ toạ độ địa phương của từng plot dựa trên góc `p.angle` (pháp tuyến hướng tâm $\vec{u}_r$ và tiếp tuyến $\vec{u}_{tang}$). Mặc định thẻ giá luôn nằm ở rìa trái plot ($+1.0 \times \vec{u}_{tang}$) và dịch vào giữa plot ($-0.5 \times \vec{u}_r$), giúp thẻ giá ổn định ở vị trí mong muốn trên mọi plot mà không che cây của plot trước.

