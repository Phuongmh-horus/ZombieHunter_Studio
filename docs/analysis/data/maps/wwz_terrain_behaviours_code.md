# WWZ — hành vi zombie phụ thuộc ĐỊA HÌNH: logic code + animation + effect

> Nguồn: `/mnt/DULIEU/GameGoc/WorldWarZ` (Unity 2022.3, YAML text, chỉ đọc). Quy ước: `S/` = `Assets/_Game/Scripts/`, `BT/` = `S/BehaviourTree/`, `F/` = `BT/Features/`, `R/` = `Assets/_Game/Resources/Bot/`, `AN/` = `Assets/_Game/AnimatorAndClip/Bots/Zombie/AnimZombie_Normal/`, `TREE/` = `Assets/BonsaiBehaviourTree-master/_WWZ/Trees/BotTrees/`. Trích dẫn `file:dòng`.
> Số liệu thời gian: FBX/anim của WWZ chạy **30 fps** (`m_SampleRate: 30` trong `.anim`; khung FBX lấy từ `clipAnimations` của `.meta`, giả định 30 fps cho FBX, CHƯA kiểm chứng riêng từng FBX) → giây = frame/30.
> Mã băm Animator (`StateHash`, tên param) trong prefab được giải bằng CRC32 của tên state/param trong các `.controller` (kiểm chứng: `Run`=1748754976, `JumpStart`=819769265 khớp `Animator.StringToHash`). Script giải mã nằm ở `/tmp/zh_scratch/terrain/` (ngoài dự án Unity).
> Ghi chú độ tin cậy: **[CODE]** đọc thẳng từ C#; **[ASSET]** đọc từ prefab/controller/anim YAML; **[SUY LUẬN]** suy từ code, chưa chạy thật; **[KHÔNG CHẮC]** thiếu dữ liệu.

---

## 0. Kết luận nhanh (đọc trước)

| # | Hành vi | Kết luận ngắn |
|---|---|---|
| 1 | **Cầu thang / đường dốc** | KHÔNG có code, animation hay OffMeshLink riêng. Zombie đi bằng `NavMeshAgent` (+ root motion của clip Walk/Run); độ cao `y` do NavMesh quyết định (`BotRootMotionAnimator.cs:50-52`). Cùng một clip Walk/Run cho mặt phẳng, bậc thang và dốc. |
| 2 | **Nhảy/rơi từ mái** (`JumpMapHouse`) | Không phải NavMesh, không phải off-mesh link: là **parabol viết tay** `BFMoveJump` (`F/BFMoveJump.cs:164-267`). Tốc độ ngang 5 m/s, đỉnh cong +1,5 m so với đường thẳng, dùng clip `JumpLoop_x` rồi `JumpEnd_2`. KHÔNG có sát thương rơi; chỉ "chết khi rơi" nếu bật `DieWhenJumping=true` (không bật ở mẫu nào). |
| 3 | **Leo lên** | Không có "leo lên từ cống" kiểu máy trạng thái riêng. Có 2 cơ chế: (a) `BFMoveAlongPath` route tên chứa `Crawl`/`Climb`/`Slide` (bò/leo hàng rào bằng root motion); (b) `BFMoveJumpWall` cho Stinger bám tường (nhảy tới `JumpKingPoints` cao). `ClimbPoint`/"Sewer"/"WallDestination" **không tồn tại** trong `S/` (grep rỗng). |
| 4 | **Crawl / Eater / Idle / Licker / Jumper / Dog / Suicide / Crasher** | Mỗi cái có mục riêng bên dưới (Phần 4–8). |
| 5 | **Level thật dùng gì?** | Trong 72 level Beachhead của `battle_data.bytes` CHỈ dùng StatId 1–8 và `Behaviour` ∈ {`XacChet`, `AnXac`, `DungYen`, `VuaDiVuaDung`, `ChetDiSongLai`} (đếm từ `docs/analysis/data/wwz_gameplay.json`). Jump/Crawl/Licker/Stinger/Dog... có StatId 12–24 nhưng **không level nào gọi** → là nội dung có sẵn trong map (nhà `JumpMapHouse`, `CrawlMapHouse`...) chưa dùng. |

---

## 1. Khung điều khiển chung (cần để hiểu mọi hành vi bên dưới)

### 1.1 Bot = Bonsai Behaviour Tree + "Feature" (BF*)

- Mỗi bot prefab (`R/Bot_Zombie_Normal.prefab`) có `BonsaiTreeComponent` trỏ tới cây (`TREE/ZombieNormal.asset`) và hàng chục `BF*` component (`BotBonsaiBridge.cs:21-250`). Cây chỉ gọi các feature; số liệu nằm trong prefab + `CustomAttributes`.
- Cây `ZombieNormal` (đã giải: `/tmp/zh_scratch/terrain/ZombieNormal.tree.txt`) gồm các nhánh song song `ParallelSelector`: (1) `IsDead → StopMove → Die(BFDieByGun)`; (2) `IsHitByShock` (điện giật, cooldown 4 s, anim `Shock 1/2`); (3) `CheckLostHealth` (stun khi 1 phát ≥ `DamageInstanceToStun`, anim `Stun` + `RandomStun`); (4) `CanPlayDead` → `PlayDead` (giả chết); (5) **nhánh chính**: `Sequence[SetKey CanStun=1, Inverter(IsSleeping), MoveOnARoute(MoveType=BFMoveDynamic, ListRouteName="Attack", LookAtTurret=0), Repeater[Attack(BFAttackMelee) → ResetAttackState → Wait 2.01 s]]`. [ASSET]
- Nghĩa là: zombie đang **ngủ/đứng yên** (`IsSleeping`) thì nhánh chính không chạy; hết ngủ → đi hết tuyến (`MoveOnARoute`) → đứng lại đánh liên tục, mỗi đòn cách nhau ≥ 2,01 s.

### 1.2 `Behaviour` → bộ thuộc tính (template trong prefab)

`BotSpawnTemplate` (`BT/BotSpawnTemplate.cs:26-37`) đổi tên `Behaviour` thành một dict thuộc tính (đã gộp vào `SpawnAttributes`, ưu tiên: `BotBonsaiBridge.cs:298-326`, `ConfigDataHelper.cs:5590-5624`). Giá trị thật đọc từ `R/Bot_Zombie_Normal.prefab` (component `BotSpawnTemplate`):

| `Behaviour` | Template → thuộc tính (giá trị thật) | Dùng ở level thật? |
|---|---|---|
| `ChetDiSongLai` | `CanPlayDead=true`, `TriggerPlayDeadHP=50`; + `OverrideSpawnPoint=SpawnPoints`, `OverrideSpawnPointIndex=-1` | CÓ (214 lần) |
| `XacChet` | `SleepWhenSpawn`, `SleepIdleChance 100`, `SleepIdleAnimation=IdleDead`, `WakeUpAnimation=Jiral2`, `OverrideSpawnPointIndex 0`, `SleepTime 30`, `StartupPose=Prone`, `UseNavMeshWhenSleep`, `WakeUpPose=0:Prone;0.45:Crouch;0.75:Stand` (+ cả template giả chết) | CÓ (46) |
| `AnXac` | `SleepWhenSpawn`, `SleepIdleChance 100`, `SleepIdleAnimation=EatCorpse`, `SleepIdleDuration -1`, `WakeUpAnimation=EatStandUp`, `OverrideSpawnPointIndex 0`, `SleepTime 30`, `SFXStartSleep=AnXac`, `StartupPose=Crouch`, `WakeUpPose=0:Crouch;0.66:Stand` (+ giả chết) | CÓ (92) |
| `DungYen` | `SleepWhenSpawn`, `SleepIdleChance 100`, `SleepIdleAnimation=IdleSleep`, `WakeUpAnimation=Idle`, `SleepTime 30`, `SleepIdleDuration 10`, `RandomRotationOnSleep`, `SkipWakeupAnim` (+ giả chết) | CÓ (48) |
| `DiLungThung` | `SleepWhenSpawn`, `SleepMoveChance 100`, `SleepMoveAnimation=Walk`, `SleepWanderRadius 2.5`, `SleepTime 30`, `StartupPose=Stand`, `SkipWakeupAnim` | không (0) |
| `VuaDiVuaDung` | `SleepIdleChance 50`, `SleepMoveChance 50`, `SleepIdleAnimation=IdleSleep`, `SleepWanderRadius 2.5`, `SleepTime 30`, `SleepIdleDuration 5`, `StartupPose=Stand`, `SkipWakeupAnim` | CÓ (120) |
| `NhayTuTrenCao` | `OverrideRouteAttackRoute="Walk;Jump;Attack"`, `OverrideHouse=JumpMapHouse`, `DieWhenJumping=false` | không |
| `ChuiTuGamXe` | `OverrideMoveSpeedCrawl=0.3`, `OverrideRouteAttackRoute="CrawlDestination;AttackRoutes1"`, `StartupPose=Prone` | không |
| `VuotRao` | `OverrideRouteAttackRoute="FenceEnterRun;FenceTopClimb;FenceExitJump;AttackPoints"`, `OverrideHouse=FencesHouse`, `OverrideMoveSpeedClimb=0.3`, `StartupPose=Stand` | không |

(Bảng StatId ↔ `CustomAttributes` ở `docs/analysis/data/wwz_gameplay.json: zombies`; ví dụ stat 12 = `JumpMapHouse` + route `BotDestinationsWalk;BotDestinationsEndJump;AttackPoints`, stat 13 = `CrawlMapHouse` + `BotDestinationsCrawl;AttackPoints` + `OverrideMoveSpeedCrawl 0.2`.)

### 1.3 Chọn nhà, điểm spawn, điểm dừng — `BotNetwork.UpdateHouse` [CODE]

`Network/BotNetwork.cs:813-903`:
1. **Nhà**: `OverrideHouse` (tên danh sách nhà trong `MapConfig.AllHouses`, vd `JumpMapHouse`); không có → `PVEMapHouses`, rồi `ZomMapHouse` (dòng 839-855). `OverrideHouseIndex` ≥0 → đúng nhà đó, âm hoặc ngoài khoảng → **ngẫu nhiên** (dòng 857-868). Nhà dùng cho cả điểm lẫn tuyến.
2. **Điểm xuất phát**: `OverrideSpawnPoint` = tên *danh sách điểm* trong nhà; `OverrideSpawnPointIndex` ≥0 → điểm thứ i, `-1` → **ngẫu nhiên một điểm** (`HorusExtensions.cs:422-434`); không có `OverrideSpawnPoint` → danh sách `SpawnPoint` (số ít) → `House.SpawnPoints` (dòng 876-895). Đặt `transform.position = pos`, rồi `localEulerAngles = House.LookPositions` nếu có (dòng 897-900).
3. **Tuyến**: `MoveOnARoute` (`BT/Tasks/MoveOnARoute.cs:27-90`) → `BFChooseDestination.GetListRouteAsData("Attack")` (`BFChooseDestination.cs:544-556`): nếu có thuộc tính tên chứa `OverrideRoute` + "Attack" (= `OverrideRouteAttackRoute`) thì tách `;` thành danh sách TÊN LIST ĐIỂM; mỗi list đóng góp **đúng 1 điểm** (`GetRoute(..., getAllPosition=false)` dòng 558-598: lần đầu ngẫu nhiên, các con sau của cùng nhà+list đi **vòng tròn tuần tự** `(idx+1)%n` theo bảng tĩnh `indexByHashCode`). Mặc định (không override) route tên "Attack" = **đúng 1 điểm** lấy từ một list có tên chứa "Attack" (thường `AttackPoints`; `GetListPoint3D` fallback `Contains`, `BFChooseDestination.cs:261-284`) ⇒ zombie đi **thẳng bằng NavMesh từ điểm spawn tới 1 điểm `AttackPoints`**; list `BotDestinations` chỉ được dùng khi chính `OverrideRouteAttackRoute` liệt kê nó. Trong `BotStats` chỉ stat 1 và 25 có `BotDestinations;AttackPoints`; stat 2–5, 16–17... **không** có route override (`wwz_gameplay.json: zombies`) và level thật cũng không thêm route (`attr` của 72 level chỉ gồm `OverrideSpawnPoint(Index)`, `OverrideHouse(Index)`, `Behaviour`, `TimeSpawn`, `AttackForm`). `TryGetValueSimilar` = khớp khóa chứa chuỗi tìm (`HorusExtensions.cs:92-108`).
4. **Điểm dừng đánh**: điểm cuối tuyến = một điểm của list `AttackPoints` (hoặc `OverrideAttackPoint`); xem 1.5.

### 1.4 Chọn "bộ di chuyển" theo TÊN list — `BFMoveDynamic` [CODE + ASSET]

`F/BFMoveDynamic.cs:75-98`: tên list điểm đang đi (`currentRouteName`) được so `Contains` với 3 bộ lọc trong prefab (`R/Bot_Zombie_Normal.prefab`, component `BFMoveDynamic`):

| Tên list chứa | Bộ di chuyển | Cơ chế |
|---|---|---|
| `Run`, `Walk` | `BFMoveRun` | NavMeshAgent + root motion (1.6) |
| `Jump` | `BFMoveJump` | parabol viết tay (Phần 3) |
| `Crawl`, `Climb`, `Slide` | `BFMoveAlongPath` | đi thẳng đoạn bằng root motion, anim vào/vòng/ra theo tên list (Phần 4) |
| (không khớp, vd `AttackPoints`) | thử `NavMesh.CalculatePath`: `PathComplete` → `BFMoveRun`, ngược lại → `BFMoveJump` | tự phát hiện "không có đường NavMesh thì nhảy" |

⇒ **Quy tắc đặt tên** quyết định hành vi: `BotDestinationsWalk` → đi; `BotDestinationsEndJump` → nhảy (chứa "Jump"); `BotDestinationsCrawl` → bò; `FenceTopClimb` → leo; `AttackPoints` → NavMesh nếu tới được, nếu không thì NHẢY thẳng tới điểm đó.

### 1.5 Dừng đánh người chơi [CODE]

- Không có "khoảng cách tới người chơi" để kích hoạt. Zombie đi tới điểm cuối tuyến (`BFMoveRun.DoneMove`: `agent.remainingDistance < 0.1`, `F/BFMoveRun.cs:278`; chế độ root-motion: `Distance < StopDistance(1)`, dòng 203-213), rồi `Attack` node chạy. Điểm cuối nằm sẵn quanh turret (khoảng 4–6 m; số đo ở `docs/analysis/data/maps/wwz_houses_survey.json`, vd `AttackPoints eyeDistH 4,0–6,0 m`).
- `BFAttackMelee.StartAttack` (`F/BFAttackMelee.cs:80-110`): xoay mặt về turret (`RotateTask` về `bridge.GetTurretPosition()`, tốc độ `turnSpeed 100°/s`), chọn clip ngẫu nhiên trong `AttackMoves`, đợi `ClipLength × NormalizedTimePoint` (0,967 s × 0,4 ≈ 0,39 s với `AttackLeft`), rồi gây sát thương trực tiếp (`TUtilities.ProcessBulletsHitNonRaycast(damage)`, **không raycast/va chạm**), phát `AudioShot`, đợi nốt clip. Sau đó cây `Wait 2.01 s` rồi đánh tiếp (`ZombieNormal.tree.txt`). Sát thương = `damageOnBot` của stat (50).
- Nếu bị chặn đường (không tới được điểm), `BFMoveRun.DoneMove` có cơ chế "kẹt": sau `tryToReachDestinationPenalty` hoặc đã gần turret < 7 m thì coi như tới (dòng 232-276), phát clip `RunStuck` (`Stuck_Idle` / `Attack_Idle_1/2`).

### 1.6 Di chuyển thường (`BFMoveRun`) và tốc độ [CODE + ASSET]

- Agent (prefab `Bot_Zombie_Normal`): `m_Speed 5`, `m_Acceleration 8`, `m_AngularSpeed 15`, `m_Radius 0,35`, `m_Height 2`, `m_AutoBraking 0` (`R/Bot_Zombie_Normal.prefab`, component NavMeshAgent). `BFMoveRun.LoadConfig` đặt `moveSpeed = stats.moveSpeed` (+ `OverrideMoveSpeed`/`runSpeed` nếu có) (`F/BFMoveRun.cs:136-169`); `agent.speed = moveSpeed` (dòng 371).
- Prefab đặt `UseRootMotionInChildAnimator=1` ⇒ model có `BotRootMotionAnimator` (prefab `Prefabs/Bot/Zom_Male.prefab`, `Animator.m_ApplyRootMotion=1`): mỗi `OnAnimatorMove`, XZ lấy từ root motion của clip, **Y giữ theo agent** (`BT/BotRootMotionAnimator.cs:44-57`). `moveSpeed` thực chất **chọn clip** qua param `MoveSpeed` (`BFMoveRun.cs:383-386`): blend `MoveSpeed` 1 → `Zombie_Walk_Forward_02/03/04` (random `WalkRandom`, 64/32/40 khung), 2 → `Zombie_Walk_Fast_Forward` (23 khung), 3 → `ZombieNormal_RunNew01/02` (18/22 khung) (`Zombie_Normal.controller`, state `Run`). [ASSET] Vận tốc mét/giây thật = root motion của clip. Đã đo bằng cách đọc FBX nhị phân của dự án bằng three `FBXLoader` (script `/tmp/zh_scratch/terrain/fbx_motion.mjs`, chỉ đọc), lấy chuyển dịch của node `Root` (hips không tịnh tiến ròng):

| Clip (state `Run`, param `MoveSpeed`) | Thời lượng vòng | Chuyển dịch / vòng | Tốc độ |
|---|---|---|---|
| `Zombie_Walk_Forward_02` (MoveSpeed 1, WalkRandom 0) | 2,13 s | 0,62 m | **0,29 m/s** |
| `Zombie_Walk_Forward_03` (WalkRandom 1) | 1,07 s | 0,61 m | **0,57 m/s** |
| `Zombie_Walk_Forward_04` (WalkRandom 2) | 1,33 s | 0,37 m | **0,28 m/s** |
| `Zombie_Walk_Fast_Forward` (MoveSpeed 2) | 0,77 s | 0,99 m (trục local Y của node `root`) | **1,29 m/s** |
| `ZombieNormal_RunNew01` (MoveSpeed 3, RunRandom 0) | 0,60 s | 1,88 m | **3,13 m/s** |
| `ZombieNormal_RunNew02` (RunRandom 1) | 0,73 s | 1,77 m | **2,42 m/s** |
| `ZombieNormal_Crawl_RootMotion` (đoạn Crawl) | 6,17 s | 1,68 m | **0,27 m/s** |

(khớp số `root.z` của cùng tên clip đã trích ở `zombie_clips.txt` của PLA; [SUY LUẬN] rằng Unity Humanoid cộng chuyển dịch của node `Root` vào root motion, chưa chạy thật.) Hệ quả: `moveSpeed` stat (1/2/…) **không phải mét/giây** mà là hệ số chọn clip (1 → bước chậm 0,3–0,6 m/s ngẫu nhiên theo `WalkRandom ∈ {0,1,2}`; 2 → 1,29 m/s; 3 → chạy 2,4–3,1 m/s, `RunRandom ∈ {0,1}`; giá trị giữa 2 ngưỡng blend các clip). Prefab đặt `RandomHashValue` = (0,3) cho `WalkRandom` và (0,2) cho `RunRandom` (`Bot_Zombie_Normal.prefab`, `BFMoveRun`); mỗi zombie bốc 1 lần lúc `PlayAnimRun` rồi giữ (`randomValueCacheStart`, `BFMoveRun.cs:415-427`). Chặn trên của agent: `m_Speed 5`. `BotArrayConfig.BotLevel.moveSpeed` (mức 1 = 2) ghi đè stat theo level (`01_WWZ_GAMEPLAY.md` mục 6) nên level đầu chạy `Walk_Fast` 1,29 m/s.

---

## 2. Zombie đi LÊN/XUỐNG cầu thang và đường dốc

**Kết luận**: không có code, clip, tham số Animator hay OffMeshLink riêng cho thang/dốc. Xác minh:
- `grep -rliE "stair|slope|OffMeshLink|NavMeshLink"` trong `S/` chỉ ra `BotManager.cs`, `UILineConnector.cs`, `EnemyAirDrop/FriendAirDrop` (không liên quan địa hình); không scene/prefab nào có component `OffMeshLink` (`grep "^--- !u!191"` rỗng trên mọi `.unity`/`.prefab`). `m_AutoTraverseOffMeshLink: 1` trên agent chỉ là mặc định của Unity. [CODE/ASSET]
- Zombie thường (`BFMoveRun`) = `NavMeshAgent` đi tới điểm; **XZ do root motion của clip Walk/Run, Y do agent** (`BT/BotRootMotionAnimator.cs:44-57`: `rootPosition.y = Agent.nextPosition.y`). Vì vậy lên/xuống bậc hoặc dốc chỉ là NavMesh đổi độ cao, **cùng một clip Walk/Run** (không có clip lên cầu thang, không nghiêng thân theo độ dốc; grep `IK` trong `BT/` rỗng nên không có IK chân trong cây hành vi). [CODE/ASSET]
- Khả năng đi được do **thông số bake NavMesh của từng scene** (`NavMeshSettings` trong `.unity`): 

| Scene | agentRadius | agentHeight | agentSlope (độ) | agentClimb (m) | ledgeDrop / maxJumpAcross |
|---|---|---|---|---|---|
| WWZ01 s1/s3 · s2 | 0,15 | 1 | 45 · 60 | 0,5 | 0 / 0 |
| WWZ02 s1 | 0,22 | 2 | 45 | 0,4 | 0,24 / 0,3 |
| WWZ02 s2 · s3 | 0,18 · 0,17 | 1,44 · 1,7 | 45 · 60 | 0,62 · 1,33 | 0 / 0 |
| WWZ03 s1–s3 | 0,1 | 3,09 | 42 | 1,19 | 0 / 0 |
| WWZ04 s1 · s2 · s3 | 0,07 · 0,1 · 0,1 | 1,52 · 2,45 · 0,86 | 60 | 1 · 0,99 · 0,43 | 0 / 0 |
| WWZ05 s1/s2 · s3 | 0,07 · 0,02 | 1,05 · 0,21 | 60 | 0,5 · 0,2 | 0 / 0 |
| WWZ06 s1 · s2 · s3 | 0,15 · 0,17 · 0,11 | 2,5 · 1,23 · 1,64 | 50 | 0,2 · 0,2 · 0,48 | 0 / 0 |
| WWZ07 s1 · s2/s3 | 0,1 | 3,16 · 2,45 | 60 | 1,6 · 0,99 | 0 / 0 |
| WWZ08 s1–s3 | 0,15 | 2,45 | 60 | 0,99 | 0 / 0 |

(trích từ `Assets/Map/Map WWZombie*/Scene/*.unity`, khối `NavMeshSettings`; chỉ WWZ02-s1 có `ledgeDropHeight>0`; tất cả map KHÔNG có off-mesh link thật.) Nghĩa là "bậc thang" là các bậc cao ≤ `agentClimb`, "dốc" ≤ `agentSlope`; bậc cao hơn ngưỡng này không có trên NavMesh nên route phải đi vòng hoặc dùng **nhảy** (mục 3).
- Dữ liệu tuyến có độ cao trong map (đo ở `docs/analysis/data/maps/wwz_houses_survey.json`): vd `wwz04_s1 ZomMapHouse House 1`: spawn thấp hơn điểm đánh 1,14–1,24 m, đi ~35 m rồi ~9,5 m (đi lên dần); `wwz01_s1` các tuyến `SpawnPoints>BotDestinations>AttackPoints` có chặng đầu **dy +2,71 m trên 8,8–11,4 m ngang** (hố/dốc, cờ `pit`); `wwz01_s2` chặng +3,04 m trên 3,8 m ngang. Tất cả vẫn là `BFMoveRun` + NavMesh. Đếm riêng cho các tuyến Zom/Dog/Crawl/BigHand/Ogre: 75 tuyến có cờ "climb" (`maxRise ≥ 1,5 m`) trong 24 scene.
- Tốc độ: không đổi theo độ dốc (không có tham số slope trong `BFMoveRun`). `agent.speed` là chặn trên; thực tế XZ theo clip. Khi đang lên dốc, tốc độ mặt phẳng = tốc độ clip, vì Y do agent chỉnh. [SUY LUẬN từ `OnAnimatorMove`]
- Đề xuất port (không phải từ Unity): chiếu Y của zombie lên mặt đường/dốc (A* trên bề mặt có độ cao); dùng clip Walk/Run hiện có; không cần clip riêng.

**Khoảng trống**: NavMesh thật (`NavMesh.asset`) là Detour nhị phân, chưa giải mã → không biết chính xác bậc thang nào nằm trong lưới.

---

## 3. Zombie NHẢY/RƠI XUỐNG TỪ MÁI NHÀ (`JumpMapHouse`)

### 3.1 Dữ liệu nhà và tuyến (từ scene) [ASSET]

- Nhà `JumpMapHouse` (nhiều nhà/scene: 1–14, số đo ở `wwz_houses_survey.json`) có list: `SpawnPoint` (điểm trên mái), `BotDestinationsWalk` (điểm rìa mái, CÙNG độ cao), `BotDestinationsEndJump` (điểm tiếp đất dưới mặt đường), `AttackPoints`. Stat 12 `Nhay_tu_tren_cao(Jump)`: `OverrideHouse=JumpMapHouse`, `OverrideSpawnPoint=SpawnPoint`, `OverrideRouteAttackRoute=BotDestinationsWalk;BotDestinationsEndJump;AttackPoints` (`wwz_gameplay.json`, StatId 12).
- Ví dụ thật (`wwz02_s1` JumpMapHouse House 0): spawn y 6,72–6,88 · đi bộ trên mái tới điểm y 6,57 (4,9 m) · **nhảy** từ y 6,57 tới y 0,04–0,07, chặng ngang 4,2 m, **rơi 6,54 m** · đi 40,5 m ngang tới AttackPoints (cách turret 4,0 m). House 1/2: spawn y 6,24; Walk 6,5–7,3 m; nhảy rơi **6,26 m** trên 2,6–2,7 m ngang. Mọi tuyến Jump đều có `fall: true`, `spawnAboveStop: true`.
- Chọn điểm (mục 1.3): mỗi list đóng góp 1 điểm, các con sau đi vòng tròn theo nhà+list.

### 3.2 Máy trạng thái (BT) [CODE]

`ZombieNormal` → `MoveOnARoute(BFMoveDynamic)` lần lượt qua 3 route: `BotDestinationsWalk` (tên chứa "Walk" → `BFMoveRun`), `BotDestinationsEndJump` (chứa "Jump" → **`BFMoveJump`**), `AttackPoints` (không khớp bộ lọc: `NavMesh.CalculatePath`; tới được → `BFMoveRun`; không → lại nhảy) (`F/BFMoveDynamic.cs:75-98`). `StartupPose` mặc định Stand; **không ẩn, không nằm**, nhìn theo `House.LookPositions` nếu có.

1. **Đi trên mái**: `BFMoveRun` như bình thường (mái có NavMesh riêng). Tốc độ = `moveSpeed` stat 12 = 1 → clip Walk (prefab/stat; xem 1.6).
2. **Chuẩn bị nhảy** (`BFMoveJump.JumpTask`, `F/BFMoveJump.cs:125-163`): tắt NavMeshAgent; vì `LookAtTurret=0` → `RotateTask` xoay về hướng điểm đáp, `turnSpeed 200°/s` (bỏ qua nếu lệch < 5° hoặc quãng nghiêng < 1 m: `BFMove.cs:170-213`), anim xoay = state `Run` (hash `AnimTurn` = `Run`), `waitAfterRotate = 0 ms`.
3. **Bay** (`Jump`, `BFMoveJump.cs:164-267`) — **không phải NavMesh, không phải off-mesh link, không có vật lý**: 
   - `jumpDuration = dh / jumpSpeedXZ`, `jumpSpeedXZ = 5` (m/s ngang) ⇒ chặng ngang 2,6–4,2 m → **0,53–0,84 s**.
   - Vị trí mỗi khung: `pos = Lerp(start, end, t)` rồi `pos.y += curve_JumpY(t) × jumpHeight`; `jumpHeight = max(jumpMaxHeightByDistance × dh, 1,5) + jumpMaxHeightAppend` với prefab `jumpMaxHeightByDistance = 0`, `Append = 0` ⇒ **luôn 1,5 m**. `curve_JumpY` (prefab): key (t=0,v=0), (t=0,4; v=1), (t=1; v=0) ⇒ đỉnh cung +1,5 m so với đường thẳng ở t=0,4. Nghĩa là quỹ đạo là **đường chéo thẳng từ rìa mái xuống đất cộng thêm một "bướu" cao 1,5 m** (không phải rơi tự do, không gia tốc).
   - Xoay trong không trung: `alignRotationRange` rỗng → nhánh `else`: giữ hướng, chỉ `Slerp` về tư thế thẳng đứng hệ số 0,1/khung (`BFMoveJump.cs:208-227`). Tắt bóng blob (`bridge.SetShadow(false)`), bật lại khi chạm đất.
   - Pose đặt `Jump` (PoseType 3).
4. **Clip bay** (prefab `SkipJumpStart = 1`, nên bỏ qua `JumpStart`): vào ngay state `JumpLoop` (`Animator.CrossFadeInFixedTime` 0,25 s) với `JumpRandom = Random.Range(2,4)` ∈ {2,3} (prefab `AnimRandomJumpRange=(2,4)`):
   - state `JumpLoop` = blend theo `JumpRandom`: 0,1 → `Fall_Loop` (20 khung=0,67 s, loop), **2 → `JumpLoop_1` (32 khung=1,07 s)**, **3 → `JumpLoop_2` (35 khung=1,17 s)** (`Zombie_Normal.controller`). 
   - **Tiếp đất**: khi còn `jumpEndAnimOffset = 160 ms` nữa tới đích → phát `JumpEnd` (crossfade 0,25 s). `JumpEnd` là blend 1D trên `JumpRandom` có ngưỡng 0/1 (`JumpEnd_1` 31 khung, `JumpEnd_2` 32 khung): với `JumpRandom` 2–3 vượt ngưỡng → **bị kẹp về `JumpEnd_2` (32 khung ≈ 1,07 s)** [SUY LUẬN về kẹp blend 1D]. Chuyển `JumpEnd → Idle` ở normalizedTime 0,934, fade 0,343 s.
5. **Sau chạm đất** (`BFMoveJump.cs:255-266`, `JumpTask:149-163`): đặt `transform.position = đích` (snap), quay hướng nhảy, `SetPose(Stand)`; chờ `max(0, remainClip − 0,16 s)`; **chờ thêm `waitAfterJump = 1000 ms`**; rồi `BFMoveRun` đi tiếp tới `AttackPoints`. Tổng đứng yên sau đáp ≈ 1,0 + 0,75 s ≈ **1,75 s** [SUY LUẬN: chưa chạy thật].
6. **Hiệu ứng/âm**: `eff_jumpeEnd` = null, `audioJumpStart/audioJumpEnd` = `None` trong prefab `Bot_Zombie_Normal` ⇒ **không bụi, không vũng, không âm tiếp đất** (code có hook `SoundManager.PlayInGameSFX(audioJumpEnd)` + `eff_jumpeEnd.Play()` nhưng prefab chưa gán). Camera shake: không có trong BFMoveJump. [ASSET]
7. **Sát thương rơi**: không có (grep `fallDamage|OnLand|landing` rỗng ngoài `DieWhenJumping`). [CODE]
8. **Chết khi rơi**: chỉ khi thuộc tính `DieWhenJumping = true` (`BFMoveJump.cs:103-105`; template `NhayTuTrenCao` đặt `false`; không level/stat nào bật → chưa dùng). Khi bật: `JumpRandom ∈ {0,1}` (prefab `AnimDieWhenJumpRange (0,2)` ghi đè param), nên state `JumpLoop` chọn **`Fall_Loop` của `ZombieNormal_Falling_DeathBack.fbx` (JumpRandom 0) hoặc của `ZombieNormal_Falling_DeathFront.fbx` (JumpRandom 1)**, mỗi cái 20 khung ≈ 0,67 s lặp; khi còn 160 ms tới đích gọi `BotTakeDamage(shooterIsPlayer=true, id=1, dmg=maxHP+1)` → chết (tính như người chơi giết, `BFMoveJump.cs:235-239`; không gọi JumpEnd). State `Die` với PoseType 3 (Jump) chọn clip **`Death` của `Falling_DeathBack.fbx` (28 khung ≈ 0,93 s) hoặc `Falling_DeathFront.fbx` (33 khung ≈ 1,1 s)** theo `JumpRandom` 0/1 (`Zombie_Normal.controller`, state `Die`). Hai FBX này là clip "Falling_DeathBack/Front" của game gốc. Chưa có chỗ rơi nào trong dữ liệu gốc dùng điều này (cờ tắt). [ASSET]

### 3.3 Bị bắn khi đang nhảy [CODE + SUY LUẬN]

- Bắn chết trên không: nhánh `IsDead → StopMove → Die(BFDieByGun)` chạy; `Die` phát clip `Die` theo `PoseType` hiện tại (đang là Jump → `Death`); `bridge.CancelTokenDie()` hủy token. Nhưng vòng bay dùng `UniTask.NextFrame(cancellationToken: bridge.GetCancellationTokenOnDestroy())` (token *destroy*, KHÔNG phải token chết) (`BFMoveJump.cs:253`) → **xác vẫn tiếp tục trượt theo parabol tới điểm đáp** rồi mới dừng; ngay khi đáp, `SetPose(Stand)` đổi PoseType 3→0 nên clip chết giữa chừng đổi sang nhánh `DieRandom` (`ZombieNormal_Fall01`/`Front_Dead`) [SUY LUẬN từ code, chưa chạy thật]. Việc "xác ngã đúng chỗ giữa không trung" KHÔNG xảy ra.
- Bắn trúng nhẹ: không có animation hit-react ngoài `Stun`. Stun = tích lũy sát thương > `DamageInstanceToStun` % **máu tối đa** (mặc định thuộc tính 30; `CheckLostHealth` chế độ `AccumulatedOnMaxHPPercent`, `BT/Conditions/CheckLostHealth.cs:55-65`; cây dùng `CheckLostHPBaseOn: 3`). Đính chính: "30" là **30% máu tối đa tích lũy**, không phải "30 sát thương một phát" như ghi ở `docs/analysis/01_WWZ_GAMEPLAY.md` mục 6. Khi đang bay mà stun kích hoạt: `PlayAnim Stun` chồng lên, nhưng `BFMoveJump` không override `StopMove` → vòng bay không dừng [SUY LUẬN]; clip Stun với PoseType 3 bị kẹp về `ZombieNormal_AnimCrawl_Dead` (85 khung) vì cây `Stun` chỉ có ngưỡng 0–2 [SUY LUẬN].
- Nhảy là "bất tử"? Không: collider vẫn bật (chỉ `BFMoveJumpWall` mới `TurnOffColliders`). Hitbox đi theo xương. [CODE]

### 3.4 Gợi ý để dựng lại trên Studio

| Thông số | Giá trị Unity |
|---|---|
| Điểm spawn | trên mái (`SpawnPoint`, y ≈ +6,2…6,9 m), ngẫu nhiên 1 trong 2 điểm |
| Tư thế lúc spawn | đứng (Stand), không ẩn |
| Chặng 1 | đi bộ tới điểm rìa mái (4,9–7,6 m) |
| Chặng 2 | nhảy 2,6–4,2 m ngang, rơi 6,3–6,5 m, 0,53–0,84 s, cung +1,5 m @ t=0,4 |
| Clip | `JumpLoop_1/2` (~1,1 s) → `JumpEnd_2` (~1,07 s) → Idle |
| Đứng sau đáp | ≈ 1,75 s |
| Chặng 3 | đi bộ tới `AttackPoints` (3,2–4 m trước turret) |
| Sát thương rơi / bụi / âm | không có |

---

## 4. Zombie LEO LÊN / BÒ (`BFMoveAlongPath`: Crawl, Climb, Slide) và "leo từ hầm"

### 4.0 Những thứ KHÔNG tồn tại trong WWZ (để khỏi tìm lại)

`grep -rniE "ClimbPoint|WallDestination|sewer|ZombNormalClimb|ClimbMH"` trên `S/` và trên mọi `.prefab/.unity/.asset/.controller` ⇒ **rỗng**. `ClimbPoint`, `ZombNormalClimbMHs`, `WallDestination`, `SewerController` thuộc dự án **PLA_ZombieHunter** (xem `docs/analysis/data/maps/special_zombies_code.md` mục 5 về nắp cống + zombie bò lên). WWZ chỉ có 3 thứ liên quan:
1. **Zombie sinh ở hố/chỗ thấp rồi đi lên dốc/bậc** = NavMesh thường (mục 2; vd `wwz01_s1` ZomMapHouse chặng đầu +2,71 m, `wwz01_s2` +3,04 m). Không clip leo.
2. **`BFMoveAlongPath`** (bò, leo hàng rào) — mục 4.1–4.3.
3. **`BFMoveJumpWall`** (Stinger nhảy lên tường/mái) — mục 7.

### 4.1 Crawl (bò từ gầm xe) — stat 13 `CrawlMapHouse` [CODE + ASSET]

- **Nhà/điểm** (`wwz_houses_survey.json`, vd `wwz02_s1` CrawlMapHouse House 0): `SpawnPoint` (2 điểm, y≈0,03, cách turret ~40 m: ở gầm xe), `BotDestinationsCrawl` (2 điểm, cách spawn 5,1–6,7 m ngang, cùng độ cao), `AttackPoints` (3 điểm cách turret 4,3–4,5 m). Mỗi list đóng góp 1 điểm (mục 1.3). Route stat 13: `BotDestinationsCrawl;AttackPoints`.
- **Chọn bộ di chuyển**: tên list `BotDestinationsCrawl` chứa "Crawl" → `BFMoveAlongPath` (`BFMoveDynamic.cs:75-84`); `AttackPoints` → NavMesh/`BFMoveRun`.
- **Tư thế ban đầu**: `StartupPose` mặc định Stand (`BFAnimatorController.cs:84-86`); template `ChuiTuGamXe` đặt `Prone`. Stat 13 không có `StartupPose` nên zombie **đứng** lúc spawn rồi `StartMoveTo` đặt `SetPose(Prone)` (route `Crawl`: `PoseType = 2`) (`F/BFMoveAlongPath.cs:42-50`). Hitbox/clip nằm đi theo PoseType (`Idle` pose 2 = `CrawlIdle` 137 khung ≈ 4,57 s loop).
- **Trình tự** (`MoveTask`, `BFMoveAlongPath.cs:52-118`):
  1. tắt NavMeshAgent; `RotateTask` về điểm bò (100°/s; clip `Turn` pose 2 = `ZombieNormal_AnimCrawl_2`);
  2. **chỉ ở điểm đầu của tuyến** (`isMiddlePointOfRoute=false`): phát `animEnter` = state `CrawlStart` (clip `ZombieNormal_AnimCrawl_2` đảo chiều, `m_Speed = -1`, 185 khung) và **đợi `ClipLength = 1,5 s`** (giá trị prefab, không phải độ dài clip 6,17 s);
  3. phát `animLoop` = state `Crawl` (`ZombieNormal_Crawl_RootMotion`, 185 khung = 6,17 s, loop, offset ngẫu nhiên);
  4. di chuyển: prefab `UseRootMotionInChildAnimator = 1` ⇒ nhánh root motion (`BFMoveAlongPath.cs:82-93`): mỗi khung `position = MoveTowards(position, rootMotion.OnAnimatorRootPosition, agent.speed·dt)`, xoay `Lerp(rot, LookRotation(dest−pos), angularSpeed(15)·dt)`; dừng khi quãng đã đi ≥ khoảng cách thẳng tới điểm. **Tốc độ = root motion của clip = 1,68 m / 6,17 s = 0,27 m/s** (đo bằng FBXLoader). Thuộc tính `OverrideMoveSpeedCrawl` (0,2 ở stat 13; 0,3 ở template `ChuiTuGamXe`) chỉ dùng ở nhánh KHÔNG root motion (`MoveSpeed`, dòng 66-72, 96-105); với prefab Normal (root motion bật) nó **không có tác dụng**, nhưng ý đồ thiết kế (0,2–0,3 m/s) khớp tốc độ clip 0,27.
  5. tới điểm cuối của list (`isLastPointOfRoute`, đặt từ `MoveOnARoute.cs:53-58` vì list chỉ có 1 điểm): phát `animEnd` = `CrawlEnd` (`ZombieNormal_AnimCrawl_2_to_Stand`, khung 401–675 = 9,13 s, bò → đứng dậy; code đợi `ClipLength = 8 s`), đặt param `PoseType = 0` (Stand) ngay sau khi phát; xong → `done`.
  6. rồi `AttackPoints`: `BFMoveRun` (đứng, đi bộ/chạy theo `moveSpeed`).
- **Thời gian điển hình**: bò 5–7 m ⇒ 18–25 s, + 1,5 s vào + 8 s đứng dậy + đi 15–36 m tới điểm đánh (0,3–1,3 m/s).
- **Bị bắn khi đang bò**: `Stun` với PoseType 2 → clip `ZombieNormal_AnimCrawl_Dead` (85 khung ≈ 2,8 s) (blend `PoseType`≥2 của state `Stun`); chết → `Die` PoseType 2 → cũng `ZombieNormal_AnimCrawl_Dead`. (`Zombie_Normal.controller`, states `Stun`, `Die`.) `CanStun` còn 1 nên tích lũy 30% máu tối đa cũng kích stun; `BFMoveAlongPath.StopMove` đặt `pause=true` (dừng MoveTowards ở nhánh không root motion) nhưng ở nhánh root motion `pause` không được kiểm → vẫn trượt theo clip [SUY LUẬN].
- **Dùng ở level thật?** Không (không level nào có StatId 13).

### 4.2 Leo hàng rào (`VuotRao` / `FencesHouse` / route `Climb`) [CODE + ASSET, ĐỘ TIN CẬY THẤP]

- Nhà `FencesHouse` (wwz01 s1: 2 nhà): `SpawnPoint` (y 0,02, cách ~60 m), `FenceEnterRun` (chân hàng rào y −0,04), `FenceTopClimb` (đỉnh hàng rào y **+1,66 m** hoặc **+2,56 m**, chỉ cách chân 0,5–0,6 m ngang), `FenceExitJump` (phía sau hàng rào, y +0,03 hoặc **−2,74 m**, cách 2,2–5 m ngang), `AttackPoints` (9 điểm, cách turret 4,5 m). Tuyến: `FenceEnterRun;FenceTopClimb;FenceExitJump;AttackPoints` (template `VuotRao`).
- Bộ di chuyển theo tên: `FenceEnterRun` ("Run") → chạy; `FenceTopClimb` ("Climb") → `BFMoveAlongPath` route `Climb` (PoseType 0; `animEnter` = `ClimbFenceStart` (clip `.anim` 6,17 s, `m_Speed -1`, đợi 1,5 s), `animLoop` = `ClimbFence` (clip `ClimbFenceIdle` 4,63 s loop), `animEnd` = `CrawlEnd`); `FenceExitJump` ("Jump") → `BFMoveJump` (parabol, mục 3); `AttackPoints` → NavMesh.
- **Vấn đề**: hai clip `ClimbFenceStart/Idle` là clip humanoid **tại chỗ**: `RootT.y` chỉ dao động 0,77–1,03 và không có `RootT.z` (đọc từ `AN/ClimbFence*.anim`, `m_FloatCurves`), nên chuyển dịch root motion gần như 0; trong khi tuyến cần leo lên 1,66–2,56 m. Với prefab `Bot_Zombie_Normal` (`BFMoveAlongPath.UseRootMotionInChildAnimator=1`), vòng `while(endPath==false)` có thể không bao giờ thoát [SUY LUẬN, chưa chạy]. Template `VuotRao` không thuộc level nào ⇒ nhiều khả năng đây là tính năng đang dựng dở. Thuộc tính `OverrideMoveSpeedClimb 0,3` cũng chỉ dùng ở nhánh không root motion. → **Không nên port theo hành vi này**; nếu cần tường/hàng rào: dùng cung nhảy mục 3 hoặc nội suy thẳng đứng.

### 4.3 "Leo từ hầm/cống"

Trong WWZ KHÔNG có cống/hầm sinh zombie. Điểm spawn thấp hơn mặt đường ở một số tuyến `ZomMapHouse` (cờ `pit`: spawn thấp 2,7–3 m ở `wwz01_s1/s2`, 4 map WWZ04/07/08...) chỉ là **chặng đầu đi dốc trên NavMesh** — cùng clip Walk, không anim leo, không điểm `ClimbPoint`, không thời gian chờ.

---

## 5. Eater / Idle / StaticAmbush / giả chết (`BFWander`, `BFPlayDead`)

Tất cả dùng một máy trạng thái **"ngủ → bị đánh thức → đi tuyến"** (`F/BFWander.cs`, `F/BFWakable.cs`), kích hoạt khi `SleepWhenSpawn` có trong thuộc tính (`BFWander.IsConfigSpawnSleep`, dòng 190-194). Nhánh chính của cây có `Inverter(IsSleeping)` nên chừng nào còn ngủ thì **không đi, không đánh**.

### 5.1 Máy trạng thái chung [CODE]

1. **Spawn** tại điểm (mục 1.3), `wanderCenter = vị trí spawn` (`BFWander.cs:163`). `LoadConfig` đọc thuộc tính template (mục 1.2) rồi gọi `StartSleep()` (dòng 164-167).
2. **Chuẩn bị** (`RotateBeforeSleep`, dòng 256-319): `LookTurretOnSleep` → quay mặt turret; `RandomRotationOnSleep` → xoay ngẫu nhiên quanh Y; bật/tắt NavMeshAgent theo `UseNavMeshWhenSleep`; nếu bật NavMesh: `Move(0.01 m ngẫu nhiên)` rồi **đợi 1000 ms** (để dính NavMesh). Nếu có `OverrideSpawnPoint` và không `RandomRotationOnSleep`: **quay mặt về điểm số 0 của chính list đó** trong 1 s (cứng mã: index 0 = xác chết, các con ăn xác nhìn vào nó).
3. **Vòng ngủ** (`SleepTask`, dòng 352-409): `SetPose(startupPose)`; `rd = Random.Range(-MoveChance, IdleChance)` (int): `rd>0` → **đứng**: `CrossFade(IdleAnimation, 0,35 s sau lần đầu, offset ngẫu nhiên)` chờ `IdleDuration` s (≤0 thì giữ mãi) rồi lặp; ngược lại → **đi lang thang**: điểm `wanderCenter + (hướng về tâm + dev·phải)·WanderRadius` snap NavMesh (bán kính dò `WanderRadius`), `BFMoveRun.StartMoveTo` tới đó (clip Walk/Run theo `moveSpeed` stat), tới nơi hoặc kẹt 3 s (vận tốc 0) thì chọn tiếp. Lưu ý lỗi mã: `WanderRadius` lấy mặc định `IdleChance` (100) khi thiếu `SleepWanderRadius` (`BFWander.cs:101-104`); mọi template có di chuyển đều đặt 2,5 nên không ảnh hưởng.
4. **Đánh thức** — có 3 nguồn (`BFWander.cs:206-240, 343-350`):
   - **Bất kỳ phát bắn nào của người chơi**: `Config.PlayerData.OnPlayerShoot` được gọi ở **cuối `PlayerShooter.FireBullet`** (`Battle/Local/PlayerShooter.cs:1098`), tức mỗi viên đạn, trúng hay trượt, trúng zombie nào cũng được ⇒ **mọi zombie đang ngủ trên bản đồ cùng thức** (`WaitAndWakeUp(afterShoot=true)`), cộng trễ ngẫu nhiên `Random(0, WakeUpAfterShootDelayOffset)` sau clip thức (prefab `0,5 s`, thuộc tính `WakeUpAfterShootDelay` ghi đè);
   - **bị trúng sát thương** (`OnGetDamage`) → `StartWakeUp(false)` (không trễ thêm);
   - **hết `SleepTime`** (template: 30 s) → `StartWakeUp(false)`.
5. **Thức** (`AnimateWakeUp`, dòng 419-443): tắt NavMesh; nếu `SkipWakeupAnim` thì chỉ `SetPose(Stand)`; ngược lại phát `WakeUpAnimation` (crossfade 0,5 s), đợi hết clip (`WakeUpDuration = remain`), đặt tư thế theo `WakeUpPose` (`SetPoseThisAnimation`: danh sách `normalized:pose`, vd `0:Crouch;0.66:Stand`); cuối cùng `RotateTask` quay về turret (100°/s) rồi `IsSleeping=false`. Từ đó nhánh chính chạy: đi `MoveOnARoute` tới `AttackPoints` rồi đánh (mục 1.5).
6. **Chết khi đang ngủ**: `IsDead` → `Die` bằng clip theo PoseType hiện tại (`Die` blend `PoseType`): 0 Stand → `ZombieNormal_Fall01` (82 khung ≈ 2,73 s) hoặc `Front_Dead` (75 khung = 2,5 s) theo `DieRandom ∈ {0,1}`; 1 Crouch → `Eat_Death` (36 khung = 1,2 s); 2 Prone → `ZombieNormal_AnimCrawl_Dead` (85 khung = 2,83 s). Có dissolve: đợi 3 s rồi dissolve 2 s (`BFDieByGun`, prefab `waitDissolve 3`, `_dissolveDuration 2`). Nổ (`DamageType.Explosion`) → state `DieExplosionBlendTree` theo hướng sát thương (clip `TPP_Bot_Death*`/`ZombieNormal_ExplosionDeath_fw`, `blowUpExplodeChance 100`, `blowUpExplodeDistance 3`).

### 5.2 Eater: `XacChet` (xác) + `AnXac` (con ăn xác) — StatId 7, 8; level thật có (46 + 92 lần) [CODE + ASSET]

- **Danh sách điểm**: list `SpawnPointsEatCorpse1/2` trong `ZomMapHouse` (số điểm: `wwz_houses_survey.json` "Eater (AnXac / XacChet) paths 10"). `OverrideSpawnPointIndex`: **0 = xác chết**, **>0 = con ăn xác** (ghi chú trong `WWZToolHowTo` của prefab: "index = 0: zombie không xoay mặt, index != 0: quay mặt về index 0"). Trong level thật: xác (`XacChet`, stat 3) ở index 0, con ăn (`AnXac`, stat 4) ở index 1 và 3 (vd world 0 level 0: `{"Behaviour":"AnXac","OverrideSpawnPointIndex":"1"}`, nhà 0/1).
- **Xác (`XacChet`)**: `StartupPose=Prone`, `SleepIdleAnimation=IdleDead` (state `IdleDead` `m_Speed 0,25`, **clip tham chiếu GUID `8cf8c8a9…` KHÔNG CÓ trong `Assets` [KHÔNG TÌM THẤY]** — bản chụp dự án thiếu clip này; ứng viên cùng thư mục: `AN/Corspe_Dead.fbx` 93 khung, KHÔNG được controller tham chiếu), `WakeUpAnimation=Jiral2` (clip `JiralToReborn`, `ZombieNormal_Reborn_2.fbx` khung 23–236 = 213 khung ≈ **7,1 s**, vừa giãy vừa bật dậy), `WakeUpPose = 0:Prone; 0,45:Crouch; 0,75:Stand` (nằm → ngồi ở 3,2 s → đứng ở 5,3 s), `SleepTime 30`, `UseNavMeshWhenSleep`. Vì cũng kế thừa template giả chết, xác còn có `CanPlayDead` (mục 5.4).
- **Con ăn xác (`AnXac`)**: `StartupPose=Crouch`, `SleepIdleAnimation=EatCorpse` (state `EatCorpse`: clip `Eat` 194 khung = 6,47 s loop; `SleepIdleDuration -1` = giữ vô hạn, một lần crossfade), âm `SFXStartSleep=AnXac` (lặp, ngừng khi thức), quay mặt vào điểm 0 trong 1 s, `WakeUpAnimation=EatStandUp` (clip `StandUp` khung 195–339 = 144 khung = **4,8 s**; transition ra Idle ở normalizedTime 0,807, fade 0,76 s), `WakeUpPose = 0:Crouch; 0,66:Stand`, `SleepTime 30`.
- **Thời điểm bật dậy**: khi người chơi bắn viên đầu tiên (mọi con cùng lúc) sau thêm 0–0,5 s (+ thời lượng clip thức 4,8–7,1 s); hoặc bị trúng; hoặc sau 30 s kể từ spawn. Sau đó đi tuyến thường (mặc định `ZomMapHouse`→ tuyến `BotDestinations;AttackPoints`) tới AttackPoints (`OverrideRouteAttackRoute` không đặt).
- **Điểm cần nhớ**: level thật không dùng StatId 7/8 mà dùng stat 3/4 (zombie thường, PowerRating 8) kèm thuộc tính `Behaviour` (`XacChet` / `AnXac`) và `OverrideSpawnPoint`/`Index` ngay trong `BotStatConfig.CustomAttributes` (`wwz_gameplay.json: worlds[].levels[].rounds[].spawns[].attr`); template được `ConfigDataHelper.GetCustomAttributesFromBehaviour` mở rộng lúc spawn (`ConfigDataHelper.cs:5590-5624`). Việc xác/ăn xác có tính vào `BotKilled` hay không: chưa kiểm [KHÔNG CHẮC].

### 5.3 Đứng yên / đứng-đi (`DungYen`, `VuaDiVuaDung`, `DiLungThung`) — StatId 9, 10, 11; level thật có `DungYen` 48, `VuaDiVuaDung` 120 [CODE]

| Behaviour | IdleChance / MoveChance | Idle | Di chuyển | Thức |
|---|---|---|---|---|
| `DungYen` | 100 / −1 (luôn đứng) | clip `IdleSleep` (= `ZombieNormal_New_Idle`, 236 khung ≈ 7,9 s, loop), `SleepIdleDuration 10` (vòng lặp), xoay ngẫu nhiên khi spawn | không | `SkipWakeupAnim` (không clip thức, thẳng Stand) |
| `VuaDiVuaDung` | 50 / 50 (mỗi vòng: nửa đứng 5 s, nửa đi lang thang) | `IdleSleep` 5 s | tới điểm cách tâm ≤ 2,5 m bằng `BFMoveRun` | `SkipWakeupAnim` |
| `DiLungThung` | −1 / 100 (luôn đi) | – | như trên | `SkipWakeupAnim` |

- Cả ba đều **không** chờ đúng "khoảng cách tới người chơi": chỉ thức khi bị bắn/trúng hoặc hết 30 s. Khi thức: `SetPose(Stand)` ngay, quay về turret, rồi đi tuyến.
- StaticAmbush (đứng im rồi bật dậy) trong WWZ **không có tên riêng**; hành vi tương đương = `DungYen`/`VuaDiVuaDung` + `SleepWhenSpawn`.

### 5.4 Giả chết "Chết đi sống lại" (`ChetDiSongLai`, StatId 6; level thật 214 lần) [CODE + ASSET]

- **Kích hoạt** (`BFPlayDead.CanPlayDead`, `F/BFPlayDead.cs:136-142`; cây nhánh `CanPlayDead`): `CanPlayDead=true` trong thuộc tính + **máu còn ≤ `TriggerPlayDeadHP` = 50%** (`100 − lostHealthPercent ≤ 50`) + sát thương cuối KHÔNG phải nổ. Nút điều kiện chỉ chạy **một lần** mỗi zombie (`CanPlayDead._isExecuted`, `BT/Conditions/CanPlayDead.cs:24-34`).
- **Chuỗi** (`BFPlayDead.PlayDead`, dòng 78-126 + `BT/Tasks/PlayDead.cs`): `SetKey CanStun=0`, ngắt các nhánh khác, hủy/đặt lại token (`CancelTokenDie` + `CreateCancellationTokenLink`), rồi:
  1. phát clip chết ngẫu nhiên (chỉ số `i ∈ {0,1}`): `PlayDead1` (`Dead` của `ZombieNormal_Reborn.fbx`, khung 0–57 = **1,9 s**) hoặc `PlayDead2` (`ZombieNormal_Fall01`, 82 khung = **2,73 s**); nếu đang Prone dùng `DieAnimation()` mặc định; đợi hết clip;
  2. `SetPose(Prone)`, **nằm yên `duration = 5 s`** (hitbox vẫn bắn được; bắn chết thì chết thật qua nhánh `IsDead`);
  3. đứng dậy: `Jiral1` (clip `Jiral`, `ZombieNormal_Reborn.fbx` khung 57–291 = 234 khung ≈ **7,8 s**) nếu `i=0`, `Jiral2` (213 khung ≈ **7,1 s**) nếu `i=1`; `animRebornPose`: 0 → Prone, 0,45 → Crouch, 0,75 → Stand; đợi hết clip;
  4. cộng chỉ số: `moveSpeed += 4` (prefab: `statsMultiplier=0`, `health 0`, `moveSpeed 4`, `armor* 0`, `damage 0`), gọi `bridge.UpdateConfig` ⇒ sau hồi sinh tốc độ ≥ 3 ⇒ clip **chạy** (`RunNew01/02`, 2,4–3,1 m/s) thay vì đi bộ; bật NavMesh, bật lại hạt hiệu ứng, `IsDone`.
  Tổng thời gian đứng yên ≈ 1,9–2,73 + 5 + 7,1–7,8 ≈ **14–15,5 s**.
- Máu: không hồi (health +0). Giữ nguyên máu còn lại (≤ 50%).

---

## 6. Licker (lưỡi) và Jumper (vồ) — `Bot_Jumper`, cây `JumperAndLicker`, StatId 14/15, nhà `LickerHouse`

Không level thật nào dùng (StatId 14/15 không xuất hiện). Khung hành vi vẫn có đủ, nên ghi lại.

### 6.1 Cấu hình [ASSET]

- Prefab `R/Bot_Jumper.prefab` (cây `TREE/JumperAndLicker.asset`; đã giải ở `/tmp/zh_scratch/terrain/JL.tree.txt`). Template `Behaviour`: `Licker` → `AttackForm=Lick`, `OverrideAttackPoint=AttackPointLick`, `ModelIndexToLoad=0`, `OverrideHouse=LickerHouse`, `OverrideHouseIndex=-1`; `Jumper` → `AttackForm=JumpClaw`, `OverrideAttackPoint=AttackPointJumpClaw`, `ModelIndexToLoad=1`, `LickerHouse`.
- Stat: HP 110, `moveSpeed 0` (⇒ `BFMoveRun` bốc ngẫu nhiên 1/1,5/2 m/s: `BFMoveRun.cs:142`, `GetRandomMoveSpeed` dòng 131-134; prefab `UseRootMotion=0` nên **tốc độ = `agent.speed`**), PowerRating 15. NavMeshAgent prefab **tắt sẵn** (`m_Enabled 0`), `m_Speed 5`, `m_AngularSpeed 240`, `m_Radius 0,5`.
- Bộ lọc `BFMoveDynamic`: `Run` → chạy, `Jump` → nhảy, **không có Crawl/Climb**. Tên list `BotDestination` / `AttackPointLick` không khớp ⇒ tự dò NavMesh (`PathComplete` → chạy, không → nhảy) (`BFMoveDynamic.cs:88-97`); quyết định 1 lần cho cả route (`activeMover` chỉ reset khi `SetStartNewRoute`).

### 6.2 Dữ liệu nhà (`wwz_houses_survey.json`, vd `wwz02_s1` LickerHouse House 0)

`SpawnPoint` (2 điểm: **y 6,75 trên mái** và **y −4,18 dưới hố**, cách turret 40–52 m), `BotDestination1` / `BotDestination2` (mỗi list 3 điểm mặt đường, 17–30 m), `AttackPointLick` (3 điểm, 11–16,5 m, **y −0,02…2,09**: trên chướng ngại), `AttackPointJumpClaw` (2 điểm, ~12,8 m), `AttackJumpPoint` (2 điểm, **5,9 m** trước turret). Chênh cao spawn → đích đến 6,3–6,8 m ⇒ đoạn đầu thường là **nhảy** (không có đường NavMesh).

### 6.3 Máy trạng thái (BT) [CODE]

1. `SetKey CanStun=0`; `MoveOnARoute(BFMoveDynamic, ListRouteName="BotDestination", getSingleRoute=1)`: `GetRouteData` → `GetRoute(…, getAllPosition=true)` (`BFChooseDestination.cs:600-622, 558-598`): chọn NGẪU NHIÊN một list có tên chứa "BotDestination" (1 hoặc 2) và đi **qua cả 3 điểm** của list đó.
2. Vòng vô hạn: `MoveToNextAttackPoint(type Random, chooseFromList=1)` → điểm ngẫu nhiên trong list có tên chứa `OverrideAttackPoint` (`AttackPointLick` hoặc `AttackPointJumpClaw`) (`BFChooseDestination.cs:479-505`). Sau đó **3 lần "đổi chỗ" với xác suất 0,5 / 0,25 / 0,125** (mỗi lần lại `MoveToNextAttackPoint` ngẫu nhiên) — tức trung bình đổi vị trí ~0,9 lần.
3. `SetKey CanStun=1`; `RotateToTurret` (state `JumpTurn`, theo thời lượng clip); **Roar**: `PlayAudio Roar` + `PlayAnim Roar` (`RoarRandom ∈ {0,1}`, chờ 2 s); rồi tấn công theo `AttackForm`:
   - **Lick** → `BFAttackLick` (`F/BFAttackLick.cs:64-135`): quay về turret (clip turn), **đợi 500 ms**, crossfade clip bắt đầu lè lưỡi (0,15 s), **đợi 1000 ms** (`tongueLickEnableFixMilliSeconds`), rồi lưỡi (một `CableComponent`) phóng tới vị trí turret trong `attackAnimDuration(1,3333 s) × attackPointNormalized(0,9) = 1,2 s` theo `curve_tonguePosition`; **chạm = gây sát thương ngay** (`ProcessBulletsHitNonRaycast`, không raycast) + hiệu ứng toàn màn hình `HitLick` + âm `LickHit`; thu lưỡi `1,3333 − 1,2` ≈ 0,13 s (clip `animEnd`); đợi thêm **1000 ms**. Sát thương xảy ra sau 0,5 + 1,0 + 1,2 = **2,7 s** kể từ khi xoay xong; tổng ≈ 0,5 + 1,0 + 1,2 + 0,13 + 1,0 ≈ **3,8 s** + Roar 2 s ⇒ chu kỳ ≈ 6 s. Sát thương = `damageOnBot` của stat (prefab ghi 5 nhưng `BFAttack.LoadConfig` ghi đè bằng stat, `BFAttack.cs:84`).
   - **JumpClaw** → `BFAttackJumpClaw` (`F/BFAttackJumpClaw.cs:80-124`): chọn `AttackJumpPoint` gần nhất (list `AttackJumpPoint`, 5,9 m trước turret), `targetOffset = 0` ⇒ nhảy thẳng tới điểm đó bằng **`BFMoveJump.Jump`** (Bot_Jumper: `jumpSpeedXZ 10`, đỉnh = `max(0,12·dh, 1,5)` m, `delayJumpAnim 50 ms`, `jumpEndAnimOffset 200 ms` (override clip hạ cánh 0,3–0,4 s), có âm `JumpStart/JumpEnd` + **hạt bụi `eff_jumpeEnd`** khi tiếp đất — **khác zombie thường (không có)**); `AttackDataIndex = −1` ⇒ ngẫu nhiên trong 3 kiểu: (0) `AttackClawRight` (1,267 s, điểm đánh 0,75, hiệu ứng `HitRight`), (1) `AttackClaw` (hiệu ứng `HitLeft`), (2) **không clip, đánh ngay lúc đáp** (hiệu ứng `HitTop`, bật lên mặt); damage ở `attackPointNormalized(0,8) × 1,267 = 1,01 s` sau khi vào clip (kiểu 2 không clip: `oneAttackDuration 2 s`, trúng ngay lúc đáp, đợi 0,4 s), rồi đợi nốt 0,25 s; bị stun (`IsStun`) trước khi trúng thì hủy sát thương.
4. `SetKey CanStun=0`, `ResetAttackState`, `ResetMoveState`; lặp.
- **Bị bắn**: `IsHitByGun` → khi `CanStun=1` (chỉ lúc đang roar/tấn công) và tích lũy > 30% máu tối đa → `Stun` (clip `Stun`, `UseAnimationDuration`), nếu đang nhảy vồ (state `JumpStart/JumpLoop/JumpEnd/JumpEndAttack`) thì phát `Fall` (rơi, ngã) thay vì Stun rồi `ResetAttackState`. Nhờ vậy zombie vồ bị bắn giữa không trung sẽ **rơi/ngã** (clip `Fall`), không đứng dậy cho tới hết stun. [ASSET]

### 6.4 Bảng nhanh

| | Licker | Jumper |
|---|---|---|
| Spawn | `SpawnPoint` (mái +6,75 m hoặc hố −4,18 m) | như Licker |
| Dừng đánh | `AttackPointLick` (11–16,5 m, có thể trên vật cao) | `AttackPointJumpClaw` (12,8 m) rồi nhảy vào `AttackJumpPoint` (5,9 m) |
| Đòn | lưỡi: ~3,8 s/đòn, damage ở 2,7 s sau khi xoay | vồ + vuốt: hạ cánh → 1,01 s → damage |
| Hiệu ứng | `HitLick` toàn màn hình + `LickHit` | `HitRight/HitLeft/HitTop` + `ClawHit`, bụi lúc đáp |

---

## 7. Stinger (nhện bám tường) — `BFMoveJumpWall`, StatId 24, nhà `StingerMapHouse`

Cây `TREE/Bot_Stinger.asset` (đã giải: `/tmp/zh_scratch/terrain/Stinger.tree.txt`). Không level thật nào dùng. Đây là cơ chế **"nhảy lên tường/mái, bám và bắn"**, gần nhất với yêu cầu "bám tường" trong WWZ.

### 7.1 Dữ liệu nhà (`wwz02_s1` StingerMapHouse House 1) [ASSET]

`SpawnPoints` (3 điểm: **y −5,33 dưới hố**, −0,03, −0,05; cách turret 40–54 m), `JumpKingPoints` (2 điểm trên tường/mái **y 8,18–8,85**, cách spawn +8,2…+14,2 m cao, 13,6 m ngang), `AttackPoints` (3 điểm y≈−0,04, cách turret 9,5–11 m), `HidePoints` (3 điểm trùng nhau, 26,8 m). `BFChooseDestination.hasJumPoint = 1` (đọc `JumpKingPoints`/`HidePoints`, `BFChooseDestination.cs:214-224`).

### 7.2 Máy trạng thái [CODE + ASSET]

1. Đi bộ tới `AttackPoints` (điểm kế tiếp, vòng tròn) bằng `BFMoveWalk` (root motion, `MoveSpeed 1`, `StopDistance 0,2`; clip `Zom_Stinger_Walk` 24 khung loop), quay về turret, **tấn công** (`BFAttackSpider` kiểu 0, clip `Zom_Stinger_Attack` 18 khung = 0,6 s), rồi `Zom_Stinger_Idle` 1 s.
2. Vòng vô hạn, `RandomSelector` (chọn 1 trong 2):
   - **A — nhảy lên tường**: `MoveToNextAttackPoint(BFMoveJumpWall, type JumpPoint, waitAfterJump 500)` → điểm kế tiếp của `JumpKingPoints` (`GetNextJumpPoint`, vòng tròn). Quay theo trái/phải so với người chơi (`IsLeftToPlayer`): clip `Zom_Stinger_TurnWall(_Left)` 30 khung (1,2 s) + `RotateAxis` −17°/−23° quanh Y; `RotatePartWithAnim`; **3 lần** tấn công từ tường (`BFAttackSpider` kiểu 2 `Zom_Stinger_Attack_Wall_Left` hoặc kiểu 1 `Zom_Stinger_Attack_Wall`/`_WallEnd` 18 khung) xen `Zom_Stinger_Idle_Wall(_Left)` 60 khung; rồi idle tường 1,8 s.
   - **B — nhảy xuống đất**: `BFMoveJumpWall` tới `AttackPoints` kế tiếp (`waitAfterJump 1000`), 3 lần tấn công kiểu 0, idle `2 ± 1,8 s`.
3. **Chết**: `IsDieByConfig dieType 1`: nếu `y − turretY > 0,5` (đang trên tường) → `Zom_Stinger_Death_Wall` (47 khung) **song song `MoveDown`** (rơi thẳng đứng: vận tốc đầu 5 m/s, gia tốc +7 m/s², đến khi `y ≤ turretY + 0,5`; `BT/Tasks/MoveDown.cs`), 2,2 s; nếu ở dưới đất → `Zom_Stinger_Death` (66 khung = 2,2 s). `dieType 2` (cấu hình riêng, không biết level nào đặt): nhảy tới `HidePoint`, hét `Zom_Stinger_Scream` (66 khung) rồi đi tới `HidePoint(1)` và biến mất (`HideDeadBot`).

### 7.3 Cú nhảy `BFMoveJumpWall` (khác `BFMoveJump`) [CODE + ASSET]

Cấu hình `Bot_Stinger.prefab`: `jumpSpeedXZ 20`, `jumpMaxHeightByDistance 0,18`, `jumpMaxHeightAppend 0`, `turnSpeed 230`, `delayJumpAnim 500 ms`, `jumpEndAnimOffset 900 ms`, `hasJumpWall 1`, `animJumpStart = Zom_Stinger_Jump` (60 khung loop), `animJumpStartWall = Zom_Stinger_Jump_Wall` (45 khung = 1,5 s), `animJumpTimeStopDurationNormalize 0,43`, `animJumpWallTimeStopDurationNormalize 0,63`, `mask = Default (bit 1)`, không âm/hạt.
- **Điểm đáp là tường** khi `destination.y − turret.y > 2,5` (`BFMoveJumpWall.cs:198`): phát `Jump_Wall`, rồi **dừng cả Animator giữa không trung** (`_animator.enabled=false` khi hết thời gian clip dự tính **và** còn > 3,5 m tới đích), bật lại và `CrossFade` về thời điểm chuẩn hóa 0,63 của clip khi còn < 2 m (khớp tư thế chạm tường) (`BFMoveJumpWall.cs:262-287`). Cung nhảy cùng công thức `Lerp + curve_JumpY × jumpHeight`, `jumpHeight = max(0,18·dh, 1,5)`; tốc độ ngang 20 m/s ⇒ nhảy 13,6 m chỉ mất **0,68 s**.
- **Xoay theo tường**: bắn `Physics.Raycast` từ điểm đáp theo hướng nhảy, 2,5 m, mask Default; `normal = −hit.normal`; quay `Slerp(rot, LookRotation(normal), dt·2)` suốt cú nhảy (đặt cứng ở cuối) → zombie quay lưng/mặt áp vào tường (`BFMoveJumpWall.cs:347-384`; không tìm thấy tường → dò `OverlapSphere` 2,5 m).
- **Collider**: `TurnOffColliders()` **ngay khi bắt đầu nhảy** (`StartMoveTo`, dòng 121-125) và `TurnOnColliders()` khi đáp (dòng 339-343) ⇒ **không thể bắn trúng Stinger khi nó đang bay**.
- Sau đáp: `waitAfterJump` (do task đặt: 500 ms với A, 1000 ms với B).

---

## 8. Dog + Suicide (chó, chó tự sát) — `Bot_Dog_Mix`, cây `GiaMinh/BonsaiTree/M_Bot_Dog_2.asset`, StatId 16 và 17

Lưu ý: tên "CombatPoint" trong WWZ chỉ là **điểm sức mạnh phụ kiện** (`AccessoryInfoPanel.cs:194`, `C_LProfile.cs:1365`), không liên quan chó/địa hình. (Cây đúng của chó là `M_Bot_Dog_2.asset`, KHÔNG phải `ZomDog.asset`; prefab `Bot_Dog_Mix` không có `BFMoveRun/BFMoveWalk`.)

### 8.1 Cấu hình [ASSET]

HP 110, `moveSpeed 4`, `damageOnBot 50`; stat 17 thêm `AttackForm=Suicide`. Cả hai: `OverrideHouse=ZomMapHouse`, `OverrideSpawnPoint=SpawnPoints(50m)`, `OverrideHouseIndex=0`: spawn tại **một điểm ngẫu nhiên của list `SpawnPoints(50m)`** (vành cách turret ~50 m; xem 1.3). Di chuyển: `BFMoveFlock` (`R/Bot_Dog_Mix.prefab`: `UseRootMotion 1`, `MoveSpeed 5`, `SteeringSpeed 220`, **`StopDistance 6`**, `_reachDistance 3`, tránh nhau theo bầy: `viewingDistance 3`, `fieldOfView 160`, `distanceStartCheck 14`) trên NavMesh. Clip chạy `Running.anim` 0,367 s loop với `m_Speed 0,8` (state `Run 0`). NavMeshAgent `speed` được `BFMoveFlock` đặt từ `MoveSpeed`.

### 8.2 Máy trạng thái [CODE]

1. Đặt hình thức (`AttackForm` Suicide/Default → bật mesh/thuốc nổ `BFChangeFormVisual`).
2. **Nhảy từ mái** (chó cũng có): nếu `y_chó − y_turret > 5 m` (`IsHigherThanPlayer`, `acceptHeight 5`) → `MoveToPoint(BFMoveFlock, "StartJump", Nearest, SetMoveOnce=1)` (trả `Success` ngay khi đặt đích, không đợi tới nơi) rồi `JumpForward(jumpDistance 10)`: điểm đáp = `NavMesh.SamplePosition(vị trí + forward·10, bán kính dò 10)` (`BFMoveJump.GetJumpPos`, dòng 269-280), nhảy bằng `BFMoveJump` cấu hình chó (`jumpSpeedXZ 10`, `jumpMaxHeightByDistance 0,1`, đỉnh `max(1 m·…, 1,5)`, `jumpEndAnimOffset 150 ms`, clip `Jump` 1,5 s, **không âm, không hạt**). Dữ liệu: nhà `DogMapHouse` (wwz05–08) có list `StartJump`; ví dụ cờ `Fall` 4–12 tuyến trong `wwz05_s1`. (StatId 16/17 dùng `ZomMapHouse` nên thực tế không chạy nhánh này trong level hiện tại.)
3. **Lao vào turret**: `FlockMove` (`MDuc/Bonsai/FlockMove.cs`): đích = `GetTurretPosition()` lệch ngang ngẫu nhiên `±2 m` (trục X thế giới); xong khi `Distance ≤ StopDistance (6 m)` (`BFMoveFlock.DoneMove`, dòng 437-440). Không có khái niệm "AttackPoints" cho chó.
4. **Đến nơi** (`StopMove`):
   - **Chó thường**: `Wait 0,3 ± 0,3 s` (+ âm `Attack1/2`) rồi `BFAttackPlayer`: xoay về turret (200°/s), clip cắn ngẫu nhiên, **damage ở `0,5 × 1,1 s = 0,55 s`** (`oneAttackDuration 1,1`, `attackPointNormalized 0,5`), chu kỳ ≈ 1,1 s + chờ ngẫu nhiên; lặp mãi.
   - **Chó tự sát (`Suicide`)**: `Die(BFDieDamageExplode)` ngay khi tới nơi: nổ: hiệu ứng `ZomdogExplotion` (spawn tại vị trí chó); cờ rung camera `isShakeCamera` (`maxDistanceShake 10`, `scaleShakeViolence 2`) chỉ đi vào `ExplosionData` của nhánh `isDamageOtherBots` (tắt ở prefab chó) nên **không rung** [CODE]; **gây sát thương người chơi bằng `TUtilities.ProcessBulletsHitNonRaycast(botNet, explosionDamage)`** với `explosionDamage` đọc từ thuộc tính stat (stat 17 không có) ⇒ prefab 0 ⇒ hàm tính `dmg = Random(min·0, max·0) = 0`, rồi `Max(1, dmg − giảm sát thương turret)` ⇒ **chỉ ~1 sát thương** trừ khi `BotArrayConfig.BotLevel` ghi `explosionDamage` (cột có trong bảng, mức 1 = 20) [KHÔNG CHẮC cách ghép]. Sau nổ chó tự giết (`BotTakeDamage(true,1,maxHP+2)`, tính 1 kill).
   - Cây cũ `TREE/ZomDog.asset` (không gắn vào prefab) dùng `IsInAttackRange(10)` (khoảng cách ngang tới turret < 10 m, `BT/Conditions/IsInAttackRange.cs`); cây đang dùng `M_Bot_Dog_2` KHÔNG có điều kiện này: nổ/cắn xảy ra khi `FlockMove` xong (≤ 6 m).
   - `BFDieDamageExplode.Explosion` **không kiểm khoảng cách tới người chơi** (`BFDieDamageExplode.cs:150-168`): chó tự sát bị bắn chết ở xa vẫn gọi `ProcessBulletsHitNonRaycast` (≈1 sát thương như trên) [CODE].
5. Bị bắn: `Stun` clip `Hit` (22 khung = 0,73 s) với đạn; `Explosion_Hit` (77 khung = 2,57 s) với nổ (`CheckLostHPBaseOn: 0` = theo % máu hiện tại, `BFHittable.damagePercenetInstanceToStun 10` → cứ 10% máu mất thì stun lại); chó tự sát bị bắn chết → `Die(BFDieDamageExplode)` — **vẫn nổ khi chết** (nhánh `IsForm Suicide`).
6. Chết thường: `BFDieByGun` (clip `Dead` 66 khung / `Dead1` 46 khung) hoặc `BFDieExplode`.

---

## 9. Crasher (boss) và Ogre (mini-boss) — tóm tắt (không có StatId trong `shared_data.bytes` / không level dùng)

### 9.1 `Boss_Crasher` (cây `TREE/Bot_Boss_Crasher_Tree.asset`, 82 KB) [ASSET, CHƯA TRUY ĐẾN CÙNG]
- **Không có BotStats cho Crasher** trong dữ liệu đã giải mã (`wwz_gameplay.json: zombies` chỉ 28 dòng; xem `01_WWZ_GAMEPLAY.md` mục 13 #5), nên không biết máu thật; HP ghi trong prefab `BotNetwork` chưa đọc.
- Không dùng NavMeshAgent để đi (agent `m_Speed 0`, `m_Radius 0,59`): di chuyển bằng `BFMoveBasedOnFootStepManually` — tiến theo **bước chân của clip** (`StepSetup.stepNormalizedTime`), dò đường mỗi 5 khung (`dynamicCheckPathEveryFrames`), có **rung camera mỗi bước** (`shakeCamera`, `distanceRelated`), sinh hạt/âm theo bước (`hasEffectsToSpawn`, `hasAudioToPlay`).
- Tấn công `BFAttackMeleeAdvance` (`attackDamage 200`): đòn 0 — tầm `MeleeRange 6 m` (so với turret, `CheckInMeleeAttackRange`), damage ở `dmgDealedInNormalizedTimeAt 0,5`, rung camera (biên 0,5, 0,4 s, trễ 0,5 s), bụi `FragmentDustExplosion` ở 0,55 s, 2 âm; đòn 1 — `dmgMultipler 2`, damage ở 0,6, rung biên 35 trong 8 s; cứ **3 đòn thì dùng đòn 1** (`DivisibleCounterCheck divisibleValue 3`), giữa các đòn `CrasherIdle` 0,5 s. Có nhiều điểm yếu (`BFWeaknessController`, `WeaknessObject` ×3) và tách bộ phận (`BFBodyPartSeparatedManager`); bị bắn → stun/gián đoạn đòn theo `CheckAttackCanBeInterupted` (cửa sổ `animSpeedModifiers`). Chi tiết số liệu còn lại: [KHÔNG CHẮC].
- Địa hình: boss đi thẳng tới `MeleeRange` quanh turret trên NavMesh; **không** có logic leo/nhảy.

### 9.2 `Bot_Normal_Ogre` (StatId 22; cây `Bot_Normal_Ogre.asset`) [CODE + ASSET]
- NavMeshAgent `m_Radius 1,81`, `m_Height 3,27`; đi bằng `BFMoveWalk` (root motion). Spawn `StingerMapHouse`/`SpawnPoints`. Mang theo `Bot_Flesh_Globe` (`Carry0.StatId 23`).
- Vào cảnh: đi tới `ShowCasePoint`(`getPosType 9`), quay về turret, **gầm 3,5 s** + `Ogre_Scream` + 5 lần rung camera nhẹ (±0,01, mỗi 0,3 s) sau 1,15 s; rồi vòng: tới `AttackPoints` kế tiếp, tấn công ngẫu nhiên giữa **ném bóng** (`BFAttackProjectile`, đạn là `Bot_Flesh_Globe`, `BulletSpeed 5`, `DamageMin/Max 5–10`) và **đập đất nổ 5 lần** (`BFAttackMultiExplosion`: 5 vụ nổ cách 0,3 s, `explosionDamage 99`, bán kính 2), `Ogre_Idle` 2 s.
- **Chết**: `dieType 1` → `Ogre_Dead` 2,15 s; `dieType 2` (cấu hình) → gầm 3,5 s rồi **chui xuống đất**: `Ogre_Dig` 2,8 s kèm hạt `OrgeRockEffect` song song `MoveDown` **0,75 m/s đến −2,5 m** (`isUnderGround`, `underGroundPos −2.5`) rồi `HideDeadBot`.

---

## 10. Bảng tổng hợp để dựng lại + điểm chưa chắc

### 10.1 Mỗi hành vi: (a) tư thế/spawn, (b) điểm dừng, (c) tốc độ, (d) clip, (f) trigger

| Hành vi (StatId/Behaviour) | (a) Spawn / tư thế | (b) Điểm xuất phát → dừng đánh | (c) Tốc độ | (d) Clip chính | (f) Trigger chuyển trạng thái |
|---|---|---|---|---|---|
| Đi thường (1–5) | `SpawnPoints(50m)` ngẫu nhiên, Stand, đi ngay | stat 2–5: đi thẳng NavMesh tới 1 điểm `AttackPoints` (4–6 m turret); stat 1/25: qua 1 điểm `BotDestinations` trước; quay mặt turret, đánh mỗi ≥2,01 s | clip: 0,28–0,57 / 1,29 / 2,4–3,1 m/s theo `MoveSpeed` 1/2/3 | `Zombie_Walk_Forward_02/03/04`, `Walk_Fast_Forward`, `RunNew01/02`, `AttackLeft/Right` | tới điểm cuối tuyến (`remainingDistance<0,1`) |
| Cầu thang / dốc | không đổi | không đổi | không đổi (Y theo NavMesh) | cùng Walk/Run | – |
| Nhảy từ mái (12) | mái y≈+6,2…6,9 m, Stand | mái → rìa mái (4,9–7,6 m đi bộ) → nhảy xuống đất → đi tới `AttackPoints` | nhảy 5 m/s ngang, 0,53–0,84 s; cung +1,5 m | `JumpLoop_1/2` (1,1 s) → `JumpEnd_2` (1,07 s); chết trên không: `Fall_Loop`→`Death` (Falling_DeathBack/Front) chỉ khi `DieWhenJumping` | chạm điểm rìa; còn 0,16 s tới đáp → JumpEnd; đáp +1,75 s rồi đi |
| Crawl (13) | gầm xe, đứng rồi hạ Prone khi bắt đầu bò (hoặc Prone từ đầu nếu `ChuiTuGamXe`) | `BotDestinationsCrawl` (5–7 m) → đứng dậy → `AttackPoints` | bò 0,27 m/s (root motion) | `CrawlStart` rev 1,5 s → `Crawl` loop → `CrawlEnd` 8 s | hết đoạn bò; đứng dậy; đi |
| Eater (`XacChet`/`AnXac`) | `SpawnPointsEatCorpse1/2`, xác Prone (idx 0), ăn Crouch (idx>0) quay vào idx 0 | tại chỗ → (thức) → tuyến thường | 0 khi ngủ | `IdleDead`(clip thiếu)/`EatCorpse` 6,47 s; thức `Jiral2` 7,1 s / `EatStandUp` 4,8 s | **mọi phát bắn** của người chơi / trúng đạn / 30 s |
| Đứng yên (`DungYen`) | `SpawnPointsIdle`, Stand, xoay ngẫu nhiên | tại chỗ → (thức) → tuyến thường | 0 | `IdleSleep` 7,9 s loop, không clip thức | như trên |
| Đứng-đi (`VuaDiVuaDung`) | `SpawnPointsIdle` | lang thang ≤2,5 m quanh spawn, mỗi vòng 50/50 | Walk_Fast (stat 2) | như trên | như trên |
| Giả chết (`ChetDiSongLai`) | như zombie thường | tuyến thường; lúc máu ≤50% (1 lần, không do nổ) nằm 1,9–2,7 s + 5 s + đứng dậy 7,1–7,8 s | sau đó +4 (chạy) | `PlayDead1/2`, `Jiral1/2` | máu ≤ 50% |
| Licker/Jumper (14/15) | `LickerHouse.SpawnPoint` (mái +6,75 hoặc hố −4,18) | `BotDestination1/2` (3 điểm) → `AttackPointLick`/`JumpClaw` → (Jumper) vồ vào `AttackJumpPoint` 5,9 m | 1–2 m/s đi; nhảy 10 m/s | lưỡi/vuốt/`Fall` | tới điểm; roar 2 s; lưỡi 2,7 s tới damage |
| Stinger (24) | hố −5,3 m / đất | `AttackPoints` (9,5–11 m) / `JumpKingPoints` (y 8–9) | đi root motion; nhảy 20 m/s | `Zom_Stinger_*` | ngẫu nhiên A/B; không bắn được lúc bay |
| Chó (16) | vành 50 m | chạy thẳng tới turret ±2 m, dừng ở 6 m, cắn mỗi ~1,1–1,7 s | 4–5 m/s [KHÔNG CHẮC] | `Running.anim` ×0,8, `Attack` | tới ≤6 m |
| Chó tự sát (17) | như chó | nổ ngay khi ≤6 m (và nổ cả khi bị bắn chết) | như chó | – | – |
| Ogre (22) | `SpawnPoints` | `ShowCasePoint` → `AttackPoints`; ném bóng/đập 5 nổ | root motion | `Ogre_*` | – |
| Crasher | – | tiến theo bước chân, đánh ở ≤6 m | bước chân | `Crasher*` | – |

### 10.2 Hiệu ứng / âm thanh theo hành vi (đã xác minh)

| Hành vi | VFX | SFX | Camera |
|---|---|---|---|
| Nhảy mái (thường) | không (prefab `eff_jumpeEnd` null) | không (`audioJump* = None`) | không |
| Jumper vồ | bụi `eff_jumpeEnd`, `HitRight/HitLeft/HitTop` toàn màn hình | `JumpStart`, `JumpEnd`, `ClawStart`, `ClawHit` | – |
| Licker | `HitLick` toàn màn hình; lưỡi `CableComponent` | `LickStart`, `LickHit`, `Roar` | – |
| Eater | – | `AnXac` (lặp khi ăn, tắt khi thức) | – |
| Giả chết | dissolve khi chết thật | `Die` | – |
| Stinger | `SpiderWeb` (mạng nhện) tại `startPoint` | `Scream`… (AudioShot trống) | – |
| Chó tự sát | `ZomdogExplotion` | – | không rung (xem 8.2) |
| Ogre | `OrgeRockEffect` khi chui | `Ogre_Scream` | 5 lần rung ±0,01 |
| Crasher | `FragmentDustExplosion` | 2 clip/đòn | rung theo bước + đòn |

### 10.3 Chỗ KHÔNG CHẮC / KHÔNG TÌM THẤY

1. Clip `IdleDead` (GUID `8cf8c8a9d83cc3f44a28eead8ff8eb03`) không có trong `Assets` ⇒ không biết xác nằm chết dùng clip nào.
2. Tốc độ tuyệt đối khi Unity Humanoid cộng chuyển dịch node `Root` vào root motion (đã đo từ FBX, khớp số PLA; chưa chạy thật).
3. NavMesh thật (`NavMesh.asset`, Detour nhị phân) chưa giải mã ⇒ không biết điểm nào "tới được" (quyết định chạy hay nhảy ở 1.4 cho `AttackPoints`).
4. Hành vi `BFMoveJump` khi bị stun/chết giữa không (mục 3.3) suy từ mã; chưa chạy.
5. Leo hàng rào (mục 4.2): clip tại chỗ nhưng tuyến cần leo cao ⇒ có thể kẹt; không level nào dùng.
6. Dữ liệu `BotLevel` (bảng 10000 dòng) ghi đè `moveSpeed`, `damageOnBot`, `explosionDamage`... theo level; cách ghép vào `CustomAttributes` (`explosionDamage` của chó/Floater) chưa kiểm.
7. Crasher: HP/máu từng bộ phận/ngưỡng chưa đọc; chưa truy đến `BFMoveBasedOnFootStepManually` chi tiết.
8. Tốc độ chó (root motion `BFMoveFlock` + `Running.anim`) chưa đo.
9. Chưa xác minh `ZomMapHouse` "SpawnPoints(50m)" ở mọi map có đủ ngoại lệ; xem `wwz_houses_survey.json`.
10. `Behaviour` khác `ChetDiSongLai/XacChet/AnXac/DungYen/VuaDiVuaDung` (Licker, Jumper, NhayTuTrenCao, ChuiTuGamXe, VuotRao, DiLungThung) **không có trong 72 level**: có sẵn trong code/prefab/map nhưng chưa được level nào dùng.

### 10.4 Đính chính tài liệu hiện có

- `docs/analysis/01_WWZ_GAMEPLAY.md` mục 6 (`DamageInstanceToStun=30` "30 dmg 1 lần → choáng"): đúng là **tích lũy sát thương > 30% máu tối đa** (`CheckLostHealth` chế độ `AccumulatedOnMaxHPPercent`, cây `ZombieNormal` dùng `CheckLostHPBaseOn: 3`; `BT/Conditions/CheckLostHealth.cs:55-65`).
- `docs/GAMEPLAY.md` G10: "Hành vi riêng của WWZ không port" → nay có đặc tả chi tiết ở file này; các hành vi dùng ở level thật là `XacChet/AnXac/DungYen/VuaDiVuaDung/ChetDiSongLai` (mục 5), phần còn lại chưa dùng.
- `docs/GAMEPLAY.md` mục 6 bảng "Nhà → loại bot" dòng `zombieNorsuit/zombieNornurse` (StatId 3–5): code chỉ đi qua `BotDestinations` khi route override liệt kê (stat 1, 25); stat 3–5 đi thẳng spawn → 1 điểm `AttackPoints` (mục 1.3). Cũng: cung nhảy `zombieNorwormanmixClim` đúng là **parabol 5 m/s, đỉnh +1,5 m**, không phải "đoạn dốc thẳng"; thêm 1,75 s đứng sau đáp và clip theo mục 3.

### 10.5 Gợi ý port tối thiểu cho Studio (không phải từ Unity, chỉ để tham khảo)

1. **Thang/dốc**: không cần code riêng; chỉ cần Y bám bề mặt. Giữ clip Walk/Run.
2. **Nhảy mái**: đổi đoạn "dốc thẳng" của `zombieNorwormanmixClim` thành parabol `y(t)=lerp + 1,5·curve(t)` với curve (0→0; 0,4→1; 1→0, tiếp tuyến mềm), `dh/5` giây, bật clip `JumpLoop` rồi `JumpEnd` ở `T−0,16 s`, đứng 1,75 s, không bụi/âm/sát thương rơi.
3. **Eater/idle**: đặt cờ `sleeping` tới khi có viên đạn đầu tiên (mọi con) hoặc hết 30 s; thức mất 4,8 s (ăn) / 7,1 s (xác) / 0 s (đứng) rồi xoay về turret.
4. **Bò**: 0,27 m/s, vào 1,5 s, ra 8 s.
5. **Giả chết**: máu ≤50% một lần → 14–15,5 s bất động rồi tốc độ +4.
