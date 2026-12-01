# ADR 0002 — Camera theo map (chỉ đọc) và Properties theo lựa chọn, 2026-12-01

Trạng thái: **Đã áp dụng** (thuộc bước 0/B1 của ADR 0001).

## Bối cảnh

- Lõi coi camera game là **một** `settings.camera` cho cả dự án (Properties › Camera, Scene › Set/Link). Zombie Hunter lấy camera từ **pose Unity của từng map** (`data/gameplay/maps/<id>.json`: eye, yaw0, pitch0, fov) và FOV riêng của kịch bản (`level.camera.fov`). Renderer bỏ qua `settings.camera`, `setCamera()` trả `false`, nên mỗi lần đổi settings lõi lại dựng lại renderer (tải lại toàn bộ asset) mà camera không đổi.
- Panel Properties luôn hiện Âm thanh/Camera kể cả khi đang chọn zombie hay vật phẩm.

## Quyết định

1. Cờ lõi chung `adapter.camera.readOnly`: game giữ quyền camera. Ẩn mục Camera của Properties, ẩn Set/Link của Scene, `syncCamera` không ghi và không dựng lại. "Nhìn qua camera game" và khung frustum vẫn dùng `renderer.gameCamera()`.
2. Zombie Hunter đặt `camera: { readOnly: true }`; `gameCamera()` trả đúng pitch (Unity = −pitch0) và FOV thực của map/kịch bản. Thanh FOV hiện FOV của map khi kịch bản chưa đặt (trước đây luôn 37).
3. Mục Properties có thể khai báo `selected(editor)`; khi đúng, các mục cấp dự án (Màn, Nền, Âm thanh, Camera) ẩn, chỉ còn inspector của đối tượng (thói quen Unity).

Chỉnh camera người chơi: chọn **Camera người chơi** trong Hierarchy → FOV, độ nhạy, giới hạn yaw/pitch.

## Hệ quả

- Module `properties` và `scene` không nằm trong 89 tệp lõi của `core-baseline.json`, nên ADR này là nơi ghi thay đổi (test `core_drift` cấm ghi tệp ngoài baseline vào `core-deviations.json`). Game không có `readOnly` thì hành vi cũ giữ nguyên.
- Tài liệu: `template-project/studio/docs/PROPERTIES.md`, `SCENE.md` mục 5.
