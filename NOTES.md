# NOTES — đọc trước tiên sau mỗi lần mất ngữ cảnh

Mục tiêu: Zombie Hunter Playable Ads Studio (Three.js + Preact, mở bằng Chrome `file://`) để người không viết code tạo kịch bản, chơi thử, tối ưu, kiểm tra và xuất playable cho 15 mạng quảng cáo (<5 MB, không CDN, không editor/server trong gói xuất), từ game Unity gốc.

## Nguồn (CHỈ ĐỌC, không ghi, chỉ `git --no-optional-locks`)
- `/mnt/DULIEU/GameGoc/WorldWarZ` — "Zombie War" (Horus, `com.horus.zombie.war`), chế độ BeachHead (tháp pháo).
- `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` — playable Luna, scene `scene_wwz02_section1`.
- `/home/phuongmh/Downloads/Zombie Fire 3D_ Offline Game-2026-11-27-0.html` — playable mẫu của game KHÁC; ảnh tham chiếu HUD = mẫu này.
- Nền: `/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main` (template, 12 stage, 2 Human Gate), `StudioCore-sources`; ví dụ hoàn chỉnh: `MobAttack_Studio`, `AgeEvolution_Studio`.

## Trạng thái
- Giai đoạn 1 (Stage 0–1 phân tích): XONG, **đang dừng ở Human Gate 1** chờ duyệt. Xem `docs/PHASE1_TONG_HOP.md` (đọc trước), `docs/analysis/01–05`, `workflow/game-analysis-pack.json`.
- Chưa bootstrap code (T0 trở đi chưa bắt đầu).

## Quy tắc đã chốt
- Asset phải giống Unity; giữ bản gốc, sinh bản tối ưu riêng; mọi lời "giống" phải có số liệu + ảnh/video; nêu rõ bản PLA hay WWZ.
- Không mockup/nút giả; phân biệt đã kiểm/chưa kiểm; mock SDK ≠ mạng duyệt.
- Một link store cho mọi kịch bản; kịch bản = preset không đổi luật game.
- Tài liệu bằng tiếng Việt; commit sau mỗi task.

## Lệnh
- Chưa có (xem T0 trong `docs/PHASE1_TONG_HOP.md` mục 7).

## Thời gian thực
- Giai đoạn 1: nhiều lần fork phân tích bị lỗi xác thực 401 và phải tiếp tục; không đo giờ chính xác.
