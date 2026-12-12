# Hướng dẫn UA (người chạy quảng cáo)

UA chỉ thấy phần cần để chơi thử, tối ưu và xuất. Không thấy Kịch bản, Thuộc tính, Model Lab, Kiểm thử tự động, Video/Trình quay. Áp dụng cho Studio v11 (`/play/143`).

## Bắt đầu
1. Mở GameStorage `/play/<số bản>`, đăng nhập. Chọn **UA** (thẻ *Chọn vai trò của bạn* hoặc nhóm nút **VE | UA | PLA** ở góc trên bên phải). Tour 7 bước tự bật (**Bỏ qua** hoặc **Tiếp**); nút **Hướng dẫn sử dụng Studio** mở lại.
2. **Mở màn / dự án** → chọn `Zombie Hunter · KICHBAN` (Order 1) hoặc `Zombie Hunter · KICHBAN 2` (Order 2), hoặc dự án PLA đã lưu.
3. **Chơi thử** để xem bản đang có, bấm **Bot tự chơi** trong cửa sổ chơi thử nếu muốn xem tự chạy (khoảng 1 phút một ván).

## Tối ưu và xuất
| Việc | Ở đâu |
|---|---|
| Đo dung lượng, giảm dung lượng | Tab **Tối ưu**: số đo trên bản dựng thật, lệch vài byte so với tệp xuất; dòng *Giới hạn từng mạng* cho biết có mấy mạng bị vượt |
| Ảnh, âm thanh | Tab **Tài nguyên (ảnh, âm thanh)** |
| Link store, CTA, theo dõi | Tab **CTA & Theo dõi**; trạng thái "Hợp lệ" ở cuối. Ô "Tự mở store sau N giây" mặc định 0 = tắt |
| Chọn mạng và xuất | Tab **Xuất bản** → **Xuất file ngay**; chạy được cả trên GameStorage HTTP (đã kiểm với Generic) |

## Kiểm bản xuất
- Mở file `.html` bằng Chrome qua `file://`, chạm đến end card: **PLAY NOW** / **Replay** mở store `com.horus.zombie.war`.
- Mỗi mạng có giới hạn riêng (phần lớn 5 MB). Giao `facebook` (zip); `facebook_html` (2 MB) không dùng.
- Link store mặc định: Android Google Play `com.horus.zombie.war`, iOS App Store `id6746404278` (đổi ở Xuất bản › Ad nếu cần).
- Gửi phản hồi từng điểm (đạt / chưa đạt) cho PLA kèm tên Order và mạng.
