# ADR 0009 — Hoàn thiện dự án, preset và UI Editor

Ngày 2026-12-02. Tiếp nối ADR 0001, 0003, 0004 và 0007.

## Dự án và preset

- **Mới** mở kịch bản Zombie Hunter qua adapter. Hộp thoại mở dự án hiển thị tên kịch bản, tìm theo tên hoặc mã màn và cho phép mở kết quả đầu bằng Enter. Tệp `.level.json` tải từ thanh công cụ có thể mở lại bằng chính hộp thoại đó.
- Xoá dự án đang mở làm bản đang chỉnh trở thành bản nháp có mã mới. Tác vụ tự lưu đang chờ của dự án đã xoá hết hiệu lực. Có thể lưu bản nháp thành dự án mới bằng **Lưu**.
- **Preset** lưu map, ánh sáng, camera, bố cục scene và góc đặt model súng. Khi áp dụng, route và vật thể được dùng theo các đợt spawn và mechanic của kịch bản đích. Lưu đè tên cũ giữ liên kết với preset gốc. Nếu trình duyệt từ chối ghi, thư viện báo lỗi.
- Khi chuyển sang map khác, toạ độ vật phẩm, điểm ra và các waypoint tuỳ chỉnh của map cũ được dọn cùng nhau. Hoàn tác trả lại map và bố cục trước đó.
- Các thay đổi dùng cơ chế đã duyệt ở ADR 0001 D1. Các tệp lõi liên quan tiếp tục được theo dõi trong `studio/core-deviations.json`.

## Thao tác trên Scene và UI Editor

- Tay nắm Hierarchy nhận chuột, cảm ứng và bàn phím. Tab để tới tay nắm, mũi tên trái/phải chỉnh chiều rộng, Home/End về giới hạn và nháy đúp về mặc định.
- Thả ảnh từ máy vào sân khấu để tạo một lớp ảnh có tâm tại điểm thả. Luồng này dùng cùng bộ chuyển đổi và giới hạn ảnh với nút **Nhập ảnh**. Nhập ảnh tạo một bước hoàn tác.
- **Chỉ hiện khi** gợi ý các điều kiện đang dùng trong UI và UI mặc định của game. **Luôn hiện** xoá điều kiện. **Giá trị tuỳ chỉnh** dùng đường dẫn trong HUD scope như tài liệu đã lưu trước đây.
- Trong UI Editor, có thể ẩn hình tai thỏ/lỗ camera và tắt vùng an toàn giả lập độc lập. Tắt vùng an toàn lập tức trả các lớp có `safe` về bố cục sát mép của cùng thiết bị. Hai công tắc là tuỳ chọn xem trước.
- Thanh công cụ sân khấu xuống hàng khi thiếu chiều rộng, để giữ các nút thiết bị và căn chỉnh trong khung cửa sổ.

## Kiểm tra

`tools/tests/zh_authoring_test.mjs` chạy trên bản studio thật bằng Chrome. Test kiểm tra preset, bố cục theo map, hoàn tác, nhập ảnh, điều kiện hiện và đường vào chế độ thiết bị.
