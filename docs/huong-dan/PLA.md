# Hướng dẫn PLA (người dựng playable)

PLA thấy đủ công cụ: dùng để tạo và chỉnh kịch bản, chơi thử, tối ưu và xuất. Áp dụng cho Studio ZombieHunter v10 (GameStorage `/play/140`, repo `53baca5`).

## Bắt đầu
1. Mở Studio, chọn **PLA** trên thẻ chọn vai trò (lần đầu) hoặc ở nút **PLA** trên header. Nút **?** mở lại tour.
2. **Mở màn / dự án** → tab *Màn gốc của game* có 3 màn: PLA gốc, Order 1 (KICHBAN), Order 2 (KICHBAN 2). Tab *Dự án đã lưu* mở dự án của bạn.

## Việc chính
| Việc | Ở đâu |
|---|---|
| Chọn map, nhịp đợt zombie, người chơi, cơ chế, sự kiện, VFX/SFX, màn kết thúc | Panel **Kịch bản** (tab Bản đồ, Thư viện, Nhịp độ, Người chơi, Cơ chế, Sự kiện, VFX / SFX, Kết thúc) |
| Chỉnh thuộc tính đối tượng, giao diện HUD, mô hình | **Thuộc tính**, nút **Giao diện**, nút **Mô hình** |
| Chơi thử, Bot tự chơi | Nút **Chơi thử** (trái); thanh trạng thái hiện Thời gian, Kills, HP, Round |
| Kiểm độ khó bằng bot | Tab **Kiểm thử tự động** (chỉ PLA) |
| Tối ưu dung lượng, tài nguyên, CTA | Tab **Tối ưu**, **Tài nguyên**, **CTA & Theo dõi** |
| Xuất | **Xuất bản** → chọn mạng → **Xuất file ngay** (cần HTTPS hoặc localhost) |
| Quay video | Nút **Quay**, panel **Video** và **Trình quay** (PLA cũng dùng được) |

## Lưu ý
- Studio tự lưu sau khoảng 2 giây. Đổi vai trò không làm mất dữ liệu dự án.
- Giá trị zombie, vũ khí và hai kịch bản mẫu: `Playable/Zombie_Weapon_Value.md`, `Playable/KICHBAN.md`.
- Giới hạn dung lượng theo mạng: `studio/docs/NETWORKS.md`. `facebook_html` (2 MB) không đạt, dùng profile `facebook` (zip).
- Link store: Android `https://play.google.com/store/apps/details?id=com.horus.zombie.war`, iOS `https://apps.apple.com/es/app/zombie-hunter-shoot-or-dead/id6746404278`.
