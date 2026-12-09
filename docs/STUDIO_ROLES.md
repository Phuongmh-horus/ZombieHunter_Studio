# Vai trò Studio · PLA, UA, VE

Đối chiếu [Task 1](../Input/Task/2/Task1.md) và [bảng rà soát](STUDIO_REVIEW_TASK_2_1.md). Vai trò xác định các công cụ hiển thị trong Studio offline. Cả ba vai trò dùng chung dự án đang mở.

## Ma trận đã triển khai

| Nhóm panel, nút và lệnh | PLA | UA | VE |
| --- | :---: | :---: | :---: |
| Mở màn/dự án, lưu dự án, lịch sử, undo/redo, ngôn ngữ, Cửa sổ, phím tắt, cỡ chữ, hướng dẫn | Có | Có | Có |
| Tạo màn, sửa tên màn trên header, ghi đè mẫu, khôi phục mẫu, tải JSON màn | Có |  |  |
| Kịch bản và các tab con, Bản đồ, Thư viện, Nhịp chơi, Người chơi, Cơ chế, FX, Kết thúc | Có |  |  |
| Thuộc tính, UI Editor, Model Lab, Auto Test | Có |  |  |
| Scene authoring, Hierarchy, chọn/kéo/thả/chỉnh vật thể, ghi camera vào dự án | Có |  |  |
| Chơi thử popup và tab, thiết bị, khởi động lại, thông tin chạy | Có | Có | Có |
| Điều hướng khung nhìn Scene, chọn chế độ Scene, căn theo camera game | Có | Khung nhìn để tham chiếu | Có |
| Publish, chọn profile, Preview của Publish, Build và xuất một/hàng loạt | Có | Có |  |
| Tối ưu, đo dung lượng, Asset Lab, CTA & Tracking | Có | Có |  |
| Profiler và các bảng phân tích kỹ thuật của Tối ưu | Có |  |  |
| Video Editor, Recorder, nút Ghi hình, camera quay, con trỏ, ẩn HUD khi quay | Có |  | Có |

**Lệnh đối chiếu.** PLA có `generate.open`, `scenario.open`, `scenario.check`, `scenario.object.delete`, `scenario.object.duplicate`, `uiedit.open`, `modellab.open`, `autotest.open` và các lệnh Scene authoring. PLA và UA có `publish.open`, `publish.exportNow`, `publish.exportAll`, `module.optimize.open`, `module.assets.open` và lệnh hiện panel CTA. PLA và VE có `module.videoeditor.open`, `recorder.open`, `ve.record` và điều khiển camera quay. `playtest.toggle`, `playtest.tab`, `role.pick` và `tour.start` dùng chung. Các lệnh theo ngữ cảnh còn phụ thuộc vào trạng thái màn, panel hoặc camera.

## Chọn vai trò và lưu dữ liệu

- Lần mở đầu, Studio hiện ba thẻ chọn vai trò. Sau khi chọn, PLA được hướng dẫn tìm kịch bản và chỉnh màn, UA đi qua tối ưu và xuất bản, VE đi qua camera quay và Recorder. Dùng nút **?** để mở lại tour của vai trò hiện tại.
- PLA giữ mã lưu trữ `dev`. Các bản cũ lưu `dev` tiếp tục mở đúng dự án và hiển thị tên PLA. Các mã `ua`, `ve` và khóa dữ liệu dự án giữ nguyên.
- Khi đổi vai trò, Studio lọc nút, tab, bảng Cửa sổ, bảng lệnh và phím tắt. Cửa sổ tách riêng của panel bị ẩn sẽ đóng và panel giữ vị trí nổi trong bố cục để hiện lại khi được phép.
- Cài đặt camera quay và Recorder lưu riêng theo trình duyệt. Nhóm PLA và VE có thể dùng cùng cấu hình quay. Trong lúc chuẩn bị, ghi hoặc lưu một lượt quay, bộ đổi vai trò tạm khóa để người dùng còn nút dừng.
- Báo cáo này áp dụng cho phân quyền hiển thị của cùng một Studio offline. Các quyền cấp tài khoản, chia sẻ và duyệt dự án thuộc phạm vi khác.

## Minh chứng

| Vai trò | Tour | Giao diện |
| --- | --- | --- |
| PLA | [Tour PLA](evidence/task-2-1/tour-pla.png) | [Bảng Kịch bản](evidence/task-2-1/vai-tro-pla.png) |
| UA | [Tour UA](evidence/task-2-1/tour-ua.png) | [Bảng Tối ưu](evidence/task-2-1/vai-tro-ua.png) |
| VE | [Tour VE](evidence/task-2-1/tour-ve.png) | [Video Editor](evidence/task-2-1/vai-tro-ve.png) |

[Xem màn chọn vai trò](evidence/task-2-1/01-chon-vai-tro.png) · [Kiểm thử role tự động](../studio/tools/tests/zh_roles_ui_test.mjs). Với bản HTML sản xuất, chạy trong `studio/` bằng `CHROME_PATH=/opt/google/chrome/chrome node tools/tests/zh_roles_ui_test.mjs dist/ZombieHunter.html ../docs/evidence/task-2-1`.
