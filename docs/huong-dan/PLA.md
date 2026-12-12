# Hướng dẫn PLA (người dựng playable)

PLA thấy đủ công cụ: dùng để tạo và chỉnh kịch bản, chơi thử, tối ưu và xuất. Áp dụng cho Studio ZombieHunter v11 (GameStorage `/play/143`, repo `52fedd3`).

## Bắt đầu
1. Mở trang GameStorage `/play/<số bản>` và đăng nhập (Studio nằm trong khung `/rt/<số bản>/`, có thể mở trực tiếp địa chỉ này nếu khó thao tác). Ở thẻ **Chọn vai trò của bạn** (lần đầu) chọn **PLA**, hoặc dùng nhóm ba nút **VE | UA | PLA** ở góc trên bên phải. Tour hướng dẫn (8 bước) tự bật, bấm **Bỏ qua** hoặc **Tiếp**; nút **Hướng dẫn sử dụng Studio** ở header mở lại tour.
2. **Mở màn / dự án** → tab *Màn gốc của game* có 3 màn: `wwz02 (bản gốc)` (PLA gốc), `Zombie Hunter · KICHBAN` (= **Order 1**), `Zombie Hunter · KICHBAN 2` (= **Order 2**). Tab *Dự án đã lưu* mở dự án của bạn.
3. Thử ngay một chỉnh sửa: **Kịch bản** › tab **Cơ chế** › bật *Cảnh báo máu thấp* (hiện thêm ô *Ngưỡng (%)*). Chân trang chuyển *Chưa lưu* rồi *Đã lưu* sau vài giây.

## Việc chính
| Việc | Ở đâu |
|---|---|
| Chọn map, nhịp đợt zombie, người chơi, cơ chế, sự kiện, VFX/SFX, màn kết thúc | Panel **Kịch bản** (tab Bản đồ, Thư viện, Nhịp độ, Người chơi, Cơ chế, Sự kiện, VFX / SFX, Kết thúc) |
| Chỉnh thuộc tính đối tượng, giao diện HUD, mô hình | **Thuộc tính**, nút **Giao diện**, nút **Mô hình** |
| Chơi thử, Bot tự chơi | Nút **Chơi thử** mở cửa sổ chơi thử; bấm **Bot tự chơi** trong cửa sổ đó (một ván Order 2 mất khoảng 1 phút, kết thúc bằng chữ **Thắng!** hoặc Thua). Thanh trạng thái hiện Thời gian, Đã hạ (kills), Máu (HP), Đợt (round). Nút 0.25× chỉ là tốc độ chậm |
| Kiểm độ khó bằng bot | Tab **Kiểm thử tự động** (chỉ PLA) |
| Tối ưu dung lượng, tài nguyên, CTA | Tab **Tối ưu**, **Tài nguyên**, **CTA & Theo dõi** |
| Xuất | **Xuất bản** → chọn mạng (mặc định Generic) → **Xuất file ngay**; mất vài giây, tệp tải về tên `stage_<số màn>_<mạng>.html` (Order 2 là `stage_3_…`). Xuất chạy được cả trên GameStorage HTTP (đã kiểm với Generic) |
| Quay video | Nút **Quay**, panel **Video** và **Trình quay** (PLA cũng dùng được). Quay cần HTTPS, `127.0.0.1` hoặc mở tệp Studio bằng `file://`; xem `VE.md` |

## Lưu ý
- Studio tự lưu sau khoảng 2 giây. Đổi vai trò không làm mất dữ liệu dự án.
- Giá trị zombie, vũ khí và hai kịch bản mẫu: `Playable/Zombie_Weapon_Value.md`, `Playable/KICHBAN.md`.
- Giới hạn dung lượng theo mạng: `studio/docs/NETWORKS.md`. `facebook_html` (2 MB) không đạt, dùng profile `facebook` (zip).
- Link store: Android `https://play.google.com/store/apps/details?id=com.horus.zombie.war`, iOS `https://apps.apple.com/es/app/zombie-hunter-shoot-or-dead/id6746404278`.
