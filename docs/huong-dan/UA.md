# Hướng dẫn UA (người chạy quảng cáo)

UA chỉ thấy phần cần để chơi thử, tối ưu và xuất. Không thấy Kịch bản, Thuộc tính, Model Lab, Kiểm thử tự động, Video/Trình quay. Áp dụng cho Studio v10.

## Bắt đầu
1. Chọn **UA** (thẻ chọn vai trò hoặc nút **UA** trên header). Nút **?** mở tour của UA.
2. **Mở màn / dự án** → chọn Order 1 hoặc Order 2 (hoặc dự án PLA đã lưu).
3. **Chơi thử** để xem bản đang có, bật **Bot tự chơi** nếu muốn xem tự chạy.

## Tối ưu và xuất
| Việc | Ở đâu |
|---|---|
| Đo dung lượng, giảm dung lượng | Tab **Tối ưu** (ước lượng so với giới hạn của mạng) |
| Ảnh, âm thanh | Tab **Tài nguyên (ảnh, âm thanh)** |
| Link store, CTA, theo dõi | Tab **CTA & Theo dõi**; trạng thái "Hợp lệ" ở cuối |
| Chọn mạng và xuất | Tab **Xuất bản** → **Xuất file ngay** (HTTPS/localhost) |

## Kiểm bản xuất
- Mở file `.html` bằng Chrome qua `file://`, chạm đến end card: **PLAY NOW** / **Replay** mở store `com.horus.zombie.war`.
- Mỗi mạng có giới hạn riêng (phần lớn 5 MB). Giao `facebook` (zip); `facebook_html` (2 MB) không dùng.
- Link store mặc định: Android Google Play `com.horus.zombie.war`, iOS App Store `id6746404278` (đổi ở Xuất bản › Ad nếu cần).
- Gửi phản hồi từng điểm (đạt / chưa đạt) cho PLA kèm tên Order và mạng.
