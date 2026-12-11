# Tab Tối ưu

Mở **Tối ưu** ở thanh dưới (vai trò UA hoặc Dev; phím tắt trong palette lệnh `module.optimize.open`). Tab đo **bản xuất của kịch bản đang mở**, không phải toàn bộ kho asset của studio.

## Dùng thế nào

1. **Tổng quan**: số byte của bản xuất, trạng thái OK / Gần giới hạn / VƯỢT 5.000.000 B, dung lượng theo nhóm (mã, model, texture, âm thanh, VFX, map, UI, khác) và giới hạn riêng của từng mạng (bấm "Giới hạn từng mạng").
2. **Preset** Chất lượng / Cân bằng / Nhỏ nhất: mỗi preset hiện dung lượng ước tính và cái giá phải trả trước khi áp dụng. Áp dụng = **một bước hoàn tác**; sau đó tab đo lại và xem hình/tiếng trong PlayTest.
3. **Vì sao nặng**: nhóm lớn nhất, năm file lớn nhất, lời khuyên.
4. **Loại bỏ** (Dev): "Tắt nhạc nền" và "Tắt mọi âm thanh". Số file/byte bị bỏ do chính game trả lời lại danh sách file khi bật công tắc, không đoán theo tên.
5. **Asset** (Dev): bảng mọi file có trong bản xuất (nhóm, tầng, dung lượng, ai cần nó, lý do có mặt). Lọc theo loại, tìm, sắp xếp. Chọn một dòng để đổi ảnh (nửa độ phân giải…), âm thanh (mono 24 kbps…) hoặc độ chi tiết mesh; mỗi tuỳ chọn hiện số byte tiết kiệm **trước khi bấm**. File kịch bản bắt buộc dùng không thể loại.
6. **Runtime** (Dev): sáu gợi ý ước tính tĩnh (tam giác, draw call, texture, âm thanh, hạt, zombie), ghi rõ là ước lượng.

Bản xuất **vượt 5 MB chỉ được báo, không bao giờ tự cắt** (AGENTS.md 2.2): không có ngưỡng nào âm thầm đổi cài đặt.

## Dữ liệu đọc

| Nguồn | Dùng để |
|---|---|
| `exportOne()` (`export/matrix.js`) với mạng `generic`, `fit:'off'`, `validateSim:false` | số đo thật; cùng hàm Publish chạy. Mã hoá theo `Publish.options.encoding` |
| `adapter.assetManifest(compiled, settings, {bank})` + `collectAssets()` (`export/game-hooks.js`) | tập file của kịch bản (Zombie Hunter: `unityFilesFor` / `prefabsFor` chỉ trả file của map, súng, zombie và vật phẩm kịch bản dùng) |
| JSON trong bản xuất (`footprint.mjs`) | đồ thị "ai cần file này", chủ sở hữu (`Weapon87`, `map: …`), kiểm tra file thừa |
| header ảnh/âm thanh của bank (`hints.mjs`) | gợi ý runtime |
| `settings.assetGlobal`, `settings.assetPrefs`, `settings.modelDetail`, `settings.quality.assetTier`, `settings.audio.{bgm,enabled}` | trạng thái hiện tại để đọc lại preset đang dùng |

## Dữ liệu ghi

Áp dụng một preset là một bước hoàn tác. Chất lượng ảnh/âm thanh, mức model và tầng asset dùng chung cho Studio qua `settings.assetGlobal`, `settings.modelGlobal` và `settings.quality.assetTier`. Tầng mặc định của Zombie Hunter là `lite`. Mặc định ảnh dùng chất lượng 80 và 50% kích thước nguồn, có quy tắc riêng cho thư mục UI và texture production. Model mặc định giữ 75% chi tiết.

| Cấu hình | Chất lượng ảnh / tỉ lệ kích thước | Âm thanh chung | Model | Tầng |
|---|---|---|---|---|
| Mặc định Studio | 80 / 50% | Dùng thiết lập riêng của clip nếu có | 75% | `lite` |
| Chất lượng | Bỏ mức chung | Bỏ mức chung | Bỏ mức chung và ghi đè model đang mở | `lite` |
| Cân bằng | 82 / 100% | 64 kbps, giữ tối đa 2 kênh, gain 1 | Giữ mức đang dùng | `lite` |
| Nhỏ nhất | 55 / 50% | 16 kbps, mono, gain 1 | Giữ mức đang dùng | `lite` |

Preset của Zombie Hunter lấy `lite` làm tầng mặc định của adapter. Muốn chọn `ad` (mesh/clip production, texture lite), đổi tầng ở phần chất lượng asset. Quy tắc thư mục UI production và texture production vẫn áp dụng.

Các chỉnh sửa theo từng dự án gồm:

- `settings.assetPrefs[path]`: chỉnh riêng một ảnh/âm thanh (module Assets, `assets/fx.js setPref`).
- `settings.modelDetail[id]`: độ chi tiết mesh (Model Lab).
- `settings.audio.bgm` / `settings.audio.enabled`: loại nhạc / âm thanh.

Máy chủ lưu mức dùng chung qua `/api/studio-settings` vào `src/app/core/studio-defaults.json` để dùng cho lần build tiếp theo. Bản offline lưu vào trình duyệt. Các quy tắc thư mục tiếp tục áp dụng khi đổi preset. Chỉnh riêng theo file hoặc model được ưu tiên.

Hai thay đổi ở lõi export (ghi trong `core-deviations.json`):
- `audio.enabled === false`: `collectAssets` bỏ file âm thanh và `audio.json` khỏi tập file (trước đây exporter chỉ hứa "không gửi âm thanh").
- Nhạc tải lên (`audio.bgmData` / `bgmName`, base64 nằm trong config) khi nhạc đã tắt bị bỏ khỏi file xuất.

## Số đo (2026-12-02, mạng `generic`, base85, chế độ máy chủ)

Đo bằng `node tools/optimize_report.mjs http://127.0.0.1:5192/` (chạy `npm run build:server` rồi `PORT=5192 node tools/studio-server.mjs`). Kho studio có 2796 file; bản xuất của một kịch bản chỉ chứa 162–280 file trong số đó.

| Màn | File trong bản xuất | Mặc định (B) | Cân bằng | Nhỏ nhất | Tắt âm thanh |
|---|---|---|---|---|---|
| 1 (PLA gốc) | 162 | 4.947.255 | 4.303.623 | 2.214.798 | 4.216.592 |
| 2 (KICHBAN × map 1) | 252 | 4.556.972 | 4.345.187 | 2.645.772 | 3.770.720 |
| 3 | 203 | 4.461.154 | 4.261.327 | 2.677.607 | 3.674.902 |
| 4 | 280 | 4.616.022 | 4.427.947 | 2.695.294 | 3.829.770 |
| 5 | 221 | **5.223.211 (VƯỢT)** | 4.953.941 | 2.817.399 | 4.436.958 |
| 6 | 236 | 4.423.168 | 4.244.136 | 2.646.089 | 3.636.916 |

Màn 5 vượt 5 MB ở cài đặt mặc định; preset Cân bằng đưa về 4,95 MB (sát giới hạn). Studio **không tự áp** preset: người dùng quyết. Bản một-file (`npm run build`/`build:fast`) chỉ chứa map `wwz02`, nên số đo màn 2–6 phải đọc ở chế độ máy chủ.

## Bản xuất hàng loạt (2026-12-03)

Sau khi bỏ các màn mẫu 3–11, số đo "mỗi map một màn" nằm trong mục **Bản xuất hàng loạt** của tab Tối ưu (`scenario/batch.js`, `BatchMeasure`): tích map ở đó (dùng chung với Publish › Xuất file › Xuất hàng loạt), bấm **Đo các map đã chọn** → bản HTML generic của kịch bản đang mở trên từng map, với đúng cài đặt tối ưu hiện tại, so với 5.000.000 byte. Số đo cũ theo màn ở bảng trên là lịch sử (màn 3–6 nay là KICHBAN × map 3/5/6/8).

## Kiểm thử

- Node: `node tools/tests/optimize_test.mjs` (hàm thuần: `model.mjs`, `footprint.mjs`, `hints.mjs`).
- Trình duyệt: `CHROME_PATH=/usr/bin/google-chrome node tools/optimize_ui_test.mjs dist/dev.html`; xuất hàng loạt + đo từng map: `node tools/tests/zh_batch_ui_test.mjs dist/dev.html` (hoặc URL máy chủ để có nhiều map), phần thuần: `node tools/tests/zh_batch_test.mjs`.
- Bảng số đo: `node tools/optimize_report.mjs <url hoặc file> [1,2,…]` → `scratch/optimize_report.json`.
