# ADR 0004 — Xem trước camera game và chế độ thiết bị của PlayTest, 2026-12-01

Trạng thái: **Đã áp dụng** (bước 2 của ADR 0001: A4).

## Bối cảnh

A4 yêu cầu một ô xem cảnh qua camera trong game; bấm vào thì sang chế độ xem trên thiết bị (như tab Game/Simulator của Unity): chọn máy, tỉ lệ, tai thỏ/lỗ camera, để chỉnh đối tượng gameplay và HUD cho nhiều máy. Trước đây tab PlayTest chỉ có khung theo tỉ lệ (9:16, 9:19.5, 3:4, 16:9, 4:3, tự do), không có máy cụ thể, không tai thỏ, không vùng an toàn; Scene chỉ có khung frustum.

## Quyết định

1. **Ô xem trước** trong Scene (module `scene`): vẽ nhóm `world` qua camera game vào một vùng scissor của cùng WebGL context (không thêm context). Kích thước do CSS của nút `[data-sc=cam-preview]` quyết định (9:16). Không bật/tắt từng con của scene vì TransformControls và gizmo tự hiện lại khi scene cập nhật. Renderer của game đánh dấu đối tượng chỉ dành cho editor bằng `userData.editorOnly` (đường đi zombie) để không lọt vào ô xem trước.
2. **Chế độ thiết bị** trong tab PlayTest (module `playtest`): `devices.mjs` (thuần, có test) chứa 8 máy với cỡ CSS, bo góc, tai thỏ, vùng an toàn. Màn hình đặt đúng cỡ máy × tỉ lệ, **không** dùng CSS transform (runtime quảng cáo đo khung bằng `getBoundingClientRect`, transform làm canvas sai cỡ; sửa `src/playable/host.js` là sửa runtime của bản xuất).
3. Tai thỏ và vùng an toàn **chỉ vẽ để kiểm**, chưa giả lập `env(safe-area-inset-*)`: runtime UI chưa có bố cục né vùng an toàn. Việc này nằm trong kế hoạch UI Editor (A5).
4. Lựa chọn thiết bị là tuỳ chọn của studio (localStorage), không lưu vào dự án, không vào bản xuất.

## Hệ quả

- `scene`, `playtest` là module ngoài 89 tệp baseline: thay đổi ghi ở ADR này.
- Tài liệu: `template-project/studio/docs/PLAYTEST.md`, `SCENE.md`, `EDITOR_CONTRACT.md` (topic `playtest.device`), `docs/HUONG_DAN.md` §3.8.
- Số liệu vùng an toàn là giá trị công bố cho từng dòng máy, quy tắc ngang đơn giản hoá (ghi `shortcut:` trong mã); máy thật vẫn là chuẩn cuối.
