# Hướng Dẫn Sử Dụng TemplateProject_v1 (Dành Cho Lập Trình Viên & AI Assistant)

> **Mục tiêu:** Hướng dẫn chi tiết cách vận hành dự án sản xuất Playable Ads (`HTML_ToolPLA` và các dự án phái sinh) từ mẫu Template chuẩn mực, kết hợp sức mạnh tự động hóa của AI và công cụ kỹ thuật có sẵn.

---

## 1. Khởi Tạo Dự Án Mới Từ Template

Sau khi tải hoặc clone Template Repository:

```powershell
# 1. Clone kèm Git Submodule Upstream Source-of-Truth
git clone --recurse-submodules <URL_TEMPLATE_REPO> HTML_ToolPLA
cd HTML_ToolPLA

# 2. Cài đặt các gói phụ thuộc (chỉ cần chạy lần đầu)
npm --prefix template-project/studio install
npm --prefix pipeline install
```

---

## 2. Quy Trình Vận Hành 6 Bước Từng Stage Cùng AI

Dự án vận hành theo mô hình **Human-in-the-loop**: Tự động hóa 83.3% phần cơ học, con người giữ 2 chốt chặn chiến lược (Duyệt kế hoạch gameplay ở Stage 1 và Playtest cảm nhận game feel ở Stage 6).

---

### BƯỚC 1: Tiếp Nhận & Phân Tích Gameplay (Stage 0 & 1)
* **Người dùng:** Chuẩn bị tài liệu GDD, video gameplay ref, hoặc link mô tả yêu cầu.
* **Cách thực hiện cùng AI:** Ra lệnh cho AI Assistant đọc tài liệu và xuất ra bản kế hoạch theo schema chuẩn.

> **Ví dụ Prompt cho AI:**
> ```text
> "Tôi có tài liệu GDD và video mô tả gameplay đặt tại _Docs/GameDocs/gdd.md và Input/Images/gameplay_ref.mp4. 
> Dựa trên bộ quy chuẩn skills/unity-to-playable-studio và schema workflow/game-analysis-pack.schema.json, 
> hãy phân tích game loop, cơ chế tương tác chính, điều kiện Win/Lose, thời điểm kích hoạt CTA và xuất kết quả ra file workflow/game-analysis-pack.json."
> ```

* 🛑 **Chốt chặn người duyệt (Human Gate 1):** Mở file `workflow/game-analysis-pack.json` kiểm tra:
  * Win/Loss condition đã đúng ý đồ marketing chưa?
  * Hành động chạm mở App Store (CTA) đã chính xác chưa?
  * Đổi cờ `"humanReviewRequired": false` sau khi duyệt.

---

### BƯỚC 2: Trích Xuất & Nén Asset Tự Động (Stage 2 & 3)
* **Người dùng:** Không cần copy cả project Unity hàng chục GB. Bạn chỉ cần:
  * **Cách A (Nếu có project Unity):** Chỉ copy thư mục `Assets/` (hoặc các Prefab cần thiết kèm file `.meta`).
  * **Cách B (Nếu đã có asset thô):** Ném file `.glb`, `.png`, `.mp3` trực tiếp vào `template-project/studio/assets/`.

> **Ví dụ Prompt cho AI:**
> ```text
> "Hãy kiểm tra thư mục Input/unity_project/Assets. Chạy công cụ pipeline/src/cli-asset-extractor.mjs 
> để bóc tách Prefab chính cùng toàn bộ Texture, 3D Mesh, Audio liên quan sang template-project/studio/assets/. 
> Sau đó chạy tool template-project/studio/tools/convert-webp.mjs để nén toàn bộ texture sang WebP (không cần giới hạn từng file; bản build cuối phải dưới 5 MB)."
> ```

* **Lệnh thực thi trực tiếp (nếu tự chạy CLI):**
  ```powershell
  # Bóc tách asset từ Unity Prefab/Scene
  node pipeline/src/cli-asset-extractor.mjs --project Input/unity_project --out template-project/studio/assets

  # Nén WebP tự động
  node template-project/studio/tools/convert-webp.mjs --input template-project/studio/assets/textures --output template-project/studio/public/textures
  ```

---

### BƯỚC 3: Điền Code Logic Vào GameAdapter (Stage 4 & 5)
* File đích cần can thiệp: `template-project/studio/src/shared/GameAdapterTemplate.mjs` (hoặc `template-project/studio/src/game/index.js`).
* Toàn bộ phần Core Engine Three.js và Exporter đã được đóng băng. Bạn chỉ cần AI viết vào các khối được đánh dấu `AI_EDITABLE`.

> **Ví dụ Prompt cho AI:**
> ```text
> "Hãy đọc file workflow/game-analysis-pack.json vừa duyệt. 
> Hãy hiện thực hóa logic điều khiển (touch/drag), vòng lặp game loop, kiểm tra va chạm và điều kiện thắng/thua 
> vào đúng các vùng // >>> AI_EDITABLE_START trong template-project/studio/src/shared/GameAdapterTemplate.mjs. 
> Tuyệt đối không sửa đổi mã nguồn nằm ngoài ranh giới rào chắn."
> ```

---

### BƯỚC 4: Tự Động Kiểm Chứng Gameplay & Tự Sửa Lỗi (Stage 7)
Chạy bộ kiểm thử mô phỏng không giao diện (Headless Gameplay Verification Runner):

```powershell
node template-project/studio/tools/verify-gameplay.mjs `
  --adapter template-project/studio/src/shared/GameAdapterTemplate.mjs `
  --analysis workflow/game-analysis-pack.json
```

* **Nếu phát hiện lỗi cú pháp, sai contract:** Bộ điều phối `self-correction.mjs` tự động phân loại lỗi và phối hợp cùng AI để tự sửa tối đa 3 lần.
> **Ví dụ Prompt cho AI khi có lỗi:**
> ```text
> "Trình kiểm thử vừa báo lỗi tại Stage 7 (chi tiết trong build/.../simulation-evidence.json). 
> Hãy đọc mã lỗi trong phân loại [SYNTAX/CONTRACT/GAMEPLAY] và tự động sửa lại mã nguồn trong vùng AI_EDITABLE để đạt 6/6 kịch bản PASS."
> ```

---

### BƯỚC 5: Chơi Thử & Cảm Nhận Game Feel (Stage 6)
🛑 **Chốt chặn người duyệt (Human Gate 2):** Khởi chạy server kiểm thử giao diện:

```powershell
npm --prefix template-project run smoke:serve
```
* Mở trình duyệt tại: `http://127.0.0.1:4173/TemplateProject.html`
* **Người dùng thao tác:**
  * Chơi thử 30 giây để đánh giá độ nhạy vuốt chạm (drag/drop), nhịp độ và sự hấp dẫn.
  * Tinh chỉnh các tham số tốc độ, lực nảy, góc quay camera trực tiếp trên editor nếu cần.

---

### BƯỚC 6: Xuất Bản Đóng Gói Toàn Bộ Mạng Quảng Cáo (Stage 8 → 11)
Khi game feel đã ưng ý, chạy lệnh đóng gói toàn diện:

```powershell
npm --prefix template-project run pipeline
```

* **Kết quả:** Thư mục `build/Release/` sẽ sinh đủ các deliverables chuẩn kỹ thuật cho từng mạng quảng cáo:
  * `google.html` (Single-file nén, tuân thủ Google Ads)
  * `facebook.zip` (Tích hợp FbPlayableAd API)
  * `applovin.html` (MRAID 2.0 / 3.0 compliant)
  * `unity.html` (Unity Ads format)
  * `generic.html` (Bản xem trước tổng quát)
* Toàn bộ KPI dung lượng (bản build cuối $< 5\text{MB}$), FPS ($\ge 59$) và tỷ lệ tự động hóa được tự động ghi nhận vào `kpi-baseline-report.json`.

---

## 3. Quản Trị Cập Nhật Khi Upstream Core Có Bản Vá (Generic Bug)

Nếu `StudioCore_source` gốc có bản vá lỗi hiển thị hoặc bổ sung tính năng mới cho Three.js, bạn chỉ cần chạy:

```powershell
git submodule update --remote OtherProject/StudioCore_source
node --test template-project/tests/studiocore-inheritance.test.mjs
```
*(Đảm bảo test dòng dõi PASS 100% để giữ nguyên tính toàn vẹn, không bị Core Drift).*
