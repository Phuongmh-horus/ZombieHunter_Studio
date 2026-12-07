# 04 — SPEC: đưa logic địa hình, zombie đặc biệt và asset vào Studio

> Trạng thái: **ĐỀ XUẤT; Q1–Q7 đã được người dùng chốt (mục 12, 2026-12-04)**; chưa có dòng code nào được sửa. Người đọc: AI coding agent + người dùng.
> Dựa trên: `01_PLA_SCENES.md`, `02_ZOMBIE_CATALOG.md`, `03_TERRAIN_BEHAVIOURS.md`. Mọi con số "Unity" trong spec lấy từ các file đó.
> Quy ước từ khoá: **PHẢI** = bắt buộc để nghiệm thu; **NÊN** = mong muốn; **TUỲ CHỌN** = làm nếu còn ngân sách.
> Quy tắc dự án áp dụng (đừng đoán lại): Unity chỉ đọc; không sửa test cho xanh; báo cáo vượt dung lượng chứ không cắt logic; xem mục 11.

## 1. Mục tiêu và không-mục-tiêu

**Mục tiêu**
1. Zombie xuất hiện đúng **tư thế/độ cao/trạng thái ban đầu** của Unity: rơi từ trên cao, tụt từ mái, trồi từ cống/hố, nằm ăn.
2. Zombie đi qua **địa hình** đúng kiểu: nhảy từ mái xuống (parabol), đi dốc/cầu thang bám mặt đường, bò — thay vì nội suy thẳng 3D.
3. Zombie **dừng đúng chỗ** (3–8 m trước người chơi; boss đúng điểm riêng) và **tấn công theo mô hình timer** của Unity.
4. Boss/zombie đặc biệt (Big Hand, Bomber, Dog, Ogre; **Chainsaw bị loại theo Q5**) dùng đúng cơ chế riêng ở mức có thể (mục 9).
5. Mỗi map có **flow** riêng hợp địa hình, đẹp, hấp dẫn (`05_MAP_FLOWS.md`), tạo bằng dữ liệu (kịch bản + map), không hard-code theo map.

**Không-mục-tiêu** (đã quyết trong `03`): leo hàng rào kiểu `VuotRao`; giải mã NavMesh; Licker/Thrower/Floater/Revenant (để Phase sau); thay số cân bằng máu/sát thương của Studio (`STUDIO_ZOMBIES`) bằng số Unity.

## 2. Hiện trạng Studio (đã đọc mã, 2026-12-04)

| Thành phần | Hiện trạng | Hệ quả |
|---|---|---|
| `src/game/sim/sim.mjs` `tickZombie` | chỉ `start` (đếm `timeDelay`) → `move` → `attack`; `moveWalker` luôn `MoveTowards` thẳng 3D qua `z.pts` | không có rơi/nhảy/trồi/ngủ; dốc thành đường xiên |
| `pipeline/gameplay/wwz-map-geometry.mjs` | `housePaths` giữ **điểm**, bỏ **loại chặng**; `zombieNorwormanmixClim` đã lấy `JumpMapHouse` nhưng "cú nhảy thành đoạn dốc thẳng"; A* `routePath` còn bẻ lại từng chặng | chặng rơi 9–18 m bị coi là dốc; có thể bị bẻ vòng |
| `attackPoints` | luôn `[]` cho zombie thường; boss PLA có 2–3 điểm nhưng sim bỏ qua | Ogre không có điểm đánh riêng |
| `src/game/engine/provider.js` `ZOMBIE_STATES` | chỉ 5 prefab (Ogre, nurse, dog, bomber, bighand); **mọi zombie thường render bằng nurse**; clip chọn theo *tên state Animator* qua `animator.playState` | thiếu model/clip: bikini_Fall, TestClim, crawl_bikini, *_eat, ClimbUp, Nhay, StandUp |
| `data/gameplay/pla.json` `zombies` | đã có 11 khoá (gồm `bikini_Fall`, `woman_mixTestClim`, `crawl_bikini`) với `haveStart`, `start.timeDelay`, `batTuKhiStart` | số liệu Start có sẵn; thiếu *pose* |
| `src/game/sim/routes.mjs` | chỉnh điểm sau điểm ra (`routePoints`) | phải giữ `kinds` khi thêm/xoá điểm |
| Ngân sách xuất | runtime nhúng thô; level 1 chỉ còn ≈ 741 B dư (memory 2026-12-03); map 6 đã vượt 5 MB | mã sim mới phải rất gọn và **tắt khi không dùng**; kiểm đo mỗi bước |

## 3. Nguyên tắc thiết kế (bắt buộc)

1. **Mặc định không đổi hành vi.** Mọi công tắc ở `MECHANICS.terrain` mặc định `enabled: false` và *inert* (CONTRACTS §1.6). Màn 1/2/3 hiện có phải **bit-giống** khi tắt (test snapshot, mục 10).
2. **Dữ liệu, không if-theo-map.** Loại chặng nằm trong `data/gameplay/maps/<id>.json`; hành vi xuất hiện nằm trong định nghĩa zombie. Sim không biết tên map.
3. **Đoạn trồi/rơi do clip lo, không do sim lo độ cao.** Ở Unity độ cao nằm *trong clip* (`Nhay` root.y 5→0; `ClimbUp` root.y −2,09→0) và waypoint ở mặt đất. Sim chỉ giữ **đồng hồ + bất tử + thời điểm bắt đầu đi** (đúng như `botZomNorsuitStart`); renderer phát clip. Đây là cách rẻ nhất và đúng nguyên bản.
4. **Chỉ `jump` (WWZ) do sim điều khiển vị trí** (parabol), vì ở WWZ đó là code chứ không phải clip.
5. **Tất định.** Mọi lựa chọn ngẫu nhiên (JumpLoop_1/2, MoveStyle, đường) dùng `rng` đã seed của sim, đúng thứ tự gọi cố định.
6. **Hit-volume ở tư thế nghỉ** (G1 trong `docs/GAMEPLAY.md`) giữ nguyên ⇒ trong mọi pha *bất tử/trên không/đang trồi* zombie **không bị nhắm/trúng** (`batTu`/`!hittable`), nên không cần hitbox theo clip.
7. **Nguồn sự thật cho tư thế**: bảng đo ở `docs/analysis/data/maps/unity/clip_world_sampling.md` — làm **oracle test** cho clip đã chuyển (mục 10).

## 4. Mô hình dữ liệu

### 4.1 Map (`data/gameplay/maps/<id>.json`, `zh-map-gameplay`) — thêm khoá, **không đổi khoá cũ**

```jsonc
"paths": { "<botType>": [ {
    "points": [[x,y,z], ...],            // như cũ
    "attackPoints": [],                  // như cũ (boss dùng)
    "kinds":  ["walk","jump","walk"],    // MỚI: độ dài = points.length-1; vắng = toàn walk
    "spawn":  "ground|roof|pit|air",     // MỚI: lớp điểm xuất hiện (suy ra từ dữ liệu, ghi sẵn)
    "house":  "JumpMapHouse/House 0#3",  // như cũ (tuỳ chọn)
    "hold":   { "afterJump": 1.75 }      // MỚI tuỳ chọn: ghi đè thời gian đứng sau nhảy
} ] },
"terrain": { "version":1, "source":"docs/analysis/data/maps/wwz_houses_survey.json", "notes":[] }   // MỚI: chẩn đoán
```

* Quy tắc suy `kinds` (trong pipeline, mục 7): điểm đích thuộc list có tên chứa `Jump` ⇒ `jump`; chứa `Crawl` ⇒ `crawl`; chứa `Climb`/`Slide` ⇒ `walk` + cờ `unsupported` (không port, rơi về `walk`); còn lại `walk`; **chặng `walk` có `dy ≠ 0` và `dh > 0` ⇒ `ramp` nếu `|dy|/dh ≤ 0,9`, ngược lại ghi cảnh báo `steep` (để người duyệt chọn `jump`/`ramp`)** — không đoán trong runtime.
* Quy tắc `spawn`: `roof` nếu `y_spawn − y_stop ≥ 3`; `pit` nếu `y_stop − y_spawn ≥ 1,5`; `air` chỉ do định nghĩa zombie (`arrival: fall|descend`) gán lúc spawn; còn lại `ground`.
* Số liệu mẫu để kiểm pipeline: `docs/maps/data/terrain_candidates.json` (tuyến tiêu biểu mỗi nhóm hành vi × 16 map Studio; tạo bằng `docs/analysis/data/maps/tools/gen_terrain_candidates.py`).

### 4.2 Zombie (`pla.json` zombies / `STUDIO_ZOMBIES`) — thêm `arrival`

```jsonc
"bot_zombie_nor_bikini_Fall": {
  "arrival": { "pose":"fall",    "total":4.0, "bat":true, "sfx":[{"id":"zom_body_drop","t":0.6}],
               "clips":[{"state":"Nhay","t":0},{"state":"StandUp","t":1.35}],
               "from":6.3,                               // chiều cao khởi đầu (chỉ để biên tập/ảnh; độ cao thật do clip)
               "land":{"t":0.7} },   // chỉ âm zom_body_drop; KHÔNG bụi/rung (Q2)
  ...
},
"bot_zombie_nor_woman_mixTestClim": { "arrival": { "pose":"descend", "total":2.3, "bat":true,
               "clips":[{"state":"zom_nhayxuong","t":0},{"state":"Nhay","t":1.87}], "from":5.1 } },
"bot_zombie_nor_crawl_bikini":      { "arrival": { "pose":"emerge",  "total":4.0, "bat":true,
               "clips":[{"state":"ClimbUp","t":0}], "from":-2.1, "requires":"pit" } },   // chỉ ghép với đường spawn `pit`
"bot_zombie_nor_nurse_eat":         { "arrival": { "pose":"sleep",   "total":11,  "bat":false,
               "wake":{"onHit":true,"group":true,"onAnyShot":false}, "clips":[{"state":"Eat_StandUp","t":0}] } }
```

`arrival` thay cho cặp `haveStart/start.timeDelay/batTuKhiStart` hiện có (giữ cặp cũ làm nguồn; compile sinh `arrival` tương đương khi vắng ⇒ tương thích). `pose` ∈ `none|fall|descend|emerge|sleep`.

**Ghép (zombie × đường):**

| `path.spawn` | `arrival.pose` của zombie | Kết quả |
|---|---|---|
| `ground` | `none` | như cũ |
| `ground` | `fall` / `descend` | rơi/tụt ngay tại điểm spawn (kiểu PLA Clim/Fall) |
| `pit` | `emerge` | trồi từ hố/cống (kiểu PLA crawl_bikini) |
| `pit` | `none` | chặng đầu `ramp` leo dốc (kiểu WWZ) |
| `roof` | bất kỳ | **bỏ qua `arrival`**, đi bộ trên mái rồi chặng `jump` (kiểu WWZ) |
| bất kỳ | `sleep` | nằm tại **điểm spawn**, thức theo luật rồi đi |

### 4.3 Kịch bản (`zh-scenario/1`) — thêm tuỳ chọn, giữ tương thích

```jsonc
"mechanics": { "terrain": { "enabled": false,
   "jump":   { "speed":5, "apex":1.5, "apexAt":0.4, "hold":1.75, "freeFallAbove":0 },   // 0 = tắt (cung Unity); Q1: chỉ flow Map 7 đặt 8
   "arrival":{ "fall":true, "descend":true, "emerge":true, "sleep":true },
   "ramp":   { "followGround":true, "pitch":0 },
   "origin": "WWZ BFMoveJump (jump), PLA botZomNorsuitStart + clips (arrival), docs/maps/03" } }
// rounds[].bots[]: cấu trúc cũ giữ nguyên; chọn *zombie* (key) + *botType* (pool đường) như hiện nay. Hai khoá TUỲ CHỌN mới (Phase 1, mặc định vắng = như cũ):
//   "lane": "left"|"center"|"right"   lọc đường theo dấu x của điểm spawn (< −4 trái, > 4 phải); không đổi cách PathManager chọn ngẫu nhiên trong tập đã lọc, rỗng thì dùng cả pool
//   "startFrac": 0…0.9                 spawn ở tỉ lệ chiều dài đường (hàm `routeFrom` đã có cho boss) — rút ngắn đường 50–70 m (Map 6, 7)
```

`freeFallAbove` (TUỲ CHỌN): khi `dy` của chặng `jump` > giá trị này (m), thay cung cố định bằng rơi tự do `g = 9,81·k` để cảnh đẹp hơn (Unity dùng cung 1,5 m cho mọi độ sâu). Mặc định tắt = đúng Unity.

## 5. Mô phỏng (`sim.mjs` + file mới `sim/terrain.mjs`)

> Giữ `sim.mjs` gần như nguyên; thêm module nhỏ được gọi từ `tickZombie`/`spawnZombie`. Mọi hàm là **thuần + tất định**.

### 5.1 Trạng thái zombie (thêm)

| Trường | Ý nghĩa |
|---|---|
| `state` ∈ `start` *(cũ)* · **`arrive`** · **`sleep`** · **`jump`** · **`land`** · `move` · `attack` · `dead` · `gone` | `arrive` thay `start` khi có `arrival.pose` ∈ fall/descend/emerge; `sleep` cho nằm ăn |
| `z.leg` (chỉ số chặng), `z.kinds` | chặng hiện tại và loại |
| `z.arr = { pose, t, total }` | tiến độ xuất hiện |
| `z.jmp = { a, b, T, t, apex, seed }` | tham số bay |
| `z.hittable` | `false` trong `arrive`(bat), `jump`? (xem 5.3), `sleep` nếu `bat` |

### 5.2 `arrive` (fall / descend / emerge) — đúng `botZomNorsuitStart`

```
spawn: pos = path.points[0] (mặt đất); yaw = LookAt player; batTu = arrival.bat; hittable = !bat
tick:  arr.t += dt; phát sfx/fx theo arrival.sfx / arrival.land khi arr.t vượt mốc;
       khi arr.t ≥ arrival.total  →  state='move', batTu=false, t=0, initT=0.1  (Move đứng 0,1 s rồi mới đi)
snapshot: { pose, phaseT: arr.t } cho renderer chọn clip theo arrival.clips
```
Không đổi `pos` theo thời gian (độ cao do clip). Bị bắn lúc `bat` ⇒ **không tác dụng và không đánh thức** (Unity: `TakeDamage` return sớm).

### 5.3 `sleep` (nằm ăn / đứng yên)

* Đứng yên tại điểm spawn; `hittable = true` (Unity `batTuKhiStart = 0`).
* Thức khi: `t ≥ arrival.total` **hoặc** `damageZombie` lên nó (nếu `wake.onHit`) — nếu `wake.group` thì **mọi `sleep` cùng nhóm** thức luôn (cờ `group` mặc định = tất cả zombie `sleep` hiện có); `wake.onAnyShot` (kiểu WWZ) thức khi người chơi **bắn bất kỳ phát nào**.
* Thức sớm ⇒ `state='move'` ngay, clip blend 0,25 s từ tư thế nằm (không đứng dậy đủ). Thức đúng hạn ⇒ clip đã đứng.
* Đếm vào tổng zombie của vòng ngay từ lúc spawn (đúng `_botNetworkAddBangTay`).

### 5.4 Di chuyển theo chặng (`moveLeg`, thay `moveWalker` khi `terrain.enabled`)

```
for kind of z.kinds[z.leg]:
  walk  : MoveTowards XZ (moveSpeed·dt); y = y của điểm đích khi tới; quay Slerp 10  (như cũ)
  ramp  : tiến theo chiều dài NGANG; y = lerp(y0,y1, d/dh); tốc độ mặt phẳng = moveSpeed (KHÔNG chia cho độ dốc)
  jump  : xem 5.5
  crawl : tốc độ = 0,27 m/s (WWZ) hoặc theo zombie; vào 1,5 s, cuối 8 s đứng dậy (TUỲ CHỌN, mặc định dùng đi thường)
```
Tới `|pos − tgt| < 0,1` ⇒ `leg++`; hết chặng ⇒ `attack`. Hết `kinds` mà còn điểm ⇒ `walk`.

### 5.5 `jump` (WWZ `BFMoveJump`) — số đo ở `03` §3.1

```
enter: z.jmp = { a: pos, b: points[leg+1], dh: |b-a|_xz, T: dh / speed(5), t: 0, apex: 1.5 };  state='jump'
       nếu |Δyaw|>5° và dh>1: xoay về hướng đáp 200°/s trước khi bay (tối đa 0,5 s)  [NÊN]
tick:  t += dt; u = min(1, t/T)
       pos = lerp(a, b, u);  pos.y += apex * curve(u)          curve: 0→0, 0.4→1, 1→0 (tuyến tính từng đoạn)
       renderer: clip JumpLoop_1|2 (chọn bằng rng), còn 0,16 s thì JumpEnd_2
exit : u==1 → pos = b (snap), state='land', t=0; fx ConcreteImpact tại b [DESIGN, mặc định bật]
land : đứng `hold` (1,75 s) rồi state='move', leg++
```
* Bị bắn khi bay: **vẫn trúng được** (collider bật); chết giữa chừng ⇒ xác **tiếp tục parabol** tới điểm đáp rồi mới nằm (nhất quán Unity — suy luận từ code, ghi `[suy luận]` trong test).
* Không có sát thương rơi. `DieWhenJumping` **không port**.
* Bot kiểm tra (`tickBot`) nhắm zombie đang bay như zombie thường (theo `pos`); không có luật riêng.
* Tránh A*: chặng `jump` **không** đi qua `routePath` (mục 7).

### 5.6 Điểm dừng và tấn công

* Giữ: dừng ở điểm cuối của `points`, quay tức thì yaw về mắt, chu kỳ 1 s + `damage` + 1 s + nghỉ (`T.timeReload`, Studio 3 s).
* **NÊN thêm `stop` kiểm hợp lệ**: pipeline kiểm `3,0 ≤ dist(stop, eye)_xz ≤ 8,0` cho zombie cận chiến (mục 10 test), cảnh báo nếu ngoài.
* **Không tách chồng** (Q6: luôn tắt): giữ đúng Unity, zombie có thể đứng chồng nhau. Không thêm công tắc `separation`.
* `attackPoints` (boss): Phase 5 (mục 9).

### 5.7 Sự kiện mới (để renderer/audio/test lắng nghe)

`arrive {id,pose}`, `land {id,pos}`, `jumpStart {id,from,to}`, `wake {id,cause}`. Thêm vào `docs/CONTRACTS.md` §3.

### 5.8 Nắp cống — KHÔNG làm (Q3, Q7)

* Không có sự kiện `sewerBlast`, không vẽ nắp bay, không tạo cống/hố nhân tạo (`layout.sewers` **không tồn tại**).
* `emerge` (crawl_bikini) vẫn dùng được **chỉ ở đường spawn `pit`** (dữ liệu thật) — trên `wwz02` (PLA) miệng cống nằm sẵn trong mesh map.
* **C1 — ĐÃ CHỐT (2026-12-04): ẩn mesh nắp `NapCong`.** Trong Unity nắp bay lúc 3 s nên miệng cống hở khi zombie trồi (8 s/16 s). Studio **ẩn nắp ngay từ đầu** ở `wwz02` (2 nắp: (1,56, −0,08, 13,81) và (7,61, −0,02, 25,20)): không animation, không âm, không hạt. Cách làm: lọc nút `NapCong` khi dựng mesh world của map (chỉ ở map có nắp; map WWZ không có nắp nên không ảnh hưởng). Kiểm bằng ảnh Scene View ở `wwz02` (miệng cống hở, không nắp lơ lửng).

## 6. Renderer và asset

### 6.1 Chọn clip

Hiện `update(dt, s)` map `s.state` → một tên state Animator. Mở rộng:

```js
// provider.js ZOMBIE_STATES[key] thêm:
arrive: { fall:[['Nhay',0],['StandUp',1.35]], descend:[['zom_nhayxuong',0],['Nhay',1.87]], emerge:[['ClimbUp',0]], sleep:[['Eat_StandUp',0]] },
jump:  { loop:['JumpLoop_1','JumpLoop_2'], end:'JumpEnd_2', endBefore:0.16 }, land:'Idle'
// update(): s.state==='arrive' → phát arrive[s.pose] theo s.phaseT (đổi state Animator đúng mốc, KHÔNG dựa transition của controller)
```
Quy tắc: **renderer không tự đếm giờ**; mọi mốc lấy từ `phaseT` do sim cấp (để playtest/export/replay khớp).

### 6.2 Model/clip cần chuyển (pipeline `convert-models.mjs` `MODELS`)

| Cần thêm (prefab nguồn) | Clip cần | Nhiệm vụ |
|---|---|---|
| `Assets/NAMHP/Prefab/bot/bot_zombie_nor_bikini_Fall.prefab` | `Nhay`, `Zombie_StandUp`, `Zombie_Walk_Fast`, `ZombieNormal_Attack_New`, `Idle`, `Fall01`(chết), `Explosion_*` | `fall` |
| `Assets/ManhGV/Bot/bot_zombie_nor_woman_mixTestClim.prefab` | `zom_nhayxuong`, `Nhay`, `ZombieNormal_RunNew01`, `Attack_New`, `Idle` | `descend` |
| `Assets/NAMHP/Prefab/bot/bot_zombie_nor_crawl_bikini.prefab` | `ClimbUp`, `Zombie_Walk_Fast`, `Zombie_Walk 2`, attack/idle/dead | `emerge` |
| `Assets/ManhGV/Bot/bot_zombie_nor_nurse_eat.prefab`, `…woman_eat.prefab` | `Eat_StandUpDontFix` / `Eat_StandUpFix` (nurse đã có `Eat_StandUpDontFix`) | `sleep` |
| WWZ `Zombie_Normal.controller` clip `JumpLoop_1/2`, `JumpEnd_2` (`AN/…`) | — | `jump` (**đọc từ WWZ, không phải PLA**; thêm nguồn `WWZ` vào `convert-models` hoặc dùng bộ clip nurse + clip nhảy) |

* Việc **nén** clip: dùng 3 tầng `original|production|lite` của pipeline (skill `playable-studio-asset-size-and-build-time`), đo dung lượng thêm cho từng model và **báo** nếu vượt 5 MB.
* **Oracle bắt buộc** sau chuyển đổi (test `zh_arrival_clip_test`): hông tại `t` mốc phải khớp bảng `clip_world_sampling.md` trong ±0,15 m:
  `Nhay@0 = 6,47`, `@0,41 = 2,28`, `@0,68 = 0,48`; `zom_nhayxuong@0 = 5,13`, `@1,87 = 3,89`; `ClimbUp@0 = −0,98`, `@0,76 = −0,21`, `@1,52 = 0,18`, `@5,07 = 0,95`. Nếu converter bỏ mất curve của **GameObject Animator (path rỗng)** (offset +1,3 / +2,62 m) hoặc của bone `root`, test sẽ đỏ — sửa converter, **không sửa oracle**.

### 6.3 Hiệu ứng/âm (nguyên bản + [DESIGN])

| Sự kiện | Unity có? | Studio |
|---|---|---|
| bikini_Fall chạm đất | âm `zom_body_drop` ở 0,6 s; **không** hạt | chỉ âm (Q2: không bụi/rung) |
| `jump` tiếp đất | **không** (prefab trống) | **không thêm** (Q2) |
| trồi `emerge` | không âm | tiếng bò/bùn nhẹ [DESIGN, TUỲ CHỌN] |
| thức `sleep` | `SFXStartSleep=AnXac` (WWZ) | âm gầm ngắn (WWZ `zom_*`) |

## 7. Pipeline dữ liệu (`pipeline/gameplay/wwz-map-geometry.mjs`, `convert-wwz-maps.mjs`)

1. `housePaths`: ghi `kinds` theo quy tắc 4.1 (biết list nào đóng góp điểm nào), `spawn` theo độ cao, `hold`.
2. `routePath` (A*): **bỏ qua** chặng `jump`, `ramp` có `|dy|>0,3`; với chặng còn lại giữ như cũ. Ghi số đếm `routing.skippedJump`.
3. **Không** thêm dữ liệu cống (Q3, Q7).
4. Báo cáo chẩn đoán `terrain.notes`: số đường `jump`, `ramp`, `steep`, `unsupported`.
5. Tạo lại bằng `node pipeline/unity/convert-wwz-maps.mjs` (đọc game WWZ gốc, **chỉ đọc**). Không sửa `OtherProject/StudioCore_source`.

## 8. Editor / UX (module `scene`, `scenario`)

* **Scene View**: vẽ chặng theo loại — `walk` xám, `ramp` xanh lá có mũi tên dốc, `jump` cam vẽ **cung parabol** (cùng công thức sim), `emerge`/`sleep` biểu tượng tại điểm spawn; chip độ cao (`+6,3 m`). Điểm dừng vẽ vòng 3–8 m quanh mắt (vùng hợp lệ) để người biên tập thấy ngay điểm dừng quá xa/gần.
* **Inspector điểm đường**: dropdown `Kiểu chặng đến điểm này` (walk/ramp/jump); hiện `dy`, `dh`, thời gian bay dự kiến (`dh/5`).
* **Inspector zombie** (trong vòng): dòng "Xuất hiện" hiển thị `arrival.pose` + tổng thời gian + "bất tử Ns"; cảnh báo khi pose không hợp đường (vd `emerge` mà đường không phải `pit`).
* **`routes.mjs`**: `addWaypoint/removeWaypoint/copyRoute` phải **bảo toàn `kinds`** (chặng mới = `walk`; xoá điểm gộp hai chặng thành loại của chặng *sau*); thêm `setLegKind(level,type,src,index,kind)`; một bước hoàn tác mỗi thao tác. `routePoints` lưu thêm `routeKinds{"botType:src": [...]}`.
* **Thư viện** (Kịch bản › Thư viện): thêm tab hiển thị **mẫu flow theo map** (`05`), nút "Áp flow cho map đang mở" (chỉ ghi dữ liệu kịch bản, không đụng core).
* **i18n**: mọi chuỗi qua `strings.js` vi/en (`tools/tests/strings_test.mjs` bắt thiếu).

## 9. Zombie/boss đặc biệt (lộ trình)

| Đối tượng | Hiện trạng Studio | Cần để đúng Unity | Phase |
|---|---|---|---|
| **Big Hand** | có (800 HP→ Studio 1000), điểm yếu tay phải, vỡ 600 | thêm đập đất 3 nhịp (event t 0,667/1,533/2,567 + `BigConcreteImpact`), `Walk_Start` đứng 0,6 s | 4 |
| **Bomber / Dog** | có | **bắt đầu ở hố y −4,95** trên wwz02 (đã có đường); nổ dây chuyền Gas 800/2 m·1 m lên zombie thường (kiểm có chưa) | 2 |
| **Ogre** | model đã chuyển nhưng **chưa dùng** (+0,6–0,9 MB) | FSM Move→Roar 5 s→Move tới `Destination.1/2`→Attack luân phiên; đòn 1 đạn máu Bezier 3 s (bắn hạ được 200 HP); đòn 2 ba vụ nổ cách 0,6 s tới vị trí người chơi; điểm yếu đầu 1200 / chân 600×2 sống 4 s; phá hết ⇒ Hit 3 s hủy đòn; dừng ≈ 16–18 m | 5 |
| ~~Chainsaw~~ | **bị loại (Q5)** — chỉ dùng Big Hand + Ogre | — | — |
| **crawl_bikini (trồi)** | chưa có | `emerge` ở đường `pit`; **không** nắp cống (5.8, C1) | 2 |

## 10. Kiểm thử và nghiệm thu

**Test mới** (đặt ở `studio/tools/tests/`, chạy `node tools/tests/<tên>.mjs`; nối vào `tools/test_all.mjs`):

| Test | Nội dung | Điều kiện đạt |
|---|---|---|
| `zh_terrain_legacy_test` | chạy màn 1, 2, 3 với `terrain.enabled=false`, 3 seed | snapshot sim **giống từng byte** trước/sau; export level 1 không tăng quá dư |
| `zh_terrain_jump_test` | chặng `jump` (a→b) | `T = dh/5`; đỉnh `+1,5 m` ở `0,4T`; snap đích; `hold 1,75 s`; tất định theo seed |
| `zh_arrival_test` | fall/descend/emerge | `batTu` đúng `total` (4,0/2,3/4,0 s); bắt đầu đi ở `total+0,1`; bắn lúc `bat` không đổi máu |
| `zh_sleep_test` | nằm ăn | thức theo `onHit` + nhóm; hết 11 s tự thức; `onAnyShot` |
| `zh_ramp_test` | chặng dốc | `y` theo chiều dài ngang, không vượt khoảng `[y0,y1]`, tốc độ mặt phẳng không đổi |
| `zh_stop_distance_test` | 16 map × 5 kiểu | khoảng cách điểm dừng tới mắt ∈ [3,0; 8,0] cho cận chiến (ghi ngoại lệ có giải thích) |
| `zh_arrival_clip_test` | oracle `clip_world_sampling.md` | sai số ≤ 0,15 m |
| `zh_flow_test` | mỗi flow trong `05` | bot kỹ năng 1,0 thắng, bot 0,3 không bị thua tức thì, đứng yên thua trong khoảng quy định (bảng ở `05`) |
| mở rộng `zh_maps_test` | 17 map | không NaN, không kẹt tại điểm ra, **mọi chặng `jump` không bị A* bẻ**, ≤ 5 000 000 B cho 3 bản xuất generic |

**Nghiệm thu chung (checklist)**
- [ ] Màn 1/2/3 giữ nguyên khi tắt; `node --test`/`test_all` không đỏ mới.
- [ ] 8 phép lấy mẫu clip khớp oracle.
- [ ] Mỗi flow ở `05` chạy được ở **PlayTest 30 s** (Human Gate 2 của AGENTS.md) — **cần người xem**.
- [ ] Dung lượng: xuất level 1, 2, 3 trên `generic`; báo cáo mức dư/vượt (vượt 5 MB do Ogre đã được chấp nhận — Q4; vẫn ghi số và **không** cắt logic).
- [ ] `core-deviations.json` ghi đủ file lõi bị đụng (nếu đụng); `docs/CONTRACTS.md`, `docs/SCENARIOS.md`, `docs/GAMEPLAY.md` (G10 cập nhật), `FeatureProgress.md` cập nhật; ADR mới `docs/adr/0014-dia-hinh-zombie.md`.
- [ ] Rebuild đầy đủ trước commit (mục 11).

## 11. Lộ trình & rủi ro

| Phase | Nội dung | File chính | Rủi ro / đo |
|---|---|---|---|
| **0** | tách `terrain.mjs`, công tắc tắt, test legacy | `sim/terrain.mjs`, `scenario.mjs` (MECHANICS), `tools/tests/zh_terrain_legacy_test.mjs` | đo lại dư level 1 (741 B) **trước** khi thêm mã |
| **1** | dữ liệu: `kinds/spawn` trong map + candidates | `wwz-map-geometry.mjs`, `convert-wwz-maps.mjs` | map json phình: đo `bytes` trong `catalog.json` |
| **2** | `arrive` (fall/descend/emerge) + model/clip + oracle | `sim.mjs`, `provider.js`, `convert-models.mjs`, `view.js` | converter bỏ curve GO/`root` ⇒ oracle đỏ; dung lượng model +0,2–0,5 MB/ model |
| **3** | `jump` + `ramp` + bỏ A* cho chặng nhảy + vẽ cung Scene View | `terrain.mjs`, `routes.mjs`, `SceneView.js` | `JumpLoop` clip nguồn nằm ở WWZ (thêm nguồn) |
| **4** | `sleep` (eat/idle) + Big Hand đập đất | `terrain.mjs`, `view.js` | thức nhóm: dễ lệch seed — test chặt |
| **5** | Ogre (không Chainsaw) | `sim.mjs` boss, `view.js`, âm | vượt 5 MB **đã được chấp nhận (Q4)**: vẫn đo và ghi số liệu; người dùng sẽ tối ưu sau |
| **6** | flow theo map, thư viện mẫu, ảnh thumb, i18n, tài liệu | `scenario/presets.js`, `docs/` | cần người duyệt bằng mắt |

Chung: **quy trình mỗi task** = đọc `NOTES.md` → code nhỏ → test nhắm đích → `node pipeline/pack/studio-pack.mjs && npm run build && npm run build:server` (rebuild thật, không chỉ `--fast`) → commit. Ngôn ngữ UI/tài liệu: tiếng Việt. Không sửa `OtherProject/StudioCore_source`; nếu bắt buộc đụng file lõi thì ghi `core-deviations.json` (đã được cho phép theo ADR 0001, phải ghi log).

## 12. Quyết định cần người dùng (chưa tự quyết) - bổ sung thêm quyết định ng dùng

| # | Câu hỏi | Gợi ý | Chốt |
|---|---|---|---|
| Q1 | `jump` dùng cung cố định 1,5 m (đúng Unity) hay **rơi tự do khi rơi > 8 m** (đẹp hơn)? | cung Unity mặc định, rơi tự do bật theo map (Map 7) | theo gợi ý ⇒ mặc định cung Unity; **chỉ flow Map 7** đặt `freeFallAbove: 8` |
| Q2 | Có thêm **bụi/rung nhẹ khi tiếp đất** (Unity không có)? | bật nhẹ | Không thêm |
| Q3 | Bật nắp cống **đúng lúc zombie trồi** (khác Unity 3 s)? | có (`sewers[].delay:"auto"`) | Không bật nắp cống |
| Q4 | Chấp nhận **vượt 5 MB** cho Ogre trên map nào? (Ogre +0,6–0,9 MB; map 6 đã vượt) | chỉ khi người dùng duyệt từng map | Chấp nhận vượt 5mb, t sẽ tối ưu sau |
| Q5 | Dùng Chainsaw (âm thiếu) hay chỉ Big Hand làm boss? | Big Hand + Ogre trước | Chỉ dùng bighand + ogre |
| Q6 | `separation` (tách chồng) bật mặc định? | tắt (giữ đúng Unity), bật ở flow "đẹp" | Luôn tắt |
| Q7 | Vị trí **cống/hố** nhân tạo trên map WWZ (không có cống thật) — cho phép đặt qua `layout.sewers`? | có, nhưng đánh dấu `[DESIGN]` | Ko tạo nắp cống, ko cần dùng |

### 12.1 Hệ quả đã áp dụng vào tài liệu/spec (2026-12-04)

| Quyết định | Áp dụng |
|---|---|
| Q1 theo gợi ý | `freeFallAbove` mặc định 0 (cung Unity); chỉ `flow-wwz07-*` đặt 8 |
| Q2 không thêm | bỏ bụi/rung/`ConcreteImpact` khi chạm đất ở `fall`/`jump`; chỉ giữ âm `zom_body_drop` (Unity có) |
| Q3 + Q7 không nắp cống | bỏ `sewers`, `sewerBlast`, `layout.sewers`, thẻ T4; ghi **C1** (ẩn mesh nắp ở `wwz02` để zombie trồi từ miệng hở — đã chốt) |
| Q4 chấp nhận vượt 5 MB | không chặn việc thêm Ogre; vẫn đo, ghi số liệu vào báo cáo; người dùng tối ưu sau |
| Q5 chỉ Big Hand + Ogre | bỏ Chainsaw khỏi lộ trình; `02_ZOMBIE_CATALOG.md` giữ làm tham khảo |
| Q6 luôn tắt | không có `separation`; chồng zombie là đúng Unity |

**C1 đã chốt:** ẩn mesh nắp cống ở `wwz02` (xem 5.8); `emerge` giữ nguyên ở `wwz02`.
