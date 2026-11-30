# AGENTS.md - Chỉ Dẫn Vận Hành Dành Cho AI Coding Agents

> **Dành cho:** Tất cả AI Coding Assistants (Antigravity, Claude, Cursor, Copilot, Codex...) khi làm việc trong repository `TemplateProject_v1` và các dự án phái sinh (`HTML_ToolPLA`).  
> **Mục tiêu:** Định hình kiến trúc, thiết lập các quy tắc bất biến (Invariants), hướng dẫn thực thi lệnh kiểm thử và quy trình sản xuất Playable Ads chuẩn hóa.

---

## 0. ĐIỂM VÀO: ĐỌC `Input/` TRƯỚC

Người dùng giao việc qua `Input/Task/<n>/task.md` (mẫu: `Input/TASK_TEMPLATE.md`): đường dẫn source game gốc, ảnh ref (`Input/Images/`), GDD (`_Docs/GameDocs/`) và yêu cầu thêm.

1. Nếu `OtherProject/StudioCore_source` hoặc `OtherProject/SKILLs` rỗng (clone chưa init submodule), chạy `git submodule update --init --recursive` trước khi làm gì khác.
2. Đọc task mới nhất, đối chiếu từng đường dẫn trong bảng với đĩa. Thiếu đường dẫn ⭐ hoặc không tồn tại → hỏi người dùng, không đoán.
3. Ô để trống = tự quyết, ghi giả định vào `workflow/game-analysis-pack.json`.
4. Bắt đầu từ Stage 0 và dừng ở Human Gate 1 (mục 2.3).

---

## 1. TỔNG QUAN KIẾN TRÚC & PHÂN HỆ

### Khởi tạo danh tính trước khi triển khai dự án phái sinh

Khi đã được người dùng cho phép tạo/triển khai một game phái sinh, trước authoring
và build đầu tiên phải chạy trong bản clone:
`npm --prefix template-project run init:studio -- --id <id-rieng> --name "<Ten hien thi>"`.
Xem [workflow/STUDIO_IDENTITY_CONTRACT.md](workflow/STUDIO_IDENTITY_CONTRACT.md).
Không giữ `kind: template` hoặc ID/prefix mẫu cho game; không chỉ đổi
`project.config.json.projectId`. Với product đã khởi tạo, giữ nguyên ID/flat khi
đổi tên hiển thị hay cập nhật version. Yêu cầu chỉ đọc/lên plan không cho phép
tự chạy initializer. Template mẫu hiện tại tiếp tục dùng danh tính template.

Repository này là Template chuẩn để phát triển và đóng gói các sản phẩm **Playable Ads hiệu năng cao**, kế thừa trực tiếp từ Source-of-Truth Core Engine (`StudioCore_source`) và vận hành qua quy trình 12-Stage Turn-Gated Conduit.

### Cấu Trúc Repository

```text
TemplateProject_v1/
├── AGENTS.md                               # [BẠN ĐANG ĐỌC] Chỉ dẫn nhập môn và quy tắc cho AI
├── README.md                               # Hướng dẫn tổng quan cho kỹ sư (Human Quickstart)
├── USER_GUIDE.md                           # Cẩm nang chi tiết vận hành công cụ & pipeline
├── WORKFLOW_SPECIFICATION_AND_ROLES.md     # Đặc tả 12 stages, quy chuẩn gates & phân vai
├── contract-freeze.json                    # Hợp đồng đóng băng Schema & Fingerprint
├── Input/                                  # Người dùng giao việc: task.md + ảnh ref (xem mục 0)
├── _Docs/GameDocs/                         # GDD / tài liệu game gốc
├── workflow/                               # Phân hệ hợp đồng quy trình, Manifest & Validation Matrix
├── pipeline/                               # Trình điều phối Pipeline Runner, Self-Correction & KPI
├── template-project/                       # Workspace game phái sinh, công cụ WebP/Gameplay/3D & Tests
├── skills/                                 # Lối tắt trỏ tới bộ Skills (nội dung thật ở OtherProject/SKILLs)
└── OtherProject/
    ├── StudioCore_source/                  # Git Submodule trỏ về Upstream Source-of-Truth
    └── SKILLs/                             # Git Submodule bộ skill (https://github.com/vquang31/SKILLs)
```

---

## 2. NGUYÊN TẮC BẤT BIẾN DÀNH CHO AI (AGENT INVARIANTS)

Khi thực hiện bất kỳ nhiệm vụ nào trong repository này, AI **BẮT BUỘC** phải tuân thủ 4 nguyên tắc sau:

### 2.1. Quy Tắc Zero Core Drift (Source-of-Truth Submodule)

- **TUYỆT ĐỐI KHÔNG** sửa đổi mã nguồn trực tiếp trong `OtherProject/StudioCore_source` tại repository này.
- Thư mục này là **Git Submodule** trỏ về upstream repository: `https://github.com/QuangVuHR/StudioCore_source.git`.
- Các file kế thừa trong `template-project/studio/` (như `src/app/core/editor.js`, `src/playable/entry.js`, `src/export/exporter.js`, `build/runtime.mjs`) phải giữ tính chất **byte-identical** với Source-of-Truth.
- **Xử lý Generic Bug:** Nếu phát hiện lỗi lõi của engine Three.js, Level Editor hoặc Exporter mạng quảng cáo, AI phải báo cáo và hướng dẫn sửa tại upstream repo `StudioCore_source`, sau đó đồng bộ bằng:
  ```powershell
  git submodule update --remote OtherProject/StudioCore_source
  ```

### 2.2. Quy Tắc Ranh Giới Chỉnh Sửa & Chống Gian Lận (Boundary & Anti-Tampering)

- **KHÔNG GIAN LẬN KIỂM THỬ:** Khi gặp lỗi test hoặc build fail, AI **không được phép** sửa file test, xóa assertion, hạ ngưỡng KPI, hoặc chỉnh sửa schema để làm test chuyển sang màu xanh (Green).
- **Ranh giới sửa mã (Editable Boundaries):** AI chỉ được phép sửa lỗi gameplay hoặc logic dự án bên trong:
  - `template-project/studio/src/game/*` (Logic game riêng của playable ad).
  - `template-project/studio/src/shared/GameAdapterTemplate.mjs` (Adapter cầu nối).
  - Payload cấu hình `project.config.json` và assets tương ứng.
- **Chính sách dung lượng (hiệu lực từ 2026-10-28):** Ràng buộc dung lượng duy nhất của template là **bản build playable cuối cùng < 5 MB** (5,000,000 byte, thập phân). Mọi đề xuất liên quan đến dung lượng (texture lớn hơn, model chi tiết hơn, audio chất lượng cao hơn, thêm thư viện) đều được chấp nhận miễn tổng bản build cuối nằm dưới 5 MB. Ưu tiên trải nghiệm người dùng và hiệu năng. Các ngưỡng theo từng asset (512 KB), theo gói asset (1 MB) và tổng 2 MB đã bỏ; giá trị 5120 KB trong `convert-webp` và `measure-kpi` chỉ là mặc định không chặn asset. Giới hạn riêng của từng mạng quảng cáo (ví dụ profile `facebook_html` 2 MB) vẫn là ràng buộc bên ngoài: chọn profile khác hoặc hỏi Human.
- **Chính sách leo thang (Escalation):** Các lỗi thuộc phân loại `BUDGET` (bản build cuối vượt 5 MB) hoặc `POLICY` (vi phạm chính sách mạng quảng cáo) phải được báo cáo rõ ràng cho người dùng (Human Review), không được tự ý xóa bớt logic bắt buộc để lách.

### 2.3. Quy Chuẩn Vận Hành 12 Stages & Các Cổng Duyệt Bắt Buộc (Turn-Gated Conduit)

Toàn bộ quá trình sản xuất game phải tuân theo chuỗi 12 Stages nghiêm ngặt (từ Stage 0 đến Stage 11) được định nghĩa trong `workflow/turn-gated-conduit.stage-manifest.json` và `WORKFLOW_SPECIFICATION_AND_ROLES.md`:

```text
Intake (0) ➔ Analyze (1) ➔ Extract (2) ➔ Normalize (3) ➔ Map (4) ➔ Generate (5) ➔ Author (6) ➔ Validate (7) ➔ Build (8) ➔ Package (9) ➔ Network Proof (10) ➔ Feedback (11)
```

**Chuỗi trạng thái lũy tiến bắt buộc (Strict State Transition):**
$$\mathbf{generated} \longrightarrow \mathbf{authored} \longrightarrow \mathbf{validated} \longrightarrow \mathbf{built} \longrightarrow \mathbf{packaged} \longrightarrow \mathbf{network\text{-}verified}$$

**2 Chốt chặn Con Người (Human Gates) AI TUYỆT ĐỐI KHÔNG ĐƯỢC TỰ Ý VƯỢT QUA:**
1. 🛑 **Human Gate 1 (Sau Stage 1 - Analyze):** Con người phải rà soát và duyệt bản phân tích game (`game-analysis-pack.json` bao gồm Game Loop, Win/Lose Condition, CTA). Nếu độ tin cậy $< 0.8$ hoặc có giả định chưa kiểm chứng, pipeline/AI **bắt buộc dừng lại chờ phê duyệt**, không được tự ý nhảy sang Stage 2.
2. 🛑 **Human Gate 2 (Tại Stage 6 - Author):** Sau khi code được sinh ở Stage 5, con người phải playtest trực tiếp trên trình duyệt (`npm run smoke:serve` hoặc `npm run serve`) tối thiểu 30 giây để đánh giá độ mượt, nhịp độ và cảm giác chơi (Game Feel). AI không được tự đóng gói release mà bỏ qua bước con người thẩm định trải nghiệm thực tế.

**Thẩm quyền kiểm chứng mạng (Stage 10 Authority):**
- Trạng thái cao nhất mà Stage 9 (Package/Profile) được phép cấp là `mock-pass`.
- **TUYỆT ĐỐI KHÔNG** được gắn cờ `network-verified` hoặc `accepted` trước khi Stage 10 (Network Proof) được con người hoặc hệ thống kiểm thử chính thức của mạng quảng cáo phê duyệt.

Mọi tạo tác (artifacts) và bằng chứng kiểm thử (evidence) phải được sinh ra một cách xác định (deterministic) thông qua Pipeline Runner.

---

## 3. BẢNG LỆNH KIỂM THỬ & VẬN HÀNH (COMMAND CHEATSHEET)

Mọi thay đổi của AI phải được kiểm chứng bằng bộ lệnh sau trước khi hoàn thành:

### 3.1. Kiểm Thử Nhanh Kế Thừa StudioCore (Smoke Test)

```powershell
node --test template-project/tests/studiocore-inheritance.test.mjs
```

_(Kỳ vọng: 3/3 tests PASS, chứng minh không có core drift)._

### 3.2. Kiểm Thử Toàn Diện TemplateProject & Gameplay (46 tests)

```powershell
node --test template-project/tests/*.test.mjs
```

_(Bao gồm: GameAdapter contracts, WebP converter, 3D benchmark, Gameplay verifier 6 scenarios, asset preflight)._

### 3.3. Kiểm Thử Pipeline Engine & Self-Correction (35 tests)

```powershell
npm --prefix pipeline test
```

### 3.4. Kiểm Thử Workflow Manifest (12 tests)

```powershell
node workflow/validate-stage-manifest.mjs
node workflow/tests/run-tests.mjs
```

### 3.5. Chạy Pipeline Đóng Gói Toàn Bộ (5 Deliverables Production)

```powershell
cd template-project
npm run pipeline
```

_Kết xuất:_

- File Editor: `Output/TemplateProject.html`
- File Playable Ads: `template-project/build/export/TemplateProject.html`
- Báo cáo chất lượng: `asset-manifest.json`, `run-state.json`, `evidence-manifest.json`.

---

## 4. BẢN ĐỒ CÔNG CỤ & COMPANION SKILLS

Khi cần giải quyết các bài toán kỹ thuật chuyên biệt, AI hãy tham khảo 4 bộ Skills quy chuẩn tại `OtherProject/SKILLs/SKILL_ToolPLA/` (thư mục `skills/` ở gốc chỉ là lối tắt, xem `skills/README.md`):

| Tên Bộ Skill                            | Vị trí thư mục                              | Khi nào AI nên tra cứu?                                                                                              |
| :-------------------------------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------- |
| **`unity-to-playable-studio`**          | `OtherProject/SKILLs/SKILL_ToolPLA/unity-to-playable-studio/`          | Phân tích game gốc từ Unity, trích xuất Game Loop, Win/Lose condition và ánh xạ sang web.                            |
| **`playable-studio-test-suite`**        | `OtherProject/SKILLs/SKILL_ToolPLA/playable-studio-test-suite/`        | Viết kịch bản kiểm thử headless gameplay, mô phỏng tương tác người chơi qua tick-based sim.                          |
| **`playable-ad-network-export`**        | `OtherProject/SKILLs/SKILL_ToolPLA/playable-ad-network-export/`        | Đóng gói bundle đơn file, tích hợp mraid.js, dapi.js, window.install() cho Google, IronSource, Unity Ads, Mintegral. |
| **`threejs-procedural-character-anim`** | `OtherProject/SKILLs/SKILL_ToolPLA/threejs-procedural-character-anim/` | Tối ưu hóa 3D model, procedural animation, nén texture WebP và kiểm soát ngân sách bộ nhớ.                           |

### Các CLI Tools Sẵn Có Trong Project:

1. **Bộ nén ảnh WebP tự động:**
   ```powershell
   node template-project/studio/tools/convert-webp.mjs --target <duong_dan_thu_muc> --quality 80
   ```
2. **Trình mô phỏng & thẩm định Gameplay headless:**
   ```powershell
   node template-project/studio/tools/verify-gameplay.mjs --adapter template-project/studio/src/shared/GameAdapterTemplate.mjs --analysis workflow/game-analysis-pack.sample.json --outDir template-project/build/verify-out
   ```
3. **Trình đo đạc Benchmark 3D Model:**
   ```powershell
   node template-project/studio/tools/benchmark-3d-assets.mjs
   ```

---

## 5. CHECKLIST TRƯỚC KHI AI KẾT THÚC TASK

Trước khi trả lời người dùng rằng nhiệm vụ đã hoàn thành, AI hãy tự kiểm tra:

- [ ] Không có file test nào bị comment out hoặc sửa đổi để lách lỗi.
- [ ] Lệnh `node --test template-project/tests/studiocore-inheritance.test.mjs` chạy PASS 100%.
- [ ] Lệnh `node --test template-project/tests/*.test.mjs` chạy PASS 46/46 tests.
- [ ] Lệnh `npm --prefix pipeline test` chạy PASS 35/35 tests.
- [ ] Thư mục `OtherProject/StudioCore_source` vẫn ở trạng thái sạch, không bị dirty git status.
