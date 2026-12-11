# TemplateProject_v1 - Chuẩn Khởi Tạo Dự Án Playable Ads Độc Lập

Kho lưu trữ mẫu (Template Repository) chuẩn hóa kiến trúc sản xuất Playable Ads hiệu năng cao, tích hợp trực tiếp **Source-of-Truth Core Engine** (`StudioCore_source`) qua Git Submodule và hệ thống điều phối quy trình 12 Stages Turn-Gated Conduit.

---

Danh sách chức năng, tiến độ và bằng chứng: [FeatureProgress.md](FeatureProgress.md).

## 1. Cấu Trúc Dự Án

```text
ZombieHunter_Studio/
├── .gitmodules                             # Khai báo Submodule liên kết StudioCore_source
├── README.md                               # [BẠN ĐANG ĐỌC] Hướng dẫn vận hành
├── AGENTS.md, NOTES.md                     # Quy tắc cho AI agent; ghi chú đọc trước tiên sau khi mất ngữ cảnh
├── package.json                            # Lệnh gọi từ gốc: npm run build | npm start | npm run studio
├── ZombieHunterStudio.sh / .cmd            # Mở studio chế độ máy chủ (127.0.0.1:5159) bằng một lần bấm
├── Input/                                  # Giao việc: Task/<n>/task.md (mẫu Input/TASK_TEMPLATE.md), Images/ ảnh tham chiếu
├── docs/                                   # Tài liệu dự án Zombie Hunter (xem mục 5)
│   ├── adr/                                # Quyết định kiến trúc đã duyệt (0001 … 0007), đọc trước khi sửa lõi
│   ├── _Docs/GameDocs/                     # GDD / tài liệu game gốc (trước đây `_Docs/GameDocs/` ở gốc repo)
│   └── analysis/                           # Kết quả giai đoạn 1 (Human Gate 1)
├── studio/                                 # Studio Three.js + game Zombie Hunter (trước 2026-12-02 nằm ở template-project/studio)
│   ├── src/game/                           #   luật chơi (sim), renderer, HUD, engine Unity
│   ├── src/app/modules/                    #   các module của studio (scenario, scene, playtest, uiedit, optimize ...)
│   ├── data/                               #   dữ liệu: levels/, gameplay/, unity/ (production, lite; original không commit)
│   ├── pipeline/ , tools/                  #   bộ chuyển đổi Unity → data, xuất 15 mạng, test
│   └── core-deviations.json                #   mọi chỗ sửa lõi StudioCore, kèm lý do (ADR 0001 D1)
├── release/                                # Thư mục giao hàng (không commit): studio một file + bản xuất từng mạng
├── workflow/, pipeline/                    # Hợp đồng quy trình 12 stages, Pipeline Runner (Template v1)
├── template-project/                       # Công cụ template cũ, tách khỏi Studio đang chạy
├── skills/                                 # Lối tắt trỏ tới bộ Skills (nội dung thật ở OtherProject/SKILLs)
└── OtherProject/
    ├── StudioCore_source/                  # Git Submodule trỏ về Upstream Source-of-Truth
    └── SKILLs/                             # Git Submodule bộ Skills (SKILL_ToolPLA/<tên>/SKILL.md)
```

Nguồn Unity (chỉ đọc): `/mnt/DULIEU/GameGoc/WorldWarZ` (game gốc, thư mục `Assets/_Game/Playable` chứa kịch bản `KICHBAN.md`, ảnh tham chiếu và gói súng) và `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` (playable PLA = luật chơi). Đường dẫn đầy đủ: `Input/Task/1/task.md`.

---

## 2. Khởi Động Nhanh (Quick Start)

### 2.1. Yêu Cầu Môi Trường
- **Node.js**: >= 18.x
- **Git**: Khuyến nghị Git >= 2.30

### 2.2. Clone & Khởi Tạo Submodule
Nếu clone repository này từ GitHub:
```bash
git clone --recurse-submodules https://github.com/QuangVuHR/ToolPLA_TemplateProject_v1.git
cd ToolPLA_TemplateProject_v1
```
*(Nếu đã clone thông thường mà chưa nạp submodule, hãy chạy: `git submodule update --init --recursive`)*

### 2.3. Cài Đặt Dependencies
```powershell
# Cài đặt Studio workspace
cd studio
npm install

# Cài đặt Pipeline Runner
cd ../../pipeline
npm install
cd ..
```

### 2.4. Kiểm Thử Toàn Vẹn Hệ Thống
```powershell
# 1. Kiểm thử tính toàn vẹn kế thừa StudioCore
node --test template-project/tests/studiocore-inheritance.test.mjs

# 2. Kiểm thử bộ toàn vẹn TemplateProject & Gameplay Adapter
node --test template-project/tests/*.test.mjs

# 3. Kiểm thử Pipeline Runner & KPI Engine
npm --prefix pipeline test
```

---

## 3. Lệnh Sản Xuất & Đóng Gói (Production Pipeline)

Thực hiện toàn bộ chu trình 12 stages từ kiểm thử, nén WebP, biên dịch đến xuất bản 5 deliverables (Google, IronSource, Unity, Mintegral, Generic):

```powershell
cd template-project
npm run pipeline
```

Tất cả deliverables và báo cáo KPI, Validation Report sẽ được xuất vào thư mục:
`template-project/build/`

---

## 4. Quản Trị Upstream Source-of-Truth (`StudioCore_source`)

Để tránh hiện tượng phân mảnh mã nguồn (**Zero Core Drift**), toàn bộ cập nhật cốt lõi (Three.js rendering engine, level editor components, network export presets) được duy trì duy nhất tại repository thượng nguồn:
`https://github.com/QuangVuHR/StudioCore_source.git`

### Đồng Bộ Bản Vá Mới Từ Upstream:
```powershell
git submodule update --remote OtherProject/StudioCore_source
node --test template-project/tests/studiocore-inheritance.test.mjs
```

## Saved Projects: product identity

Identity contract v1 is enforced by validate/build/pipeline. In an authorized
derived clone, run `npm --prefix template-project run init:studio -- --id fair-shot --name "Fair Shot"`
before authoring. See [the contract and migration rules](workflow/STUDIO_IDENTITY_CONTRACT.md).
The canonical template declares `kind: template`; derived games declare `kind: product`.

Set a unique, stable `studio/studio.config.json.id` for each
new derived Studio before building. Cloning the template while keeping its ID
shares the template product's Saved Projects namespace. Display titles and
`project.config.json.projectId` do not set this browser storage identity.

See [storage isolation and recovery of existing projects](studio/docs/PROJECT_STORAGE.md).
Old shared databases are preserved and require explicit, verified file import;
they are not automatically adopted by the updated Studio.

---

## 5. Zombie Hunter: chạy studio, build, test, giao hàng

Chạy từ gốc repo hoặc từ `studio/` (cùng lệnh):

```bash
npm run build            # tạo bản offline studio/dist/ZombieHunter.html theo yêu cầu
npm start                # chạy Studio tại http://127.0.0.1:5159/; hoặc ./ZombieHunterStudio.sh
npm run studio           # lệnh tương đương
```

```bash
cd studio
npm run build                                                                   # chỉ cần khi muốn bản offline mới
CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --jobs 3             # toàn bộ test (cần `npm run build:fast` trước)
node tools/zh_release.mjs                                                        # release/: studio + bản xuất 15 mạng cho các màn 1..6
```

Trang máy chủ biên dịch từ source khi tải trang và đọc asset từ `studio/data/`. Mẫu ghi đè được lưu tại `studio/data/sample-overrides/` (chia sẻ giữa các lần mở server). Khi chạy `npm run build`, bản offline chụp lại mẫu đã lưu và thư viện asset tại thời điểm đó. Thay đổi trên bản offline được lưu riêng trong trình duyệt. Dự án nháp lưu trong trình duyệt theo địa chỉ, vì vậy bản nháp ở cổng cũ cần xuất JSON từ địa chỉ cũ rồi nhập vào 5159.

Ba mẫu gốc trong `studio/data/levels/` gồm màn 1 PLA, màn 2 Order 1 và màn 3 Order 2. Hai mẫu Order gốc mở trên Map 1 Khu 1. Nếu có ghi đè cục bộ, Studio ưu tiên map và cấu hình đã lưu. Giá trị tối ưu dùng chung nằm trong `studio/src/app/core/studio-defaults.json`. Muốn nhiều map: **Publish › Xuất file › Xuất hàng loạt** chọn map × mạng rồi xuất một lần (`docs/SCENARIOS.md`). Xem thêm `docs/GAMEPLAY.md`, `docs/CONTRACTS.md`, `docs/PLAYABLE_GUNS.md` và `HUONG_DAN.md`.

Mọi thay đổi lõi StudioCore phải ghi vào `studio/core-deviations.json` và (nếu quan trọng) một ADR trong `docs/adr/`.
