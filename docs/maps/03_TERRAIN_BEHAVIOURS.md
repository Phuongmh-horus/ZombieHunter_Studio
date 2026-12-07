# 03 — Địa hình và hành vi di chuyển theo địa hình: cầu thang, tụt từ mái, trồi từ cống, nhảy, bò

> Trả lời câu hỏi: "các map có nhiều địa hình còn setup zom có anim/logic đi lên/xuống cầu thang, tụt xuống từ mái nhà, leo lên từ dưới cống…".
> Nguồn: (a) scene + prefab của playable PLA (`01_PLA_SCENES.md`, `02_ZOMBIE_CATALOG.md`), (b) 24 scene WWZ gốc đã khảo sát bằng thư viện đọc YAML của Studio (`docs/analysis/data/maps/wwz_houses_survey.md/.json`), (c) code hành vi WWZ (`wwz_terrain_behaviours_code.md`), (d) 41 prefab `MapHouse` của PLA (`unity/MapHouse_prefabs.json`).
> Nhãn nguồn dùng trong file: **[PLA]** từ playable, **[WWZ]** từ game gốc, **[DESIGN]** do Studio thiết kế (không có ở Unity — đây là chỗ cần quyết định).

## 1. Thực tế cần biết trước (trả lời thẳng)

| Hiện tượng bạn nhắc | Có trong Unity? | Điều khiển bằng gì | Kết luận cho Studio |
|---|---|---|---|
| **Cầu thang / dốc** | **Không có code/clip/off-mesh link riêng** [WWZ]. Zombie đi `NavMeshAgent`, Y theo NavMesh, cùng clip Walk/Run. Cầu thang chỉ tồn tại như *bề mặt đi được* (bậc ≤ `agentClimb` 0,2–1,6 m, dốc ≤ 42–60°) và như *tuyến có độ cao đổi dần* | NavMesh (nhị phân, chưa giải mã) | Studio phải **chiếu Y lên mặt đường/dốc** thay vì nội suy thẳng; không cần clip riêng. Hiện Studio nội suy 3D tuyến tính nên zombie "bay xiên" qua dốc |
| **Tụt/nhảy xuống từ mái nhà** | **Có**, hai kiểu: ① **WWZ `JumpMapHouse`**: đi trên mái → nhảy parabol viết tay xuống đường (`BFMoveJump`) [WWZ]; ② **PLA `bikini_Fall` / `woman_mixTestClim`**: xuất hiện giữa không trung rồi rơi/tụt, toạ độ chỉ nằm trong *clip* [PLA] | ① code (parabol); ② animation (đường cong `root.y`) + đồng hồ Start | Studio **đã có dữ liệu ①** (`HOUSE_OF_BOT.zombieNorwormanmixClim`) nhưng *làm phẳng thành dốc thẳng* (`docs/GAMEPLAY.md` G10). Cần: đoạn `jump` thật + clip rơi |
| **Leo lên từ dưới cống / hố** | **PLA**: có — `crawl_bikini` sinh dưới miệng cống, clip `ClimbUp` trồi lên 2,1 m trong ≈ 1,1–1,5 s, bất tử 4 s [PLA]. **WWZ**: **không có** cống/`ClimbPoint`; chỗ spawn thấp hơn đường chỉ là chặng đầu đi dốc [WWZ]. Chó wwz02 sinh ở hố y = −4,95 rồi chạy xiên lên 4,9 m [PLA] | animation `ClimbUp` + Start 4 s (PLA); NavMesh dốc (WWZ) | Cần đoạn `emerge` (trồi) cho cống; chó dùng đoạn dốc chiếu Y |
| **Leo tường/hàng rào** | WWZ có `FenceTopClimb` nhưng clip leo **tại chỗ** (có thể kẹt) và **không level nào dùng** [WWZ]. Stinger bám tường `BFMoveJumpWall` (20 m/s) [WWZ] | — | **Không port** leo hàng rào; "leo tường" dựng bằng đoạn `jump` lên (Stinger/Revenant `JumpKingPoints`) hoặc bỏ |
| **Nằm ăn xác → đứng dậy** | Có [PLA][WWZ] | clip dài + đồng hồ 11 s + thức khi bị bắn (PLA); thức khi người chơi bắn bất kỳ phát nào (WWZ) | Cần trạng thái `sleep` |

**Vì sao Studio hiện thiếu:** Studio nạp đường từ WWZ (`pipeline/gameplay/wwz-map-geometry.mjs`) và chỉ giữ **danh sách điểm**, không giữ *loại chặng*. `tickZombie` chỉ có `start → move → attack`; `moveWalker` luôn `MoveTowards` thẳng 3D tới điểm kế; `AttackPoints` bị bỏ (`attackPoints: []` ở mọi đường thường). Đường còn bị A* lại (`routePath`) có thể bẻ đoạn rơi 9 m thành đường vòng vô nghĩa.

## 2. Phân loại chặng (leg kind) — từ vựng chung cho spec

Một **tuyến** = chuỗi điểm; mỗi **chặng** giữa hai điểm có một `kind`:

| `kind` | Ý nghĩa | Nguồn gốc | Mô phỏng | Anim (clip Unity) |
|---|---|---|---|---|
| `walk` | đi trên mặt phẳng, Y bám nền | [WWZ][PLA] | như hiện tại + **chiếu Y** khi chặng có dy | `walk_*`/`Run_*` |
| `ramp` | `walk` có độ dốc đáng kể (cầu thang/dốc): Y nội suy theo chiều dài ngang, thân hơi nghiêng | [WWZ] (NavMesh), [DESIGN] cho nghiêng | `MoveTowards` XZ + Y theo đường dốc; tốc độ **theo mặt phẳng** | như `walk` |
| `jump` | rơi/nhảy từ rìa mái xuống đường theo parabol | [WWZ] `BFMoveJump` | bay `dh/5` giây, `y = lerp + 1,5·curve(t)` (curve 0→1 @0,4→0), snap đích, đứng 1,75 s | `JumpLoop_1/2` → `JumpEnd_2` |
| `fall` | xuất hiện **giữa không trung** tại điểm spawn rồi rơi thẳng xuống mặt đất (bikini_Fall) | [PLA] | spawn ở `y + H`, rơi tự do ~0,7 s, nằm, đứng dậy; bất tử cả giai đoạn | `Nhay` → `Zombie_StandUp` |
| `descend` | "tụt" dọc mặt đứng ở độ cao 4–5 m rồi rơi nốt (Clim) | [PLA] | spawn ở `y + 5`, hạ dần 1,87 s, rơi 0,5 s, rồi chạy; bất tử 2,3 s | `zom_nhayxuong` → `Nhay` (cắt) |
| `emerge` | trồi lên từ dưới mặt đất/cống | [PLA] | spawn ở `y − 2,1`, nâng lên trong ≈ 1,2 s, bò → đứng; bất tử 4 s | `ClimbUp` |
| `crawl` | bò (tốc độ chậm 0,27 m/s) rồi đứng dậy | [WWZ] `BFMoveAlongPath` | 1,5 s vào + bò + 8 s đứng dậy | `CrawlStart`/`Crawl`/`CrawlEnd` (WWZ) hoặc `Zombie_Walk 2` (PLA crawl_bikini bò *đi*) |
| `sleep` | nằm/ngồi ăn tại chỗ tới khi bị đánh thức | [PLA][WWZ] | đứng yên, đánh thức theo luật (mục 4.6) | `Eat_StandUp*` |
| `wall` | nhảy lên điểm cao bám tường/mái (Stinger/Revenant) | [WWZ] | parabol ngược 20 m/s, tắt hitbox khi bay | (chưa dựng — để mở rộng) |

Mặc định mọi tuyến cũ = toàn `walk` ⇒ **không đổi hành vi nếu không gán kind** (bắt buộc: xem `04_STUDIO_SPEC.md` mục "Tương thích").

## 3. Chi tiết từng hành vi (số đo để cài đặt)

### 3.1 `jump` — tụt/nhảy từ mái (WWZ `JumpMapHouse`)

Dữ liệu tuyến (từ scene): `SpawnPoint` (điểm trên mái) → `BotDestinationsWalk` (rìa mái, cùng độ cao) → `BotDestinationsEndJump` (điểm tiếp đất, mặt đường) → `AttackPoints`.

| Thông số | Giá trị | Nguồn |
|---|---|---|
| Đi bộ trên mái | `walk` thường (tốc độ stat) tới điểm rìa (4,9–11,6 m) | `wwz_terrain…` §3 |
| Xoay chuẩn bị | về hướng điểm đáp, 200°/s (bỏ qua nếu lệch < 5° hoặc chặng ngang < 1 m) | `BFMove.cs:170-213` |
| **Bay** | `T = dh / 5` (**5 m/s ngang**) ⇒ 0,53–0,84 s cho chặng ngang 2,6–4,2 m; `pos = lerp(start,end,t)`, `pos.y += jumpHeight·curve(t)`, `jumpHeight = 1,5 m`, `curve`: (0→0), (0,4→1), (1→0) | `BFMoveJump.cs:164-267` |
| Thân trong không trung | giữ hướng, ép dần về thẳng đứng hệ số 0,1/khung; tắt bóng blob; bật lại khi chạm đất | `BFMoveJump.cs:208-227` |
| Clip | bỏ `JumpStart`; `JumpLoop_1` (1,07 s) hoặc `JumpLoop_2` (1,17 s) chọn ngẫu nhiên; còn **160 ms** thì `JumpEnd_2` (≈ 1,07 s) | `Zombie_Normal.controller` |
| Sau đáp | snap vị trí đích; đứng **≈ 1,75 s** (1,0 s `waitAfterJump` + phần clip còn lại) rồi chạy tiếp | `BFMoveJump.cs:255-266` |
| Sát thương rơi / bụi / âm tiếp đất | **không có** (prefab để trống `eff_jumpeEnd`, `audioJump*`) | prefab |
| Chết khi rơi | chỉ khi `DieWhenJumping=true` (không bật ở đâu): `Falling_DeathBack/Front` | `BFMoveJump.cs:103-105` |
| Bị bắn khi đang bay | collider **vẫn bật**; xác vẫn trượt hết parabol rồi mới dừng (vòng bay dùng token *destroy*) **[suy luận từ code]** | `BFMoveJump.cs:253` |

Ví dụ thật để dựng ngay (toạ độ Unity thế giới; mắt người chơi ở `eye`):

| Map-khu | Tuyến (spawn → rìa → đáp → dừng) | Rơi | Dừng cách mắt |
|---|---|---|---|
| `wwz07_s3` | (−7,01, 18,13, 61,99) → (−9,01, 18,13, 52,70) → (−9,55, −0,07, 47,44) → (−1,94, −0,03, −3,53) | **18,2 m** | 5,2 m |
| `wwz07_s1` | (−16,04, 15,74, 74,95) → (−11,73, 15,74, 69,69) → (−11,70, −0,05, 62,66) → (−1,82, −0,03, 4,22) | 15,8 m | 4,6 m |
| `wwz01_s3` | (−0,66, 15,51, 57,15) → (−5,57, 15,51, 50,84) → (5,17, 0, 31,13) → (1,46, 0,11, 4,13) | 15,4 m | 4,4 m |
| `wwz06_s2` | (−1,01, 13,36, 39,19) → (−1,42, 13,36, 20,94) → (−4,09, 0,17, 20,75) → (−1,95, 0,15, 5,48) | 13,2 m | 5,2 m |
| `wwz02_s1` | spawn y 6,72–6,88 → rìa y 6,57 → đáp y 0,04–0,07 (chặng nhảy ngang 4,2 m) → dừng cách 4,0 m | 6,5 m | 4,0 m |

(Rơi ≥ 3 m ở 244/275 đường `JumpMapHouse`; vùng đáp cách người chơi 2–6,7 m. Chênh lệch giữa rơi 6 m và 18 m do cung cố định 1,5 m: rơi càng sâu thì quỹ đạo càng giống *đường chéo thẳng có bướu*, không phải rơi tự do — nên Studio nên cho *tuỳ chọn* rơi tự do thật khi `dy > 8` để đẹp hơn, xem `04_STUDIO_SPEC.md` mục "Tăng chất lượng".)

### 3.2 `fall` — bikini_Fall rơi xuống ngay trước mặt (PLA)

* Spawn ở **y_ground + 6,3 m** (hông 6,47 m), rơi `Nhay`: hông 6,47 → 4,97 (0,2 s) → 2,28 (0,41 s) → 0,48 (0,68 s) → nằm 0,17 m (1,35 s).
* `zom_body_drop` phát ở **0,6 s** (≈ chạm đất). Sau đó `Zombie_StandUp` 2,73 s (hông 0,16 → 0,94) tới 4,08 s.
* **Bất tử 4,0 s** (`BatTu`), bắt đầu đi ở **4,1 s**, 150 HP, 2 m/s, clip `Zombie_Walk_Fast`.
* Waypoint: 2 điểm, thẳng từ phía trước (xem 02 §2.4). Hiệu ứng: bụi tiếp đất — **không có trong Unity** (đề xuất [DESIGN], rẻ: dùng `ConcreteImpact`).

### 3.3 `descend` — Clim (woman_mixTestClim) (PLA)

* Spawn **cao 4–5 m** (hông 5,13 m), clip `zom_nhayxuong` 1,87 s hạ hông 5,13 → 3,89 m (tư thế bám tụt mặt đứng, z lùi 0,3 m), rồi `Nhay` bị cắt ở ≈ 0,5 s (hông ≈ 2,3 m, đang rơi) và blend 0,25 s sang chạy ở mặt đất.
* **Bất tử 2,3 s**. Quan sát: zombie "tụt từ mái/tường, rơi, chạm đất và chạy luôn" — hợp với tuyến thẳng ngay trước mặt (x −2…3, z 19–27).
* Cần một **bề mặt đứng** phía sau điểm spawn để cảnh này hợp lý (toà nhà/tường/mái). Xem `05_MAP_FLOWS.md` để chọn điểm.

### 3.4 `emerge` — trồi từ cống/hố (PLA)

* Spawn dưới đất: `root.y = −2,09` (hông −0,98 m); `SpawnPoint` ở `y −0,35` ngay dưới miệng cống.
* `ClimbUp` 5,07 s: hông −0,98 → −0,21 (0,76 s) → 0,18 (1,52 s: đã lên mặt đất, đang bò) → 0,21 (2,53 s) → 0,95 (5,07 s: đứng). **Bất tử 4 s**, đi từ 4,1 s (chưa đứng thẳng), animator thoát clip ở ≈ 4,8 s.
* Cống bật nắp lúc **t = 3 s của màn** (timer, không liên quan zombie) rồi zombie ló lên ở 8 s / 16 s. Để cảnh "đẹp", Studio nên **bật nắp đúng thời điểm zombie trồi** (xem 04: `sewer.link`), vì ở Unity nắp bay trước 5 s và miệng cống trống.
* Hiệu ứng có sẵn: `Sewerblast_sfx` (2,22 s), hạt bụi + đá của `Effect (5)`, nắp `NapCong` có Rigidbody.

### 3.5 `ramp` — cầu thang/dốc [WWZ + DESIGN]

* Đã có dữ liệu: `wwz04_s1/s2` (dốc 1,1–1,5 m trên 30–45 m), `wwz06_s2` (1 tuyến Jumper có chặng lên/xuống 1–2 m), `wwz02_s3` (BigHand lên khỏi hố 5 điểm: y −7,38 → −6,86 → −6,38 → −4,80 → −2,48, tổng +4,9 m), `wwz01_s2` (chặng đầu +3,04 m trên 3,8 m ngang), `wwz01_s1` (+2,71 m trên 8,8–11,4 m).
* WWZ: **không đổi clip, không nghiêng**; XZ theo root motion, Y theo mặt đi được. Studio: nội suy Y theo *chiều dài ngang đã đi* (không theo thời gian) và dùng cùng clip đi; nghiêng thân nhẹ (≤ 10°) là [DESIGN] tuỳ chọn.
* Tốc độ mặt phẳng **không đổi** theo độ dốc.
* Ghi chú: chặng `ramp` có `|dy/dh|` lớn hơn ≈ 1,0 (45°) là dấu hiệu dữ liệu thật là *nhảy* chứ không phải dốc (ví dụ spawn thấp 2,7–6,3 m rồi "đi" lên) — nên để quyết định bằng cờ trong dữ liệu (`kind`) chứ không đoán trong runtime.

### 3.6 `crawl` — bò (WWZ)

* Hai họ khác nhau, đừng nhầm: **PLA `crawl_bikini`** bò/đi bằng clip walk, 2 m/s sau khi trồi (đã nằm ở `emerge`); **WWZ `CrawlMapHouse`** bò thật rất chậm: `CrawlStart` 1,5 s → `Crawl` 0,27 m/s (5–7 m ≈ 20 s) → `CrawlEnd` 8 s đứng dậy → chạy tới `AttackPoints` (3,7–8,6 m).
* Dùng WWZ crawl cho "zombie bò dưới gầm xe": tốc độ rất chậm nên chỉ hợp làm *áp lực nền*, không phải mối đe doạ. Studio nên mặc định dùng kiểu PLA (`emerge` + đi) trừ khi muốn cảnh gầm xe.

### 3.7 `sleep` — ăn xác / đứng yên / giả chết

| Biến thể | Trạng thái đầu | Thức khi | Sau đó |
|---|---|---|---|
| **PLA `*_eat`** | nằm sấp ăn (clip `Eat_StandUp*` 11,3/12,2 s) | hết 11 s **hoặc** bị bắn trúng (thức cả nhóm) | `Move` từ chỗ đứng tới đích 8,8–10,8 m |
| **WWZ `AnXac`** | ngồi ăn `EatCorpse` (loop) | **người chơi bắn bất kỳ phát nào**, hoặc bị trúng, hoặc 30 s | `EatStandUp` 4,8 s rồi đi `AttackPoints` |
| **WWZ `XacChet`** | nằm `IdleDead` | như trên | `Jiral2` 7,1 s |
| **WWZ `DungYen`/`VuaDiVuaDung`** | đứng ngủ / đi quanh bán kính 2,5 m | như trên | đi |
| **WWZ `ChetDiSongLai`** | đi bình thường | máu ≤ 50 % ⇒ ngã bất động **14–15,5 s** **một lần** rồi bật dậy, tốc độ **+4** | đánh |

Vị trí đặt: WWZ `Eater` (cụm 5 điểm, spawn **cách người chơi 8–27 m**, đích 3,1–6,5 m); `Idle` 6 điểm (cách 11–20 m). PLA: 6 điểm đặt tay (01 §5.6).

## 4. Tổng quan địa hình theo map (WWZ — nguồn dữ liệu của 17 map Studio)

Số liệu từ 24 scene (Studio dùng khu 1 và khu 3 của mỗi map). Cột "Điểm" là số điểm spawn riêng biệt mang cờ đó / chênh lệch lớn nhất (m).

| Scene | Sàn turret y | Fall (điểm / drop m) | Từ dưới lên (điểm / +m) | Mái/tường (điểm / +m) | Stairs | Pit đoán (điểm / +m) | Crawl | Eater | Idle | HidePoints | Fence | Ladder/Stair node |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| M1-K1 | 0 | 9 / -11 | . | 4 / +11.2 | . | 5 / +2.8 | 6 | 10 | 6 | 3 | 4 | 1 |
| M1-K3 | 0 | 5 / -15.5 | . | 3 / +9 | . | 4 / +3.1 | 6 | 10 | 6 | 3 | . | . |
| M2-K1 | 0 | 7 / -6.8 | . | 2 / +8.9 | . | 8 / +8.2 | 6 | 10 | 6 | 3 | . | . |
| M2-K3 | -2 | 8 / -11.1 | 3 / +2.4 | . | 1 | 59 / +5 | 4 | 10 | 6 | 3 | . | . |
| M3-K1 | 0 | . | . | 4 / +2.1 | . | . | 6 | 10 | 6 | 6 | . | 2 |
| M3-K3 | 0 | 1 / -4.3 | . | 4 / +1.9 | . | . | 3 | 10 | 6 | 3 | . | 3 |
| M4-K1 | 0 | . | . | . | 2 | . | . | 10 | 6 | . | . | 2 |
| M4-K3 | 0 | . | . | . | . | 3 / +2.7 | . | 10 | 6 | . | . | 3 |
| M5-K1 | 0 | 21 / -36.3 | . | 8 / +9.9 | . | . | 6 | 20 | 12 | 6 | . | 3 |
| M5-K3 | 0 | 11 / -7.6 | . | 5 / +6.4 | . | . | 6 | 10 | 6 | 2 | . | 1 |
| M6-K1 | -0.38 | 9 / -4.7 | . | 11 / +9 | . | . | 4 | 10 | 6 | 4 | . | . |
| M6-K3 | 0 | 9 / -4.1 | . | 6 / +3.7 | . | . | 4 | 10 | 6 | 3 | . | . |
| M7-K1 | 0 | 44 / -15.8 | . | 11 / +9 | . | . | 7 | 10 | 6 | 4 | . | 15 |
| M7-K3 | 0 | 60 / -18.2 | . | 9 / +9 | . | . | 2 | 10 | 6 | 4 | . | 12 |
| M8-K1 | 0 | 8 / -3.9 | . | 2 / +4.2 | . | . | 6 | 10 | 6 | 3 | . | . |
| M8-K3 | 0 | . | . | . | . | 3 / +2.7 | . | 10 | 6 | . | . | . |

Gộp theo map (điểm địa hình = Fall + Từ dưới lên + Mái/tường + Stairs + Pit + Fence; 3 khu): **Map 7 (181)** » Map 2 (105) > Map 6 (70) ≈ Map 5 (68) > Map 1 (49) > Map 8 (17) > Map 3 (13) » Map 4 (6) (bản tính lại ngày 2026-12-04 trong `wwz_houses_survey.md` mục 7; theo scene đơn lẻ nhiều nhất là `wwz07_s3` và `wwz02_s3`; đa dạng loại địa hình cao nhất là `wwz01_s1`). Chi tiết ở `docs/analysis/data/maps/wwz_houses_survey.md` mục 3 và 7.

Điểm cần nhớ khi đọc bảng:
* **Pit** = *suy đoán* (không có marker "sewer" trong scene): spawn thấp hơn sàn turret ≥ 1,5 m. Ví dụ `wwz02_s3` có turret ở y = −2 và mọi spawn ở y ≈ −7,4 (hố sâu ≈ 5 m, 59 điểm) — đây là map **hố/cống lớn nhất**.
* **Mái/tường** gồm Licker/Jumper/Stinger/Revenant bám tới `JumpKingPoints` cao ≈ 9 m, cách người chơi 14–17 m (M1-K1, M1-K3, M6-K1, M7-K1/K2/K3).
* Thứ tự route của Licker, Jumper, Fence, Stinger/Revenant (`HidePoints > JumpKingPoints`), Dog `StartJump`, Floater `EntryRoute`, Thrower là **suy đoán** từ tên list + `BFChooseDestination.cs` (báo cáo gốc đánh dấu "(assumed order)").
* "Một đường/một điểm spawn" là quy ước của Studio; WWZ thật chọn ngẫu nhiên mỗi list rồi đi NavMesh; bot Zom có `OverrideHouseIndex = 0` nên thật ra chỉ dùng nhà index 0 của `ZomMapHouse`.

## 5. Thư viện MapHouse của PLA (cách dữ liệu được tổ chức — dùng để đặt điểm trên Studio)

41 prefab (`Assets/Map/Map WWZombie2/MapHouse/Section1`, `…WWZombie3/MapHouse/Section3`) là *thư viện điểm cục bộ* mỗi nhà một cụm: cấu trúc `Entry → {SpawnPoint, ClimbPoint, AttackPoint, CombatPoint, Destination…}`. Chúng **không được dán vào scene PLA** (scene chỉ dùng `PathManager`), toạ độ là cục bộ của prefab — chỉ có giá trị cấu trúc:

| Prefab | Mỗi entry có | Ý nghĩa gợi ra |
|---|---|---|
| `ZomNormalFallMHs` (map 3 s3, 12 entry) | `SpawnPoint` **y ≈ +5,87** (mái), `Attackpoint` cùng độ cao, `Destination.1/.2` **y −2,04** | rơi ≈ 7,9 m từ mái xuống đường rồi đi 2 điểm |
| `ZomNormalJumpMHs` (map 2 s1, 8 entry) | `SpawnPoint` y +4,77, `AttackPoint` y +4,10, `CombatPoint` y −2,15, 2 `Destination` y −2,12 | đi trên mái tới `AttackPoint` → nhảy xuống `CombatPoint` → đi |
| `ZombNormalClimbMHs` (map 2 s1 6 entry; map 3 s3 16 entry) | `SpawnPoint` y −2,62, `ClimbPoint` y −2,04, 2 `Destination` y −1,95…−2,04, (map 3: `Attackpoint`) | **leo lên từ dưới** (≈ 0,6 m tại chỗ rồi đi) — chỉ có trong **bản PLA** |
| `ZomNormalCrawlMHs`, `ZomNormalEaterMHs`, `ZomNormalIdleMHs` | `SpawnPoint` + `Destination` (+ `AttackPoint`) | khớp nhà WWZ cùng tên |
| `ZombieDogMHs` (19 entry) | `SpawnPoint`, `AttackPoint`, `Destination 1/2`, `CombatPoint` (12) | chó có điểm "giao chiến" |
| `ZomCrasherMHs`, `ZomJumperMHs`, `ZomSuiciderMHs`, `NormalOgreMHs`, `StaticAmbushMHs` | tương tự | boss Crasher / Licker / Suicide / Ogre |

`ZombNormalClimbMHs` (PLA) và `ZomNormalFallMHs` là **mẫu dữ liệu** tốt nhất cho `kind = emerge/climb` và `fall` nếu muốn Studio tự đặt điểm thay vì lấy từ scene (xem `04_STUDIO_SPEC.md` mục "Nguồn điểm").

## 6. Việc cần xác minh thêm

| # | Hạng mục | Cách |
|---|---|---|
| 1 | Tốc độ/quỹ đạo thực của `BFMoveJump` khi chạy (chỉ đọc code) | chạy WWZ hoặc quay clip tham chiếu |
| 2 | NavMesh thật (`NavMesh.asset`) để biết bậc/dốc nào đi được | giải mã Detour hoặc dùng A* collider như hiện tại |
| 3 | Có nên gắn bụi/âm tiếp đất (Unity để trống) | quyết định thiết kế |
| 4 | Điểm đặt cống/hố "đẹp" cho từng map Studio | `05_MAP_FLOWS.md` đề xuất, cần duyệt bằng mắt trong Scene View |
