# ADR 0003 — Bố cục studio, quản lý kịch bản/dự án, thêm–xoá đối tượng gameplay, 2026-12-01

Trạng thái: **Đã áp dụng** (bước 1 của ADR 0001: A1, A2, A3).

## Bối cảnh

- A3: cột trái 58 px luôn trống là **tool rail** của lõi; game không lưới không đăng ký tool nào. Hierarchy của Scene cố định 248 px.
- A1: preset kịch bản chỉ lưu/xoá/nhập/tải; không đổi tên, nhân bản, ghi đè có hỏi, hay đưa chỉnh sửa về preset gốc. Dự án đã lưu chỉ xoá được.
- A2: đối tượng gameplay (điểm ra zombie, vật phẩm) chỉ di chuyển được; SCENE.md mục 8 để việc thêm/xoá cho game.

## Quyết định

1. **Tool rail** (lõi `App.jsx`): 0 px khi không có tool; ô lưới vẫn còn (drag.js, mục tiêu tour, test lõi `tour_ui_test`).
2. **Hierarchy** (lõi `scene`): kéo mép phải 160–560 px, nháy đúp về 248 px, lưu ở `hierW`.
3. **Preset kịch bản** (game, `modules/scenario`): menu ⋯ — Áp dụng, Lưu thay đổi vào preset, Đổi tên, Nhân bản, Tải, Xoá (hỏi lại); kịch bản có sẵn: Áp dụng, Nhân bản vào Preset của tôi. Kịch bản đang mở nhớ preset gốc (`level.presetSource`, bỏ khi xuất) để hiện "đã sửa" + Lưu thay đổi / Bỏ thay đổi. Lưu trùng tên hỏi trước khi ghi đè (trước đây ghi đè im lặng).
4. **Dự án đã lưu** (lõi `persist.js`, `LevelBrowser.jsx`): ⋯ Mở, Đổi tên, Nhân bản, Xoá; giữ nút xoá trực tiếp vì test lõi `studio_shell_test` dùng nó.
5. **Thêm/xoá đối tượng** (game): `layout.routesAdd` / `layout.routesOff` (CONTRACTS.md §3). Mỗi đường giữ `src` (chỉ số trên map hoặc `a<n>`) để khoá cũ còn đúng sau khi xoá. Không có hai khoá đó thì biên dịch y như trước (test `zh_layout_ops_test`). Xoá vật phẩm = tắt mọi lần thả vật phẩm đó trong các đợt; thêm = thả một lần ở đợt 1. Phím Delete / Ctrl+D, nút trong Inspector, mục **Thêm đối tượng** khi không chọn gì.

Không làm: thêm loại zombie mới vào Scene (thuộc tab Nhịp độ), xoay/đổi cỡ điểm ra (sim không đọc), copy/paste giữa kịch bản.

## Hệ quả

- Tệp lõi trong baseline (`App.jsx`, `persist.js`, `LevelBrowser.jsx`, `shell/strings.js`) ghi ở `template-project/studio/core-deviations.json`; module `scene` ngoài baseline, ghi ở ADR này.
- Tài liệu: `docs/HUONG_DAN.md` §3.1, §3.7; `docs/CONTRACTS.md` §3; `template-project/studio/docs/SCENE.md`, `LAYOUT.md`.
