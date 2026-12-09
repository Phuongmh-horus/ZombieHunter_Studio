# Lessons

- Khi yêu cầu đồng bộ hiệu ứng với Unity, lập danh sách mọi hiệu ứng từ runtime Studio và truy ngược đến controller, prefab hoặc AudioSource. Một hiệu ứng đã khớp chỉ xác nhận mục tương ứng.

- Khi thay đổi thao tác với tab, xác định cấp tab từ giao diện thực tế. Kiểm tra riêng tab dock và tab con của Kịch bản nếu chúng dùng hai cơ chế khác nhau.

- Với hướng dẫn nhiều thao tác, kiểm tra trạng thái ngay sau từng lần bấm. Lần bấm Reload đầu tiên phải hiện ngay bảng nạp nhanh và để vạch tiếp tục chạy. Lần chạm sau dùng vị trí hiện tại của vạch để tính thưởng.

- Khi chỉnh spawn tự động, đo chiều dài và số waypoint của route được chọn trên từng map. Chấm điểm khuất camera cùng với chi phí di chuyển để một điểm spawn kín không kéo cả route về sâu trong map.

- Không đặt điểm spawn mới bằng nội suy trên tuyến đang chạy. Sửa và kiểm tra logic chung trên toàn catalog trước, sau đó kiểm tra và lưu preset riêng từ điểm vào có căn cứ địa hình.

- Âm thanh phát theo sự kiện sim (chết, nổ, bước chân) luôn cần giới hạn tần suất theo nhóm, nếu không một đợt multi-kill xếp chồng cùng một giọng. Khi thêm sự kiện âm thanh mới, đặt `rate` ngay từ đầu.

- Khi sửa nhãn lẫn ngôn ngữ trong Studio, rà cả chuỗi viết trực tiếp, nhãn sinh từ dữ liệu của game và từ điển từng module. Đổi VI → EN → VI trong cùng phiên để phát hiện bảng chọn và panel giữ ngôn ngữ cũ.
