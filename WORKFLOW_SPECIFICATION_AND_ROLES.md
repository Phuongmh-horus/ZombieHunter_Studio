# Đặc Tả Vận Hành Chi Tiết 12 Stages Workflow v1
## Mô Hình Hợp Tác Con Người & AI (Human-in-the-Loop & Autonomous Pipeline)

> **Dự án:** `TemplateProject_v1` / `HTML_ToolPLA`  
> **Kiến trúc:** 12 Stages Lifecycle Chain (Stage 0 → Stage 11)  
> **Nguyên tắc cốt lõi:** Tự động hóa triệt để phần việc cơ học (83.3% Automation), giữ rào chắn kiểm soát chất lượng và thẩm mỹ ở 2 chốt chặn con người bắt buộc (Stage 1 và Stage 6).

---

## 1. SƠ ĐỒ VÒNG ĐỜI & CHUỖI TRẠNG THÁI LŨY TIẾN

$$\text{Intake} \longrightarrow \text{Analyze} \longrightarrow \text{Extract} \longrightarrow \text{Normalize} \longrightarrow \text{Map} \longrightarrow \text{Generate} \longrightarrow \text{Author} \longrightarrow \text{Validate} \longrightarrow \text{Build} \longrightarrow \text{Package} \longrightarrow \text{Network Proof} \longrightarrow \text{Feedback}$$

Trạng thái thực thi phát triển theo chuỗi nghiêm ngặt:
$$\mathbf{generated} \longrightarrow \mathbf{authored} \longrightarrow \mathbf{validated} \longrightarrow \mathbf{built} \longrightarrow \mathbf{packaged} \longrightarrow \mathbf{network\text{-}verified}$$

---

## 2. BẢNG MÔ TẢ CHI TIẾT TỪNG STAGE

| Stage ID & Tên | Ý Nghĩa & Mục Tiêu | Input Đầu Vào | AI & Pipeline Tự Động Làm Gì | Con Người Làm Gì | Output Đầu Ra | Ghi Chú & Chốt Chặn An Toàn |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Stage 0: Intake** *(Tiếp nhận)* | Phân loại và tiếp nhận nguồn dữ liệu đầu vào được ủy quyền hợp pháp. | Tài liệu GDD, video gameplay ref, ảnh chụp màn hình, source Unity/asset thô. | Quét cấu trúc file, hash SHA-256 các file nguồn, kiểm tra tính đầy đủ của tài liệu. | Cung cấp tài liệu và quyền sử dụng source game. | `intake-manifest.json` | Chặn tài liệu không rõ nguồn gốc hoặc thiếu tài nguyên cốt lõi. |
| **Stage 1: Analyze** *(Phân tích)* | Bóc tách game loop, luật chơi, điều kiện thắng/thua và hành vi kích hoạt CTA. | `intake-manifest.json`, GDD, video gameplay. | Phân loại dữ liệu theo mức độ tin cậy (`observed`, `inferred`, `assumption`). Tự sinh file phân tích theo schema JSON. | 🛑 **HUMAN GATE 1:** Rà soát và duyệt bản phân tích (Win/Loss/CTA). Bật/tắt cờ `humanReviewRequired`. | `game-analysis-pack.json` | Nếu độ tin cậy $< 0.8$ hoặc có giả định chưa kiểm chứng, pipeline bắt buộc dừng chờ duyệt. |
| **Stage 2: Extract** *(Trích xuất)* | Tự động bóc tách tài nguyên cần thiết từ Unity sang Studio mà không cần copy cả project nặng. | Thư mục `Assets/` Unity (Prefab, Scene, `.meta`). | Headless Asset Extractor (`cli-asset-extractor.mjs`) tự quét Scene/Prefab, tra cứu GUID từ `.meta`, kéo theo dependency tree. | Chỉ định đường dẫn thư mục Unity hoặc Prefab cần trích xuất. | `raw-extraction-pack`, `raw-asset-manifest.json`, `extraction-report.json` | Phát hiện cảnh báo `Resources.Load` (dynamic C#) nếu code Unity nạp asset động. |
| **Stage 3: Normalize** *(Quy chuẩn & Tối ưu)* | Chuyển đổi định dạng, nén texture và chuẩn hóa 3D cho web. | `raw-asset-manifest.json`, file ảnh png/jpg, 3D fbx/glb. | Nén batch texture sang WebP (`convert-webp.mjs`) giữ nguyên alpha 100%, dung lượng từng file không bị giới hạn riêng (chỉ bản build cuối $< 5\text{ MB}$). Áp dụng Procedural IK cho nhân vật 3D. | Phê duyệt nếu có ảnh vượt ngân sách cần nén giảm chất lượng (lossy). | `normalized-asset-manifest.json`, `webp-conversion-report.json`, `3d-asset-benchmark-report.json` | Giảm dung lượng 3D thực tế đạt >80%, FPS $\ge 59$. |
| **Stage 4: Map** *(Ánh xạ kiến trúc)* | Phân định ranh giới giữa StudioCore thừa kế và logic game riêng biệt. | `game-analysis-pack.json`, `normalized-asset-manifest.json`. | Phân loại các tính năng: `inherited` (Core lo), `extended` (mở rộng), `game-owned` (logic riêng). | Kiểm tra kế hoạch tích hợp nếu game có cơ chế quá dị biệt so với Core. | `mapping-manifest.json`, `template-integration-plan.json` | Đảm bảo nguyên tắc Zero Core Drift (không sửa đè Core). |
| **Stage 5: Generate** *(Sinh mã nguồn)* | Sinh khung sườn GameAdapter kết nối dữ liệu và engine. | `template-integration-plan.json`, boilerplate template. | Điền code logic khởi tạo level, RNG seed (`mulberry32`), nạp asset vào các vùng `AI_EDITABLE`. | Không cần can thiệp (AI tự sinh). | `generated-project-envelope`, `GameAdapterTemplate.mjs` | Rào chắn Diff Boundary Guard ngăn chặn sửa ra ngoài token `AI_EDITABLE`. |
| **Stage 6: Author** *(Hoàn thiện & Playtest)* | Lập trình viên trải nghiệm trực tiếp để căn chỉnh độ mượt và game feel. | `GameAdapterTemplate.mjs`, level JSON. | AI hỗ trợ tinh chỉnh nhanh các tham số biến số gameplay theo yêu cầu của dev. | 🛑 **HUMAN GATE 2:** Chạy `npm run smoke:serve`, chơi thử trên trình duyệt 30s để đánh giá nhịp độ, độ nảy, cảm giác chơi. | `authored-project-envelope`, `authoring-change-set.json` | Đánh giá cảm xúc người chơi (Game Feel) là việc máy móc không thể thay thế con người. |
| **Stage 7: Validate** *(Kiểm chứng đa tầng)* | Chạy mô phỏng tự động headless và tự sửa lỗi nếu phát sinh. | `authored-project-envelope`, `game-analysis-pack.json`. | Chạy `verify-gameplay.mjs` test 6 kịch bản sống còn (`BOOT`, `INTERACTION`, `PROGRESSION`, `WIN`, `LOSE`, `CTA`). Kích hoạt `self-correction.mjs` tự sửa lỗi cú pháp. | Can thiệp nếu AI tự sửa quá 3 lần thất bại (`attempt 0, 1, 2`) hoặc vi phạm ngân sách dung lượng. | `validation-report.json`, `simulation-evidence.json`, `simulation-trace.jsonl` | **Ranh giới:** Stage 7 chỉ là local validate, TUYỆT ĐỐI chưa được coi là release/publish. |
| **Stage 8: Build / Optimize** *(Đóng gói bundle)* | Biên dịch mã nguồn game thành bundle tối ưu cho môi trường web. | `authored-project-envelope` đã pass validation. | Bundle Three.js và game logic, loại bỏ code thừa (tree-shaking), nén mã nguồn deterministically. | Không cần can thiệp. | `export-job.json`, `playable.js`, `studio-editor-html` | Đảm bảo cùng input code sẽ cho ra output byte-identical hash. |
| **Stage 9: Package / Profile** *(Đóng gói ad networks)* | Xuất các bản playable theo chuẩn kỹ thuật của từng ad network. | `playable.js`, asset WebP. | Tạo file nén single-file HTML hoặc ZIP tuân thủ MRAID, CSP theo từng profile (`google`, `facebook`, `applovin`, `unity`). | Không cần can thiệp. | `network-package.zip`, `google.html`, `applovin.html`, `profile-check-report.json` | Trạng thái ở Stage 9 cao nhất chỉ là `mock-pass`. |
| **Stage 10: Network Proof** *(Thử nghiệm mạng thật)* | Kiểm tra tính tương thích trên cổng kiểm thử hoặc thiết bị thực của ad network. | `network-package`. | Kiểm tra mã hash và so khớp kết quả từ official test tool của ad network (nếu có API tự động). | Upload lên công cụ xem trước của Google/Facebook Ads để kiểm tra hiển thị thực tế (Stage tùy chọn). | `acceptance-evidence.json` | Chỉ Stage 10 mới có thẩm quyền cấp trạng thái `network-verified` hoặc `accepted`. |
| **Stage 11: Feedback / Regression** *(Đo lường & Lưu vết)* | Đo kiểm KPI tự động và lưu trữ bằng chứng để làm dữ liệu hồi quy. | Toàn bộ log và artifact của các stage trước. | Chạy `measure-kpi.mjs` đo 4 KPI: AutomationRatio (83.3%), FirstPassCompileRate, BudgetCompliance, E2E Duration. | Đánh giá tổng kết chất lượng chiến dịch quảng cáo. | `kpi-baseline-report.json`, `regression-decision.json` | Cung cấp dữ liệu định lượng cho việc cải tiến liên tục các campaign sau. |

---

## 3. CƠ CHẾ PHÂN PHỐI TRÁCH NHIỆM: CON NGƯỜI VS AI

```mermaid
flowchart TD
    subgraph STAGE_0_1 ["Khâu 1: Phân Tích & Duyệt Luật"]
        A["Input: Video / GDD / Asset thô"] --> B["AI: Đọc và xuất game-analysis-pack.json"]
        B --> C{"HUMAN GATE 1:\nDuyệt Win/Loss/CTA?"}
        C -- "Chưa chuẩn" --> B
        C -- "Duyệt Đạt" --> D["Tiếp tục sang khâu kỹ thuật"]
    end

    subgraph STAGE_2_5 ["Khâu 2: Cơ Học Tự Động (Automation 83.3%)"]
        D --> E["Pipeline: Bóc tách Unity & Nén WebP tự động"]
        E --> F["AI: Điền code GameAdapter (vùng AI_EDITABLE)"]
        F --> G["Runner: Headless Test 6 kịch bản (verify-gameplay)"]
        G -- "Lỗi cú pháp/contract" --> H["Self-Correction Loop: Tự sửa tối đa 3 lần"]
        H --> G
    end

    subgraph STAGE_6 ["Khâu 3: Trải Nghiệm Thực Tế"]
        G -- "6/6 PASS" --> I{"HUMAN GATE 2:\nPlaytest trên Browser 30s"}
        I -- "Cần chỉnh game feel" --> F
        I -- "Ưng ý độ mượt" --> J["Duyệt Build"]
    end

    subgraph STAGE_8_11 ["Khâu 4: Đóng Gói Xuất Bản 1 Lệnh"]
        J --> K["Pipeline: npm run pipeline"]
        K --> L["Output: Google, Facebook, AppLovin, Unity Ads"]
        L --> M["KPI Engine: Báo cáo AutomationRatio 83.3%"]
    end
```

---

## 4. TỔNG KẾT NGUYÊN TẮC VẬN HÀNH
1. **Con người không làm việc cơ học:** Không ngồi cắt ảnh WebP, không bóc thủ công từng Prefab Unity, không gõ mã boilerplate Three.js, không xuất thủ công từng file zip quảng cáo.
2. **AI không quyết định thay con người:** AI không tự bịa ra luật chơi nếu chưa có bằng chứng trong GDD, AI không tự phát hành game ra ad network nếu chưa qua 2 chốt chặn duyệt của người dùng.
3. **Mọi lỗi đều có rào chắn:** Mọi lỗi kỹ thuật được tự sửa trong phạm vi cho phép, nếu quá 3 lần sẽ báo động gọi người xử lý, triệt tiêu nguy cơ lỗi vòng lặp vô hạn.
