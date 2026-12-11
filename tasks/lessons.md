# Lessons

- Khi yêu cầu đồng bộ hiệu ứng với Unity, lập danh sách mọi hiệu ứng từ runtime Studio và truy ngược đến controller, prefab hoặc AudioSource. Một hiệu ứng đã khớp chỉ xác nhận mục tương ứng.

- Khi thay đổi thao tác với tab, xác định cấp tab từ giao diện thực tế. Kiểm tra riêng tab dock và tab con của Kịch bản nếu chúng dùng hai cơ chế khác nhau.

- Với hướng dẫn nhiều thao tác, kiểm tra trạng thái ngay sau từng lần bấm. Lần bấm Reload đầu tiên phải hiện ngay bảng nạp nhanh và để vạch tiếp tục chạy. Lần chạm sau dùng vị trí hiện tại của vạch để tính thưởng.

- Khi chỉnh spawn tự động, đo chiều dài và số waypoint của route được chọn trên từng map. Chấm điểm khuất camera cùng với chi phí di chuyển để một điểm spawn kín không kéo cả route về sâu trong map.

- Không đặt điểm spawn mới bằng nội suy trên tuyến đang chạy. Sửa và kiểm tra logic chung trên toàn catalog trước, sau đó kiểm tra và lưu preset riêng từ điểm vào có căn cứ địa hình.

- Âm thanh phát theo sự kiện sim (chết, nổ, bước chân) luôn cần giới hạn tần suất theo nhóm, nếu không một đợt multi-kill xếp chồng cùng một giọng. Khi thêm sự kiện âm thanh mới, đặt `rate` ngay từ đầu.

- Khi sửa nhãn lẫn ngôn ngữ trong Studio, rà cả chuỗi viết trực tiếp, nhãn sinh từ dữ liệu của game và từ điển từng module. Đổi VI → EN → VI trong cùng phiên để phát hiện bảng chọn và panel giữ ngôn ngữ cũ.

- Khi thêm API cho Studio, kiểm tra trên đúng tiến trình đang nghe cổng của người dùng. Trang có thể nạp mã giao diện mới trong khi server vẫn dùng route cũ. Giữ trim chưa đồng bộ trong trình duyệt và gửi lại sau khi khởi động server mới.

- Khi một clip có nhiều tier audio, dùng khóa clip chung để đếm và hiển thị một dòng trong Assets. Kiểm tra bộ lọc theo kịch bản trước và sau khi trim.

- Khi ảnh đã được thu nhỏ lúc build, slider ghi đè theo phần trăm phải đọc nguồn trước khi thu nhỏ. Kiểm tra mốc 100% và Reset bằng kích thước ảnh thật trong cả Studio và file xuất.

- [ĐÃ THAY THẾ 2026-12-10, xem hai mục cuối] Khi nhiều phát súng dồn vào một frame, dùng chung mốc thời gian sim và WebAudio xuyên frame. Kiểm tra nhịp bắn với cả batch dài và Retry trước khi quy lỗi cho trim hoặc bitrate.

- Tiếng bắn liên tục của 3 súng phải đúng cơ chế bản chuẩn: một AudioSource, mỗi phát bắt đầu ngay khi đọc sự kiện và cắt phát trước. Đặt lịch phát trước theo giờ sim hoặc làm nhỏ dần phát cũ (chồng ~50 ms) tạo tiếng vọng ở nhịp 80–160 ms. Đối chiếu bằng log `createBufferSource().start/stop` của bản chuẩn trong Chrome trước khi đổi logic.
- Khi Studio và bản export dòng lệnh nghe khác nhau, so đường mã hóa audio của từng bên. Studio server tối ưu clip rồi trang lại mã hóa Opus, và luật "kết quả không lớn hơn nguồn" hạ bitrate người dùng đã đặt. Một clip chỉ được mã hóa một lần, đúng bitrate trong `shared-audio.json`; kiểm bằng bytes thật trong `editor.assets.bank` sau khi nạp Studio. Server Studio giữ cache theo tiến trình: khởi động lại sau khi sửa server và build runtime.
- `node pipeline/scenarios/build.mjs` ghi đè **cả** `data/levels/2…8.json` (thư mục `data/` không nằm trong git, mất là không khôi phục được). Sao lưu `data/levels/` trước khi chạy, và chạy `build.mjs <n>` chỉ cho màn cần sinh.

- Khi đồng bộ tài liệu giá trị, kiểm tra cả mẫu gốc và ghi đè đang được Studio phục vụ. Mở mẫu từ nguồn chạy thật, đối chiếu cấu hình đã biên dịch và sửa các số cũ còn nằm trong hướng dẫn gameplay, asset hoặc xuất. Giữ ngày và ngữ cảnh của số đo lịch sử.
