# ADR 0012 — Một màn mẫu KICHBAN, xuất hàng loạt map × mạng, lightmap, âm thanh bắn, thẻ kết (2026-12-03)

Trạng thái: chấp nhận (người dùng quyết từng điểm trong `FeatureProgress.md` mục 4).

| # | Quyết định | Lý do / hệ quả |
|---|---|---|
| D1 | `data/levels` chỉ còn **1** (PLA gốc) và **2** (KICHBAN × Map 1). Bỏ KICHBAN map 3/5/6/8 và preset S0–S4 (màn 3–11). `pipeline/scenarios/build.mjs` chỉ sinh màn 2. | Người dùng: "bỏ mấy cái S3-6, giữ lại 1 cái KICHBAN; sau này chỉ cần chọn 1 kịch bản và chọn các map để xuất hàng loạt". Các map khác = `withMap` lúc xuất, không còn là file. |
| D2 | **Xuất hàng loạt** (`scenario/batch.js`, `BatchExport.jsx`, slot `publish.export.extras`): kịch bản đang mở × map tích × mạng tích → một zip `<map>/<mạng>/<file>` + bảng map × mạng. Dùng `exportAll` của lõi, không sửa lõi. | Một nút thay cho xuất từng màn. `withMap` (thuần, `sim/scenario.mjs`) cũng là thứ `applyMap` của Map picker dùng. |
| D3 | **Tối ưu** thêm mục "Bản xuất hàng loạt": đo bản generic của từng map đã tích (chung lựa chọn với Publish), báo map vượt 5 MB, không tự cắt. | Số đo theo màn mất nghĩa khi màn 3–6 không còn; ngân sách vẫn là luật cứng duy nhất (AGENTS.md 2.2). |
| D4 | **Ghi đè mẫu**: menu thẻ mẫu "Ghi đè mẫu bằng kịch bản đang mở", menu preset "Ghi đè lên mẫu…". Lưu như override trình duyệt (ADR 0011), có Khôi phục mẫu gốc. | Mục 0 của TODO: đưa thay đổi của kịch bản/dự án đã lưu vào mẫu. Vẫn không ghi `data/levels`. |
| D5 | `doc.lighting.lightmap` (0,25–4): nhân `lightMapIntensity` / `uLMScale` của vật liệu map (`render/lighting.js`). Màn 2 mang `{ lightmap: 1.5 }`, bỏ `brightness 1.2 / ambient 1.8`. | Người dùng: "tăng độ sáng, chỉnh ở lightmap trước; chưa đủ thì tự thêm đèn trong Scene". Gu 1,5 là **ước lượng** của studio, chưa so ảnh Unity. |
| D6 | Âm bắn: súng khởi đầu (carbine, LMG) không phát tiếng xoay nòng minigun (`NO_BARREL` ở `engine/audio.js`); carbine dùng `SN_SCAR_FIRE` (đã có), LMG và minigun giữ nguyên. | Người dùng chốt. Súng PLA gốc (w50…) không đổi. |
| D7 | Thẻ kết theo ảnh tham chiếu `Playable/Screenshot … 11-45-35.png`: tên game, ảnh YOU WIN / YOU LOSE gốc (atlas PLA, trùng `WWZ/_Game/Sprites/YOU WIN.png`), thẻ thắng có **LASER GUN UNLOCKED** (ảnh `Weapon114`) và nút PLAY NOW vàng; thua có TRY AGAIN! + REPLAY. HUD đạn dùng biểu tượng súng trắng thay chữ tên súng. | Mọi ảnh có sẵn trong bank. **Tạm thời**: avatar mục tiêu vẫn là vòng vàng (chưa tìm thấy ảnh gốc), biểu tượng súng dùng chung một ảnh (LMG), "LASER GUN UNLOCKED" là thông điệp theo ảnh tham chiếu (game thật mở minigun). |

Không sửa lõi StudioCore (không thêm dòng `core-deviations.json`).
