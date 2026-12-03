# Kế hoạch cải tiến UI Editor (A5) — ĐÃ DUYỆT 2026-12-01 (U1 → U4; U3 sửa runtime lõi, ghi core-deviations)

Tiến độ: **U1, U2 xong** (2026-12-01), **U4 và U5 xong** (2026-12-02: ảnh có thumbnail + lưới chọn, kéo thả ảnh vào sân khấu, chọn điều kiện hiện, giá trị xem thử, phát lại hiệu ứng vào và màn kết theo KICHBAN; xem ADR 0009), **U3 xong** (2026-12-02: trường `safe`, máy trong UI Editor, PlayTest áp vùng an toàn; mạng Mintegral không có `viewport-fit=cover` nên `safe` không tác dụng ở đó).

Ngày 2026-12-01. Phạm vi: module `uiedit` (`src/app/modules/uiedit/UiStudio.jsx`, 372 dòng), tài liệu `studio-ui/1` (`src/shared/ui/doc.mjs`, `ops.mjs`, `stage.mjs`), runtime chung của studio và bản xuất (`src/shared/ui/runtime.js`). Ảnh hiện trạng: mở **Giao diện** (Ctrl+Shift+U).

## 1. Hiện trạng (đã kiểm trong mã và trên màn hình)

Có: hộp thoại toàn màn hình; sân khấu dùng **đúng runtime của quảng cáo**; kéo di chuyển (Shift khoá trục), 8 nút đổi cỡ, nút xoay (Shift 15°); danh sách lớp (kéo để đổi thứ tự/đưa vào nhóm, mắt, lên/xuống); inspector kiểu Unity (anchor 9 điểm, pivot, x/y/w/h, xoay, ảnh/màu, 9-slice, chữ, căn chữ, fit ảnh, hành động nút, `when`, hiệu ứng vào/idle); 3 tỉ lệ Dọc/Ngang/Vuông với ghi đè riêng; nhập ảnh WebP; Delete, Ctrl+D, mũi tên (Shift ×10), Ctrl+Z/Ctrl+Shift+Z; tab Nền.

Thiếu (đếm trong `UiStudio.jsx`: 0 lần `zoom`, `guide`, `grid`, `distrib`, `copy`, `paste`, `search`, `safe`, `9:19`):

| # | Vấn đề | Ảnh hưởng |
|---|---|---|
| G1 | Sân khấu nền đỏ phẳng, không thấy game phía sau | Không đánh giá được độ đọc của HUD trên cảnh thật |
| G2 | Không zoom/pan sân khấu | Khó chỉnh chi tiết nhỏ (tâm ngắm, viền đỏ) |
| G3 | Không snap/guide/lưới, không căn đều/phân bố | Căn lệch vài px, mất thời gian |
| G4 | Chỉ chọn một phần tử; không copy/paste (kể cả giữa các màn) | Sửa hàng loạt chậm |
| G5 | Danh sách lớp hẹp cố định, tên bị cắt ("Viền đ…"), không tìm kiếm, không khoá/đổi tên trong danh sách | Khó tìm phần tử trong 20+ lớp |
| G6 | Chỉ 3 tỉ lệ; không máy cụ thể, không tai thỏ/vùng an toàn | Không biết HUD có bị che trên iPhone/Pixel |
| G7 | Chọn ảnh là danh sách tên, không có ảnh thu nhỏ | Dễ chọn nhầm |
| G8 | Inspector trống khi không chọn gì | Bỏ phí chỗ |
| G9 | Không xem nhanh luồng màn (start → hud → thắng/thua) với giá trị giả (máu, đạn) | Phải chạy PlayTest để thấy màn kết |

## 2. Kế hoạch theo đợt (mỗi đợt một commit, có test)

| Đợt | Nội dung | Giải quyết | Chạm lõi? | Ước lượng |
|---|---|---|---|---|
| U1 | **Điều hướng**: zoom (lăn chuột quanh con trỏ, Fit, 100 %), pan (Space/chuột giữa); **nền là ảnh game thật** (ảnh chụp khung PlayTest hoặc ảnh thumbnail map, bật/tắt); danh sách lớp **đổi cỡ được**, tên đầy đủ, ô **tìm**, nút khoá, nháy đúp đổi tên; inspector khi không chọn gì = thông tin màn + phím tắt | G1 G2 G5 G8 | `uiedit` (ngoài baseline) | 1 phiên |
| U2 | **Chính xác**: snap theo cạnh/tâm của khung cha và phần tử khác, đường guide đỏ khi khớp (giữ Alt để tắt snap); lưới tuỳ chọn; thanh căn trái/giữa/phải/trên/dưới + phân bố đều; **chọn nhiều** (Shift/Ctrl+click, kéo vùng), kéo/xoá/nhân bản nhóm; **Copy/Paste** (Ctrl+C/V, cả sang màn khác) | G3 G4 | `uiedit`, `shared/ui/ops.mjs`, `stage.mjs` (thuần, có test node) | 1–2 phiên |
| U3 | **Thiết bị**: dùng chung `devices.mjs` (ADR 0004) — chọn máy, xoay, vẽ tai thỏ + vùng an toàn trên sân khấu; trường mới của phần tử `safe: true` = neo theo vùng an toàn; runtime đọc `env(safe-area-inset-*)` trong bản xuất và biến CSS giả lập trong studio/PlayTest | G6 | **Có**: `src/shared/ui/runtime.js`, `doc.mjs` (lõi baseline, ghi `core-deviations.json`); bản xuất cũ không đổi khi không bật `safe` | 1 phiên |
| U4 | **Nội dung**: chọn ảnh có thumbnail + kéo thả ảnh vào sân khấu; **xem nhanh luồng màn** với thanh trượt giá trị giả (HP, đạn, kill, thắng/thua) đi qua `adapter.ui.hud`; nút "phát hiệu ứng vào" để xem animation; trình chọn `when` theo danh sách khoá có sẵn | G7 G9 | `uiedit` | 1 phiên |
| U5 | **Màn kết theo bảng yêu cầu Playable** (B4): tên game + UI thua + nút **Replay nhấp nháy → store**; tên game + UI thắng + nút **Play Now nhấp nháy → store**; chữ "Swipe To Kill Zombies" nhấp nháy, bàn tay hướng dẫn nhấp nháy — làm bằng chính các tính năng U1–U4 | (B4) | tài liệu UI của game (`src/game/hud.mjs`) | cùng bước 4 của ADR 0001 |

Thứ tự đề xuất: U1 → U2 → U3 → U4 (U5 làm cùng B4). Mỗi đợt: test node cho phần thuần (`ui_doc_test` mở rộng), `uiedit_ui_test` không đỏ thêm, ảnh trước/sau.

## 3. Nguyên tắc

- Không thêm thư viện; dùng kit UI có sẵn (`ui/kit.jsx`, `overlay.jsx`).
- Mọi thao tác là **một bước hoàn tác**; kéo nhiều phần tử = một bước.
- Bản xuất cũ **không đổi byte** khi không dùng trường mới (`safe`), giống quy tắc "công tắc trơ" của CONTRACTS.md.
- Responsive: hộp thoại dùng được ở cửa sổ 1280×720 (danh sách lớp và inspector thu gọn được).

## 4. Cần người dùng quyết

1. Duyệt thứ tự U1 → U4, hay ưu tiên khác?
2. U3 sửa runtime UI dùng chung với bản xuất (lõi). Đồng ý theo cách ADR 0001 D1 (sửa + ghi `core-deviations.json`)?
