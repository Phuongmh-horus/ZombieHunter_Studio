# Hướng dẫn VE (người dựng video)

VE chỉ thấy phần chơi thử, camera quay và ghi hình. Không thấy Kịch bản, Xuất bản, Tối ưu. Áp dụng cho Studio v10.

## Bắt đầu
1. Chọn **VE** (thẻ chọn vai trò hoặc nút **VE** trên header). Nút **?** mở tour.
2. **Mở màn / dự án** → chọn Order cần quay. **Chơi thử** để có khung game (9:16).

## Camera và ghi hình
| Việc | Ở đâu |
|---|---|
| Camera quay riêng (không ghi vào dự án) | Panel **Video**: thêm/xóa camera, **Lấy từ khung nhìn Khung cảnh**, **Về camera mặc định của game**, Phối cảnh / Trực giao |
| Ẩn HUD, bàn tay chỉ | Panel **Video**: công tắc *Ẩn UI*, ảnh tay (Chọn ảnh, Điểm neo, Dùng ảnh mặc định) |
| Cấu hình file quay | Panel **Trình quay**: FPS, độ phân giải, codec H.264 MP4 / WebM, âm thanh, tên file, thư mục |
| Bắt đầu / dừng | Nút **Quay** trên header: đếm 3, 2, 1 rồi **Dừng**. File lưu vào thư mục đã chọn hoặc tải về |

## Lưu ý
- Quay cần WebCodecs của Chrome và ngữ cảnh an toàn: chạy trên `http://127.0.0.1:5159/` (`./ZombieHunterStudio.sh`) hoặc HTTPS. Trên GameStorage HTTP thường (`http://192.168.10.29:59411`) không có `VideoEncoder` nên không quay được.
- Quay ngắn: dữ liệu giữ trong bộ nhớ đến lúc dừng.
- Cài đặt camera quay và Trình quay lưu theo trình duyệt, không đưa vào bản xuất.
