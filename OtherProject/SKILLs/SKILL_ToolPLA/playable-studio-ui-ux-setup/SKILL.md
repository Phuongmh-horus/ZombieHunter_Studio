---
name: playable-studio-uiux-setup
description: Kiến trúc UI/UX và quy chuẩn phát triển công cụ Playable Ads Studio (Web/Unity-to-HTML5). Áp dụng skill này khi cần xây dựng, tái cấu trúc (refactor), sửa lỗi giao diện, phân quyền không gian làm việc (Role Workspaces) hoặc tối ưu trải nghiệm người dùng cho các ứng dụng Playable Studio.
---

# Quy chuẩn Kiến trúc & UI/UX Playable Studio (Dành cho AI Agent)

Khi thực hiện bất kỳ thay đổi nào liên quan đến giao diện (UI), trải nghiệm người dùng (UX), quản lý trạng thái (State) hoặc luồng xuất bản (Export/Publish) trong dự án Playable Studio, AI Agent **BẮT BUỘC** tuân thủ nghiêm ngặt các chỉ thị và quy tắc dưới đây.

---

## 1. Nguyên tắc Cốt lõi (Core Directives)

1. **Tư duy Sản phẩm (Less is More):**
   - **KHÔNG** biến Web Studio thành bản sao phức tạp của Unity Editor. Người dùng mục tiêu là team **UA/Marketing** và **Video Editor (VE)**.
   - **Quy tắc 80/20:** Luồng chính (*Mở mẫu $\rightarrow$ Đổi chữ/ảnh $\rightarrow$ Căn vị trí HUD/tay hướng dẫn $\rightarrow$ Đặt màn kết $\rightarrow$ Xuất file*) phải luôn nằm ở bề mặt dễ thao tác nhất. Ẩn các cấu hình kỹ thuật sâu (shader, draw call, cân bằng kinh tế) vào không gian dành riêng cho `DEV`.
2. **Phản hồi Tức thì (Fail-Fast & Safe Feedback):**
   - Mọi thao tác tốn tài nguyên (Xuất video, Build ZIP, Chạy QA Check) **BẮT BUỘC** kích hoạt trạng thái phản hồi ngay lập tức (Spinner, Progress bar, Countdown hoặc Toast notification). Tuyệt đối không để UI "đứng im" khi người dùng bấm nút.
3. **Cô lập Dữ liệu theo Vai trò:**
   - Các thao tác chỉnh sửa phục vụ quay video của `VE` (góc camera, hiệu ứng thị giác tạm thời) **TUYỆT ĐỐI KHÔNG** được ghi đè hoặc làm sai lệch dữ liệu gốc dùng để xuất HTML5 Playable của `UA`.

---

## 2. Tiêu chuẩn Đa ngôn ngữ (i18n) & Hiển thị

Khi thêm mới hoặc chỉnh sửa bất kỳ chuỗi văn bản (string), nhãn thuộc tính (label) hay thông báo nào trên UI:

- **Cấm rò rỉ mã kỹ thuật (Zero Technical Leak):**
  - Không bao giờ render trực tiếp raw key (VD: `ip.f.Off... X`, `tu.ev.pestArrive`, `fx.ev.flockStart`, `sfx_car_out`) lên giao diện.
  - Hàm dịch `t(key)` hoặc hàm phân giải nhãn (như `resolveFieldLabel(k, o)`) phải có cơ chế fallback thông minh: tự động loại bỏ tiền tố kỹ thuật và format lại thành chuỗi dễ đọc nếu thiếu key trong từ điển.
- **Đồng bộ Song ngữ (`vi` & `en`):**
  - Mọi cập nhật từ điển **BẮT BUỘC** phải thêm đồng thời cho cả `vi` (mặc định) và `en`.
  - Đảm bảo tính nhất quán: Không để tiêu đề tiếng Việt đi kèm các nhãn con tiếng Anh nửa vời (VD: `"STAGE NAME"`, `"Plots count"`).
- **Ngôn ngữ hướng hành vi:**
  - Dùng mô tả dễ hiểu cho người dùng cuối thay vì thuật ngữ nội bộ (VD: Dùng *"Kịch bản 124 - Nông trại đầy đủ, thu hoạch tự động"* thay vì *"Luna kichban124"*).

---

## 3. Kiến trúc 3 Không gian Làm việc (Role Workspaces)

Hệ thống phải phân tách rõ ràng state `workspace` thành 3 chế độ độc lập, tự động điều chỉnh **Bộ tab Dock dưới đáy**, **Công cụ trên Stage** và **Nút hành động chính (Primary CTA) trên Topbar**:

### 3.1. Vai trò `ua` (UA / Marketing)
- **Mục tiêu:** Tạo biến thể nhanh, bản địa hóa, tối ưu dung lượng KB và xuất file cho các mạng quảng cáo.
- **Tab Dock hiển thị:** `tutorial`, `endcard`, `texts`, `optimize`, `qa`, `publish`.
- **Nút Primary CTA (Topbar):** Nhãn `"Xuất Playable"` $\rightarrow$ Mở trực tiếp modal Publish Studio (xuất 15 ad networks).
- **Thanh công cụ Stage:** Chỉ giữ 1 hàng duy nhất gồm các công cụ thiết yếu: Play/Pause, Chọn tỉ lệ màn hình (`9:16`, `16:9`), Zoom, Nhảy mốc nhanh (Thu hoạch / Bán / Màn kết).
- **Phân quyền:** Các thông số logic lõi của Dev hiển thị ở trạng thái chỉ đọc (khóa/disabled).

### 3.2. Vai trò `all` (DEV / Technical)
- **Mục tiêu:** Dựng kịch bản gốc, cân bằng kinh tế, cấu hình trigger/FX, tối ưu hiệu năng và phát hành template.
- **Tab Dock hiển thị:** Toàn bộ các tab hệ thống (Kinh tế, Nhịp chơi, Luật FX, Âm thanh, Lịch sử/Checkpoints, Báo cáo kỹ thuật, Kiểm tra QA...).
- **Nút Primary CTA (Topbar):** Nhãn `"Phát hành mẫu"` $\rightarrow$ Mở menu quy trình: (1) Chạy QA Preflight $\rightarrow$ (2) Áp dụng lên kịch bản mẫu (`.json`) $\rightarrow$ (3) Tải file `level.json`.
- **Thanh công cụ Stage:** Hiển thị đầy đủ công cụ debug (Lưới tọa độ, Free Camera, Bot AI test tự động).

### 3.3. Vai trò `ve` (Video Editor)
- **Mục tiêu:** Quay video gameplay chất lượng cao (1080p/4K, 60fps) đa tỉ lệ (`9:16`, `4:5`, `1:1`, `16:9`).
- **Tab Dock hiển thị:** `storyboard`, `tutorial`, `fx`, `audio`, `endcard`, `qa`.
- **Nút Primary CTA (Topbar):** Nhãn `"Xuất video"` $\rightarrow$ Kích hoạt Video Studio Bar, đếm ngược `3-2-1` và quay canvas WebGL ở độ phân giải gốc. Khi đang quay, nút chuyển sang màu đỏ với nhãn `"Dừng & lưu video"` để xuất `.webm`/`.mp4`.

---

## 4. Quy chuẩn Kỹ thuật & Chống Lỗi UI (Implementation Rules)

Khi viết code cho các component UI, Agent phải áp dụng chính xác các pattern sau:

### 4.1. Bottom Dock Bar (Chống vòng lặp giật nháy)
- **CẤM:** Sử dụng `ResizeObserver` để đo chiều rộng container và tự động toggle state `compact` giữa chế độ chỉ hiện icon và hiện icon + chữ (gây ra vòng lặp re-render vô hạn).
- **BẮT BUỘC:** Cố định hiển thị cả icon và nhãn chữ (`icons={false}`). Xử lý tràn chiều ngang bằng CSS thuần:
  ```css
  .dock-head .tabs {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    min-width: 0;
    flex: 1;
  }
  .dock-head .tabs::-webkit-scrollbar {
    display: none;
  }
  ```
- **Dọn dẹp Registry:** Mọi module/tab đã bị loại bỏ hoặc gộp tính năng phải được xóa hoàn toàn khỏi file đăng ký (VD: `registry.js`), không để lại tab rỗng.

### 4.2. Stage TopBar & Tính đối xứng (Toggle Symmetry)
- Mọi nút bật/tắt chế độ xem trước (Endcard, Safe Area, Grid) phải hoạt động đối xứng 2 chiều:
  - Khi tắt xem trước **Endcard**: Phải đồng thời thực hiện 3 việc: (1) set `endToggle = false`, (2) bỏ chọn đối tượng trên Inspector (`editor.select({ kind: 'none' })`), và (3) gọi hàm ẩn UI màn kết (VD: `g.ui.hideEnd()`) để trả canvas về trạng thái gameplay hiện tại.
- Loại bỏ các công cụ gây nhiễu hoặc không phục vụ quy trình HTML5 Playable (VD: kiểm tra vùng chạm 44px cho game vuốt, xuất bộ ảnh store ZIP, giả lập 4 màn hình cùng lúc khi đã có dropdown chọn thiết bị, đổi màu nền stage ảo).

### 4.3. Khung Sân khấu & Xử lý Safe Area
- **Kích thước hiển thị:** Viewport giả lập điện thoại phải chiếm tối thiểu `15%–20%` diện tích không gian làm việc để thao tác kéo thả HUD chính xác.
- **Cơ chế Safe Area:**
  - Khi chọn các preset (`auto`, `notch`, `island`, `punch`, `gesture`): Các phần tử HUD neo ở mép (tiền, thanh tiến trình, nút CTA, nút đóng) phải tự động dịch chuyển vào vùng an toàn.
  - Khi chọn `safe === 'none'`: Hàm `applySafe()` phải truyền `null` (`setSafe(null)`) và kích hoạt re-layout ngay lập tức để UI dãn sát mép màn hình mà không cần tải lại trang.

### 4.4. Form Inspector & Quản lý Lịch sử (Undo/Redo)
- Các trường số (Transform: X, Y, Scale, Rotation, Opacity) phải đi kèm Slider có giới hạn `min`/`max` và `step` hợp lý.
- **Tối ưu Undo Stack:** Khi người dùng kéo thanh trượt (`onChange` / `onInput`), chỉ cập nhật live preview trên canvas. Chỉ đẩy snapshot vào lịch sử Undo/Redo tại sự kiện thả chuột (`onPointerUp` / `onChangeCommit`).
- Mỗi nhóm thuộc tính phải có nút Reset nhanh về giá trị mặc định của prefab gốc.

---

## 5. Quy trình Tự Kiểm thử Bắt buộc (Agent Verification Protocol)

Trước khi kết thúc tác vụ và báo cáo hoàn thành cho người dùng, AI Agent **PHẢI** tự rà soát hoặc chạy lệnh kiểm tra theo các bước sau:

1. **Kiểm tra chuyển đổi Role:** Xác nhận logic phân quyền hoạt động đúng cho cả 3 giá trị `ua`, `all` (DEV), và `ve` (đúng danh sách tab dock, đúng nhãn và hành động của nút Primary CTA trên Topbar).
2. **Kiểm tra rò rỉ i18n:** Quét các component vừa sửa để đảm bảo không có chuỗi raw key nào lọt ra giao diện và đã có đủ bản dịch `vi` lẫn `en`.
3. **Kiểm tra trạng thái Stage & Safe Area:** Đảm bảo các nút toggle (đặc biệt là Endcard và Safe Area `none`) khôi phục đúng trạng thái ban đầu khi tắt, không gây kẹt UI hoặc lỗi layout.
4. **Chạy Automated Tests (nếu có trong repo):** Thực thi các script kiểm thử xuất bản (ví dụ: `node tools/tests/publish_test.mjs`) để đảm bảo quy trình đóng gói cho các mạng quảng cáo hoạt động trơn tru và đạt chuẩn dung lượng.

---

## 6. Role workspace v2 — cách làm đã kiểm chứng (Age Evolution Studio, 2026-11)

Mẫu tham chiếu: `AgeEvolution_Studio/src/shared/workflow.mjs`, `src/studio/core/roles.jsx`, `views/{RoleUi,Handoff,Workspace,Shell}.jsx`, `docs/ROLES.md`. Dùng lại nguyên cấu trúc cho game khác; chỉ thay danh sách `OPEN_PARAMS` và lớp dữ liệu.

1. **Phân quyền theo lớp dữ liệu, không theo tab.** Hàm thuần `layerOfPath` / `canEditPath` / `layerViolations(role, before, after)` trong `src/shared` (Node + trình duyệt dùng chung, có test). Ba lớp: dev (cơ chế, cân bằng), ua (chữ, ảnh, HUD, CTA, tutorial), video (storyboard/flow-ad). `workflow` (phát hành, thông số mở, duyệt, yêu cầu, nhật ký) là **meta**: không vào export, không vào hash nội dung.
2. **Chặn ở store, khoá ở giao diện.** `store.edit/preview/undo/redo/jump/replaceProject` gọi `allowed(before, after)`; sai lớp thì bỏ và phát `ae:role-denied` (giới hạn 1 toast/giây vì preview khi kéo bắn liên tục). Giao diện chỉ là lớp tiện: `NumField/SelField/BoolField/TxtField` đọc `lockInfo`, vùng lớn bọc `<RoleGate layer>` (`<fieldset disabled>` + nhãn "Chỉ xem"). Không bao giờ chỉ ẩn nút rồi coi là xong.
3. **"Thông số mở" thay cho "Cơ bản/Nâng cao".** Dev đánh dấu thông số UA được chỉnh + khoảng min/max (🔓 cạnh từng ô + một bảng quản lý). UA thấy thanh trượt (kiểu "native" khi ≤ 2000 bước để phím mũi tên nhích đúng 1 bước, log khi dải rất rộng), vạch giá trị của mẫu, nút về giá trị mẫu; thông số khoá hiện ở khung chỉ xem kèm "Xin Dev mở". Thông số đi theo nhau (đổi Era kéo model địch) khai bằng `follow`, không có công tắc riêng.
4. **Bàn giao có phiên bản.** Phát hành → `release{version, note, hash, base}`; duyệt → `approval{version, hash}`. Hash duyệt phải **bỏ lớp video** (`approvalHash`) kẻo VE ghi chú làm mất duyệt của UA. Trạng thái: `released`, `valid`, `edited` (UA sửa sau duyệt), `newerRelease` (Dev phát hành mới hơn).
5. **Thanh trên một hàng 48px, thu gọn bằng CSS thuần**: logo · tên + chip bàn giao · thanh bước (số + ✓) · hoàn tác/lịch sử/Lưu · nút chính theo vai trò (màu riêng) · nút vai trò (tên đầy đủ) · ngôn ngữ · "⋯". Đã thử: nhãn bước ẩn dần theo `@media`, không `ResizeObserver`. Kiểm bằng cách đo `scrollWidth == clientWidth` của thanh bước ở 1600 và 1366.
6. **Màn chào chọn vai trò lần đầu** (3 thẻ, phím 1–3, Enter), lưu `localStorage`, "Để sau" = Dev. Mọi e2e phải đặt `aestudio.role.v1=dev` trong init script, nếu không modal chắn click.
7. **Tour theo vai trò**: dựng danh sách bước từ `FLOWS[role]` (tiêu đề `"{i}. {tên bước}"`), không hard-code số bước.
8. **`t()` không bao giờ lộ khoá**: thiếu bản dịch → `humanize(key)` (bỏ tiền tố `tu./fx./sfx_`, tách camelCase) + `console.warn('[i18n] thiếu khoá')`. Quét tự động mọi bước × vai trò × ngôn ngữ bằng regex khoá (`scratch/leaks.mjs` mẫu) — kết quả bắt buộc 0.
9. **Gợi ý một lần** (`HintOnce`) thay dòng hướng dẫn đè sân khấu; nút bật lại trong menu "⋯".
10. **Bẫy đã gặp**: file chứa JSX phải đuôi `.jsx` (esbuild báo "JSX syntax extension is not currently enabled"); tách `formatDate` ra `core/format.js` để tránh vòng import view↔view; server dev nạp module `src/shared` một lần lúc khởi động — sửa schema xong phải **khởi động lại máy chủ** (không thì `normalizeProject` âm thầm cắt trường mới, UI báo lỗi `reading 'open'` của `undefined`); khi chạy thử luồng phát hành/duyệt hãy dùng máy chủ riêng (`PORT`, `AGE_PROJECTS=/tmp/...`) để không ghi vào dự án thật.

## 7. Kiểm thử bổ sung (thêm vào quy trình mục 5)

- `tools/tests/workflow_test.mjs`: lớp, khoảng giới hạn, khoá lại, hash/handoff, preflight (thuần, < 1 s).
- `tools/tests/roles_e2e_test.mjs`: màn chào → Dev phát hành → 🔓/🔒 → UA tinh chỉnh + duyệt → VE (luồng, nút chính, ghi sai lớp không đổi dữ liệu trên máy chủ, không lộ khoá).
- Mỗi lần đổi giao diện: chạy `node tools/test_all.mjs --fast`, rồi e2e liên quan; một phiên khác có thể sửa cùng cây thư mục — nhắn trước khi chạm file panel của họ, đừng chạy cùng suite đồng thời.
