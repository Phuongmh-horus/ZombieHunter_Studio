Phân tích tình hình hiện trạng của studio, thực hiện 2 task này cho t, sau đó cập nhật, tạo mới các file tài liệu đối chiếu, các file đầu ra, file minh chứng.

1. Rà soát chức năng Studio, tổng hợp lỗi và feedback có sẵn, phân loại mức xử lý và chốt hạng mục UI/UX cần cải thiện

Việc cần làm:
Chạy thử toàn bộ chức năng của Studio hiện có (map, kịch bản, preview, xuất) và ghi lại lỗi kèm cách tái hiện.
Gom lỗi và feedback đã có từ Mission 2 vào một danh sách duy nhất.
Phân loại từng mục: sửa trước bàn giao / xử lý sau / theo dõi, kèm lý do.
Chốt danh sách hạng mục UI/UX cần cải thiện (sidebar, header, tab, button, form, popup, màu, font, spacing) và danh sách chức năng còn thiếu.

Đầu ra:
Bảng rà soát lỗi, feedback và hạng mục UI/UX đã phân loại, bàn giao cho task chia vai trò và task nhận feedback UA.
Tiêu chí hoàn thành:
Mỗi lỗi có mô tả, bước tái hiện và mức xử lý.
Danh sách hạng mục UI/UX và chức năng còn thiếu đã được chốt.
Có minh chứng ảnh chụp hoặc ghi chú cho các lỗi chính.

Đối chiếu repo
Đối chiếu backlog hiện có về ảnh so Unity, asset tạm, nhịp boss, dung lượng và các suite đỏ lịch sử. Ghi lại mục còn tái hiện trên build mới. FeatureProgress.md

2. Chia chức năng Studio theo vai trò PLA - UA - VE với ma trận panel, nút, lệnh, chọn vai trò lần đầu và tour hướng dẫn

Việc cần làm:
Chốt tên vai trò và ma trận vai trò × panel/nút/lệnh: PLA toàn quyền; UA gồm build, tối ưu, xuất, CTA/tracking, dung lượng; VE gồm quay video, camera, ghi hình.
Cập nhật màn chọn vai trò lần đầu và tour hướng dẫn theo từng vai trò.
Đảm bảo đổi vai trò không làm mất dữ liệu dự án.
Kiểm thử từng vai trò.
Đầu ra: Studio có phân quyền hiển thị theo vai trò cùng ma trận vai trò đã chốt, bàn giao cho task chuẩn hóa UI/UX và task hoàn thiện chức năng.

Tiêu chí hoàn thành:
Mỗi vai trò chỉ thấy đúng tập panel, nút, lệnh theo ma trận.
Đổi vai trò qua lại không mất dữ liệu.
Lần mở đầu hiện màn chọn vai trò và tour đúng vai trò.
Có ảnh chụp từng vai trò làm minh chứng.

Đối chiếu repo
Mã hiện dùng ve/ua/dev; UA ở basic, VE/Dev ở expert, registry lọc theo từng vai trò. Chốt nhãn PLA cho Dev với chủ sở hữu, kiểm ma trận panel/nút/lệnh, tour và dữ liệu khi đổi vai trò. studio/src/app/core/roles.mjs