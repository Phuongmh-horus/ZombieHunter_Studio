# 06 — HƯỚNG DẪN cho model AI sẽ cài đặt (Claude, Codex, Cursor…)

> Đọc file này **sau** `README.md`. Nó biến `04_STUDIO_SPEC.md` + `05_MAP_FLOWS.md` thành các thẻ việc nhỏ, có lệnh chạy, tiêu chí đạt, và danh sách bẫy đã gặp. Ngôn ngữ tài liệu/giao diện: **tiếng Việt**.

## 1. Thứ tự đọc (≈ 15 phút)

1. `/AGENTS.md` (luật dự án: Zero Core Drift, không gian lận test, 12 stage, 2 Human Gate) và `/NOTES.md`.
2. `docs/maps/README.md` → `03_TERRAIN_BEHAVIOURS.md` (§1–§3) → `04_STUDIO_SPEC.md` (toàn bộ).
3. `02_ZOMBIE_CATALOG.md` khi làm một loại zombie cụ thể; `05_MAP_FLOWS.md` khi làm flow map.
4. Mã hiện có (đọc đúng các hàm này, đừng đọc cả file): `studio/src/game/sim/sim.mjs` (`spawnZombie`, `tickZombie`, `moveWalker`, `damageZombie`), `sim/scenario.mjs` (`MECHANICS`, `compileScenario`), `sim/routes.mjs`, `render/view.js` (`update`), `engine/provider.js` (`ZOMBIE_STATES`, `zombie()`), `pipeline/gameplay/wwz-map-geometry.mjs` (`HOUSE_OF_BOT`, `housePaths`, `buildMap`, `routePath`), `pipeline/unity/convert-models.mjs` (`MODELS`).
5. Dữ liệu nguồn: `docs/analysis/data/maps/` (JSON + ảnh) và 4 báo cáo `*_code.md`/`wwz_houses_survey.md` khi cần số chính xác.

## 2. Luật cứng (vi phạm = làm lại)

| # | Luật | Vì sao |
|---|---|---|
| 1 | **Dự án Unity chỉ đọc.** Không `SaveScene`, không sửa `Assets/`, git chỉ `git --no-optional-locks`. Không chạm keystore/`.env`. Ghi file ra ngoài dự án Unity. | memory dự án; AGENTS |
| 2 | **Không sửa `OtherProject/StudioCore_source`.** Lõi trong `studio/` giữ byte-giống, trừ chỗ đã ghi ở `core-deviations.json` (ADR 0001 cho phép sửa lõi **nếu ghi log**). Bug chung của engine → báo cáo, sửa ở upstream. | AGENTS §2.1 |
| 3 | **Không sửa test/assertion/ngưỡng để xanh.** Test đỏ → sửa mã. Có test **đã đỏ sẵn** (mock suites, 7–8 test lệch upstream): ghi baseline *trước* khi làm, so sánh sau. | AGENTS §2.2, memory |
| 4 | **Mặc định không đổi hành vi**: công tắc `MECHANICS.terrain.enabled=false`; màn 1/2/3 bit-giống khi tắt. | CONTRACTS §1.6 |
| 5 | **Mục tiêu ≤ 5 000 000 B**; runtime nhúng *thô* nên mỗi byte mã tính. Đo `data/levels/1.json` trước/sau (dư ≈ 741 B ngày 2026-12-03). Màn 1/2/3 **không được** vượt. Riêng thêm **Ogre** thì người dùng đã chấp nhận vượt (Q4) — vẫn ghi số liệu, không tự cắt logic. | memory 2026-12-03 |
| 6 | **Dữ liệu trước mã**: hành vi theo map nằm trong JSON (`kinds/spawn`) hoặc kịch bản, không `if (map === …)`. | spec §3 |
| 7 | **Tất định**: dùng `rng` của sim; không `Math.random`, không `Date.now` trong sim. | test snapshot |
| 8 | **Trung thực nguồn**: số nào là Unity, số nào là [DESIGN], số nào suy luận — ghi trong ADR/comment. Asset thiếu ⇒ dùng thay thế và **báo** (Chainsaw âm thanh, clip `IdleDead`…). | memory |
| 9 | **Rebuild thật trước commit**: `node pipeline/pack/studio-pack.mjs && npm run build && npm run build:server` (chạy trong `studio/`). Commit nhỏ theo task. | memory 2026-12-01 |
| 10 | **Hai Human Gate**: không bỏ qua Gate 2 — playtest ≥ 30 s do người xem. Không gắn `network-verified`. | AGENTS §2.3 |

## 3. Bản đồ file

| Cần | Ở đâu |
|---|---|
| Phân tích, ảnh, JSON nguồn | `docs/analysis/data/maps/` (`unity/*.components.json`, `*.summary.json`, `img/`, `wwz_houses_survey.json`, `tools/`) |
| Số liệu theo map để viết flow | `docs/maps/data/map_sheets.md` (+`.json`), `docs/maps/data/terrain_candidates.json` |
| Oracle độ cao clip | `docs/analysis/data/maps/unity/clip_world_sampling.md` |
| Bảng clip (độ dài, chuyển vị) | `docs/analysis/data/maps/unity/zombie_clips.txt` |
| Script Unity MCP đã dùng | `docs/analysis/data/maps/tools/unity_mcp_scripts.md` |
| Sim / kịch bản / đường | `studio/src/game/sim/{sim,scenario,routes,p2}.mjs` |
| Renderer / clip | `studio/src/game/render/view.js`, `engine/provider.js`, `engine/unity-model.js` |
| Dữ liệu map | `studio/data/gameplay/maps/*.json`, `catalog.json`; pipeline `studio/pipeline/gameplay/wwz-map-geometry.mjs`, `pipeline/unity/convert-wwz-maps.mjs` |
| Model/clip | `studio/data/unity/models/*.json`, `pipeline/unity/convert-models.mjs` (`MODELS`) |
| Test | `studio/tools/tests/*.mjs` (`zh_sim_test`, `zh_maps_test`, `adapter_test`, `strings_test`…), `tools/test_all.mjs` |
| Hợp đồng/tài liệu cần cập nhật | `docs/CONTRACTS.md` §3, `docs/SCENARIOS.md`, `docs/GAMEPLAY.md` (G10), `FeatureProgress.md`, ADR mới `docs/adr/0014-…` |

## 4. Lệnh thường dùng (chạy trong `studio/`)

```bash
# baseline trước khi làm
node tools/tests/zh_sim_test.mjs && node tools/tests/adapter_test.mjs && node tools/tests/zh_maps_test.mjs
node pipeline/scenarios/build.mjs --check
node build/export-cli.mjs --level data/levels/1.json --network generic --out /tmp/x --quiet   # đo dung lượng level 1
# dữ liệu map WWZ (đọc game gốc, chỉ đọc)
node pipeline/unity/convert-wwz-maps.mjs
# toàn bộ test (nhanh / đầy đủ)
npm run test:all:fast
# rebuild thật trước commit
node pipeline/pack/studio-pack.mjs && npm run build && npm run build:server
```

Chạy lại phân tích Unity (cần Unity MCP đang mở dự án `PLA_ZombieHunter`): xem `tools/unity_mcp_scripts.md`; sau đó `python3 docs/analysis/data/maps/tools/summarize_scene.py`, `gen_scene_tables.py`, `overlay_routes.py`; khảo sát WWZ: `node docs/analysis/data/maps/tools/survey_wwz_houses.mjs [--force] [--only wwz01_s1]` rồi `--md`; sinh bảng/flow: `python3 …/gen_map_sheets.py`, `gen_terrain_candidates.py 4`.

## 5. Thẻ việc (làm lần lượt; mỗi thẻ = một commit)

> Mỗi thẻ có **Đầu vào → Việc → Đạt khi**. Dừng và hỏi người dùng khi gặp mục "Hỏi".

### T0 — Baseline và công tắc
* **Việc**: ghi baseline test (đỏ/xanh) + dung lượng level 1/2/3; thêm `MECHANICS.terrain` (mặc định tắt, `origin` ghi nguồn) vào `scenario.mjs`; tạo `sim/terrain.mjs` rỗng có export; thêm `zh_terrain_legacy_test` (snapshot sim màn 1/2/3 × 3 seed, tắt công tắc).
* **Đạt khi**: test legacy xanh; bản xuất level 1 không đổi byte (hoặc đổi ≤ vài chục byte và còn dư).
* **Hỏi** nếu dư < 300 B: người dùng quyết có đưa mã terrain vào `chunk` tải khi cần không.

### T1 — Dữ liệu map: `kinds`, `spawn`
* **Việc**: trong `wwz-map-geometry.mjs` ghi `kinds` theo quy tắc `04 §4.1`; ghi `spawn`; **bỏ A\* cho chặng `jump`**; thêm `terrain.notes`; chạy lại `convert-wwz-maps.mjs`.
* **Đạt khi**: `docs/maps/data/terrain_candidates.json` khớp (cùng số đường `jump` theo map); `zh_maps_test` mở rộng xanh (không chặng nhảy bị bẻ); kích thước `catalog.json.bytes` tăng ≤ 10 %.
* **Bẫy**: `housePaths` ghép điểm theo thứ hạng ngang; giữ nguyên để không đổi đường cũ.

### T2 — Model/clip cho `arrival`
* **Việc**: thêm vào `MODELS`: `bikini_Fall`, `woman_mixTestClim`, `crawl_bikini`, `nurse_eat`, `woman_eat`; kiểm clip `Nhay`, `zom_nhayxuong`, `ClimbUp`, `Zombie_StandUp`, `Eat_StandUp*` có mặt và **curve của GameObject Animator (path rỗng) + bone `root` được bake**; viết `zh_arrival_clip_test` với oracle `clip_world_sampling.md`.
* **Đạt khi**: 8 mốc hông khớp ±0,15 m; dung lượng model đã đo và báo.
* **Bẫy**: converter bỏ curve path rỗng ⇒ hông sai 1,3/2,62 m. Sửa converter (đánh dấu `core-deviations` nếu đụng lõi), **không** sửa oracle.

### T3 — `arrive` trong sim + renderer (fall/descend/emerge)
* **Việc**: `spawnZombie` đọc `arrival` (compile từ `haveStart/start` nếu vắng); trạng thái `arrive` theo `04 §5.2`; `snapshot` có `pose`, `phaseT`; `provider.js` chọn clip theo `arrive[pose]`; sự kiện `arrive/land`; âm `zom_body_drop` ở 0,6 s.
* **Đạt khi**: `zh_arrival_test` xanh (bất tử 4,0/2,3/4,0 s; đi ở `total+0,1`); chơi thử trên `wwz02`: bikini_Fall rơi trước mặt rồi đứng dậy; không NaN.
* **Bẫy**: bot kiểm tra (`tickBot`) bỏ qua zombie `batTu` — giữ; hit-volume ở tư thế nghỉ ⇒ không cần hitbox clip.

### T4 — Ẩn mesh nắp cống ở `wwz02` (C1 đã chốt)
* Người dùng chốt **không làm animation nắp cống** (Q3, Q7) và **ẩn nắp** (C1). **Việc**: khi dựng mesh world của `wwz02`, bỏ nút `NapCong` (2 nắp: (1,56, −0,08, 13,81), (7,61, −0,02, 25,20)); không thêm sự kiện/âm/hạt. Đường dữ liệu: lọc trong pipeline chuyển scene (`pipeline/unity/convert-scene.mjs`) hoặc trong `assets.world` lúc nạp — chọn chỗ rẻ nhất, ghi `core-deviations.json` nếu đụng lõi.
* **Đạt khi**: ảnh Scene View `wwz02` không còn nắp; miệng cống hở; dung lượng không tăng; màn 1 (dùng `wwz02`) **chưa đổi** nếu người dùng muốn giữ nguyên bản gốc — **hỏi** nếu màn 1 bị ảnh hưởng (nắp ẩn đổi hình ảnh bản PLA gốc).

### T5 — `jump` + `ramp`
* **Việc**: `terrain.mjs`: `moveLeg` (walk/ramp/jump); `jump` theo `04 §5.5`; tuỳ chọn `freeFallAbove`; bay xong `land` đứng 1,75 s; clip `JumpLoop_1/2` + `JumpEnd_2` (nguồn WWZ — thêm vào pipeline model); hiệu ứng tiếp đất nhẹ.
* **Đạt khi**: `zh_terrain_jump_test`, `zh_ramp_test` xanh; trên `wwz07_s1` thấy zombie nhảy từ mái và đáp đúng điểm; không bị A* bẻ; export ≤ 5 MB.
* Q1 đã chốt: mặc định cung Unity; `freeFallAbove` chỉ bật ở flow Map 7. **Không** thêm bụi/rung (Q2).

### T6 — Editor
* **Việc**: vẽ chặng theo loại + cung parabol; dropdown loại chặng; `routes.mjs` bảo toàn `kinds`; chuỗi i18n vi/en; hoàn tác.
* **Đạt khi**: `scene_routes_ui_test`, `zh_routes_test` (24) và `strings_test` xanh; test mới cho `setLegKind`.

### T7 — `sleep` (eat/idle) + `lane/startFrac`
* **Việc**: `sleep` theo `04 §5.3` (thức nhóm, thức theo phát bắn); thêm khoá `lane`, `startFrac` vào `compileScenario`/`spawnZombie`.
* **Đạt khi**: `zh_sleep_test` xanh, đúng seed; `lane` lọc đúng dấu x; mặc định vắng không đổi.

### T8 — Zombie đặc biệt (Big Hand đập đất, Bomber/Dog hố)
* **Việc**: sự kiện đập đất 3 nhịp của Big Hand (`BigConcreteImpact`); `Walk_Start` đứng 0,6 s; kiểm nổ dây chuyền Gas 800/2 m·1 m trong sim; chó/bomber từ hố wwz02 (y −4,95) dùng chặng `ramp` chiếu Y.
* **Đạt khi**: test hiện có + mới xanh; tiếng/hạt khớp bảng `02 §3.1–3.2`.

### T9 — Ogre (đã duyệt Q4–Q5; **không** Chainsaw)
* **Việc**: FSM theo `02 §3.3`, `attackPoints`, đòn, điểm yếu, choáng; âm đúng clip Ogre (có trong dự án).
* **Đạt khi**: test boss riêng xanh; **đo dung lượng** từng map (Ogre +0,6–0,9 MB) và **ghi số liệu**. Vượt 5 MB đã được người dùng chấp nhận (Q4, sẽ tối ưu sau) — vẫn báo, không cắt logic.

### T10 — Flow từng map
* **Việc**: sinh kịch bản từ thẻ `05` (một `*.json` mỗi map) bằng `pipeline/scenarios/build.mjs` hoặc thư viện mẫu; `zh_flow_test` theo bảng `05 §5`; thumb + mô tả.
* **Đạt khi**: bảng nghiệm thu `05 §5` đạt; **người dùng playtest ≥ 30 s mỗi flow** (Gate 2).

### T11 — Tài liệu & kết thúc
* **Việc**: cập nhật `docs/CONTRACTS.md` §3, `docs/SCENARIOS.md`, `docs/GAMEPLAY.md` (G10), `docs/HUONG_DAN.md`, `FeatureProgress.md`; ADR `0014`; `core-deviations.json`; memory dự án (kết quả + quyết định).
* **Đạt khi**: checklist `AGENTS.md §5` đủ; rebuild thật; commit.

## 6. Bẫy đã gặp (đừng lặp lại)

* **Unity MCP `execute_code`** là C# 6 (codedom): không `using`, không hàm cục bộ, không `$""`. Output quá dài bị cắt thành file — ghi ra file thay vì `return`.
* **Ảnh chụp từ `manage_camera` mặc định ghi vào `Assets/Screenshots`** của dự án Unity ⇒ vi phạm "chỉ đọc". Dùng render tạm ghi ra repo Studio (`tools/unity_mcp_scripts.md` §2).
* Mở scene bằng Unity làm sinh/đổi file trong `Library/` (không quan trọng) nhưng **tuyệt đối không lưu scene**.
* `PathManager` ở PLA dùng `Spawn.botType` (không phải prefab) để chọn đường; Studio làm tương tự bằng `botType` của `bots[]` — đừng gán đường theo khoá zombie.
* Trong PLA **mọi waypoint zombie thường ở mặt đất**; độ cao nằm trong **clip**. Đừng bù độ cao trong sim (sẽ rơi hai lần).
* "Clim" trong PLA là *tụt/rơi từ trên cao*, không phải leo (clip `Zom_normal_climb` không được dùng).
* Nắp cống PLA **không** sinh zombie và **không** phản ứng với đạn; người dùng chốt **không làm nắp cống** (Q3, Q7).
* WWZ **không có** `ClimbPoint`/cống; đó là của PLA. Đừng tìm trong WWZ.
* `routePath` (A* collider) có thể bẻ chặng nhảy 9–18 m — phải bỏ qua chặng `jump`.
* Dữ liệu `Pit` (WWZ) là **suy đoán** (không có marker). Thứ tự route Licker/Jumper/Stinger/Dog-jump/Fence cũng suy đoán.
* Studio đang render **mọi** zombie thường bằng model nurse (`ZOMBIE_STATES` chỉ 5 khoá) — khi thêm khoá mới nhớ thêm vào `UNITY_PREFABS` để export nhúng đúng model.
* Dung lượng: runtime nhúng thô; level 1 còn ≈ 741 B. Đo **trước khi** thêm mã.
* Sim là **tất định**: đừng đọc `Math.random`/thời gian thực; thứ tự gọi `rng()` phải cố định giữa playtest/export.

## 7. Mẫu báo cáo cuối mỗi thẻ

```
Thẻ: T? — <tên>
Đã làm: <3 gạch đầu dòng, file:dòng>
Kiểm: <lệnh> → <kết quả thật> (đỏ có sẵn trước đó: <danh sách>)
Dung lượng: level 1 <B> (dư <B>) | level 2 <B> | level 3 <B> | map X <B>
Chưa làm / chưa xác minh: <…>
Cần người dùng: <câu hỏi Qn / playtest>
```
