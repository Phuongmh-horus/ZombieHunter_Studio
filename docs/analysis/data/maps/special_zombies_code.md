# Zombie đặc biệt / Boss — phân tích mã Unity (PLA_ZombieHunter)

> Nguồn: `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter/Assets` (Unity 2022.3, YAML). READ-ONLY.
> Quy ước đường dẫn: `A/` = `Assets/`. Trích dẫn dạng `file:dòng`. Mọi số liệu lấy từ code/asset, ghi rõ chỗ không chắc.
> Số liệu thời gian "thực" = thời gian chạy sau khi nhân speed của Animator (`*_AnimScale`), có ghi công thức.

---

## 0. Hạ tầng chung (áp dụng cho mọi bot — cần biết để hiểu các mục sau)

### 0.1 Spawn và hướng ban đầu
- `A/BotManagerFolder/Spawn.cs:57-67`: sau `WaitToSpawn` giây, lặp `botQuantity` lần, mỗi lần chờ `botDelaySpawn`: lấy `path = PathManager.GetWayPoint(botType)` (ưu tiên path chưa `IsUse`, ngẫu nhiên; hết path thì dùng lại ngẫu nhiên), `spawnPosition = path.WayPoints[0].position`.
- `A/BotManagerFolder/BotManager.cs:42-57` `SpawnBot`: `Instantiate(prefab, spawnPosition, identity)` -> `SetPath(path)` -> `localRotation = Euler(0,180,0)` -> **`transform.LookAt(LocalPlayer.transform)`** (LookAt đầy đủ 3D, có thể nghiêng pitch) -> `SetActive(true)`. Bot được spawn KHÔNG có parent (trừ bot đặt sẵn trong scene).
- Tức là: mọi bot sinh ra tại **WayPoints[0]**, mặt quay thẳng về player, rồi `StateMachine.OnEnable` vào state Move.
- `A/BotManagerFolder/BotNetwork.cs:113-125` `OnEnable`: `currentHealth = config.health`, `isImmortal=false`, `isDead=false`, `DeadExplosion=false`.

### 0.2 Di chuyển (HumanMoveBase)
- `A/CHUNGTQ/BotHuman/HumanMoveBase.cs:79-87` `SetBotMove(point)`: nếu `!isTakeDame && !botNet.IsDead`: xoay `Slerp(rot, LookRotation(point-pos), 10*dt)` rồi `MoveTowards(pos, point, config.moveSpeed*dt)`. Di chuyển phẳng theo cả trục Y của waypoint (không có NavMesh; không physics).
- `isHaveParent` (`:67-77`): `true` nếu `transform.parent != null` (bot đặt sẵn dưới 1 GameObject trong scene). Bot do Spawn sinh ra => `false`.
- `OnHit` (`:54-61`, nghe `EventName.OnTakeDamageBot`, chỉ `Rocket.cs:183` bắn event này): đặt `isTakeDame=true` 1.5s (`delayMove`) làm bot đứng im (không đi) + `SetTrigger("isHit")`. Đạn súng thường KHÔNG qua đường này.

### 0.3 Sát thương & điểm yếu (BotNetwork)
- `A/Scripts/WeaponController.cs:358-396`: raycast từ camera; `damageType = (hit.collider.layer == 10 "WeakPoint") ? Weekness : Normal`; `damageInfo.name = hit.collider.name`. Layer 6 = `Bot`, layer 10 = `WeakPoint` (xem `ProjectSettings/TagManager.asset`). Tag "WeakPoint" KHÔNG còn được dùng để quyết định (dòng đó bị comment). Collider body bot nằm layer 6 -> damage Normal.
- `BotNetwork.cs:127-163 TakeDamage`: bỏ qua nếu `isDead` hoặc `BatTu`; `Gas && !isBoss` -> `DeadExplosion=true`; phát `OnTakeDamagePlayer(damage)` (tên gây nhầm: là event "bot bị damage"); `CacularHealth`.
- `BotNetwork.cs:209-247 CacularHealth`: `damage = damageInfo.damage`; nếu `isImmortal` (HP ≤ health*HealthThreshold/100) thì damage = ceil(damage*scale) và nếu `isCanImmortal` thì return (bất tử). Nếu `Weekness`: `damage = ceil(damage * damageScale[Weekness])` và phát `OnWeaknessTakeDamage(name, damage)` -> `Detector` cùng tên nhận damage đó (xem 1.5). Trừ máu; `HP<=0 && !DeadExplosion` -> `isDead=true; OnBotDead()`.
- `BotConfigSO.GetDamageScale(type)` = tìm trong `damageScales` hoặc **1**. (`A/ScriptableObject/Bot/BotConfigSO.cs:35`). DamageType: Normal=0, Weekness=1, Gas=2 (`A/BotManagerFolder/FiniteStateMachine/ITakeDamage.cs:13`).
- Thanh máu (`healthBarTransform`) hiện khi bị damage, ẩn sau 2s không bị bắn (`HideHealthBarAfterDelay`, `BotNetwork.cs:274-289`). Boss: hiện cả khi bị damage loại Gas.
- Lan điện (`GetBotBiGiatDienTheo`, `BotNetwork.cs:68-101`): nếu `GamePlayManager.CanPlayEffectGiatDien` (item/ability điện giật) thì mỗi lần bị bắn phát VFX `vfxGiatDien`, và gây 70% damage lên mọi bot trong bán kính `_radius=1` quanh `posCenter` (tia sét `LightningBeam.prefab` 50% xác suất). `CanPlayEffectGiatDien` = 0 trong scene Map6_Zombie (`Map6_Zombie.unity:~229720`).

### 0.4 Damage lên player
- Mọi nguồn damage gọi `EventManager.Invoke(EventName.OnTakeDamagePlayer, damage)`; `PlayerHP` (`A/MINHDEV/Script/PlayerHP.cs:43`) xếp hàng đợi và trừ HP. Hiệu ứng viền đỏ `EffectUI.Instance.Play()` đi kèm.
- Player: `LocalPlayer.GetTranformPlayer()` (vị trí player) và `GetTransformExplosion()` (điểm ngắm đạn của boss) — `A/MINHDEV/Script/LocalPlayer.cs:16-27`.

### 0.5 Config cần nhớ (BotConfigSO ở `A/NAMHP/Zombie/Bot SO/`)
| Asset | BotName | health | damage | moveSpeed | botType | damageScales (Normal / Weekness) | Ghi chú |
|---|---|---|---|---|---|---|---|
| `Boss_Ogre_ConfigSO.asset` | BossOgre | **12000** | **55** | **3** | 15 BossOgre | 1 / **1.5** | attackDuration 2, fireRate 2, timeAttack 3 (không dùng trong code) |
| `Boss_Ogre_Blood_Bullet.asset` | Blood | **200** | **55** | 0 | 0 | 1 / 1 | cấu hình viên đạn máu của Ogre |
| `Bot_Big_Hand_ConfigSO.asset` | BotBigHand | **800** | **25** | **2** | 8 zombieNorsuit | 1 / 1.5 | |
| `Bot_Zom_Bomber_ConfigSO.asset` | BotBigHand (tên sai) | **3000** | 25 | 2 | 8 | 1 / 1.5 | xem mục 3 (không chắc prefab bomber có dùng) |
| `Bot_Zom_Dog_ConfigSO.asset` | BotDogSuicide | **800** | **20** | **5** | 16 ZombieSuicide | 1 / 1.5 | |
| `BotZom_nor_bikini_Sewer_ConfigSO.asset` | nor_woman_bikini | 150 | 15 | 2 | 14 zombieNorCrawl | (rỗng = 1) | zombie lên từ cống |

`GameConstants.BotType` (`A/BotManagerFolder/GameConstants.cs:8-27`): 0 None, 1 Infantry, 2 Parachutist, 3 AirForce, 4 AirForceDetector, 5 FighterF15, 6 Mech_Robot, 7 Tank, **8 zombieNorsuit**, 9 zombieNornurse, 10 zombieNornursemix, 11 zombieNorwormanmix, 12 zombieNorwormanmixClim, **13 BossChainsaw**, **14 zombieNorCrawl**, **15 BossOgre**, **16 ZombieSuicide**.

---

## 1. BOSS OGRE (`boss_zom_ogre` / `boss_zom_ogre_optimize`)

### 1.1 File / prefab
- Script: `A/NAMHP/Zombie/Boss_Zom_Ogre/` (`BossOgreState.cs` chứa enum + `BossOgreStateMachine`, `BossOgreStart/Move/Attack/Hit/Dead/DeadExplosion`, `AnimEventBossOgre`, `BossWeakPointManager`, `BulletBezier`, `WaterBlob`, `TakeDamageOnPlayer`).
- Prefab dùng trong game: **`A/_Game/Resources/Bot/boss_zom_ogre_optimize.prefab`** (guid `dcc3412c…`, được `BotConfigGameZombie 2.asset:17` tham chiếu, botType 15). Prefab `boss_zom_ogre.prefab` (guid `24af9d84…`) là bản cũ cùng logic; chỉ khác UI (bản optimize dùng `healthBarBoss` + `FillBar`, `BotVoice = Tanker_Pain2.mp3` thay vì `Tanker_Pain1.mp3`, có `botDeathEffect = BomberExplotion 1.prefab`). Scene `scene_wwz03_section3.unity:162-205` đặt sẵn 1 instance bản cũ ở (0,0,10) rot Y=180 (parent null) — dư thừa/test, không chắc có active (không kiểm).
- Animator Controller: `A/_Game/AnimatorAndClip/Bots/Zombie/boss_zom_ogre/Bot_Normal_Ogre 1.controller` (dùng trong cả 2 prefab). (`Bot_Normal_Ogre.controller` là bản cũ dùng param `IsDead/IsHit/IsAttack`, KHÔNG dùng.)
- Config: `Boss_Ogre_ConfigSO.asset` (xem 0.5). Gọi trong wave: `A/MINHDEV/ScriptableObject/BotConfig/BotConfigGameZombie 2.asset:16-25`: `botType 15, botQuantity 1, botDelaySpawn 0, WaitToSpawn 20` (xuất hiện lúc t=20s của round 1 — chỉ là config của game gốc).

### 1.2 Số liệu
| Thông số | Giá trị | Nguồn |
|---|---|---|
| HP | 12000 | `Boss_Ogre_ConfigSO.asset` |
| Damage lên player | 55 (đạn máu và cú nổ cuối) | `Boss_Ogre_ConfigSO.asset`, `Boss_Ogre_Blood_Bullet.asset` |
| Tốc độ đi | 3 m/s (`MoveTowards`) | `BotConfigSO.moveSpeed` |
| Scale damage điểm yếu | 1.5 (Weekness) | damageScales[1] |
| Tốc độ anim đi | `ScaleMoveSpeed = 1.2` (default param, không đổi trong code) | controller |
| Roar (Start) timeDelay | **5 s** (thời gian giữ trạng thái Start) | prefab `timeDelay: 5` |
| Rotate speed Start / Attack | 2.5 / 3.5 (hệ số Slerp mỗi giây, `Slerp(rot, target, speed*dt)`; dừng khi góc ≤1°) | prefab `rotationSpeed` |
| Rung camera khi Roar | dist (0.08,0.4,0.08), rot (0.01,0,0.01,1), speed 60, giảm 0.5, 6 lần | `BossOgreStart` prefab |
| moveIndexList | [2, 1] (`0200000001000000`) | `BossOgreMoveState` prefab |
| Nổ line | `numberOfExplosions 3`, `timeBetweenSpawns 0.6`, `groundExplosions true` | `AnimEventBossOgre` prefab |
| Đạn máu | `bulletSpeed=3` (dùng làm THỜI GIAN BAY = 3s), `curveStrength=2` (độ cao điểm điều khiển Bezier) | `AnimEventBossOgre` prefab, `BulletBezier.Init` |
| `StartPointAttack` | local (0,0,3) trước mặt boss 3 m | prefab transform |
| `SpawnBulletPoint` | local (1.01, 3.47, 1.2) (tay phải, cao 3.47 m, trước 1.2 m) | prefab transform |
| `Center` (posCenter) | local (0,2.5,0); `healthBarBoss` ở (0,2.5,0) | prefab |

### 1.3 Máy trạng thái (`BossOgreStateMachine`, `BossOgreState.cs`)
Enum: `Idle, Move, Attack, Dead, Start, DeadExplosion`. Dictionary đăng ký chỉ gồm `Move, Attack, Dead, DeadExplosion, Start` (`BossOgreState.cs:34-56`). **`BossOgreHitState` tồn tại nhưng KHÔNG được đăng ký/không dùng** (trạng thái "bị trúng" xử lý bằng `ator.Play("Ogre_Hit")` trực tiếp trong AttackState). `Idle` không có state.
`OnEnable`: vào **Move** ngay (`:58-63`). `Update`: `next = current.GetNextState()`; nếu khác -> Exit/Enter, nếu giống -> `UpdateState` (`:86-97`). Thứ tự ưu tiên trong mọi `GetNextState`: `DeadExplosion` (không bao giờ vì boss không set cờ này) > `IsDead -> Dead` > điều kiện riêng.

```
Spawn(WayPoints[0]) -> Move(lần đầu: đi tới WayPoints cuối) --hết đường--> Start(quay mặt + Roar 5s)
   --> Move(đi tới AttackWayPoints[i]) --đến <0.5m--> Attack(random 0/1)
   --SetAttacked (cuối anim hoặc sau Hit 3s)--> Move(i++ vòng tròn) --> Attack ... (lặp vô hạn) --> Dead
```

| State | Enter | Update | Điều kiện thoát |
|---|---|---|---|
| **Move** (`BossOgreMoveState.cs`) | `Init()`: nếu `isFirstTime` -> `animEventBoss.SetCanShakeStep(true)` (bước chân rung camera); `moveIndex = isHaveParent ? moveIndexList[0]=2 : moveIndexList[1]=1`; `anim.Play("Ogre_Move")`. Nếu không phải lần đầu -> `SetCanShakeStep(false)`, `hasReachedAttackPoint=false`, `anim.Play("Ogre_Move")`. `isMoveDone=false`. (`:43-70`) | lần đầu: `OnMoveFirstTime`; sau Start: `OnMoveAttackPoint` | lần đầu xong (`isFirstTime=false` & `isMoveDone`) và `!hasCompletedStart` -> **Start**; `hasCompletedStart && hasReachedAttackPoint && isMoveDone` -> **Attack** (`:174-210`) |
| **Start** (`BossOgreStart.cs`) | lấy `playerTarget`, `isStartDone=false`, chạy coroutine `LookAtAndAnimate` (xoay về player rồi `IsRoar=true`) và `IEDelayStartDone(5s)` | trống | `isStartDone` -> **Move**; Exit: `moveState.SetStartCompleted()`, `IsRoar=false`, dừng audio |
| **Attack** (`BossOgreAttackState.cs`) | `attackIndex = Random.Range(0,2)` (0 hoặc 1; có tuỳ chọn `useFixedAttackIndex` mặc định false); `bossWeakPointManager.NotifyStateChange(attackIndex)`; nghe `OnDetectorCleared`; `RotateAndAttack()` | trống | `attackCompleted` -> **Move** |
| **Dead** | xem 1.7 | | |

Không có điều kiện "bị bắn thì đổi state". Boss KHÔNG có hit-stagger khi bị bắn thường (HumanMoveBase.OnHit chỉ do Rocket).

### 1.4 Đường đi & điểm dừng (yêu cầu bổ sung của người dùng)
- **Trạng thái/tư thế ban đầu**: spawn tại `WayPoints[0]` ("SpawnPoint"), mặt quay về player (LookAt, `BotManager.cs:42-57`), **hiện ngay, không có anim xuất hiện/cutscene/dig**, anim đầu tiên là `Ogre_Move` (walk loop). Clip `Ogre_Dig` (2.97s) và `boss_zom_ogre` (idle 1.97s) tồn tại trong controller nhưng **không có transition nào tới chúng** (state `Ogre_Idle`, `Ogre_Dig` mồ côi). Không có ẩn/hiện (không đặt Renderer tắt trong code).
- **Đường đi lần đầu** (`OnMoveFirstTime`, `BossOgreMoveState.cs:84-105`): nếu `!isHaveParent && moveIndex < Count`: `SetBotMove(WayPoints[moveIndex])`; `distance < 0.1` -> `moveIndex++`. Bắt đầu `moveIndex=1` (bỏ qua điểm 0 là điểm spawn). Khi `moveIndex == Count` -> `isFirstTime=false; isMoveDone=true` => sang Start. Với path boss trong các map (2 WayPoints) thì đi **thẳng 1 đoạn** từ SpawnPoint tới "AttackPoint" rồi roar. Nếu boss đặt sẵn trong scene có parent (`isHaveParent`): `moveIndex = 2 = Count` -> bỏ qua việc đi, vào Start ngay (không chắc có cảnh nào dùng — không tìm thấy instance có parent).
- **Điểm dừng để Roar**: `WayPoints[cuối]`. Toạ độ thực tế (cả `Map6_Zombie`, `scene_wwz02_section1`, `CreateZombie`, `scene_wwz_map_6_round_9`; Y thay đổi theo map) — nguồn tóm tắt `docs/analysis/data/maps/*.summary.json` `routes.BossOgre`:

| Điểm | Toạ độ XZ (Y) | Ghi chú |
|---|---|---|
| `SpawnPoint` (WayPoints[0]) | (14.299, 14.753) (Y≈-0.001; map_6_round_9 -0.321) | cách player (target) 19.98 m |
| `AttackPoint` (WayPoints[1], điểm Roar) | (4.228, 20.066) (Y 0.021) | |
| `Destination.1` (AttackWayPoints[0]) | (3.458, 16.826) (Y -0.041) | điểm tấn công thứ nhất |
| `Destination.2` (AttackWayPoints[1]) | (-2.072, 16.726) (Y 0.019) | điểm tấn công thứ hai |
| Player: `LocalPlayer._localPlayer` (mục tiêu của Ogre/khoảng cách `endToTargetXZ`) | (0.05, 0.5, 0.75) | `player.targetPoint` trong summary (`LocalPlayer.cs`: `_localPlayer`) |
| Player: `_posExplosion` (đích viên đạn máu) | (0.05, 1.11, 1.41) | `player.explosionPoint` |
| Camera / viewPos | cam (0.05,1.75,-1.62), view (0.05,1.15,-0.66) | `player.cameraPos/viewPos` |

  Khoảng cách spawn -> AttackPoint ≈ 11.4 m (≈3.8 s đi). AttackPoint -> Destination.1 ≈ 3.3 m; Destination.1 <-> Destination.2 = 5.53 m (≈1.8 s).
- **Điểm dừng để tấn công**: sau Start, `OnMoveAttackPoint` (`:107-135`) đi tới `AttackWayPoints[currentAttackPointIndex]` (index bắt đầu 0). Đến khi `distance < 0.5` -> `hasReachedAttackPoint && isMoveDone` -> **Attack**. **Có dùng danh sách attack points riêng** (khác zombie thường chỉ đi tới WayPoint cuối rồi đánh). Sau mỗi đợt tấn công `SetAttacked -> MoveToNextAttackPoint()`: `index++` rồi vòng về 0 khi hết => **luân phiên Destination.1 <-> Destination.2** vô hạn. Boss luôn đứng cách player (`_localPlayer` (0.05, 0.75 XZ)) **≈ 16.1-16.4 m theo XZ** (Destination.1: dx 3.41, dz 16.08 -> **16.43 m**; Destination.2: dx -2.12, dz 15.98 -> **16.12 m**; AttackPoint (điểm Roar) **19.76 m**; SpawnPoint 19.98 m; tới camera thì cộng thêm ≈1.4 m) — tức xa hơn nhiều so với zombie thường (đứng 3-8 m, `endToTargetXZ` của zombieNorsuit 5.8-7.7 m).
- **Hướng mặt**: lúc đi, mặt quay theo hướng đi (Slerp 10/s). Khi vào Start và mỗi Attack: `LookAtAndAnimate` xoay **chỉ trên mặt phẳng XZ** (`direction.y=0`) về vị trí player (`LocalPlayer.GetTranformPlayer()`), tốc độ Slerp 2.5 (Start) / 3.5 (Attack) mỗi giây cho tới khi góc <1°, rồi snap, phát `EventName.OnRotated(true)`, rồi mới bật Bool anim (`IsRoar`/`IsAttack1`/`IsAttack2`). Trong lúc quay anim vẫn đang là Move (đi tại chỗ) — thực tế boss "đi bộ tại chỗ" khi xoay.
- Boss **không** tấn công theo khoảng cách; tấn công hoàn toàn bằng skill tầm xa: đạn máu parabol hoặc sóng nổ mặt đất. Không có near-attack.

### 1.5 Điểm yếu (BossWeakPointManager + Detector)
- `BossWeakPointManager.cs`: 2 danh sách `detectorsState1 = [Head_Indicator]` (dùng cho Attack1, `attackIndex 0`), `detectorsState2 = [Leg_Indicator_L, Leg_Indicator_R]` (Attack2, `attackIndex 1`). Mỗi khi 1 Detector bị phá (`OnDetectorDestroyed`) hoặc khi `NotifyStateChange`, kiểm tra `tất cả detector của state hiện tại IsDestroyed` -> phát `OnDetectorCleared(allDestroyed)`; `AttackState.SetBossHit(true)` chỉ xử lý khi `true`.
- Các điểm yếu là GameObject con **mặc định tắt** (`active=0`), layer **10 WeakPoint**, có BoxCollider + `Detector.cs` + UI marker (RectTransform/Canvas):
  | Object | maxHealth | lifeTime | Bật bởi | Collider (size / center) |
  |---|---|---|---|---|
  | `Head_Indicator` | **1200** | 4 s | `BossOgreAttackState.ShowAttack1Indicator()` khi quay xong (event `OnRotated`) hoặc event anim | (0.639,0.895,0.736) / (0.04,0.024,0.016) |
  | `Leg_Indicator_L` | **600** | 4 s | event `ShowAttack2Indicator` (Attack2 t=0) | (0.545,0.632,0.769) / (-0.003,-0.058,0.093) |
  | `Leg_Indicator_R` | **600** | 4 s | như trên | (0.494,0.597,0.731) / (0.012,0.332,-0.102) |
  | `Arm_Indicator` | — | — | KHÔNG có Detector, không được bật ở đâu (dư) | |
- `Detector.cs`: khi bật (`OnEnable`) reset HP = `_maxHealth`, phóng to 10x rồi co về 1 (animation `_scaleSpeed 60`); tự `SetActive(false)` sau `lifeTime=4s` (`DisableThis`); luôn xoay hướng camera; màu marker đổi theo thời gian sống còn lại. Nhận damage qua `BaseDetector.HandleWeaknessDamageStatic(name, dmg)` — tra theo **tên GameObject** (dictionary tĩnh, chỉ detector đang bật) với `dmg = ceil(weaponDamage × 1.5)`. Khi HP detector ≤0: `OnDetectorDestroyed` + tắt object. Boss chết -> mọi detector tắt (`HandleBossDead`).
- **Damage trúng điểm yếu cũng trừ vào HP tổng của boss** (×1.5), đồng thời trừ HP detector (cùng giá trị).
- Khi cả nhóm của state hiện tại bị phá (`SetBossHit`, `BossOgreAttackState.cs:57-68`): `isHit=true`; tắt `bloodEffectPrefab` (quả cầu máu ở tay); `ator.Play("Ogre_Hit")` (clip 2.8s, bị ngắt chéo trực tiếp, không blend); phát `BotVoice` (Tanker_Pain1/2.mp3) qua AudioSource; `Invoke(SetAttacked, 3f)`. Các event cuối của Attack (SpawnBloodBullet / ShowExplosion) bị hủy vì anim bị thay thế. `SetAttacked`: `attackCompleted=true`, nếu `isHit` thì `ator.Rebind()` (reset animator về state mặc định `Ogre_Move`), rồi `MoveToNextAttackPoint()`.

### 1.6 Hai đòn tấn công
Controller param quan trọng: `IsAttack1`, `IsAttack2` (bool), `Attack1_AnimScale` (float, mặc định 0.6) và `Attack2_AnimScale` (mặc định 0.3) dùng làm **Speed Multiplier** của state `Ogre_Attack1/2` (`speedParameter`). Event anim và hàm `AnimEventBossOgre` đổi các scale này.

**Attack 1 — Đạn máu (`attackIndex=0`)** — clip `boss_zom_ogre_Attack1.anim` dài 4.8 s, không loop; speed ban đầu 0.6 (set lại 0.6 ở `ShowAttack1Indicator`, `AnimEventBossOgre.cs:96-102`), sau `HideAttack1Indicator` (t=2.667) đặt 1.0.
| t clip | Event (gọi trên `AnimEventBossOgre`) | t thực (tính speed) | Tác dụng |
|---|---|---|---|
| (khi quay xong) | `AttackState.ShowAttack1Indicator()` | 0 | bật `Head_Indicator`; `Attack1_AnimScale=0.6` |
| 1.000 | `SetOnBulletFake` | ≈1.67 s | bật quả cầu máu giả `bloodPrefab` (prefab con `BloodBlob` ở tay) |
| 2.667 | `HideAttack1Indicator` | ≈4.44 s | tắt Head_Indicator, scale -> 1.0 |
| 3.300 | `SetOffBulletFake` + `SpawnBloodBullet` | ≈5.08 s | tắt quả giả; sinh viên đạn thật |
| 4.800 | `SetAttacked` | ≈6.58 s | kết thúc đòn -> `attackCompleted` |
Tổng đòn ≈ **6.6 s**; Head_Indicator chỉ tồn tại 4 s (lifeTime) từ lúc bật (tự tắt trước khi hide-event).
- `SpawnBloodBullet` (`AnimEventBossOgre.cs:118-133`): lấy từ `ObjectPool` prefab `BloodBlobBullet`, đặt tại `spawnBulletPoint` (tay), `BulletBezier.Init(start, LocalPlayer.GetTransformExplosion().position, flightTime = bulletSpeed = 3, height = curveStrength = 2)`.
- `BulletBezier.cs`: Bezier bậc 2 `P0=start`, `P1=(start+end)/2 + (0, 2, 0)`, `P2=end`; `t = elapsed/3s`; quay `forward` theo tiếp tuyến. Khi `t>=1`: `EventManager.Invoke(OnTakeDamagePlayer, botNetwork.BotConfigSO.damage)` = **55** + `EffectUI.Play()` rồi `OnArrive` (ẩn model + detectTarget, phát `bulletEffect` ParticleSystem + audio `Tanker_WeaknessExplode.mp3`, trả pool sau 3s). **Đạn có BotNetwork riêng (HP 200, scale 1/1) và collider "detectTarget" (BoxCollider 1.2³)**: người chơi có thể bắn hạ đạn (`IsDead` -> `OnArrive()` ngay, không gây damage — `BulletBezier.cs:55-58`) — layer của collider này: chưa kiểm (không chắc), nhưng thiết kế rõ là "bắn đạn giữa không trung".
- `WaterBlob.cs` (model đạn): `blendShape[0] = sin(t*7)*50+50`, `blendShape[1]` tương tự, xoay `_rotaSpeed=100`°/s quanh trục `(t,-t,t).normalized`.

**Attack 2 — Sóng nổ mặt đất (`attackIndex=1`)** — clip `boss_zom_ogre_Attack2.anim` dài 2.8 s; speed 0.3 (event t=0 đặt 0.3) rồi 1.0 sau hide-event.
| t clip | Event | t thực | Tác dụng |
|---|---|---|---|
| 0.000 | `ShowAttack2Indicator` | 0 | bật `Leg_Indicator_L/R`; `Attack2_AnimScale=0.3` |
| 1.000 | `HideAttack2Indicator` | ≈3.33 s | tắt 2 chân; scale 1.0 (chân tự tắt ở 4 s nếu hide-event muộn hơn — thực tế hide ở 3.33 s) |
| 1.333 | `ShowExplosion` | ≈3.67 s | khởi chạy chuỗi nổ |
| 2.800 | `SetAttacked` | ≈5.13 s | kết thúc |
- `ShowExplosion` -> `SpawnExplosionLine(attackPoint=StartPointAttack, target=player.position, 3, ExplosionOgre, Crater, ExplosionOgreOptimize, 0.6s, ground=true)` (`AnimEventBossOgre.cs:160-291`): spawn i=0 ngay tại `lerp(start,target,0)` (=StartPointAttack), chờ 0.6s, i=1 tại giữa, chờ 0.6s, i=2 tại **vị trí player (Y=0)**. Mỗi vị trí spawn `ExplosionOgre` (i<2) hoặc `ExplosionOgreOptimize` (i=cuối) + `Crater` (hố đạn, lifeTime 2s). **Chỉ `ExplosionOgreOptimize` có `TakeDamageOnPlayer`** -> khi `OnEnable` gây **55 damage + EffectUI** ngay (không kiểm tra khoảng cách -> luôn trúng player, trừ khi boss bị Hit cắt đòn trước). Thời điểm damage ≈ 3.67 + 1.2 = **≈4.9 s** sau khi bắt đầu Attack2.
- Âm nổ: `ExplosionOgre*.prefab` có AudioSource `HitHouse_3_baseraid.mp3` PlayOnAwake, volume 1; `BigExplosion_Rocket.timeLifeEx = 2` (trả pool sau 2 s).

**Transition Animator** (controller `Bot_Normal_Ogre 1`): `Ogre_Move --IsAttack1=true--> Ogre_Attack1` (blend 0.386 s, offset 0.0079), `Ogre_Move --IsAttack2=true--> Ogre_Attack2` (blend 0.317 s), `Attack1/2 --Is…=false--> Ogre_Move` (0.25 s), `* --isDead=true--> Ogre_Dead` (0.25 s), `Ogre_Move --IsRoar=true--> Ogre_Roar` (0.25), `Ogre_Roar --IsRoar=false--> Ogre_Move` (0.25). Mọi transition `hasExitTime=0` (chuyển ngay). Default state: `Ogre_Move`. Param `IsHit1/IsHit2` + `Ogre_Attack1/2 -> Ogre_Hit` tồn tại nhưng không ai set (vì `HitState` không đăng ký). `Ogre_Hit -> Ogre_Dead` khi `isDead`.

### 1.7 Chết
- `BossOgreDeadState` (`:16-37`): `_source.volume=0.2`; `BotDeathHandler.OnBotDeath(pos)`; chọn `listSounDead[Random]` = `Tanker_Die.mp3`; `AchievementEvaluator… OnGetMedal(4)`; `Path.IsUse=false`; `ator.SetBool("isDead", true)` -> clip `boss_zom_ogre_Dead` (2.633 s); coroutine 2 s -> `SpawnBotDeathEffect()` = `BomberExplotion 1.prefab` tại vị trí, volume 0.3, `SetActive(false)`.
- `DeadExplosion` dùng cho Gas — không áp dụng với boss (`isBoss` chặn ở `BotNetwork.TakeDamage:132`).

### 1.8 Clip animation (đều ở `A/_Game/AnimatorAndClip/Bots/Zombie/boss_zom_ogre/`, 30 fps)
| Clip | Dài | Loop | Dùng cho state | Events |
|---|---|---|---|---|
| `boss_zom_ogre_Walk` (từ `.fbx`) | 1.433 s | **loop** | `Ogre_Move` (speed param `ScaleMoveSpeed=1.2` -> chu kỳ thực ≈1.19 s) | t=0.333 `PlaySound1` (Tanker_Footstep1) + `ShakeOnStep`; t=1.000 `PlaySound2` (Tanker_Footstep2) + `ShakeOnStep` |
| `boss_zom_ogre_Roar` | 2.967 s | không | `Ogre_Roar` | t=0.433 `PlaySound` (`Tanker_Roar.mp3`), t=0.933 `ShakeCamera` |
| `boss_zom_ogre_Attack1` | 4.8 s | không | `Ogre_Attack1` (speed = `Attack1_AnimScale`) | xem bảng Attack 1 |
| `boss_zom_ogre_Attack2` | 2.8 s | không | `Ogre_Attack2` (speed = `Attack2_AnimScale`) | xem bảng Attack 2 |
| `boss_zom_ogre_Hit` | 2.8 s | không | `Ogre_Hit` | — |
| `boss_zom_ogre_Dead` | 2.633 s | không | `Ogre_Dead` | — |
| `boss_zom_ogre` (idle) | 1.967 s | không | `Ogre_Idle` mồ côi | — |
| `boss_zom_ogre_Dig` | 2.967 s | không | `Ogre_Dig` mồ côi | — |
- `PlaySound1/2` -> `OnPlaySound1Handler()` phát `soundOnStep[1]`, `OnPlaySound2Handler()` phát `soundOnStep[0]` (hai handler đảo chỉ số: `PlaySound1` phát Footstep2, `PlaySound2` phát Footstep1 — `AnimEventBossOgre.cs:53-61`; không quan trọng).
- `ShakeOnStep` chỉ rung camera khi `canShakeOnStep` (chỉ trong lần đi đầu tiên, `isFirstTime`): `Vibration.StartShaking()` mặc định.
- AudioSource boss: volume 0.5, không loop, PlayOnAwake=0, `MaxDistance 500` (spatialBlend chưa kiểm).

### 1.9 VFX / SFX tóm tắt
| Thời điểm | SFX | VFX |
|---|---|---|
| Bước chân (khi đi lần đầu) | `Tanker_Footstep1/2.mp3` | rung camera |
| Roar | `Tanker_Roar.mp3` (t=0.433) | rung camera 6 lần (t=0.933) |
| Attack1 | (không có SFX khi tung) | quả cầu máu `BloodBlob` ở tay (t≥1.0), `BloodBlobBullet` bay Bezier, `Tanker_WeaknessExplode.mp3` khi nổ/đến nơi |
| Attack2 | `HitHouse_3_baseraid.mp3` mỗi vụ nổ | `ExplosionOgre` (Trail2, Stones1, Sparks, SmokeGround, nổ chính) + `Crater` |
| Bị phá hết điểm yếu | `Tanker_Pain1/2.mp3` | tắt quả máu |
| Chết | `Tanker_Die.mp3` | `BomberExplotion 1.prefab` sau 2 s |
| Bị bắn | — | thanh máu boss, (tuỳ) tia điện |

### 1.10 Khác biệt so với zombie thường
- Không bị hit-reaction; không có stagger; HP 12000; có "pha" điểm yếu theo đòn; tấn công tầm xa, đứng cách ~17 m; di chuyển theo danh sách AttackWayPoints luân phiên; có Roar cutscene mini (Start 5 s + rung camera).

### 1.11 Điểm KHÔNG chắc (Ogre)
- Layer collider của `detectTarget` trong `BloodBlobBullet` (chưa đọc prefab nested) — suy đoán bắn được.
- Chưa xác nhận instance đặt sẵn `boss_zom_ogre` trong `scene_wwz03_section3` có active/được dùng không.
- `BotNetwork.OnTakeDamagePlayer` subscription trong `BossOgreStateMachine` (`:65-79`): khi boss ở Start và bị bắn, kích `botzomNorsuit._startState.OntakeDame()` cho các zombie "ăn tay/bàng tay" trong scene (`BotManager._botzomNorAddBangTay`) — hiệu ứng cảnh riêng, không nằm trong luồng chính.


---

## 2. BOT BIGHAND (`bot_zom_bighand`)

### 2.1 File / prefab / config
- Script: `A/NAMHP/Zombie/Bot_BigHand/` (`BotBigHandState.cs` = enum `BigHandState` + state machine; `BotBigHandStart/Move/Attack/Dead/DeadExplosion`, `BotBigHandHitState` (không đăng ký, không dùng), `WeaknessExplosionController`, `AnimEvent`, `BigHandReturnPool`).
- Prefab: `A/_Game/Resources/Bot/bot_zom_bighand.prefab` (guid `9364a087…`); model `A/_Game/MDuc/Bot/Zombie/Bot_BigHand/Zombie_BigHand/bot_zom_BigHand.fbx` (mesh `Zom_BigHand.fbx`), cánh tay rời `Big_Hand_Arm.prefab`.
- Controller: `A/_Game/AnimatorAndClip/Bots/Zombie/bot_zom_bighand/Bot_BigHand.controller` (`Bot_BigHand_Old.controller` là bản cũ, bỏ qua).
- Config `Bot_Big_Hand_ConfigSO.asset`: HP **800**, damage **25**, moveSpeed **2**, timeReload **3**, damageScales Normal 1 / Weekness 1.5, botType 8 (**zombieNorsuit** — dùng chung route với zombie thường). `isBoss=0` -> bị Gas (nổ lan) giết ngay.
- Wave: `BotConfigGameZombie 2.asset:26-34`: `botType 8, botQuantity 3, botDelaySpawn 4.5, WaitToSpawn 1` (3 con, cách nhau 4.5 s, bắt đầu t=1 s).

### 2.2 Máy trạng thái (`BotBigHandState.cs`)
`haveStart = 1` -> `OnEnable` vào **Start** (không vào Move). State đăng ký: Move, Attack, Dead, DeadExplosion, Start. Ưu tiên: `DeadExplosion > IsDead -> Dead > điều kiện riêng`.

```
Start(0.5s) -> Move(đi theo WayPoints[1..]) --hết đường--> Attack (vòng lặp vô hạn) ; mọi state -> Dead / DeadExplosion
```
| State | Chi tiết | Nguồn |
|---|---|---|
| **Start** | `BatTu = batTuKhiStart = false`; coroutine `timeDelay = 0.5 s` -> `isStartDone`. Không phát âm (`CanPlayAudio=0`), không đổi anim bool (`changeAnimEqualBool=0`). Nếu bị bắn trong lúc Start: `OntakeDame()` -> `isStartDone=true` ngay (bỏ qua phần chờ) + kích hoạt cho các zombie "đang ăn" trong scene (`BotManager.AllZBEatAttack`) | `BotBigHandStart.cs:19-93`, `BotBigHandState.cs:77-92` |
| **Move** | `EnterState`: `Invoke(Init, 0.1 s)`; `Init`: `anim.SetBool("DoneStart",true)`, `path = botNet.Path`, `moveIndex = isHaveParent ? list[0]=2 : list[1]=1` (list = [2,1]), `SetMoveStyle` (isMoveStyle=1): `Random.Range(0,100)%2==0` -> `MoveStyle=1` (Run) + `MoveSpeedScale=1.0`; lẻ -> `MoveStyle=0` (Walk) + `MoveSpeedScale=1.5`. `UpdateState`: `SetBotMove(WayPoints[moveIndex])` (2 m/s), `distance<0.1` -> `moveIndex++`; `moveIndex==Count` -> `isMoveDone` | `BotBigHandMoveState.cs` |
| **Attack** | `EnterState`: `ator.SetBool("isMoveDone", true)`; coroutine vòng lặp (xem 2.4); `UpdateState` mỗi frame `RotaToTarget()` (snap yaw về player, `euler.x=0`) | `BotBigHandAttackState.cs` |
| **Dead** | `volume=0.2`; (âm chết CHỈ phát nếu `DeadExplosion` và random chẵn — chết thường KHÔNG có âm); `Path.IsUse=false`; `BotDeath.GetBotDeath()`; `isDead=true`; sau **2 s** `SetActive(false)` | `BotBigHandDeadState.cs` |
| **DeadExplosion** | `OnBotDead.Invoke()`, `BotDeathHandler.OnBotDeath`, phát `listSounDead[0]`, bắn trigger `E_Truoc/E_Sau/E_Trai/E_Phai` theo hướng so với tâm nổ (`posExplosion`); sau **5 s** tắt object. (Trong controller cả 4 state E_* đều dùng cùng clip Dead.) | `BotBigHandDeadExplosion.cs` |

### 2.3 Trạng thái ban đầu và điểm dừng (yêu cầu bổ sung)
- **Spawn**: tại `WayPoints[0]` của route `zombieNorsuit` (3 điểm), hiện ngay, mặt quay về player (LookAt, 0.1). Animator default state **`zom_nhayxuong`** = clip `bot_zom_bighand_Walk_Start` (1.033 s, không loop; "nhảy xuống/bước vào"), transition `hasExitTime 0.95` -> `MoveStyle` blend tree. Không có cutscene. Do Start 0.5 s + Move.Init 0.1 s, bot đứng yên ≈ **0.6 s** tại điểm spawn trong khi chạy clip Walk_Start, rồi mới đi (anim Walk_Start tiếp tục đến ≈0.98 s rồi vào Walk/Run).
- **Đường đi**: `WayPoints[1] -> WayPoints[2]` (bỏ điểm 0). Route `zombieNorsuit` Map6/WWZ2: 3 điểm, dài 18.9-29.8 m (≈9.5-15 s ở 2 m/s). **Điểm dừng = WayPoints[cuối]**, cách player **4.6-6.9 m theo XZ** (`routes.zombieNorsuit[*].stats.endToTargetXZ`, `maps/*.summary.json`). KHÔNG dùng `AttackWayPoints` (rỗng với route này). Không có "tầm tấn công" — chỉ cần đến điểm cuối.
- **Hướng mặt khi dừng**: chuyển state Attack -> snap quay về player mỗi frame (yaw), không slerp.

### 2.4 Chu kỳ tấn công (code) và anim (độc lập nhau)
Code (`BotBigHandAttackState.AttackRoutine`, `:40-64`), lặp vô hạn khi chưa chết:
1. chờ `Random.Range(minDelay=1, maxDelay=4)` s;
2. `OnTakeDamagePlayer(25)` + `EffectUI.Play()` (**damage 25, không kiểm tra khoảng cách, không có âm thanh tấn công trong code**);
3. chờ 1 s;
4. `ator.SetBool("isReload", true)` (param này không điều khiển transition nào) chờ `timeReload = 3 s`; `isReload=false`; quay lại bước 1.
=> chu kỳ **5-8 s / lần 25 damage**.
Anim (controller): `MoveStyle --isMoveDone=true--> Shoot` (clip `bot_zom_bighand_Attack2`, 3.8 s) `--hasExitTime 0.877--> Reload` (clip `bot_zom_bighand_Idle`, 3.333 s loop, exit 0.873) `--> Shoot` ... luân phiên liên tục, không đồng bộ với đòn damage.
- 3 event `AnimEvent` trong `Attack2` (`AnimEvent.cs`): t=0.667 `TriggerExplosionAoe2`, t=1.533 `TriggerExplosionAoe3`, t=2.567 `TriggerExplosionAoe4`: di chuyển particle `BigConcreteImpact` (Decal, MetalImpact, rocks scale 1.5, Smoke 0.35) tới điểm AOE rồi `Play()` + `PlayOneShot(Tanker_rock_light.mp3)`. Toạ độ local so với bot: `AOE 2.0` (-1.47, 0, 2.02) [aoe2], `AOE 2.1` (1.72, 0, 1.2) [aoe3], `AOE 2.2` (-0.28, 0, 2.4) [aoe4]; `AOE 1.0` (0.01,-0.01,2.55) [aoe1] không được event nào gọi. Đây là các cú đập bàn tay xuống đất trước mặt (chỉ thị thị giác; **damage player chỉ do bộ đếm thời gian**).
- Clip `bot_zom_bighand_Attack1` (2.467 s) tồn tại nhưng không có state nào dùng.

### 2.5 Điểm yếu — bàn tay phải (`WeaknessExplosionController.cs`)
| Thông số | Giá trị |
|---|---|
| Vật thể | GameObject `Weakness` (SphereCollider bán kính **0.18**, layer 10 `WeakPoint`, tag `WeakPoint`) gắn vào xương bàn tay (cha là transform trong FBX, không đọc được tên) |
| `explosionThreshold` | **600** (cộng dồn damage đã nhân 1.5 của đòn trúng điểm yếu: `OnWeaknessTakeDamage` -> `currentDamage += damage`) |
| Hiệu ứng scale | `weaknessPoint.localScale` Lerp từ ×1 đến `maxScale=1.5` theo `currentDamage/600`, tốc độ `Lerp(.., dt*scaleSpeed=3)` (cục "phồng lên" trước khi vỡ) |
| Khi `current ≥ 600` | `ExplodeWeakness`: VFX `explosionVFX` tại điểm yếu, `Tanker_WeaknessExplode.mp3` (vol 0.5, 3D, maxDist 250), `instantKillOnExplosion` -> `CacularHealth(damage 99999, Normal)` => bot **chết ngay (Dead state, KHÔNG phải DeadExplosion)**; ẩn `rightHand`, lấy `Big_Hand_Arm` từ ObjectPool đặt tại `bakeRightHandParent` (cánh tay rời: Rigidbody + 2 CapsuleCollider, tự trả pool sau `timeLifeEx=3 s`), tắt `Weakness` |
| Damage lên HP bot khi bắn điểm yếu | cũng trừ HP bình thường: `ceil(dmg×1.5)` (BotNetwork) |
- HP 800: nếu bắn thân (Normal, ×1) thì cần nhiều đạn hơn; bắn tay (Weekness ×1.5) chỉ cần tích lũy 600 (đã nhân 1.5) rồi nổ tay và chết ngay bất kể HP còn lại.

### 2.6 Clip animation (`A/_Game/AnimatorAndClip/Bots/Zombie/bot_zom_bighand/`, 30 fps)
| Clip | Dài | Loop | State |
|---|---|---|---|
| `_Walk_Start` | 1.033 s | không | `zom_nhayxuong` (default) |
| `_Walk` | 1.033 s | loop | blend `MoveStyle`=0 |
| `_Run` | 0.7 s | loop | blend `MoveStyle`=1 |
| `_Attack2` | 3.8 s | không | `Shoot` (events AOE ở trên) |
| `_Idle` | 3.333 s | loop | `Reload` |
| `_Dead` | 2.8 s | không | `DeathBlendTree` (isDead) + 4 state `ZombieNormal_Explosion_Death*` (E_* trigger) |
| `_Attack1` / `_Turn_L` (1.4 s) / `_Turn_R` (1.4 s) | — | — | không dùng trong controller |
Controller params: `isMoveDone, isDead, isHit, isParachuteDone, isMove, isOnLand, isReload` (bool); `DoneStart` (bool, không có transition dùng); `DeadStyle, MoveStyle, MoveSpeedScale` (float; `MoveSpeedScale` default 1.5, là speed multiplier của state `MoveStyle`); trigger `E_Truoc/E_Sau/E_Trai/E_Phai`. Transition: `MoveStyle/Shoot/Reload/Hit --isDead--> DeathBlendTree` (0.25 s); `MoveStyle --isHit--> Hit`, `Shoot --isHit--> Hit` (isHit chỉ set bởi `SetTrigger("isHit")` của `HumanMoveBase.OnHit` — Rocket; param là bool nhưng code gọi SetTrigger: Unity báo lỗi kiểu, không chắc có hoạt động).

### 2.7 VFX / SFX
- Prefab con: `eyeGreen` (mắt xanh sáng, trên đầu), `Electric` (VFX giật điện, ở (0,1.2,0)), `healthBarImage`, 2× `BloodExplotionHead` (máu khi trúng), `BigConcreteImpact` (đập đất), `Stone1` rocks.
- SFX: `Tanker_rock_light.mp3` (đập đất), `Tanker_WeaknessExplode.mp3` (vỡ tay), `zom_dead_man1/2.mp3` (chỉ khi chết nổ).

### 2.8 Khác zombie thường
- 800 HP (zombie thường ~150), có điểm yếu cố định (tay) có thể kill nhanh, animation đập đất 3 nhịp, đòn damage theo timer 1-4 s (thường là 1 s cố định), tay có thể bị cắt rời.

### 2.9 Không chắc
- `bot_zom_bighand.prefab` không có collider thân trong phần đọc được (collider thân nằm trong FBX instance dạng "stripped", chưa giải); chỉ thấy `Weakness`(Sphere), `ColliderBlockBot` (Box, tắt). Hitbox thân bot: **chưa xác định**.
- `Bot_Zom_Bomber_ConfigSO` dùng cùng model/tên "BotBigHand" nhưng được bot_zom_bomber dùng (xem mục 3); config này **không** phải của BigHand.

---

## 3. BOMBER (`bot_zom_bomber`) và DOG (`bot_zom_dog_suicide`, `bot_zom_dog`)

### 3.1 File / prefab / config
- Bomber & Dog suicide dùng **cùng bộ script mới**: `A/NAMHP/Zombie/Bot_Zom_Bomber/` — `BotBomberStateMachine` (FSM generic `ZombieState`, khởi tạo bằng `BotContext{botNetwork, botConfigSO, Animator, audioSource}`), `BotBomberMoveState`, `BotBomberAttackState`, `BotBomberDeadState`, `AnimEventBomber`, `ExplosionBotSuicide`. (`A/NAMHP/Zombie/ZombieBaseState.cs`.) Thư mục `Bot_Zombie_Dog` rỗng — không có script riêng cho dog.
- Prefab: `A/_Game/Resources/Bot/bot_zom_bomber.prefab` (guid `699e2841…`), `bot_zom_dog_suicide.prefab` (guid `b48bc23b…`). Cả hai `isBoss = 1` (miễn nhiễm Gas / DeadExplosion; hiển thị thanh máu khi bị Gas).
- Bomber: config `Bot_Zom_Bomber_ConfigSO.asset` **HP 3000, damage 25, moveSpeed 2** (tên asset ghi "BotBigHand" nhưng đúng là config của bomber: `botContext.botConfigSO` và `BotNetwork.botConfigSO` trong prefab trỏ guid `b0ff72c9…`). Dog suicide: `Bot_Zom_Dog_ConfigSO.asset` **HP 800, damage 20, moveSpeed 5**, botType 16 ZombieSuicide.
- Wave: `BotConfigGameZombie 1.asset`: `bot_zom_dog_suicide` ×5, delay 6 s, wait 0, botType **ZombieSuicide**; `bot_zom_bomber` ×3, delay 4 s, wait 2 s, botType **ZombieSuicide** (cả hai dùng chung path list `ZombieSuicide`).
- Prefab `bot_zom_dog.prefab` (dog thường, không "suicide"): dùng FSM zombie thường `botZomNorsuit*` (Start `timeDelay 0.6`, `batTuKhiStart 1` = bất tử trong Start, `CanPlayAudio 1`, `isMoveStyle 0`, moveIndexList [2,1]) với `Bot_Zom_Dog_ConfigSO` (HP 800, speed 5, damage 20, `isBoss 0`), controller `A/Animator/AC_Zom_Dog_Fall.controller` (state default `bot_zom_dog_jump_start_Fixed` -> onair -> landing -> run: dog nhảy xuống rồi chạy). Chỉ xuất hiện trong `TestScene`/`Map6_Zombie_Test`, **không có wave config dùng** => ít quan trọng; tấn công = chu kỳ của zombie thường (`botZomNorsuitAttackState`: phát âm, chờ 1 s, damage, chờ 1 s, reload 3 s).

### 3.2 Máy trạng thái Bomber / Dog suicide
`OnEnable` -> **Move** (không Start). Chỉ có `Move, Attack, Dead` (không DeadExplosion). 
```
Spawn(WayPoints[0]) -> Move(WayPoints[0..cuối], quay tại chỗ nếu lệch >5°) --hết đường--> Attack (quay mặt + isAttack) --5s--> SetActive(false)
        Move/(Dead) <- IsDead: chỉ Move có chuyển sang Dead; Attack KHÔNG bao giờ chuyển sang Dead (GetNextState bị comment)
```
| State | Chi tiết | Nguồn |
|---|---|---|
| Move | `EnterState`: `moveIndex=0`, `isMoveDone=false`. `ZombieMove`: bỏ qua nếu `isHaveParent`; nếu `moveIndex>=Count` -> `isMoveDone`. Khoảng cách chiếu XZ tới waypoint `<0.1 m` (`sqrMagnitude<0.01`) -> `moveIndex++`. Nếu góc giữa `modelTransform.forward` và hướng tới điểm `>rotationThreshold=5°` -> `isRotating`: xoay model con tại chỗ bằng `Slerp(.., rotationSpeed*dt)` (**bomber 5, dog 10**) cho đến khi góc ≤5°; rồi `humanMoveBase.SetBotMove` (đi, tốc độ `moveSpeed`). | `BotBomberMoveState.cs:59-175` |
| Attack | `EnterState`: `LookAtAndAnimate(root, player, anim, rotationSpeed (bomber 5, dog 10), "isAttack")` — xoay yaw về player rồi `isAttack=true`; song song `DelayAttack` **5 s** (`delay=5`) -> `gameObject.SetActive(false)`. Không bao giờ thoát state. | `BotBomberAttackState.cs` |
| Dead | `Path.IsUse=false`, `ResetKillData`, `BotDeath.GetBotDeath()`, `isDead=true`, sau **5 s** `SetActive(false)` | `BotBomberDeadState.cs` |
Bị bắn chết khi đang Move -> Dead -> **nổ ngay** (xem 3.4: sự kiện trong clip chết). Đã sang Attack (đang nổ/đang chờ 5 s) thì state không đổi.

### 3.3 Đường đi & điểm dừng
- Spawn tại `WayPoints[0]` của route **ZombieSuicide**, LookAt player, hiện ngay; không anim xuất hiện. Anim đầu: Bomber `walk`; Dog `Run` (default state của từng controller). Animator `ApplyRootMotion = 1` ở cả hai (clip không chắc có root motion; vị trí do code điều khiển — **không chắc**).
- Route (từ `maps/*.summary.json`): `scene_wwz02_section1`: 4 điểm, dài 40.7-45.0 m; `scene_wwz_map_6_round_9` / `Map6_Zombie_Test` / `CreateZombie`: 3 điểm, dài 22.5-39.9 m. Ví dụ `MapHouse1SpawnPoint` (13.08, 0.007, 19.954) -> (5.058, 0.007, 17.338) -> (0.652, 0.007, 3.938) (map 6).
- **Điểm dừng = WayPoints[cuối]**, cách player **3.2-3.9 m (XZ)** (gần hơn zombie thường 4.6-6.9 m, bot đến sát player). Không dùng AttackWayPoints. Khi tới nơi: xoay mặt về player (Attack) rồi nổ tại chỗ.
- Thời gian đi: bomber 2 m/s -> 11-22 s; dog 5 m/s -> 4.5-9 s.

### 3.4 Nổ và damage (event trong clip)
`AnimEventBomber.cs`: `SpawnBomb()` lấy `bombPrefab` từ ObjectPool đặt tại `spawnPoint` (**bomber: `boomReciever`** local (0,1.37,0); **dog: `Explosive`** local (0,0.9,0)) và `SetActive`. `TakeDamageToPlayer()`: `OnTakeDamagePlayer(botConfigSO.damage)` + `EffectUI.Play()` + `BotDeath.GetBotDeath()` + `Vibration.StartShaking()` (rung camera mặc định). `HideBody()`: tắt `body` (mesh) + `eyes`. `OnEnable`: bật lại body/eyes (dùng cho pool).
| Bot | Clip / state | Dài | Event (t -> hàm) | Ý nghĩa |
|---|---|---|---|---|
| Bomber | `explode` (`deadExplose`, từ `walk` khi `isAttack`) | 1.533 s | 0.783 `SpawnBomb`, 0.783 `TakeDamageToPlayer`, 0.800 `HideBody` | tới nơi -> nổ, **25 damage** cho player + rung camera |
| Bomber | `dead` (khi bị bắn chết khi đang đi) | 3.2 s | 0.450 `SpawnBomb`, 0.517 `HideBody` | nổ tại chỗ, **không damage player** |
| Bomber | `hit` (trigger `isHit`, chỉ Rocket) | 1.333 s | — | -> về `walk` |
| Dog suicide | `ExplosionDie` = `bot_zom_dog_dead1_Fixed` (từ `Run` khi `isAttack`) | 1.133 s | 0.000 `SpawnBomb`, 0.000 `TakeDamageToPlayer`, 0.033 `HideBody` | tới nơi -> nổ ngay, **20 damage** player |
| Dog suicide | `GunDie` = `bot_zom_dog_dead_Fixed` (`isDead`) | 2.133 s | 0.000 `SpawnBomb`, 0.033 `HideBody` | bị bắn chết -> nổ ngay tại chỗ, không damage player |
| Dog suicide | `ExplosionHit` = `Hit_Fixed` (`isHit`) | — | — | về `Run` |
- **Hiệu ứng nổ (`bombPrefab`)**: bomber -> `A/_Game/ManhKD/Zom_Bomber/BomberExplotion 1.prefab`; dog -> `BomberExplotion 2.prefab`. Gồm nhiều ParticleSystem (Meat, Water, BloodCloud, Blood, BloodHit, Blooddrop, Bloodball, ...) + `Effect.cs` `_lifeTime 2` + AudioSource `Tanker_WeaknessExplode.mp3` (PlayOnAwake, vol 0.5) + **`ExplosionBotSuicide`**.
- **`ExplosionBotSuicide`** (`OnEnable` -> `DealDamageInRadius`): `Physics.OverlapSphereNonAlloc(explosionCenter, radius, targetLayer = layer 6 "Bot")`: **bomber `explosionRadius = 2`, dog `explosionRadius = 1`; `explosionDamage = 800`, loại `DamageType.Gas`** lên mọi `BotNetwork` trong bán kính (kể cả zombie khác và chính bot nổ vì phép loại trừ so sánh sai đối tượng) -> zombie thường `isBoss=0` nhận Gas => `DeadExplosion=true` => **chết văng ngay bất kể HP** (nổ dây chuyền); bot `isBoss=1` (Ogre, bomber, dog) chỉ mất 800 HP. Cũng dùng làm `botDeathEffect` khi Ogre chết (`BomberExplotion 1`).
- `BotNetwork.TakeDamage` bỏ qua nếu `isDead`; bomber đã tới Attack phase thì `isDead` có thể bị set nhưng state không đổi.

### 3.5 Clip & controller
**Bomber** `A/_Game/AnimatorAndClip/Bots/Zombie/bot_zom_bomber/bot_zom_bomber_base.controller` (default `walk`): params `ScaleMoveSpeed` (float 1.2, speed multiplier của `walk`), `isAttack`, `isDead` (bool), `isHit` (trigger). `walk --isAttack--> deadExplose` (0.25), `walk --isDead--> dead` (0.25), `walk --isHit--> hit` (0.25), `hit --exitTime 0.84--> walk` (0.21), `hit --isDead--> dead`. Clip (60 fps): `walk` 2.0 s loop (chu kỳ thực 1.67 s), `idle` 3.2 s loop (không dùng), `hit` 1.333, `dead` 3.2, `explode` 1.533.
**Dog** `A/_Game/AnimatorAndClip/Bots/Zombie/bot_zom_dog/Zom_Dog_Animator.controller` (default `Run`): params `ScaleSpeed` (float 1.0, speed của `Run`), `isAttack`, `isDead`, `isHit`(trigger). `Run --isAttack--> ExplosionDie`, `Run --isDead--> GunDie`, `Run --isHit--> ExplosionHit`, `ExplosionHit --exit 0.625--> Run`. Clip (30 fps): `run_Fixed` 1.067 s loop; `jump_start/onair/landing` (0.2/1.0/0.267 s) và `idle_Fixed` 3.2 s, `attack_Fixed` (Bite) 1.6 s tồn tại nhưng không có transition (không dùng).

### 3.6 VFX / SFX
- Bomber: `eyeGreen` trên đầu; `Electric`; nổ `BomberExplotion 1` (máu/thịt + `Tanker_WeaknessExplode.mp3`). Dog: `VFX_Flame (1)` (lửa ở mắt, tag Eye), `eyeGreen`, nổ `BomberExplotion 2`; AudioSource MinDistance 15, MaxDistance 200, PlayOnAwake với clip null.
- Camera shake khi nổ trúng player: `Vibration.Instance.StartShaking()` (thông số mặc định của Vibration).

### 3.7 Khác zombie thường
- Không bắn/đánh; tự sát gây damage 1 lần (bomber 25, dog 20) rồi biến mất; chết cũng nổ (gây nổ dây chuyền Gas lên zombie khác trong 2 m/1 m); miễn nhiễm Gas; HP bomber 3000 (rất trâu), dog 800; dog chạy 5 m/s.

### 3.8 Không chắc
- Hitbox thân dog/bomber là các BoxCollider trên xương (layer Bot); không có điểm yếu riêng.
- `ApplyRootMotion` bật nhưng chưa kiểm clip có curve root motion hay không.

---

## 4. BOSS CHAINSAW ("Deathsaw") — `boss_zom_chainsaw`

### 4.1 File / prefab / config
- Script: `A/ManhGV/Map/Boss_Chainsaw/Scripts/` — `BossZomChainSaw.cs` (enum `bossChainSawState {Idle, Attack, Hit, Dead, Move, Run}` + state machine + cơ chế đếm đạn + nổ chết), `bossChainSawState_Run.cs`, `BossZomChainSaw_Move.cs`, `BossZomChainSaw_Attack.cs`, `BossZomChainSaw_Idle.cs`, `BossZomChainSaw_Hit.cs`, `BossZomChainSaw_Dead.cs`, `AnimConfig.cs` (SO danh sách đòn).
- Prefab: `A/ManhGV/Bot/boss_zom_chainsaw.prefab` (guid `918ce316…`): root scale **1.15**, model con `boss_zom_chainsaw_base` scale 1.35, `healthBarRenderer` ở (0,2.44,0), `Center` (0,1.14,0), `DeadEffect` (0,1.68,0.11) với 2 `DeadExplotion_1` scale 4, `Electric`, `CollideParticle` trên `joint1` (lưỡi cưa), `eyeGreen`.
- Controller: `A/ManhGV/Map/Boss_Chainsaw/AnimatorAndClip/AC_bossZomChainsaw.controller`.
- Config `A/ManhGV/Map/BotConfingSO/BossZom_chainsawConfigSO.asset`: **HP 30000, damage 100, moveSpeed 3.3** (bị code ghi đè 3.3/1.5 lúc chạy), **timeReload 3**, botType 13 BossChainsaw, `damageScales` rỗng (mọi loại = ×1; **không có điểm yếu thực**: `head` có tag `WeakPoint` nhưng layer 6 nên chỉ tính Normal; `joint1` (lưỡi cưa) tag `Armor` + `CollideParticle` tia lửa). `isBoss=1`.
- SO đòn tấn công `AnimAttackBossChansawConfig.asset` (`AnimConfig.anims`): 
  | style | clip | timerTakeDamage (s) | timerEndAnim (s) |
  |---|---|---|---|
  | 0 | `normalatk_leftright` (2.733 s) | 1.10 | 2.22 |
  | 1 | `normalatk_updown` (3.233 s) | 1.28 | 3.07 |
  | 2 | `specialatk` (4.967 s) | 2.08 | 4.29 |
  | 3 | `halfcut` (9.133 s) | 3.28 | 9.04 |
- Wave: `BotConfigGameZombie.asset` (map WWZ8/Pefoment…): `boss_zom_chainsaw` botType 13, `botQuantity 1, botDelaySpawn 0, WaitToSpawn 15`. Route `BossChainsaw` có trong mọi map (xem 4.4).
- Tham số prefab (`BossZomChainSaw`): `countBulletToHit = 180`, `_radiusExplosion = 8`, `_layerHit = 64` (layer Bot), `_centerExplosion = Center`.

### 4.2 Máy trạng thái
`OnEnable` -> **Run** (`BossZomChainSaw.cs:70-74`). Thứ tự ưu tiên mỗi `GetNextState`: `IsDead -> Dead` trước, rồi điều kiện riêng. Không có state Start/Roar/cutscene trong luồng game.
```
Run(đi hết WayPoints) -> Attack -> {50% Move(đến AttackWayPoint ngẫu nhiên) -> Attack ; 50% Idle(3s) -> Attack} ... lặp vô hạn
Attack/Move --[đủ 180 phát trúng]--> Hit(3.01s) -> Attack ;  mọi state -> Dead
```
| State | Chi tiết (nguồn) |
|---|---|
| **Run** | `EnterState`: `Invoke(Init, 0.1)`. `Init`: `config.moveSpeed = 3.3` (ghi vào SO), `ChangeAnim("Run")`, `moveIndex = isHaveParent ? list[0]=2 : list[1]=1` (list [2,1]). `UpdateState`: `SetBotMove(WayPoints[moveIndex])`, `distance<0.1` -> `moveIndex++`, `==Count` -> `isMoveDone` -> **Attack** (`bossChainSawState_Run.cs`). |
| **Attack** | `Init`: `animStruct = anims[Random.Range(0, 4)]` (đều xác suất); `ChangeAnim("Attack")` + `SetInteger("AttackStyle", style)` (AnyState: `Attack && AttackStyle==N` -> clip tương ứng, blend 0.25 s); `PlayOneShot(listSoundAttack[0])` (luôn phần tử 0); `_source.volume=0.26`; coroutine `IEAttack`: `RotaToTarget()` **một lần** (snap yaw về player), chờ `timerTakeDamage`, `EffectUI.Play()` rồi nếu `!IsDead` -> **`OnTakeDamagePlayer(100)`** (không kiểm tra khoảng cách), chờ nốt tới `timerEndAnim` -> `attackDone`. Sau đó `Random.Range(0,50)%2==0` -> **Move**, ngược lại -> **Idle**. Nếu `isHit` -> **Hit** (hủy coroutine = đòn bị hủy, không gây damage). (`BossZomChainSaw_Attack.cs`) |
| **Move** | `Init`: `config.moveSpeed = 1.5`, chọn `moveIndex` ngẫu nhiên trong `AttackWayPoints` **khác điểm hiện tại**, `ChangeAnim("Walk")`. `UpdateState`: `SetBotMove(AttackWayPoints[moveIndex])`; `distance<0.1` -> `DoneMove` -> **Attack**. Nếu `CanHit()` -> **Hit**. (`BossZomChainSaw_Move.cs`) |
| **Idle** | `ChangeAnim("Idle")`, `_source.Play()`, chờ `config.timeReload = 3 s` -> **Attack**. (`BossZomChainSaw_Idle.cs`) |
| **Hit** (choáng) | `ChangeAnim("OnHit")` (clip `onhitbomb` 3.033 s), `PlayOneShot(Chainsaw_Roar 1.mp3)` (4.92 s) vol 0.26, chờ **3.01 s** -> **Attack**. (`BossZomChainSaw_Hit.cs`) |
| **Dead** | dừng 2 AudioSource; `ResetKillData`, medal 4; `vfx_explorionHed.Play()` (DeadEffect = nổ đầu); **`CheckHitColliderHitExplosion()`**; `BotDeathHandler.OnBotDeath`; `Path.IsUse=false`; `BotDeath.GetBotDeath()`; `ChangeAnim("Death")` (-> `headblow_diefront`, 3.367 s); sau **5 s** `SetActive(false)`. (`BossZomChainSaw_Dead.cs`) |

- **Cơ chế choáng**: mỗi lần boss nhận 1 phát trúng (`botNetwork.OnTakeDamagePlayer`, kể cả Gas) -> `PlusBulletToHit()` (`countBullet++`, **ở mọi state**, vì `Attack.OnEnable` đăng ký ngay). Khi đang Attack/Move và `countBullet >= 180` -> `countBullet=0`, vào **Hit**. Nghĩa là cứ **180 phát trúng** thì boss choáng 3 s (và hủy đòn đang tung).
- `BotNetwork.ChangeAnim(name)`: chỉ `SetTrigger` nếu `name != currentAnimName` (`BotNetwork.cs:296-310`) -> không lặp lại trigger cùng tên liên tiếp (các chuyển state đều đổi tên anim nên ổn).
- **Nổ khi chết** (`BossZomChainSaw.CheckHitExplosion`, `:118-157`): `OverlapSphere(Center, radius 8, layer Bot)`; mọi `BotNetwork` trong 8 m nhận `DamageType.Gas`, **damage 10000** (+ `posExplosion = vị trí boss` cho anim văng) => zombie thường chết nổ ngay, bot `isBoss` (bomber 3000 HP, dog 800 HP...) cũng chết.

### 4.3 Khoảng cách, tư thế ban đầu, điểm dừng (yêu cầu bổ sung)
- **Spawn**: tại `WayPoints[0]` của route `BossChainsaw` (3 điểm), LookAt player, hiện ngay; animator default = `boss_zom_chainsaw_idle` (loop 2.4 s) trong 0.1 s đầu rồi `Run`. **Không cutscene vào, không roar trong gameplay.** (Asset `Cutscene Chainsaw`/`CutSceneManager_ChainSaw 2.prefab` tồn tại — xem 4.6 — nhưng **không scene/script nào gọi**.)
- **Đường đi**: `WayPoints[1] -> WayPoints[2]` ở tốc độ **3.3 m/s** (clip `run` 0.8 s loop). Route (map6/WWZ2…, Y theo map 0.05): 
  | Way | P1 (spawn) | P2 | P3 (điểm cuối) | Dài | P3 cách player (XZ) |
  |---|---|---|---|---|---|
  | 1 | (5.857, 44.075) | (-1.399, 42.271) | (-1.309, 6.681) | 43.07 m | **6.08 m** |
  | 2 | (7.287, 46.242) | (0.979, 43.010) | (-0.768, 7.064) | 43.08 m | **6.37 m** |
  (Map `Map_Pefoment` WWZ8: cùng route nhưng Z +2.7 do player ở z=3.658: end cách 4.5-4.8 m.) Thời gian chạy ≈ 13 s.
- **Điểm dừng tấn công**: sau Run xong tấn công **tại P3**. Có **danh sách `AttackWayPoints` dùng chung 3 điểm** ("Point1 (1)", "(2)", "(3)") trên đường ngang trước người chơi: (-2.92, 5.60), (0.165, 6.07), (2.27, 5.14) (Y 0.05; WWZ8: z+2.69 = 8.29/8.76/7.83). Sau mỗi đòn có 50% đi bộ (1.5 m/s, anim Walk, `distance<0.1`) tới một trong 3 điểm đó (khác điểm vừa dùng), rồi đánh tiếp; 50% đứng tại chỗ Idle 3 s. => boss lượn ngang trước player; khoảng cách tới `_localPlayer` (0.05, 0.75 XZ): Point1(1) = **5.69 m**, (2) = **5.32 m**, (3) = **4.92 m**; P3 cuối route = 6.08/6.37 m; **gần hơn Ogre (~16 m), xa hơn Dog/Bomber (3.2-3.9 m)**; không có tầm với/khoảng cách kiểm tra khi gây damage.
- **Hướng mặt**: lúc đi quay Slerp(10/s) theo hướng đi; mỗi lần vào Attack **snap yaw về player 1 lần** (không theo dõi liên tục trong lúc đánh; nếu người chơi không di chuyển thì không lệch).

### 4.4 Clip animation (`…/Boss_Chainsaw/AnimatorAndClip/`, 30 fps — không có AnimationEvent nào; mọi timing do code)
| Clip | Dài | Loop | Trigger vào |
|---|---|---|---|
| `boss_zom_chainsaw_idle` | 2.4 s | loop | `Idle` (default) |
| `boss_zom_chainsaw_walk` | 1.6 s | loop | `Walk` |
| `boss_zom_chainsaw_run` | 0.8 s | loop | `Run` |
| `boss_zom_chainsaw_normalatk_leftright` | 2.733 s | không | `Attack` + `AttackStyle==0` |
| `boss_zom_chainsaw_normalatk_updown` | 3.233 s | không | `Attack` + `AttackStyle==1` |
| `boss_zom_chainsaw_specialatk` | 4.967 s | không | `Attack` + `AttackStyle==2` |
| `boss_zom_chainsaw_halfcut` | 9.133 s | không | `Attack` + `AttackStyle==3` |
| `boss_zom_chainsaw_onhitbomb` | 3.033 s | không | `OnHit` |
| `boss_zom_chainsaw_headblow_diefront` | 3.367 s | không | `Death` |
| `boss_zom_chainsaw_roar` (3.433 s), `_onhit` (1.6), `_diefront` (3.467), `_dieback` (2.533), `_headblow_dieback` (2.4) | | | **không có transition tới** (dùng cho cutscene/dự phòng) |
Controller: params `AttackStyle` (int), `OnHitStyle` (int, không dùng), triggers `Attack, OnHit, Run, Walk, Idle, Death`. Tất cả transition AnyState -> clip, `hasExitTime=0`, blend 0.25 s, không có transition nào ra khỏi (clip hold pose cuối nếu không đổi).

### 4.5 VFX / SFX
- 2 AudioSource trên root: `_source` (vol 0.1, không loop, clip guid `459a29bf…`) và `_sourceDefault` (vol 0.9, **loop**, PlayOnAwake, clip guid `cfe8703f…` = tiếng cưa máy chạy nền). **Các guid clip này không tồn tại trong checkout (.meta mất)** nên không biết chính xác file; `listSoundAttack` = [guid `e1921610…`, `7d5a4edf…`] cũng không phân giải được. Các file có trong `Boss_Chainsaw/Sound/`: `chainsaw_idle.mp3` 3.98 s, `chainsaw_startup.mp3` 4.62 s, `chainsaw_end.mp3` 2.47 s, `SFX_ChainSaw_NormalAtk.mp3` 2.54 s, `SFX_ChainSaw_SpecialAtk.mp3` 5.07 s, `SFX_Chainsaw_StabCut2.mp3` 5.16 s, `SFX_Chainsaw_Split.mp3` 1.94 s, `SFX_Chainsaw_Suprise.mp3` 2.11 s, `Chainsaw_Roar(.1).mp3` 4.92 s, `Chainsaw_Die(.1).mp3` 2.23 s. Code chỉ phát: tấn công = `listSoundAttack[0]` (mọi style), Hit = `Chainsaw_Roar 1.mp3`, Idle = clip của `_source`, Dead = dừng hết (đoạn phát clip chết bị comment).
- VFX: `Chain` (xích cưa xoay — `Zom_Chainsaw_Chain_rotate` mat), `CollideParticle` tia lửa ở lưỡi cưa, `DeadEffect` (2 hạt nổ đầu), `Electric` (điện giật), thanh máu `healthBarRenderer` 0.8×0.08.

### 4.6 Cutscene (không gắn vào game)
- `A/ManhGV/Map/Boss_Chainsaw/Map/Map WWZombie7/Scene/Cutscene Chainsaw 2/CutSceneManager_ChainSaw 2.prefab`: đặt tại (16.32,-0.05,31.47); có `PlayableDirector` (Timeline `guid 7fc42d5f…` **bị thiếu trong checkout**, nên không biết dòng thời gian), `Cameras/Cam1_parent/Cam1` (camera cutscene, có `VibrationWithCutSceneCam`), `boss_zom_chainsaw` (model scale 1.5 tại (1.27,-0.04,1.51)), một zombie `bot_zom_nor_base` (animator `bot_zom_nor_halfcut.controller`, bị cưa đôi: mesh `bot_Screamer_Z_cutscene`, hiệu ứng máu/nội tạng/não `brain_part_1`, Burst/Spray/Drops/Arcs), canvas tên boss **"DEATHSAW"** (font Lacquer, nền `BloodBacground.png`), đạn "Anchor".
- `VibrationWithCutSceneCam.TriggerShake(violence)`: `shakeAmount = 1/violence`, rung 0.5 s (`x,z ±0.5×amount`, `y ±1.2×amount` mỗi frame, cộng dồn vào localPosition rồi reset).
- Âm thanh cutscene: `Cutscene Chainsaw/SFX_Chainsaw_RoarNew4.mp3`, `SFX_Chainsaw_BGMusic8.mp3`, `Cutscene Chainsaw 2/SFX_Chainsaw_Fall.mp3`.
- Không có scene `.unity` hay script nào tham chiếu prefab/cutscene này (grep) => cutscene chỉ là asset dự phòng. Muốn làm cutscene trên Three.js phải tự dựng (camera cắt cảnh + roar + tên boss).

### 4.7 Khác zombie thường
- 30000 HP; damage 100 (zombie thường 10-25); không bị Gas giết; choáng theo bộ đếm 180 phát; 4 kiểu đòn ngẫu nhiên với thời điểm damage khác nhau (1.1-3.28 s); đòn halfcut 9 s; nổ AoE khi chết giết mọi bot trong 8 m.

### 4.8 Không chắc
- File âm thanh thực sự gắn với từng `AudioSource` (guid mất).
- `halfcut` có thể là đòn "cắt đôi" cưa người chơi; trong code vẫn chỉ trừ 100 máu.

---

## 5. NẮP CỐNG SEWER (`SewerController`) và zombie bò lên từ cống

### 5.1 Hai thành phần tách biệt
1. **Nắp cống nổ** (`A/NAMHP/Zombie/NapCong/SewerController.cs`, kế thừa `physicexplo` ở `A/CHUNGTQ/PhysicExplosion/physicexplo.cs`) — chỉ là **hiệu ứng cảnh**; không sinh zombie.
2. **Zombie bò lên** = bot thường `bot_zombie_nor_crawl_bikini` (botType 14 `zombieNorCrawl`) có state Start dài 4 s phát anim `ClimbUp`; điểm spawn trùng vị trí cống (tạo bởi dữ liệu route chứ không do SewerController).

### 5.2 Nắp cống (prefab `A/_Game/Models/Props/Sewer/SewerWithEffect.prefab`)
- Cấu trúc: root `SewerWithEffect` (AudioSource `Sewerblast_sfx.mp3` 2.22 s, vol 0.75, 3D MaxDist 500) / `MiengCong` + `MiengCong.001/.002` (miệng cống) / **`NapCong`** (nắp: BoxCollider (0.85, 0.033, 0.85), Rigidbody, `SewerController`) / `NapCong/CenterOfExplosion` local (-0.25, -0.53, 0.49) / `Effect (5)` (tắt sẵn; Dust (scale 0.5,2.5,0.5) + Stones1). Layer 9 (`Ground`).
- Thông số `SewerController` trong prefab: `radius 20, power 500, gravityforce -18, physicTime 5, disableObjAffterStopPhysic true, isAirplane true, timedisableBoxesAirplane 5, isCheckCollision true, _delayTime 3`.
- Luồng (`SewerController.cs`): `Update`: `_timer += dt`; khi `_timer >= 3 s` và chưa active -> `ActivePhysicExplosion()` đúng **1 lần** tại **t = 3 s kể từ khi object bật** (scene load); `OnEnable` chỉ reset `_isActive=false` (không reset timer); dòng `Invoke(ActivePhysicExplosion, _delayTime)` bị comment.
- `ActivePhysicExplosion` (override): `base` (reset vị trí; `isAirplane` -> `transform.parent=null`; bật collider/rigidbody, `useGravity=true`, `AddExplosionForce(500, CenterOfExplosion, radius 20)` lên mọi Rigidbody trong mảng `physic` (nắp cống); `physicTime 5` đếm bằng `FixedUpdate`: mỗi bước, nếu `y` vật > gốc thì thêm gia tốc `-18` (`gravityforce`) để rơi nhanh; sau **5 s** `SetActive(false)` nắp, `Sleep`, trả cha/vị trí) + `_audioSource.Play()` (tiếng nổ cống) + `sewerParticle.SetActive(true)` (bụi + đá).
- **KHÔNG kích hoạt bằng cách bắn** (layer 9 = Ground, `WeaponController` raycast chỉ trúng mask bot/gas/reward/tank/weakpoint/concrete) — chỉ theo timer 3 s. (Câu hỏi "nổ khi bị bắn": **không**; không tìm thấy code nào gắn sự kiện bắn vào cống.)
- Vị trí cống trong map (nguồn `maps/*.summary.json: sewers`): `Map6_Zombie`: (-2.926,-0.009,17.341) và (2.106,-0.010,13.835); `scene_wwz02_section1`: (1.56,-0.083,13.81) và (7.606,-0.015,25.196); `scene_wwz03_section3` và `map_6_round_9` không có cống trong dữ liệu trích.

### 5.3 Zombie bò lên từ cống
- Prefab `A/NAMHP/Prefab/bot/bot_zombie_nor_crawl_bikini.prefab` (config trong prefab: `BotZom_nor_bikini_Fall_ConfigSO`: **HP 150, damage 15, moveSpeed 2**, timeReload 3, `isBoss 0`; asset `BotZom_nor_bikini_Sewer_ConfigSO` cùng chỉ số, botType 14, là config tương ứng loại cống). FSM zombie thường (`botZomNorsuit*`), `haveStart = 1`.
- Wave (`BotConfigGameZombie 2.asset`): botType **zombieNorCrawl (14)**: nhóm 1 `qty 3, delay 0.2 s, WaitToSpawn 8 s`; nhóm 2 `qty 3, delay 0.4 s, WaitToSpawn 16 s`. Nắp nổ lúc t=3 s, zombie ló lên lúc 8 s và 16 s (tức nắp đã bay trước 5 s).
- Route `zombieNorCrawl` (2 điểm: SpawnPoint -> Destination), ví dụ Map6: 
  | Way | WayPoints[0] (spawn = miệng cống) | WayPoints[1] (dừng) | Dài | Cách player XZ |
  |---|---|---|---|---|
  | 1 | (-2.946, -0.026, 17.44) (≈ cống 1 tại (-2.926,17.341)) | (-1.516, -0.052, 5.848) | 11.68 m | 5.33 m |
  | 2 | (2.088, -0.026, 13.894) (≈ cống 2 tại (2.106,13.835)) | (-0.14, -0.05, 5.904) | ≈8.3 m | 5.16 m |
  | 3 | (5.748, -0.026, 20.982) (không có cống trong dữ liệu) | (1.244, -0.07, 5.904) | 15.7 m | 5.29 m |
  (`scene_wwz03_section3` có 6 route: mỗi SpawnPoint có 2 Destination.) => spawn **đúng tại miệng cống**, dừng **5.2-5.6 m** trước player.
- **Tư thế & animation ban đầu**: spawn tại WayPoints[0] (miệng cống), mặt quay về player (LookAt), hiện ngay (có `body/Dust` particle bật sẵn). Animator `A/Animator/AC_ZomNorClimbUp.controller`, **default state `zom_nhayxuong` = clip `ClimbUp`** (`A/NAMHP/Zombie/Bot_Bikini/ClimbUp.anim`, **5.067 s**, 60 fps, không loop, không event). Đường cong vị trí: nút `root` **Y = -2.093 m lúc t=0 -> 0 lúc t=1.833 s** (trồi từ dưới đất lên), sau đó giữ 0; nút `root/hip` Y: 1.109 (t=0) -> 0.1845 (t≈2.07 s, bò/cúi sát đất) -> 0.947 (t=5.07 s, đứng thẳng). `ApplyRootMotion=0`. Tức zombie chui từ dưới lòng cống lên khỏi mặt đất trong ~1.8 s, rồi bò ra/đứng dậy tới 5.07 s.
- **Start state** (`botZomNorsuitStart`): `timeDelay = 4 s`, **`batTuKhiStart = 1` -> `BotNetwork.BatTu = true` suốt 4 s (bất tử: `TakeDamage` return sớm, đạn không có tác dụng)**, `CanPlayAudio 0`. Sau 4 s `isStartDone` -> Move.
- **Move**: `EnterState` -> `Invoke(Init, 0.1)` => bắt đầu đi lúc **t≈4.1 s**, `moveIndex = 1` -> đi thẳng tới Destination với 2 m/s (4-8 s); `isMoveStyle = 1`: `MoveStyle` ngẫu nhiên 0/1 (blend `Zombie_Walk_Fast` / `Zombie_Walk 2`). Animator thoát `ClimbUp` ở `exitTime 0.9507` (t≈4.82 s, blend 0.25 s) => từ 4.1 đến ≈4.8 s zombie đã bắt đầu trượt đi trong khi clip còn đoạn đứng dậy cuối. 
- **Attack** (zombie thường): tại Destination, quay yaw về player mỗi frame (`RotaToTarget`, snap). Vòng lặp: `_source.Play()` -> chờ 1 s -> `OnTakeDamagePlayer(15)` + `EffectUI` -> chờ 1 s -> `isReload=true` chờ `timeReload 3 s` -> lặp (chu kỳ 5 s / 15 dmg). Anim `Shoot` (`ZombieNormal_Attack_New`) <-> `Reload` (`Idle`).
- Chết: như zombie thường (Dead state / DeadExplosion nếu dính Gas — `isBoss 0`).

### 5.4 Điểm khác zombie thường
- Chỉ khác ở: (1) spawn tại miệng cống kèm nắp cống nổ trước 5 s; (2) Start 4 s phát clip leo lên 5.07 s và **bất tử**; (3) route chỉ 2 điểm; còn lại giống zombie thường (HP 150).

### 5.5 Không chắc
- `A/Animator/AC_ZomNorFall.controller` / `bot_zombie_nor_bikini_Fall.prefab` (botType 12 `zombieNorwormanmixClim`, "Fall" = rơi từ trên xuống) không nằm trong phạm vi này, chưa phân tích.
- Mảng `key/physic` của `SewerController` trong prefab không hiển thị rõ (chưa giải); suy ra gồm Rigidbody của `NapCong`.

---

## 6. BẢNG TỔNG HỢP SO SÁNH NHANH

| Bot | HP | Damage | Tốc độ | Spawn / ban đầu | Điểm dừng so với player | Cách gây damage | Bất thường |
|---|---|---|---|---|---|---|---|
| **Ogre** | 12000 | 55 (đạn máu / nổ cuối) | 3 m/s | WayPoints[0], LookAt, đi ngay; Roar 5 s (rung cam) tại AttackPoint (19.8 m) | **≈16.1-16.4 m** (Destination.1/2, luân phiên) | Attack1: bóng máu Bezier 3 s bay (bắn hạ được, 200 HP); Attack2: 3 vụ nổ dọc đất, cú cuối = 55 dmg | điểm yếu đầu 1200 / chân 600×2 mỗi 4 s; phá hết -> Hit 3 s hủy đòn; weak ×1.5 |
| **BigHand** | 800 | 25 mỗi 5-8 s | 2 m/s | Start 0.5 s + 0.1 s đứng; Walk_Start; Walk/Run ngẫu nhiên | cuối route zombieNorsuit **4.6-6.9 m** | timer 1-4 s rồi +1 s +3 s, không check khoảng cách | điểm yếu tay phải (sphere 0.18) cộng dồn 600 -> chết ngay + tay rơi; 3 cú đập đất (visual) |
| **Bomber** | 3000 | 25 (1 lần) | 2 m/s | WayPoints[0], đi quay-tại-chỗ nếu lệch >5° | cuối route ZombieSuicide **3.2-3.9 m** | tới nơi: anim explode, damage tại t=0.783 s | nổ Gas 800 / bán kính 2 m lên bot khác; chết cũng nổ; biến mất sau 5 s |
| **Dog suicide** | 800 | 20 (1 lần) | 5 m/s | WayPoints[0], chạy loop `Run` | **3.2-3.9 m** | tới nơi: nổ ngay (t=0) | nổ Gas 800 / 1 m lên bot khác; chết cũng nổ |
| **Chainsaw** | 30000 | 100 mỗi đòn (1.1-3.28 s sau khi bắt đầu đòn) | Run 3.3 / Walk 1.5 | WayPoints[0], Run 13 s; không roar | P3 **6.1-6.4 m**; AttackWayPoints **4.9-5.7 m** (3 điểm ngang) | 4 kiểu đòn ngẫu nhiên, damage 1 lần | choáng 3 s mỗi 180 phát trúng; nổ chết Gas 10000 bán kính 8 m |
| **Crawl (cống)** | 150 | 15 mỗi 5 s | 2 m/s | miệng cống, ClimbUp 5.07 s, bất tử 4 s | **5.2-5.6 m** | như zombie thường | nắp cống nổ lúc t=3 s (không do bắn) |

---

## 7. GHI CHÚ KHI PORT SANG THREE.JS (hành vi "lạ" trong code gốc cần quyết định giữ hay bỏ)

1. **`EventName.OnRotated` là sự kiện toàn cục**: `LookAtAndAnimate` (`NUtiliti.cs:49`) phát `OnRotated(true)` cho MỌI bot dùng nó (Ogre Start/Attack, Bomber, Dog). `BossOgreAttackState` đang nghe sự kiện này khi `attackIndex==0` nên một bomber/dog xoay xong trong lúc Ogre ở Attack1 sẽ bật nhầm `Head_Indicator` (không có kiểm tra nguồn). Trong bản port nên gắn cờ theo từng boss.
2. **Ogre `SetAttacked` có thể gọi 2 lần** (anim event cuối clip + `Invoke(3 s)` sau khi bị Hit) -> `MoveToNextAttackPoint` có thể nhảy 2 điểm; với chỉ 2 điểm tấn công thì quay về điểm cũ. Hit-state riêng (`BossOgreHitState`) không dùng.
3. **Ogre/Bomber/BigHand bị nhiều điều kiện không đồng bộ giữa code và anim** (BigHand: damage theo timer, anim Shoot/Reload lặp độc lập; Chainsaw: timer trong `AnimAttackBossChansawConfig`, clip không có event). Nên giữ mô hình "timer logic + anim thuần hiển thị".
4. **`ExplosionBotSuicide` tự gây Gas 800 lên chính bomber/dog** (so sánh loại trừ sai đối tượng) — vô hại vì body đã `HideBody`, nhưng Bomber (3000 HP) mất 800 HP trước khi biến mất; bỏ qua được.
5. **Chainsaw sửa `BotConfigSO.moveSpeed` lúc chạy** (Run 3.3, Move 1.5) — là dữ liệu dùng chung của SO; khi port hãy lưu tốc độ theo state.
6. **Gas = chết ngay với bot không `isBoss`** (zombie thường, BigHand, crawl): bất kể HP, nguồn: nổ của Bomber/Dog (800, r 2/1 m), Chainsaw chết (10000, r 8 m), thùng khí. Boss/bomber/dog/Chainsaw (`isBoss=1`) chỉ nhận damage.
7. **Điểm yếu = layer 10 + collider riêng** (Ogre 3 hộp, BigHand 1 cầu); damage weak = `ceil(weaponDamage × 1.5)` áp lên cả HP tổng và HP điểm yếu; điểm yếu Ogre chỉ tồn tại khi chỉ báo bật (4 s), tra theo **tên GameObject**.
8. Mọi damage lên player là **sự kiện không kiểm tra khoảng cách/che chắn** (`OnTakeDamagePlayer`), thời điểm tính theo timer/anim-event như đã ghi ở từng mục.
