# docs/maps — Phân tích map/zombie/địa hình của playable Unity và kế hoạch đưa vào Studio

Ngày: 2026-12-04. Trạng thái: **phân tích xong; spec và flow đề xuất; Q1–Q7 đã được người dùng chốt (2026-12-04); C1 đã chốt (ẩn nắp cống ở wwz02); chưa sửa mã Studio.**

## Đọc theo mục đích

| Bạn là | Đọc theo thứ tự |
|---|---|
| **Người dùng** (duyệt, chơi thử) | `07_GUIDE_USER.md` → `05_MAP_FLOWS.md` (mục 2, 3) → Q1–Q7 và C1 **đã chốt** (`04 §12`) |
| **AI sẽ cài đặt** | `06_GUIDE_AI.md` → `04_STUDIO_SPEC.md` → `03` → `02` → `05` |
| **Người/AI cần số liệu gốc** | `01_PLA_SCENES.md`, `02_ZOMBIE_CATALOG.md`, rồi `docs/analysis/data/maps/*` |

## Mục lục

| File | Nội dung |
|---|---|
| `01_PLA_SCENES.md` | 9 scene của playable PLA đọc bằng Unity MCP: cấu trúc, **vị trí spawn**, **đường đi**, **điểm dừng tấn công**, người chơi, cống, zombie đặt tay + ảnh |
| `02_ZOMBIE_CATALOG.md` | từng loại zombie/boss: logic, trạng thái, **tư thế xuất hiện** (đã đo trên prefab), **điểm dừng**, anim/effect/âm; hành vi WWZ |
| `03_TERRAIN_BEHAVIOURS.md` | cầu thang, tụt từ mái, trồi cống/hố, nhảy, bò, ngủ: nguồn, số đo, bảng địa hình 16 map |
| `04_STUDIO_SPEC.md` | **SPEC**: mô hình dữ liệu, sim, renderer, pipeline, editor, test, lộ trình, 7 câu hỏi |
| `05_MAP_FLOWS.md` | **flow từng map** (Map 1–8 + wwz02 PLA), khung chung KICHBAN++, ví dụ kịch bản JSON, bảng nghiệm thu |
| `06_GUIDE_AI.md` | thẻ việc T0–T11, lệnh, luật cứng, bẫy đã gặp, mẫu báo cáo |
| `07_GUIDE_USER.md` | tóm tắt 10 dòng, cách xem kết quả, quyết định cần duyệt, cách dựng/thử flow |
| `data/` | `terrain_candidates.json` (tuyến tiêu biểu mỗi nhóm hành vi × 16 map), `map_sheets.md/.json` (bảng số theo map) |

Dữ liệu thô và công cụ: `docs/analysis/data/maps/` — `unity/*.components.json` (dump scene), `*.summary.json`, `img/` (ảnh POV, ảnh trên xuống, ảnh đường đi), `unity/clip_world_sampling.md` (oracle độ cao clip), `unity/zombie_clips.txt`, `unity/MapHouse_prefabs.json`, báo cáo code `special_zombies_code.md`, `normal_zombies_terrain_code.md`, `wwz_terrain_behaviours_code.md`, khảo sát `wwz_houses_survey.md/.json`, và `tools/` (script chạy lại, gồm `unity_mcp_scripts.md`).

## Phương pháp (để tin được kết quả)

* **Unity MCP** mở `PLA_ZombieHunter` (Unity 2022.3.62f3): mở scene Additive, đọc `SerializedObject` của `PathManager`, `Spawn`, `SpawnRewardManager`, `LocalPlayer`, `PlayerView`, `SewerController`, `HumanMoveBase`, `BinhGa`…, xuất toạ độ thế giới, đóng **không lưu**; render ảnh bằng camera tạm ghi ra ngoài dự án Unity; lấy mẫu clip trên prefab thật.
* **4 agent đọc mã song song** (chỉ đọc): zombie đặc biệt/boss (PLA), zombie thường + địa hình (PLA), khảo sát 24 scene WWZ gốc bằng thư viện YAML của Studio, hành vi địa hình trong mã WWZ. Mỗi báo cáo có `file:dòng` và nhãn độ chắc chắn.
* Số liệu của Studio (`STUDIO_ZOMBIES`…) **không** bị thay; tài liệu dùng số Unity để mô tả hành vi/thời gian.

## Đã xác minh vs chưa

| Xác minh bằng dữ liệu thật | Suy luận / chưa xác minh |
|---|---|
| Toạ độ spawn/đường/điểm dừng của 9 scene PLA; điểm dừng 3–8 m | Thứ tự route Licker/Jumper/Stinger/Revenant/Dog-jump/Fence (WWZ) |
| Độ cao lúc xuất hiện Fall/Clim/Crawl (lấy mẫu clip) | "Pit" của WWZ (không có marker) |
| Máy trạng thái, số liệu Ogre/Big Hand/Bomber/Dog/Chainsaw (đọc mã) | Hành vi khi bị bắn/chết giữa lúc nhảy (đọc mã, chưa chạy) |
| Nắp cống = timer 3 s, không sinh zombie, không nổ khi bắn | Hitbox thân Big Hand (FBX stripped); layer đạn máu Ogre |
| Tham số `BFMoveJump` (5 m/s, +1,5 m @0,4, 1,75 s) | Âm thanh Chainsaw (guid mất); clip `IdleDead` (mất) |
| Số điểm/độ cao địa hình của 24 scene WWZ | Ảnh WWZ08 (tối đen) |

## Quy tắc

Unity **chỉ đọc**; không sửa `OtherProject/StudioCore_source`; không sửa test cho xanh; vượt 5 MB thì báo; 2 Human Gate không bỏ qua. Chi tiết: `06_GUIDE_AI.md` §2.
