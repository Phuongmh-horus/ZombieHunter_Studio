# ADR 0001 — Đợt cải tiến studio và game (A1–A5, B1–B4), 2026-12-01

Trạng thái: **Đã duyệt** (người dùng chọn cả bốn phương án đề xuất, 2026-12-01).

## Bối cảnh

Yêu cầu mới gồm hai nhóm: A (giao diện studio: menu kịch bản, thêm/sửa/xoá đối tượng, bỏ thanh trái rỗng, Hierarchy đổi cỡ, chế độ xem trước thiết bị, kế hoạch UI Editor) và B (game: panel Âm thanh/Camera, độ trung thực map, SFX/VFX đúng Unity, chuỗi playable theo thư mục `WorldWarZ/Assets/_Game/Playable`).

Khảo sát mã (2026-12-01) cho thấy bốn xung đột với tài liệu hiện có:
1. Phần lớn nhóm A nằm trong tệp lõi StudioCore (shell, `scene`, `playtest`, `uiedit`, `LevelBrowser`), trái với AGENTS.md §2.1/2.2 (Zero Core Drift).
2. "Không tự tạo hiệu ứng" (B3) trái với các hiệu ứng studio tự đặt (tracer, loé đỏ phẳng, rung/banner/zoom mặc định) mà S0–S4 trong `docs/SCENARIOS.md` đang dùng; PLA và WWZ lại khác nhau cho cùng sự kiện.
3. Bảng yêu cầu `Playable/clipboard.png` (5 map, súng carbine/LMG/minigun có tay, nút FIRE đỏ, màn kết Replay/Play Now → store) thay quyết định Gate 1 (súng PLA Weapon50/87/114, S0–S4).
4. Cây làm việc có nhiều thay đổi chưa commit của phiên trước.

## Quyết định

| # | Vấn đề | Quyết định |
|---|---|---|
| D1 | Sửa tệp lõi | **Được sửa lõi tại repo này**, mỗi thay đổi ghi lý do vào `template-project/studio/core-deviations.json` (CONTRACTS.md quy tắc 4) để sau gửi lên `StudioCore_source`. Phần nào làm được qua seam của game thì làm ở game |
| D2 | Nguồn SFX/VFX | **PLA là chuẩn.** Bỏ hiệu ứng studio tự đặt, thay bằng tương đương Unity (rung mỗi phát bắn `ShakeCamera`, sprite máu `EffectUI`...). Luật FX của kịch bản chỉ được gọi hiệu ứng có nguồn Unity |
| D3 | Chuỗi playable mới | **5 bản quảng cáo, mỗi bản một map** (chọn trong 17 khu). Chuỗi mới thay S0–S4 làm bộ kịch bản đi kèm; S0–S4 giữ lại làm preset |
| D4 | Thay đổi chưa commit | Commit làm mốc (`b642706`), **trừ** việc đổi `Input/` → `input/` và xoá `_Docs/` (để người dùng tự quyết) |

## Kế hoạch (mỗi bước một commit, chạy test sau mỗi bước)

0. Sửa lỗi tìm thấy: vật trong suốt vẽ xuyên tường (xoá depth của lớp súng nằm trong lượt opaque), vật phẩm đã nhặt vẫn hiện (`view.js`), zombie không nhuộm màu khi trúng (`provider.js` `hitT`), panel Camera làm dựng lại renderer mỗi lần đổi settings.
1. Ẩn tool rail khi không có tool; Hierarchy đổi cỡ; Properties chỉ hiện mục hợp với lựa chọn (B1); menu "..." của kịch bản (nhân bản, đổi tên, xoá, cập nhật, áp về bản gốc); thêm/xoá điểm ra zombie và vật phẩm.
2. Chế độ xem trước thiết bị (A4); tài liệu kế hoạch UI Editor (A5) chờ duyệt.
3. Độ trung thực map (B2: kiểu fog, skybox, near/FOV, thứ tự vẽ); đổi SFX/VFX theo PLA (B3).
4. Súng + tay từ `Playable/` (đường đọc FBX trực tiếp giữ skin), HUD và màn kết theo bảng yêu cầu (B4). Dừng ở Human Gate 2 để người dùng chơi thử.

## Hệ quả

- `core-deviations.json` dài thêm; cần đồng bộ lên upstream sau.
- `docs/SCENARIOS.md`, `docs/PROPERTIES.md`/`SCENE.md` (studio), `CONTRACTS.md` §3 sẽ được cập nhật theo từng bước.
- Ba gói súng nặng 20–29 MB texture mỗi gói: bắt buộc thu nhỏ để bản xuất < 5 MB.
