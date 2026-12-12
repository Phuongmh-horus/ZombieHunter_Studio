# Hướng dẫn VE (người dựng video)

VE chỉ thấy phần chơi thử, camera quay và ghi hình. Không thấy Kịch bản, Xuất bản, Tối ưu. Áp dụng cho Studio v11 (`/play/143`).

## Bắt đầu
1. Mở GameStorage `/play/<số bản>`, đăng nhập. Chọn **VE** (thẻ *Chọn vai trò của bạn* hoặc nhóm nút **VE | UA | PLA** ở góc trên bên phải). Tour 6 bước tự bật (**Bỏ qua** hoặc **Tiếp**); nút **Hướng dẫn sử dụng Studio** mở lại.
2. **Mở màn / dự án** → chọn `Zombie Hunter · KICHBAN` (Order 1) hoặc `Zombie Hunter · KICHBAN 2` (Order 2). Khung game 9:16 hiện sẵn, không cần Chơi thử.

## Camera và ghi hình
| Việc | Ở đâu |
|---|---|
| Camera quay riêng (không ghi vào dự án) | Panel **Video**: thêm/xóa camera, **Lấy từ khung nhìn Khung cảnh**, **Về camera mặc định của game**, Phối cảnh / Trực giao |
| Ẩn HUD, bàn tay chỉ | Panel **Video**: công tắc *Ẩn UI*, ảnh tay (Chọn ảnh, Điểm neo, Dùng ảnh mặc định) |
| Cấu hình file quay | Panel **Trình quay**: FPS, độ phân giải, codec H.264 MP4 / WebM, âm thanh, tên file, thư mục |
| Bắt đầu / dừng | Nút **Quay** trên header: đếm 3, 2, 1 rồi **Dừng**. File lưu vào thư mục đã chọn hoặc tải về |

## Lưu ý
- Quay cần WebCodecs của Chrome và **ngữ cảnh an toàn**. Ba cách đã kiểm: (1) chạy `./ZombieHunterStudio.sh` rồi mở `http://127.0.0.1:5159/`; (2) mở HTTPS; (3) tải tệp Studio `.html` về và mở bằng Chrome qua `file://` (đã quay được `Movie_001.mp4`, H.264 240×424). Trên GameStorage HTTP thường (`http://192.168.10.29:59411`) không có `VideoEncoder`: bấm **Quay** hiện thông báo "thiếu WebCodecs VideoEncoder. Dùng Chrome hoặc Edge", dù bạn đang dùng Chrome; nguyên nhân thật là thiếu ngữ cảnh an toàn, hãy dùng một trong ba cách trên.
- Quay ngắn: dữ liệu giữ trong bộ nhớ đến lúc dừng.
- Cài đặt camera quay và Trình quay lưu theo trình duyệt, không đưa vào bản xuất.
