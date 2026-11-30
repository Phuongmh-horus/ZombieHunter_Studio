# TemplateProject_v1 - Chuẩn Khởi Tạo Dự Án Playable Ads Độc Lập

Kho lưu trữ mẫu (Template Repository) chuẩn hóa kiến trúc sản xuất Playable Ads hiệu năng cao, tích hợp trực tiếp **Source-of-Truth Core Engine** (`StudioCore_source`) qua Git Submodule và hệ thống điều phối quy trình 12 Stages Turn-Gated Conduit.

---

Danh sách chức năng, tiến độ và bằng chứng: [FEATURE_PROGRESS.md](FEATURE_PROGRESS.md).

## 1. Cấu Trúc Dự Án

```text
TemplateProject_v1/
├── .gitmodules                             # Khai báo Submodule liên kết StudioCore_source
├── .gitignore                              # Cấu hình lọc bỏ rác build và dependencies
├── README.md                               # Tài liệu hướng dẫn vận hành
├── workflow/                               # Phân hệ hợp đồng quy trình 12 stages & Validation Matrix
├── pipeline/                               # Trình điều phối Pipeline Runner, Self-Correction & KPI Engine
├── template-project/                       # Trình khởi tạo, công cụ WebP/Gameplay/3D & Studio derived workspace
├── skills/                                 # Lối tắt trỏ tới bộ Skills (nội dung thật ở OtherProject/SKILLs)
└── OtherProject/
    ├── StudioCore_source/                  # Git Submodule trỏ về Upstream Source-of-Truth
    └── SKILLs/                             # Git Submodule bộ Skills (SKILL_ToolPLA/<tên>/SKILL.md)
```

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
cd template-project/studio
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

Set a unique, stable `template-project/studio/studio.config.json.id` for each
new derived Studio before building. Cloning the template while keeping its ID
shares the template product's Saved Projects namespace. Display titles and
`project.config.json.projectId` do not set this browser storage identity.

See [storage isolation and recovery of existing projects](template-project/studio/docs/PROJECT_STORAGE.md).
Old shared databases are preserved and require explicit, verified file import;
they are not automatically adopted by the updated Studio.
