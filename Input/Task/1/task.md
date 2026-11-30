Dòng ⭐ bắt buộc. Thiếu hoặc sai đường dẫn → agent phải hỏi, không đoán.

# TASK 1 — Zombie Hunter Playable Ads Studio

## 1. Source và chú thích đường dẫn

| Khóa | Đường dẫn | Vai trò |
| :--- | :--- | :--- |
| `project` | `/mnt/DULIEU/Threejs/ZombieHunter_Studio` | Dự án hiện tại: studio playable ads dùng Three.js (id `zombie-hunter`) |
| ⭐ `original_source` | `/mnt/DULIEU/GameGoc/WorldWarZ` | Game gốc "Zombie War" (Horus, Unity 2022.3.62f3). **Chỉ đọc**, chỉ `git --no-optional-locks`, không ghi vào `Assets/` |
| ⭐ `existing_playable` | `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` | Playable Unity/Luna đã có (scene `scene_wwz02_section1`). **Chỉ đọc** |
| ⭐ `sample_playable` | `/home/phuongmh/Downloads/Zombie Fire 3D_ Offline Game-2026-11-27-0.html` | Playable mẫu (game khác, Mintegral) để dựng kịch bản khởi đầu; ảnh tham chiếu HUD khớp mẫu này |
| ⭐ `ref_images` | `Input/Images/OriginalGame/` | Ảnh tham chiếu HUD (người dùng cung cấp) |
| `analysis` | `docs/PHASE1_TONG_HOP.md`, `docs/analysis/` | Kết quả giai đoạn 1 đã được duyệt tại Human Gate 1 |
| `core` | `OtherProject/StudioCore_source` | **KHÔNG TỒN TẠI**: repo upstream `QuangVuHR/StudioCore_source` và `vquang31/SKILLs` trả "not found" ngày 2026-11-30. Ngoại lệ ghi tại `docs/CORE_BASELINE.md` |
| `skills` | `~/.claude/skills/` | Skill đã cài cục bộ (unity-to-playable-studio, playable-ad-network-export, ...) |
| `similar_projects` | `/mnt/DULIEU/Threejs/MobAttack_Studio`, `/mnt/DULIEU/Threejs/AgeEvolution_Studio` | Studio hoàn chỉnh cùng khung để port tính năng kịch bản/preset |

## 2. Thông tin game

- Tên: Zombie Hunter (Zombie War, Horus)
- Engine game gốc: `Unity`
- Mạng quảng cáo cần xuất: **cả 15 profile** (generic, mraid, applovin, unity, ironsource, mintegral, mintegral_zip, vungle, liftoff, facebook, facebook_html, google, tiktok, moloco, inmobi) — xem `docs/PHASE1_TONG_HOP.md` mục 5
- Ngân sách dung lượng: mỗi gói < 5 MB (5.000.000 B); giới hạn riêng của mạng vẫn có hiệu lực (facebook_html 2 MB, liftoff khuyên 1 MB)
- Link store: **một** link duy nhất cho mọi kịch bản. Mặc định `https://play.google.com/store/apps/details?id=com.horus.zombie.war` (CHƯA kiểm còn trên store; người dùng đã duyệt làm mặc định chỉnh được)

## 3. Việc cần làm

- [x] Nghiên cứu game gốc, playable đã có, playable mẫu (Giai đoạn 1, Human Gate 1 đã duyệt)
- [ ] Studio dễ dùng với người không phải dev, giao diện tiếng Việt, chỉ giữ phần thiết yếu
- [ ] Tạo nhiều kịch bản từ cùng một game: góc camera, bố cục, nhịp độ, chuỗi sự kiện, tutorial, khoảnh khắc căng thẳng/sắp thua, bất ngờ, hiệu ứng vui, chuyển end card/CTA; lưu thành preset dùng lại
- [ ] Tối thiểu 4 kịch bản (S0 Ga tàu Vulcan, S1 Giữ vững, S2 Bảo vệ NPC, S3 Mưa đạn)
- [ ] Mọi thay đổi chỉ qua tham số của cơ chế có thật, không đổi luật game gốc
- [ ] Xuất thật cho 15 mạng, chạy bản xuất bằng Chrome `file://`, chụp ảnh/video kiểm tra trước khi bàn giao
- [ ] Tài liệu tiếng Việt, mã nguồn đầy đủ

## 4. Yêu cầu đầu ra

### Visual / asset
- [ ] Model, prefab, animation phải khớp Unity: hình học, scale, pivot/transform, material/texture, rig/skin, clip; đối chiếu importer + prefab + scene
- [ ] Giữ bản gốc, tạo bản tối ưu riêng (original / production / lite); không đổi primitive, không giảm chất lượng để cho gọn; kiểm bằng số liệu + ảnh/video, ghi rõ chỗ khác biệt; không tuyên bố "100% giống" nếu không có bằng chứng
- [ ] Nói rõ bản asset nào (PLA hay WorldWarZ) khi đối chiếu — 224 tệp dùng chung khác nhau

### Cơ chế game
- [ ] Giữ cơ chế cốt lõi + booster/support + cơ chế ẩn + pre-lose (nếu có ở game gốc), mỗi thứ bật/tắt được theo kịch bản
- [ ] Không dùng mockup, nút giả, panel "coming soon"; rà soát tính năng hiện có trước khi thêm; giữ dữ liệu người dùng

### Tool (studio)
- [ ] Quy trình đủ: chỉnh → lưu/mở lại → chơi thử → xuất; mở thẳng bằng Chrome (`file://`), không cần server
- [ ] Gói xuất: không editor, không server, không CDN (trừ SDK chính thức của mạng), mỗi gói đủ mã + asset + cấu hình
- [ ] Phân biệt rõ tính năng đã kiểm chứng / còn thiếu; SDK mock không có nghĩa mạng duyệt

## 5. Điều kiện hoàn thành

- [ ] Export HTML chạy độc lập, có screenshot/video đối chiếu với `ref_images`
- [ ] Test PASS (xem `AGENTS.md` mục 5; riêng test kế thừa lõi xem `docs/CORE_BASELINE.md`)
- [ ] Dừng chờ người duyệt tại Human Gate 2 (Stage 6)

## 6. Có thể tận dụng

- Template `template-project/studio`, hai studio anh em, bộ skill cục bộ
- UnityMCP có thể dùng để đọc dữ liệu Unity (chỉ đọc)

## 7. Thông tin bổ sung

- Ảnh tham chiếu: `Input/Images/OriginalGame/reference_hud_screenshot.png`
- Phân tích: `docs/PHASE1_TONG_HOP.md`
