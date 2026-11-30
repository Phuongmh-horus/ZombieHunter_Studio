# NOTES — đọc trước tiên sau mỗi lần mất ngữ cảnh

Mục tiêu: Zombie Hunter Playable Ads Studio (Three.js + Preact, mở bằng Chrome `file://`) để người không viết code tạo kịch bản, chơi thử, tối ưu, kiểm tra và xuất playable cho 15 mạng quảng cáo (<5 MB, không CDN, không editor/server trong gói xuất), từ game Unity gốc.

## Nguồn (CHỈ ĐỌC, không ghi, chỉ `git --no-optional-locks`)
- `/mnt/DULIEU/GameGoc/WorldWarZ` — "Zombie War" (Horus, `com.horus.zombie.war`), chế độ BeachHead (tháp pháo).
- `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` — playable Luna, scene `scene_wwz02_section1`.
- `/home/phuongmh/Downloads/Zombie Fire 3D_ Offline Game-2026-11-27-0.html` — playable mẫu của game KHÁC; ảnh tham chiếu HUD = mẫu này.
- Nền: template `/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main` (đã copy vào đây); ví dụ hoàn chỉnh để port: `MobAttack_Studio`, `AgeEvolution_Studio`.

## Bố cục repo
- `docs/PHASE1_TONG_HOP.md` (đọc trước), `docs/analysis/01–05` + `data/` + `img/` (phân tích), `docs/CORE_BASELINE.md` (ngoại lệ thiếu submodule).
- `Input/Task/1/task.md` + `Input/Images/OriginalGame/` (giao việc), `workflow/` (12 stage, `game-analysis-pack.json`), `pipeline/` (runner của template).
- `template-project/studio/` = studio (Core + game của ta). Tên studio: **Zombie Hunter** (id `zombie-hunter`, pascal `ZombieHunter`, file build `dist/ZombieHunter.html`).
- Chỉ sửa trong `src/game/*`, adapter, `src/app/modules/*` mới, dữ liệu, cấu hình. Sửa tệp lõi → ghi lý do vào `template-project/studio/core-deviations.json` (hiện 2 mục, chỉ để hiện tên "Zombie Hunter").
- Còn mang tên mẫu để xử lý ở T13: `template-project/project.config.json` (`outputs`), `tools/release.mjs` (`REQUIRED`), pipeline của template.

## Trạng thái
- Giai đoạn 1 (phân tích): XONG, Human Gate 1 ĐÃ DUYỆT (5 quyết định theo khuyến nghị: FPS đứng yên theo ảnh/mẫu/PLA + công tắc của WWZ; asset từ WWZ/PLA; link store mặc định `com.horus.zombie.war` chờ xác nhận; dự án kịch bản không lưới; submodule — không truy cập được).
- 2026-11-30 người dùng xác nhận lại Gate 1 qua câu hỏi: (1) FPS vuốt ngắm + công tắc WWZ, (2) asset WWZ/PLA, (3) link store `com.horus.zombie.war` (đã chốt), (4) làm lại T0 KHÔNG commit bản sao `OtherProject/`.
- T0 bootstrap: commit 60c6cd7 bị revert; làm lại = khôi phục mọi tệp của 60c6cd7 trừ `OtherProject/`, sửa `.gitignore` (bản kế thừa bỏ qua mọi `data/`, `build/`). Chưa có game: `src/game` vẫn là game khởi đầu của template. Spike T1 nằm ở `studio/spikes/fps-nogrid` (ảnh `docs/analysis/img/spike_0*.png`).
- Tiếp theo: T1 spec/contract (`specs/NNN/`, `CONTRACTS.md`), rồi T2 trích xuất Unity → dữ liệu.

## Lệnh (trong `template-project/studio`)
- `npm ci` · `npm run build` (ra `dist/ZombieHunter.html`, tất định: 2 lần cùng sha256) · `CHROME_PATH=/usr/bin/google-chrome npm run test:shell`
- `node tools/test_all.mjs --fast --jobs 3` (log `scratch/test_all_fast.log`), `node tools/core-baseline.mjs` (so lệch lõi).
- Template tests ở gốc repo: `node --test template-project/tests/*.test.mjs` → 45/52, 7 fail vì thiếu `OtherProject/*` (y hệt template nguyên bản; không sửa test). `npm run pipeline` của template không chạy trọn (dừng ở Stage 7).

## Quy tắc đã chốt
- Asset phải giống Unity; giữ bản gốc, sinh bản tối ưu riêng; mọi lời "giống" phải có số liệu + ảnh/video; nêu rõ bản PLA hay WWZ.
- Không mockup/nút giả; phân biệt đã kiểm/chưa kiểm; mock SDK ≠ mạng duyệt.
- Một link store cho mọi kịch bản; kịch bản = preset không đổi luật game.
- Tài liệu bằng tiếng Việt; commit sau mỗi task; không sửa/bỏ test của template để cho xanh.

## Thời gian thực
- Giai đoạn 1: nhiều lần fork phân tích bị lỗi xác thực 401 và phải tiếp tục; không đo giờ chính xác.
- T0: khoảng vài chục phút (đo thô).
