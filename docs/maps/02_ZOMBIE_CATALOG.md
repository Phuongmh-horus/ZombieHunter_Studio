# 02 — Danh mục zombie: logic, animation, effect, vị trí xuất hiện và điểm dừng tấn công

> Nguồn: đọc C# + prefab + controller + clip của `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` (và đối chiếu `/mnt/DULIEU/GameGoc/WorldWarZ`). Báo cáo gốc đầy đủ, có `file:dòng`:
> `docs/analysis/data/maps/special_zombies_code.md` (Ogre, Big Hand, Bomber, Dog, Chainsaw, nắp cống),
> `docs/analysis/data/maps/normal_zombies_terrain_code.md` (nurse/suit/woman/bikini/crawl/eat),
> `docs/analysis/data/maps/wwz_terrain_behaviours_code.md` (Jump/Crawl/Eater/Idle/Licker/Dog… của WWZ).
> Số "độ cao lúc xuất hiện" ở mục 2.3 là **đo trên prefab thật** (`docs/analysis/data/maps/unity/clip_world_sampling.md`).
> **Lưu ý số liệu:** máu/sát thương/tốc độ Studio đang dùng là số mặc định của Studio (`STUDIO_ZOMBIES`, `docs/SCENARIOS.md`), không phải số Unity. Tài liệu này dùng số Unity để mô tả *hành vi và thời gian*; việc chọn số cân bằng vẫn theo Studio. Cột "Unity" ghi số gốc để đối chiếu.

## 1. Quy ước chung của mọi bot trong playable (áp dụng cho mọi dòng bên dưới)

| # | Quy tắc | Nguồn |
|---|---|---|
| 1 | **Vị trí xuất hiện** = `WayPoints[0]` của một đường chưa dùng (`IsUse`), ngẫu nhiên; hết đường thì dùng chung đường ngẫu nhiên. Chết thì trả đường (`IsUse=false`). | `Spawn.cs`, `PathManager.cs` |
| 2 | **Hướng ban đầu** = `LookAt(LocalPlayer)` (3D). Hiện ngay, không fade/scale-in. | `BotManager.cs:42-57` |
| 3 | **Đi từ `WayPoints[1]`** (bỏ điểm 0) khi bot do Spawn sinh ra (`moveIndexList = [2,1]`); `MoveTowards(moveSpeed·dt)` 3D, quay `Slerp(10·dt)`; đứng yên 0,1 s đầu khi vào Move. Không NavMesh. | `HumanMoveBase.cs:79-88`, `botZomNorsuitMoveState.cs` |
| 4 | **Điểm dừng tấn công** = `WayPoints` cuối (zombie thường), cách điểm bị tấn công **3,2–7,8 m**; không có "tầm đánh", không kiểm tra va chạm: sát thương là *sự kiện* `OnTakeDamagePlayer` + viền máu `EffectUI`. | `botZomNorsuitAttackState.cs` |
| 5 | Ở trạng thái Attack bot **không rời đi**; quay **tức thì (chỉ yaw)** về `_localPlayer` mỗi khung. | như trên |
| 6 | **Không tách chồng** giữa zombie: tránh trùng chỉ nhờ mỗi đường một điểm cuối khác nhau (12–30 đường/loại). Hết đường thì chồng lên nhau. | `normal_zombies…` mục 8 |
| 7 | Đạn thường **không làm khựng** (không hit-react). Chỉ rocket/Gas phát `OnTakeDamageBot` ⇒ khựng 1,5 s, nhưng Gas cũng làm bot không-boss chết nổ ngay. | `HumanMoveBase.OnHit`, `Rocket.cs` |
| 8 | **Gas** (nổ bình, nổ Bomber/Dog, nổ chết của Chainsaw, rocket) = chết nổ ngay với bot `isBoss=0`, bất kể máu. Bot `isBoss=1` (Ogre, Bomber, Dog, Chainsaw) chỉ bị trừ máu. | `BotNetwork.TakeDamage` |
| 9 | Chết: `Dead` (clip, ẩn sau 2 s) hoặc `DeadExplosion` (clip văng theo hướng, ẩn sau 5 s). Chuyển vị clip nổ: Back −3,2 m, Forward +5,75 m, Left −2,0 m, Right +1,7 m (tên trigger trái/phải bị đảo so với tên clip — chọn theo chuyển vị). | `botZomNorsuitDeadExplosion.cs` |

## 2. Zombie thường

### 2.1 Bảng tổng hợp

| Prefab (BotType của pool) | Unity: HP / dmg / tốc độ | Bất tử khi Start | Clip đi | Clip đánh ↔ nghỉ | Điểm dừng so với điểm bị tấn công |
|---|---|---|---|---|---|
| `bot_zombie_nor_suit` (8) | 100 / 15 / **0,79** | không | `walk_2` 1,07 s | `Attack` 2,93 ↔ `idle` 3,33 | 4,6–6,9 m |
| `bot_zombie_nor_nurse` (9) | 100 / 15 / **2,7** | không | `Run_2` 0,73 s | `Attack_2` 2,4 ↔ `idle` | 5,7–7,8 m |
| `bot_zombie_nor_nurse_mix` (10) | 100 / 15 / **3,0** | không | `Run_1` 0,6 s | `Attack_2` ↔ `idle` | 5,4–7,6 m |
| `bot_zombie_nor_woman_mix` (11) | 100 / 15 / 3,0 | không | `walk_1` 2,13 s | `Attack_1` 1,93 (không lặp) ↔ `idle` | 4,3–7,4 m (WWZ08) |
| `bot_zombie_nor_woman_mixTestClim` (12 **Clim**) | 100 / 15 / 3,0 | **2,3 s** | `ZombieNormal_RunNew01` 0,6 s | `ZombieNormal_Attack_New` 1,93 ↔ `Idle` 1,97 | 4,4–6,2 m |
| `bot_zombie_nor_bikini_Fall` (12 **Clim**) | 150 / 15 / 2,0 | **4 s** | `Zombie_Walk_Fast` 0,77 s | như trên | 4,4–6,2 m |
| `bot_zombie_nor_bikini` (8 hoặc 12) | 150 / 15 / 2,0 | không (`haveStart=0`) | như trên | như trên | 4,6–6,9 m |
| `bot_zombie_nor_crawl_bikini` (14 **Crawl/cống**) | 150 / 15 / 2,0 | **4 s** | blend `Zombie_Walk_Fast` / `Zombie_Walk 2` (50/50) | như trên | 5,2–5,6 m |
| `bot_zombie_nor_nurse_eat`, `…woman_eat` (đặt tay) | 100 / 15 / 2,7–3,0 | **không** (bắn là thức) | `Run_2` / `RunNew01` | như trên | đích riêng 8,8–10,8 m (cùng z với đường thường) |

Chu kỳ đánh của mọi zombie thường (`AttackRoutine`): đợi **1 s** → trừ máu `damage` + viền máu → đợi **1 s** → anim nghỉ `timeReload = 3 s` → lặp = **5 s/lần**, lần đầu 1 s sau khi vào Attack. (Studio dùng nghỉ 3,0 s giữa hai đòn — `docs/SCENARIOS.md`.)

### 2.2 Máy trạng thái chung `botZomNorsuit`

```
(spawn) → haveStart ? Start : Move
Start  --(hết timeDelay | trúng đạn khi không bất tử)--> Move
Move   --(đi hết WayPoints)--> Attack          Attack --(không bao giờ ra)
mọi state --(Gas)--> DeadExplosion   mọi state --(HP ≤ 0)--> Dead        (ưu tiên: DeadExplosion > Dead)
```

* **Start** chỉ là đồng hồ + bật clip riêng của prefab (rơi/trồi/ăn). `BatTu` = bất tử trong thời gian đó (`TakeDamage` return sớm — bắn trúng **không** đánh thức). `OntakeDame()` (trúng đạn lúc Start *không* bất tử) = thức ngay.
* **Nhóm "ăn"**: zombie đầu tiên bị bắn trúng đặt `BotManager.AllZBEatAttack = true` và gọi `OntakeDame()` cho **cả nhóm** `_botzomNorAddBangTay` ⇒ cả nhóm cùng đứng dậy.
* **Move** bắt đầu sau 0,1 s; `MoveStyle` ngẫu nhiên chỉ có ở crawl/bikini (blend 2 clip đi).

### 2.3 Trạng thái & tư thế KHI XUẤT HIỆN (đã đo trên prefab)

Waypoint của mọi biến thể đều ở **mặt đất**; độ cao nằm trong clip của trạng thái Start.

| Biến thể | Điểm xuất hiện thật sự | Diễn biến (thời gian từ lúc spawn) | Bị bắn được? |
|---|---|---|---|
| suit/nurse/nurse_mix/woman_mix | tại `WayPoints[0]`, đứng thẳng, chạy luôn | đứng 0,1 s → đi | có |
| **bikini_Fall** ("rơi từ mái") | **cao ≈ 6,3 m** trên điểm spawn (hông 6,47 m) | `Nhay`: rơi tự do ≈ **0,7 s** → nằm sấp (hông 0,17 m) tới 1,35 s → `Zombie_StandUp` 2,73 s → đứng lúc 4,08 s; **code bắt đầu đi ở 4,1 s**; tiếng `zom_body_drop` ở **0,6 s** | **không** 4 s |
| **woman_mixTestClim** ("Clim", tụt từ mái/tường) | **cao ≈ 4–5 m** (hông 5,13 → 3,89 m trong 1,87 s: tư thế bám/tụt dọc mặt đứng) | clip `zom_nhayxuong` 1,87 s → `Nhay` bị cắt ở ≈ 0,5 s (đang rơi, hông ≈ 2,3 m) → ở 2,3 s (+0,1 s) animator blend 0,25 s sang `Move` ở mặt đất | **không** 2,3 s |
| **crawl_bikini** ("trồi từ cống") | **dưới đất ≈ 2,1 m** (`root.y` = −2,09; hông −0,98 m), đúng miệng cống (spawn y −0,35) | `ClimbUp` 5,07 s: trồi lên mặt đất trong ≈ **1,1–1,5 s** (hông 0,18), bò/ngồi tới ≈ 3 s, đứng dậy dần (hông 0,95 ở 5,07 s); **bắt đầu đi ở 4,1 s** khi chưa đứng thẳng; animator thoát clip ở ≈ 4,8 s | **không** 4 s |
| **nurse_eat / woman_eat** (đặt tay) | nằm sấp tại chỗ đặt (hông 0,40–0,44 m) | `Eat_StandUpDontFix` 11,3 s / `Eat_StandUpFix` 12,2 s: ăn xác 0–8 s, đứng dậy 8,2–11,3 s (hông lùi 0,46–0,69 m); Start 11 s; **thức sớm khi bị bắn** (blend 0,25 s thẳng sang Move từ tư thế nằm) | **có** |

Chi tiết số của từng clip: `docs/analysis/data/maps/unity/zombie_clips.txt` (độ dài, fps, chuyển vị gốc) và `clip_world_sampling.md`.

### 2.4 Đường đi thường dùng của zombie thường trong playable

* Walker (suit/nurse/nurse_mix): **3 điểm** (spawn → điểm ngoặt → điểm dừng), dài 17–30 m trên scene wwz02/Map6; 40–55 m trên Map 8. Cắt ngang từ **mép phải** vào giữa (xem `img/*_routes.png`).
* Clim: **2 điểm** thẳng từ phía trước (x −2…3, z 19–27) tới người chơi — nghĩa là tụt xuống **ngay trước mặt**, giữa đường.
* Crawl: **2 điểm** từ miệng cống tới điểm dừng, 8–16 m.
* Đợt lớn (BotConfigGameZombie: nurse 4 + mix 3 + nurse 4 … cách 0,25–0,35 s) vượt số đường 12 ⇒ chồng chéo.

## 3. Zombie đặc biệt

### 3.1 Big Hand (`bot_zom_bighand`) — 800 HP / 25 dmg / 2 m/s, pool `zombieNorsuit`

| Hạng mục | Giá trị |
|---|---|
| Xuất hiện | `WayPoints[0]` của route `zombieNorsuit`, LookAt player. Start **0,5 s** (không bất tử) + 0,1 s: đứng ≈ **0,6 s** chạy clip `Walk_Start` (1,03 s) rồi đi; `MoveStyle` ngẫu nhiên 50/50: Run (×1,0) hoặc Walk (×1,5 tốc độ anim) |
| Điểm dừng | cuối route, **4,6–6,9 m**; không dùng `AttackWayPoints` |
| Đánh | `Random(1–4 s)` → 25 dmg + viền máu → 1 s → 3 s ⇒ **5–8 s/lần**; không kiểm tra khoảng cách; anim `Attack2` (3,8 s) ↔ `Idle` lặp độc lập với timer |
| Hiệu ứng đập đất | event trong `Attack2`: t 0,667 / 1,533 / 2,567 s phát `BigConcreteImpact` (đá, khói, decal, `Tanker_rock_light.mp3`) tại 3 điểm cục bộ (−1,47, 0, 2,02), (1,72, 0, 1,2), (−0,28, 0, 2,4) — **chỉ hiển thị**, không gây sát thương riêng |
| Điểm yếu | **bàn tay phải**: cầu bán kính 0,18, layer WeakPoint, hệ số ×1,5; cộng dồn **600** sát thương (đã ×1,5) ⇒ nổ tay (`BloodExplotionHead` + `Tanker_WeaknessExplode.mp3`) và **chết ngay**; cánh tay `Big_Hand_Arm` rơi ra (Rigidbody, trả pool sau 3 s); tay phồng ×1→×1,5 trước khi vỡ |
| Chết | `Dead` 2 s (không âm nếu chết thường); nổ Gas → clip văng, 5 s |
| Dễ nhầm | HP 800 nhưng **không phải boss** (`isBoss=0`): Gas giết ngay |

### 3.2 Bomber (`bot_zom_bomber`) và Dog tự sát (`bot_zom_dog_suicide`) — pool `ZombieSuicide`, `isBoss=1`

| | Bomber | Dog tự sát |
|---|---|---|
| Unity HP / dmg / tốc độ | 3000 / 25 / 2 m/s | 800 / 20 / 5 m/s |
| Xuất hiện | `WayPoints[0]`, LookAt, clip `walk` ngay; **xoay tại chỗ** nếu lệch > 5° (tốc độ xoay 5) rồi mới đi | `Run` ngay; xoay tại chỗ tốc độ 10 |
| Đường | wwz02: 4 điểm, dài 41–45 m, **bắt đầu y = −4,95** (hố ngầm) ⇒ chạy xiên lên mặt đường; Map6: 3 điểm, 23–40 m | như bomber |
| Điểm dừng | **3,2–3,9 m** (gần hơn mọi zombie khác) | 3,2–3,9 m |
| Khi tới nơi | xoay mặt về player, clip `explode` 1,53 s: **t = 0,783 s** gây 25 dmg + rung camera + nổ `BomberExplotion 1`, t = 0,8 s ẩn thân; biến mất sau 5 s | clip `ExplosionDie`: **t = 0** gây 20 dmg + nổ `BomberExplotion 2` |
| Bị bắn chết khi đang đi | clip `dead` 3,2 s: nổ tại chỗ ở 0,45 s, **không** gây dmg cho player | `GunDie`: nổ ngay, không dmg |
| Nổ dây chuyền | `ExplosionBotSuicide`: Gas **800**, bán kính **2 m** lên mọi bot layer Bot ⇒ zombie thường chết nổ ngay | Gas 800, bán kính **1 m** |
| Dễ nhầm | Attack không bao giờ chuyển sang Dead (chết trong lúc nổ vẫn nổ tiếp) | Dog thường `bot_zom_dog` dùng FSM zombie thường + `AC_Zom_Dog_Fall` (nhảy `jump_start 0,2 s → onair 1,0 s → landing 0,27 s` rồi `run`), **không wave nào dùng** |

### 3.3 Boss Ogre (`boss_zom_ogre_optimize`) — 12000 HP / 55 dmg / 3 m/s, `isBoss=1`

* **Máy trạng thái**: `Move`(đi tới điểm cuối `WayPoints`) → `Start` (**Roar 5 s**: quay mặt rồi `IsRoar`, rung camera 6 lần, âm `Tanker_Roar` ở 0,43 s) → `Move` tới `AttackWayPoints[i]` (dừng khi < 0,5 m) → `Attack` (ngẫu nhiên đòn 1/2) → `Move` sang điểm kế (**luân phiên Destination.1 ↔ Destination.2**) → lặp tới khi chết. Không có hit-stagger khi bị bắn thường; `BossOgreHitState` không được đăng ký.
* **Xuất hiện**: `WayPoints[0]` = (14,30, 0, 14,75), LookAt, **hiện ngay, không cutscene vào, không đào đất** (clip `Dig` và `Idle` mồ côi). Đi 11,4 m (≈ 3,8 s) tới điểm Roar (4,23, 0,02, 20,07), cách người chơi 19,8 m; bước chân rung camera (chỉ lượt đi đầu).
* **Điểm dừng đánh**: `Destination.1` (3,46, −0,04, 16,83) và `Destination.2` (−2,07, 0,02, 16,73) — **≈ 16–18 m**, xa nhất mọi zombie; **không** tấn công cận chiến.
* **Đòn 1 — đạn máu** (clip 4,8 s; tốc độ 0,6 rồi 1,0): `Head_Indicator` bật (HP 1200, sống 4 s) → t 1,0 bật quả cầu máu ở tay → t 3,3 sinh `BloodBlobBullet` bay **Bezier 3 s** (đỉnh +2 m) tới `LocalPlayer._posExplosion`; tới nơi: **55 dmg** + `Tanker_WeaknessExplode`; viên đạn có 200 HP và **bắn hạ được** giữa không trung (không gây dmg). Chu kỳ ≈ 6,6 s.
* **Đòn 2 — sóng nổ mặt đất** (clip 2,8 s; tốc độ 0,3 rồi 1,0): `Leg_Indicator_L/R` bật (HP 600 mỗi cái, sống 4 s) → t 1,333 `ShowExplosion`: 3 vụ nổ cách 0,6 s từ `StartPointAttack` (trước mặt boss 3 m) tới **vị trí người chơi**; chỉ vụ cuối (`ExplosionOgreOptimize`) gây **55 dmg** (≈ 4,9 s sau đầu đòn), kèm `Crater` 2 s và `HitHouse_3_baseraid.mp3`.
* **Điểm yếu** (layer 10, hộp, tra theo *tên* GameObject, chỉ nhận đạn khi đang bật): đầu 1200 (đòn 1), hai chân 600 + 600 (đòn 2); sát thương lên điểm yếu = `ceil(dmg × 1,5)` và **cũng trừ HP tổng** của boss. **Phá hết điểm yếu của đòn hiện tại** ⇒ boss vào `Ogre_Hit` (2,8 s, tắt quả máu, âm `Tanker_Pain`), **hủy đòn đang tung**, sau 3 s tiếp tục.
* **Chết**: clip `Dead` 2,63 s, `Tanker_Die`, sau 2 s nổ `BomberExplotion 1`.
* Clip (30 fps): `Walk` 1,43 loop (bước chân ở 0,33 và 1,0 s), `Roar` 2,97, `Attack1` 4,8, `Attack2` 2,8, `Hit` 2,8, `Dead` 2,63.

### 3.4 Boss Chainsaw "Deathsaw" (`boss_zom_chainsaw`) — 30000 HP / 100 dmg, `isBoss=1`, pool `BossChainsaw`

* **Xuất hiện**: `WayPoints[0]` (5,9–7,3, z 44–46), LookAt, **chạy ngay (3,3 m/s, clip `run`)** — không roar, không cutscene trong gameplay (cutscene `CutSceneManager_ChainSaw 2` chỉ là asset; Timeline bị mất, không nơi nào gọi).
* **Đường**: 3 điểm, 43 m (≈ 13 s) tới P3 cách người chơi **6,1–6,4 m**; rồi quanh 3 **`AttackWayPoints`** ngang (−2,92, 5,60), (0,165, 6,07), (2,27, 5,14) (**4,9–5,7 m**).
* **Vòng lặp**: `Attack` (bốc ngẫu nhiên 4 đòn) → 50 % `Move` (đi bộ 1,5 m/s tới điểm khác) | 50 % `Idle` 3 s → `Attack`…
* **4 đòn** (damage 100 một lần, theo *timer* chứ không theo event clip): `leftright` 2,73 s (dmg ở 1,10 s, kết thúc 2,22 s), `updown` 3,23 s (1,28 / 3,07), `specialatk` 4,97 s (2,08 / 4,29), `halfcut` 9,13 s (3,28 / 9,04). Mỗi lần vào Attack snap yaw về người chơi một lần.
* **Choáng**: mỗi **180 phát trúng** (kể cả Gas) ⇒ `Hit` 3,01 s (clip `onhitbomb` + `Chainsaw_Roar`), hủy đòn.
* **Chết**: nổ đầu (`DeadEffect`), clip `headblow_diefront`, và **nổ Gas 10 000 bán kính 8 m** giết mọi bot trong 8 m (kể cả boss khác); ẩn sau 5 s.
* **Không có điểm yếu thật** (layer 6, hệ số 1). Âm thanh: 4 guid clip **không tồn tại** trong checkout ⇒ Studio phải dùng âm thay thế và báo.

### 3.5 Nắp cống & zombie trồi từ cống

* `SewerController` (nắp): **một timer 3 s** rồi bật nắp bay (lực 500, bán kính 20, 5 s, âm `Sewerblast_sfx` 2,22 s, hạt bụi + đá). **Không sinh zombie, không nổ khi bị bắn.**
* Zombie: `bot_zombie_nor_crawl_bikini` (xem 2.3) sinh ngay miệng cống ở **8 s và 16 s** (config), bất tử 4 s khi trồi lên.
* Vị trí: wwz02 (1,56, −0,08, 13,81), (7,61, −0,02, 25,20); Map6 (−2,93, −0,01, 17,34), (2,11, −0,01, 13,84).

## 4. Hành vi của WWZ gốc (map thật của Studio) — khác playable PLA

Studio dùng đường thật từ WWZ (17 map) nên các hành vi bên dưới (đã giải mã bởi agent đọc code WWZ, `wwz_terrain_behaviours_code.md`) là thứ có thể dựng tiếp. Điểm chung: bot = Behaviour Tree + `BF*` feature; zombie đi bằng **NavMesh + root motion**; hành vi quyết định bởi **tên list điểm** (`Run/Walk` → đi, `Jump` → nhảy, `Crawl/Climb/Slide` → bò/leo).

| Hành vi WWZ (StatId) | Cách chạy | Thời gian/số đo | Ghi chú |
|---|---|---|---|
| **Nhảy từ mái** `JumpMapHouse` (12) | `BFMoveJump`: parabol viết tay, **5 m/s ngang**, đỉnh cong **+1,5 m ở t = 0,4**, clip `JumpLoop_1/2` (1,07–1,17 s) → `JumpEnd_2` (1,07 s) | bay 0,53–0,84 s; đứng ≈ **1,75 s** sau đáp; **không** sát thương rơi, bụi, âm | chặng đi bộ trên mái → rìa → nhảy → đường; chết giữa không trung: xác vẫn trượt tới điểm đáp |
| **Bò từ gầm xe** `CrawlMapHouse` (13) | `BFMoveAlongPath` root motion, clip `CrawlStart` (1,5 s) → `Crawl` (loop) → `CrawlEnd` (8 s đứng dậy) | tốc độ bò **0,27 m/s**; 5–7 m ≈ 20 s | `OverrideMoveSpeedCrawl` không có tác dụng với prefab root-motion |
| **Ăn xác** `AnXac` | `BFWander` ngủ: `EatCorpse` (loop) → thức bằng `EatStandUp`; thức khi **người chơi bắn bất kỳ phát nào**, bị trúng, hoặc sau 30 s | thức 4,8 s | `XacChet`: nằm `IdleDead` → `Jiral2` 7,1 s |
| **Đứng yên / lững thững** `DungYen`, `VuaDiVuaDung` | ngủ đứng, bán kính đi quanh 2,5 m, thức như trên | — | `DiLungThung` không dùng |
| **Giả chết** `ChetDiSongLai` | máu ≤ 50 % ⇒ ngã bất động **14–15,5 s** một lần rồi bật dậy, tốc độ **+4** | — | 214 lần trong level thật |
| **Chó (Dog)** | rush `AttackPoints`; bản `StartJump` rơi 3,8–13,4 m | — | chó nổ cả khi bị bắn chết nhưng chỉ ≈ 1 sát thương |
| **Stinger bám tường** | `BFMoveJumpWall` 20 m/s, tắt collider khi bay (không bắn trúng được) | — | thứ tự route là suy đoán |
| **Cầu thang/dốc** | **không** có code/clip riêng: NavMesh đổi độ cao, cùng clip Walk/Run (Y theo agent, XZ theo root motion) | `agentClimb` 0,2–1,6 m, `agentSlope` 42–60° theo scene | cần chiếu Y lên mặt đường (xem 03/04) |
| **Leo hàng rào** `VuotRao` | clip leo tại chỗ ⇒ có thể kẹt; không level nào dùng | — | **không nên port** |

Sự thật đáng nhớ: trong **72 level Beachhead gốc chỉ dùng StatId 1–8** (các `Behaviour` XacChet / AnXac / DungYen / VuaDiVuaDung / ChetDiSongLai). Nhảy/bò/Licker/Stinger/Dog… là nội dung có sẵn trong map và code nhưng game gốc chưa gọi — Studio có thể là nơi đầu tiên dùng chúng.

## 5. Điều chưa chắc (ghi để người sau xác minh)

| # | Hạng mục | Mức |
|---|---|---|
| 1 | Hitbox thân Big Hand nằm trong FBX stripped (chưa giải) | trung bình |
| 2 | Layer collider của viên đạn máu Ogre (suy ra bắn được) | trung bình |
| 3 | Âm thanh Chainsaw (4 guid mất) | cao — phải dùng âm thay thế |
| 4 | `woman_mixTestClim`: Start 2,3 s < 1,87 + 1,35 s ⇒ `Nhay` bị cắt (chủ ý hay lỗi) | thấp (đã mô tả hành vi quan sát được) |
| 5 | `bot_zombie_nor_suit` thiếu `DeadExplosion` (có thể NullReference); prefab này không có trong wave nào | thấp |
| 6 | Clip `IdleDead` của xác WWZ không có trong `Assets`; `NavMesh.asset` chưa giải mã | trung bình |
| 7 | Hành vi khi bị stun/chết giữa lúc nhảy (WWZ) chỉ suy luận từ code | thấp |
