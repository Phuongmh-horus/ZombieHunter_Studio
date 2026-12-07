# Zombie thường (nor_*) — code, máy trạng thái, di chuyển, địa hình, vị trí dừng tấn công

Nguồn: Unity `PLA_ZombieHunter` (Unity 2022.3, YAML text), phân tích CHỈ ĐỌC. Đường dẫn dưới đây tương đối `Assets/`.
Phương pháp: đọc C#, parse prefab / controller / clip `.anim` / scene `.unity` bằng script riêng (không chạy Unity). Số liệu scene lấy thêm từ
`docs/analysis/data/maps/*.summary.json` (đã có từ trước) và đối chiếu lại với file `.unity`.
Chú thích mức chắc chắn: **[C]** = đọc thẳng từ code/asset; **[S]** = suy luận từ dữ liệu (cần xác nhận bằng Unity nếu quan trọng); **[?]** = không chắc / không tìm thấy.

---

## 0. Kết luận nhanh (đọc phần này trước)

1. **Zombie thường KHÔNG dùng NavMesh, KHÔNG có code leo thang / leo tường / nhảy / vỡ kính.** Grep `stair|climb|clim|ladder|jump|glass|NavMesh|RootMotion` trong `*.cs` chỉ ra `SewerController.cs` (nắp cống) và enum `zombieNorwormanmixClim`; không có logic địa hình. [C]
2. **Di chuyển = code thuần**: `HumanMoveBase.SetBotMove` gọi `Vector3.MoveTowards(pos, waypoint, moveSpeed*dt)` (3D, kể cả Y) + `Quaternion.Slerp(rot, LookRotation(wp-pos), 10*dt)` (3D, kể cả pitch). `CHUNGTQ/BotHuman/HumanMoveBase.cs:79-88`. Clip walk/run là **in-place** (chỉ hips nhún), nên tốc độ = `BotConfigSO.moveSpeed` m/s, không phụ thuộc clip. [C]
3. **Mọi biến thiên độ cao (rơi từ trên xuống, chui từ cống lên) nằm TRONG CLIP ANIMATION** (đường cong `m_LocalPosition` của bone `root` và của GameObject Animator), KHÔNG nằm ở độ cao waypoint. Trong 9 scene đã quét, waypoint của zombie thường **phẳng hoàn toàn** (`maxStepDy = 0`; riêng cống `-0.346` rồi `-0.37`); ngoại lệ duy nhất là `ZombieSuicide` (chó/bomber) ở `scene_wwz02_section1`: spawn y=-4.953 (hầm) rồi lên y=-0.093 (bước 4.86 m). [C]
4. **Không có cầu thang / mái nhà / cửa sổ kính / cửa mở nào được điều khiển cho zombie thường** trong playable này. Mapping của người dùng: "tụt từ mái" = clip `Nhay`/`zom_nhayxuong` (bikini_Fall, woman_mixTestClim); "leo từ cống" = clip `ClimbUp` (crawl_bikini); "nằm ăn rồi đứng dậy" = clip `Eat_StandUp*` (nurse_eat, woman_eat). Điều khiển bằng **(b) animation (curve vị trí trong clip) + (c) code Start-state đếm giờ + trigger `DoneStart`**, không dùng Timeline. [C]
5. **Chọn đường**: `Spawn.botType` (GameObject Spawn trong scene) quyết định pool đường, KHÔNG phải prefab. `PathManager.GetWayPoint(botType)`: lọc đường `!IsUse`, chọn **ngẫu nhiên** 1 đường trống, đánh `IsUse=true`; hết đường trống thì chọn ngẫu nhiên trong toàn pool (không đổi IsUse). `IsUse=false` khi zombie chết (DeadState/DeadExplosion) hoặc `PathManager.ResetPath()` khi sang lượt. `Scripts/PathManager.cs:17-47`. [C]
6. **Điểm dừng tấn công = waypoint cuối của đường** (không có `AttackWayPoints` cho zombie thường — chỉ boss Ogre và máy bay dùng). Dừng khi `Vector3.Distance < 0.1` ở waypoint cuối, tức cách mục tiêu player (XZ) khoảng **3.7–7.8 m** tuỳ scene (bảng ở mục 7). Đây là zombie **tầm xa**: tấn công không cần chạm, sát thương bắn thẳng vào player bằng event. [C]
7. **Không có tách chồng (separation / collision giữa zombie)**. Chỉ tránh trùng bằng cơ chế mỗi đường một điểm cuối khác nhau (12–30 đường/loại); khi hết đường thì chia sẻ → chồng lên nhau tuỳ may. Các zombie "eat" đặt tay thậm chí 2 con dùng chung **cùng một waypoint đích** (xem 6.3). [C]
8. **Đánh trúng không làm zombie khựng**: `BotNetwork.OnTakeDamage` không bao giờ được Invoke; chỉ `Rocket.cs` (nổ, `DamageType.Gas`) bắn `EventName.OnTakeDamageBot` → `isHit` + dừng 1.5 s — nhưng cùng lúc `Gas` đặt `DeadExplosion=true` cho mọi bot không phải boss ⇒ chết ngay bằng clip nổ theo hướng. Đạn thường: chỉ trừ máu. [C]
9. **Sát thương zombie lên player**: chu kỳ 5 s: `đợi 1 s` → gây `damage` (15) → `đợi 1 s` → `isReload=true` → `đợi timeReload (3 s)`; lần đầu 1 s sau khi vào Attack. `botZomNorsuitAttackState.cs:58-83`. [C]
10. **Tốc độ**: suit 0.79 m/s (đi bộ chậm), nurse 2.7, nurse_mix 3.0, woman_mix 3.0, woman_mixTestClim(Clim) 3.0, bikini/crawl 2.0, chainsaw boss 3.3. HP 100 (nurse/suit/woman), 150 (bikini). [C]

---

## 1. Các lớp và quan hệ

| Lớp | File | Vai trò |
|---|---|---|
| `BaseState<E>` | `CHUNGTQ/BaseState/BaseState.cs` | Lớp trạng thái trừu tượng (MonoBehaviour): `EnterState/UpdateState/ExitState/GetNextState`, `Initialize(key)`. |
| `botZomNorsuit` | `ManhGV/Map/bot_nor/BotZom_1/Scripts/botZomNorsuit.cs:16-120` | **Bộ điều khiển máy trạng thái** (dictionary `botZomState → BaseState`). Dùng cho MỌI biến thể zombie thường (cả bikini, crawl, clim, eat). |
| `botZomNorsuitStart` | `…/botZomNorsuitStart.cs` | Trạng thái xuất hiện (rơi/đứng dậy/leo cống) đếm giờ. |
| `botZomNorsuitMoveState` | `…/botZomNorsuitMoveState.cs` | Đi theo waypoint. |
| `botZomNorsuitAttackState` | `…/botZomNorsuitAttackState.cs` | Đứng bắn/cắn tầm xa. |
| `botZomNorsuitDeadState` | `…/botZomNorsuitDeadState.cs` | Chết thường. |
| `botZomNorsuitDeadExplosion` | `…/botZomNorsuitDeadExplosion.cs` | Chết do nổ (Gas) theo hướng. |
| `botZomNorsuitHitState` | `…/botZomNorsuitHitState.cs` | **Không dùng** (không được thêm vào dictionary ở `Init()`); chỉ set `Hit=true`. [C] |
| `HumanMoveBase` | `CHUNGTQ/BotHuman/HumanMoveBase.cs` | Dịch chuyển + xoay + khựng do rocket. |
| `BotNetwork` | `BotManagerFolder/BotNetwork.cs` | HP, bất tử `BatTu`, `Path`, nhận sát thương, điện giật lan. |
| `BotManager` | `BotManagerFolder/BotManager.cs:42-55` | `SpawnBot(prefab, pos, path)`. |
| `Spawn` | `BotManagerFolder/Spawn.cs` | Coroutine sinh bot theo `BotConfig`. |
| `PathManager` / `WayPoint` / `WayPointlist` | `Scripts/PathManager.cs` | Pool đường theo `BotType`. |
| `ConfigGame` / `FightRound` / `BotConfig` | `MINHDEV/Script/ConfigGame.cs` | Kịch bản: prefab, loại, số lượng, delay. |
| `BotConfigSO` | `ScriptableObject/Bot/BotConfigSO.cs` | HP, damage, moveSpeed, timeReload… |
| `ZombieBaseState<T>` / `ZombieState` / `BotContext` | `NAMHP/Zombie/ZombieBaseState.cs` | Khung "mới" của NAMHP — **chỉ boss/BigHand/Bomber dùng**, zombie thường dùng `botZomNorsuit*`. [C] |

`BotType` (enum thực, `BotManagerFolder/GameConstants.cs:8-27`): `None=0, Infantry, Parachutist, AirForce, AirForceDetector, FighterF15, Mech_Robot, Tank, zombieNorsuit=8, zombieNornurse=9, zombieNornursemix=10, zombieNorwormanmix=11, zombieNorwormanmixClim=12, BossChainsaw=13, zombieNorCrawl=14, BossOgre=15, ZombieSuicide=16`.

Mỗi prefab bot = 1 GameObject gốc mang **cùng lúc**: `BotNetwork` + `HumanMoveBase` + `botZomNorsuit` + 4–5 component state + `AudioSource`; model FBX là con (`body/Zom_*`), có Animator ở con đó.

---

## 2. Máy trạng thái `botZomNorsuit`

`botZomState { Idle, Move, Attack, Dead, Start, DeadExplosion }` (`botZomNorsuit.cs:6-14`). `Idle` không có state tương ứng.

```
OnEnable: _currentState = haveStart ? Start : Move ; EnterState()          (botZomNorsuit.cs:66-75)
Update:   next = current.GetNextState(); nếu next==current → UpdateState(), ngược lại Transition   (:99-110)
Ưu tiên chuyển (ở MỌI state trừ Dead*): DeadExplosion  >  IsDead  >  điều kiện riêng
Start  --(isStartDone: hết timeDelay, hoặc trúng đạn khi đang Start)-->  Move
Move   --(đi hết WayPoints: moveIndex == Count)-->  Attack
Attack --(không bao giờ ra, chỉ ra khi chết)
Dead / DeadExplosion: kẹt (GetNextState trả chính nó)
```

### 2.1 Start (`botZomNorsuitStart.cs`)
- `EnterState`: `BatTu = batTuKhiStart` (bất tử: `BotNetwork.TakeDamage` return sớm khi `BatTu`, cả `TakeDamageDienGiat`), chạy coroutine `timeDelay` giây → `isStartDone=true`, `BatTu=false`, nếu `changeAnimEqualBool` → `anim.SetBool("DoneStart", true)`.
- `UpdateState`: sau `delayTimePlayAudio` giây phát `audioClip` 1 lần nếu `CanPlayAudio` (bikini_Fall: `zom_body_drop.MP3` ở 0.6 s).
- `OntakeDame()` (gọi từ `botZomNorsuit.OnTakeDamePlayer` khi đang ở Start và bị trúng đạn): **thức dậy ngay** — dừng audio, `isStartDone=true`, set `DoneStart`. Lần đầu bất kỳ zombie ăn bị bắn trúng → `BotManager.AllZBEatAttack=true` và gọi `OntakeDame()` cho TOÀN BỘ `BotManager._botzomNorAddBangTay` (cả nhóm "ăn" thức dậy cùng lúc). `botZomNorsuit.cs:77-92`. [C]
- Lưu ý: `batTuKhiStart=1` thì `TakeDamage` return trước `OnTakeDamagePlayer.Invoke` ⇒ trong thời gian bất tử bắn trúng KHÔNG đánh thức. [C]

### 2.2 Move (`botZomNorsuitMoveState.cs`)
- `EnterState`: `Invoke(Init, 0.1f)` ⇒ **đứng yên 0.1 s đầu**. `Init`: `anim.SetBool("DoneStart", true)` (nếu có `anim`), `path = botNet.Path`, `moveIndex = humanMoveBase.isHaveParent ? moveIndexList[0] : moveIndexList[1]`. Mọi prefab: `moveIndexList = [2, 1]` ⇒ **bot không có parent đi từ `WayPoints[1]`, bỏ qua `WayPoints[0]`** (WayPoints[0] chỉ là điểm spawn). Nếu object có parent (`myTrans.parent != null`) thì `moveIndex=2` và `!isHaveParent` chặn không cho đi (đứng yên). [C]
- `isMoveStyle` (chỉ crawl_bikini): `Random.Range(0,100)%2==0 ? MoveStyle=1 : 0` ⇒ blend giữa `Zombie_Walk_Fast` và `Zombie_Walk 2`. [C]
- `UpdateState` (mỗi frame): nếu `moveIndex < Count`: `SetBotMove(WayPoints[moveIndex])`; nếu `Distance(pos, wp) < 0.1` → `moveIndex++`. Khi `moveIndex == Count` → `isMoveDone=true` → sang Attack. Mỗi frame chỉ xử lý 1 waypoint (không có chuyển dư quãng đường). [C]

### 2.3 Attack (`botZomNorsuitAttackState.cs`)
- `EnterState`: `isMoveDone=true` trên Animator, chọn clip âm thanh ngẫu nhiên (50%), chạy `AttackRoutine`.
- `AttackRoutine` (vòng lặp vô hạn): `_source.Play()` → `wait 1 s` → `EventManager.Invoke(OnTakeDamagePlayer, BotConfigSO.damage)` + `EffectUI.Play()` → `wait 1 s` → `isReload=true` → `wait timeReload` → `isReload=false`. ⇒ **chu kỳ 5 s** (1+1+3), sát thương lần đầu sau 1 s. Không kiểm tra khoảng cách tới player. [C]
- `UpdateState` mỗi frame: `RotaToTarget()` — quay **tức thì (không Slerp)** về `LocalPlayer.GetLocalPlayer()` (vị trí `_localPlayer`), **chỉ yaw** (`euler.x = 0`). [C]
- Animator: `Shoot` (clip tấn công) ↔ `Reload` (clip `idle` 3.33 s lặp), chuyển `Shoot→Reload` khi `isReload` và đã qua `exitTime` ≈ 0.877; `Reload→Shoot` `hasExitTime` ≈ 0.873. [C]

### 2.4 Dead (`botZomNorsuitDeadState.cs`) — chết do đạn thường
`collider.enabled=false`, `BotDeathHandler.OnBotDeath(pos)`, âm chết ngẫu nhiên (`zom_dead_man1/2` cho suit, `zom_dead_woman1/2` cho còn lại), `Path.IsUse=false`, `BotDeath.GetBotDeath()`, `isDead=true` trên Animator, **`SetActive(false)` sau 2.0 s** (clip `Dead` dài 2.733 s ⇒ bị cắt ở 2.0 s). `botNet.OnBotDead` đã Invoke ở `CacularHealth` (đếm kill). [C]

### 2.5 DeadExplosion (`botZomNorsuitDeadExplosion.cs`)
Kích hoạt khi `botNet.DeadExplosion` (do `DamageType.Gas` lên bot không phải boss). Cũng tắt collider, `OnBotDead.Invoke()`, phát `listSounDead[0]`, `Path.IsUse=false`, tính hướng `(botPos - posExplosion).normalized`:
- `|dx|>|dz|`: `dx>0 → E_Phai`, `dx<0 → E_Trai`; ngược lại `dz>0 → E_Truoc`, `dz<0 → E_Sau`.
- Animator ANY-state: `E_Sau→ZombieNormal_Explosion_DeathBack`, `E_Truoc→…DeathForward`, `E_Trai→…DeathRight2`, `E_Phai→…DeathLeft2` (tên clip trái/phải **bị đảo** so với tên trigger — nên lấy theo chuyển vị clip ở dưới thay vì theo tên). `SetActive(false)` sau **5 s**. [C]
- Chuyển vị trong clip (bone hips/Root, đơn vị m, trục cục bộ của model; clip dài 3.0 s, 20 fps): DeathBack hips z→-3.22 (y→0.16); DeathForward hips z→+5.75 (y→0.15); DeathLeft2 Root x→-2.0; DeathRight2 Root x→+1.7 (đều hạ thấp hips y→~0.14–0.17). Nghĩa là xác bị hất 2–5.7 m. Clip thường: `Dead` hips z→-1.86 (y 1.01→0.11), `Death_1` hips x→-1.19. [C]
- Suit (`AC_ZomSuit`) **không có** state/trigger `E_*`; đồng thời prefab `bot_zombie_nor_suit` **không gắn** `botZomNorsuitDeadExplosion` (mọi prefab khác đều có) trong khi `botZomNorsuit.Init` luôn `GetComponent<…DeadExplosion>().Initialize` ⇒ nhiều khả năng NullReference (prefab legacy, không nằm trong `BotConfigGameZombie*`; xem mục 10.3). [S]

---

## 3. `HumanMoveBase` — tốc độ, xoay, khựng

`CHUNGTQ/BotHuman/HumanMoveBase.cs`
- `SetBotMove(Transform point)`: chỉ chạy khi `!isTakeDame && !botNet.IsDead`:
  - `rotation = Slerp(rotation, LookRotation(point.position - position), 10*Time.deltaTime)` ⇒ quay mượt hệ số 10/s, **gồm cả pitch** (nghiêng theo dốc nếu waypoint khác độ cao; trong scene đang phẳng nên ≈ chỉ yaw).
  - `position = MoveTowards(position, point.position, BotConfigSO.moveSpeed * dt)` ⇒ **tốc độ đều, không gia tốc**, dừng đúng tại điểm (không overshoot).
- `BotConfigSO` ở đây là field của `HumanMoveBase` (có thể KHÁC BotConfigSO của `BotNetwork`/`AttackState` trên cùng prefab — xem crawl_bikini ở 6.1).
- `OnHit(DamageInfo)` (chỉ đến từ `Rocket.cs:183`, nếu `damageInfo.name == gameObject.GetInstanceID().ToString()`): `isTakeDame=true; Animator.SetTrigger("isHit"); Invoke(ResetTakeDame, delayMove=1.5)` ⇒ dừng đi 1.5 s. Param `isHit` trong controller là **bool** (không phải trigger) và không có code reset về false (`SetBool("isHit")` bị comment ở nhiều nơi) ⇒ sau lần rocket đầu animator có thể kẹt ở `Hit`; nhưng rocket = Gas = chết ngay nên thực tế không quan sát được. [S]
- Sinh ra: `BotManager.SpawnBot`: `Instantiate(prefab, spawnPos, identity)`, `SetPath`, `localRotation = Euler(0,180,0)`, rồi `transform.LookAt(LocalPlayer.GetTranformPlayer())` (3D, hướng về player), `SetActive(true)` (`BotManager.cs:42-55`). [C]

---

## 4. Spawn → ConfigGame → BotConfig → Path

1. `GamePlayManager.Start/Update` (`Scripts/GamePlayManager.cs`): `SetData()` → mỗi `Spawn` gọi `InitDataBot(fightRound[Turn].botConfigs)` lọc `config.botType == spawn.botType && !config.isNotUse`. `GameStart()` → `Spawn.SpawnBot()` cho Spawn có loại trùng. Hết lượt (`BotKillCount == TotalBotOnTurn`) → `Turn++`, `ResetPath()`, xóa bot cũ sau 1 s, chờ 1 s rồi lượt mới. Tổng bot lượt = Σ `botQuantity` (bỏ `isNotCount`) + số bot đặt tay (`_botNetworkAddBangTay.Count`).
2. `Spawn.OnSpawnBot(config)` (`BotManagerFolder/Spawn.cs:57-68`): `đợi WaitToSpawn`, rồi lặp `botQuantity` lần: `path = PathManager.GetWayPoint(botType)`; `spawnPos = path.WayPoints[0].position`; `BotManager.SpawnBot(config.botPrefab, spawnPos, path)`; `đợi botDelaySpawn`. (Loại `IsSpawmOnBotKill` thì chờ sự kiện `OnBotKillCount == BotkillSpawn`.)
3. **Pool đường theo `Spawn.botType`** nên một prefab có thể đi trên pool của loại khác: ví dụ `bot_zombie_nor_bikini` được cấu hình botType `zombieNorwormanmixClim` (round 0 của `BotConfigGameZombie`) hoặc `zombieNorsuit` (`BotConfigGameZombie 2`); `bot_zom_bighand` dùng pool `zombieNorsuit`. [C]
4. Chọn đường: ngẫu nhiên đều trong các đường `IsUse==false`; hết thì ngẫu nhiên trong tất cả (cho phép đi cùng đường). Không tuần tự, không round-robin. `Scripts/PathManager.cs:17-47`.
5. Cấu trúc đường (`WayPoint`): `IsUse`, `WayPoints: List<Transform>`, `AttackWayPoints` (zombie thường bỏ qua). `WayPointlist` có thêm `listLimitWayPoint` chỉ dùng cho editor tool (`PathManagerEditor.cs`) — không có trong runtime logic. [C]

### Kịch bản `ConfigGame` (BotConfigGameZombie*.asset, `MINHDEV/ScriptableObject/BotConfig/`)
| Asset | Dòng (prefab, loại pool, SL, delay, wait) |
|---|---|
| `BotConfigGameZombie` (Map_Pefoment) | nurse/zombieNornurse ×3 d0.3 w0 · nurse_mix/Nornursemix ×2 d0.35 w0 · woman_mixTestClim/Clim ×5 d0.35 w5 · nurse ×4 d0.3 w8 · nurse_mix ×4 d0.25 w8 · **bikini/Clim ×3 d0 w15** · nurse_mix ×3 d0.25 w15 · nurse ×4 d0.3 w15 · boss_zom_chainsaw/BossChainsaw ×1 w15 |
| `BotConfigGameZombie 1` (Map6_Zombie_Test, wwz02/03, round_9) | dog_suicide/ZombieSuicide ×5 d6 w0 · bomber/ZombieSuicide ×3 d4 w2 · nurse/Nornurse ×5 d0.3 w0 · nurse ×5 d0.3 w5 |
| `BotConfigGameZombie 2` (Map6_Zombie) | boss_ogre_optimize/BossOgre ×1 w20 · bighand/zombieNorsuit ×3 d4.5 w1 · **crawl_bikini/Crawl ×3 d0.2 w8** · **bikini_Fall/Clim ×5 d0.2 w0** · bikini/zombieNorsuit ×5 d0.3 w1 · crawl_bikini/Crawl ×3 d0.4 w16 · bikini/zombieNorsuit ×5 d0.3 w5 |

`d`=botDelaySpawn (s), `w`=WaitToSpawn (s). Mọi dòng `IsSpawmOnBotKill=0`. [C]

---

## 5. Số liệu `BotConfigSO` (zombie thường)

Nguồn: `ManhGV/Map/BotConfingSO/*.asset`, `NAMHP/Zombie/Bot SO/*.asset`. Các trường chung: `HealthThreshold=0, WeaknessHealth=0, isCanImmortal=0, attackDuration=2, fireRate=2, timeAttack=3, damageScales=[]` (⇒ mọi `DamageType` scale 1; `Weekness` dùng scale 1 → không nhân thêm), `carryAttributes=[]`.

| Asset | BotName | botType | HP | damage | timeReload | moveSpeed |
|---|---|---|---|---|---|---|
| `BotZom_nor_suit_ConfigSO` | nor_suit | 8 zombieNorsuit | 100 | 15 | 3 | **0.79** |
| `BotZom_nor_nurse_ConfigSO` | nor_nurse | 9 zombieNornurse | 100 | 15 | 3 | **2.7** |
| `BotZom_nor_nurse_mix_ConfigSO` | nor_nurse_mix | 10 zombieNornursemix | 100 | 15 | 3 | **3.0** |
| `BotZom_nor_woman_mix_ConfigSO` | nor_woman_mix | 11 zombieNorwormanmix | 100 | 15 | 3 | **3.0** |
| `BotZom_nor_woman_mix_Clim_ConfigSO` | nor_woman_mix | 12 …Clim | 100 | 15 | 3 | **3.0** |
| `BotZom_nor_bikini_Fall_ConfigSO` | nor_woman_bikini | 12 …Clim | **150** | 15 | 3 | **2.0** |
| `BotZom_nor_bikini_Sewer_ConfigSO` | nor_woman_bikini | 14 zombieNorCrawl | **150** | 15 | 3 | **2.0** |
| `BossZom_chainsawConfigSO` (tham khảo) | Boss Zom Chainsaw | 13 | 30000 | 100 | 3 | 3.3 |
| `Bot_Big_Hand_ConfigSO` (tham khảo) | BotBigHand | 8 | 800 | 25 | 3 | 2.0 |
| `Bot_Zom_Dog_ConfigSO` (tham khảo) | BotDogSuicide | 16 | 800 | 20 | 3 | 5.0 |
| `Boss_Ogre_ConfigSO` (tham khảo) | BossOgre | 15 | 12000 | 55 | 0 | 3.0 |

Ghi chú: `BotNetwork._currentHealth` trong prefab (10 ở suit) bị **ghi đè** ở `OnEnable` bằng `botConfigSO.health` (`BotNetwork.cs:113-125`). `damage` là `float` nhưng event truyền `BotConfigSO.damage` (ép int ở người nhận). `fireRate/timeAttack/attackDuration` **không được zombie thường dùng** (chu kỳ tấn công hard-code 1 s + 1 s + `timeReload`). [C]

---

## 6. Biến thể: prefab, controller, clip, trạng thái khởi đầu

Tất cả controller dùng chung bộ tham số: `isMoveDone, isDead, isHit (bool), isReload, DoneStart (bool), DeadStyle (float, không dùng), E_Phai/E_Trai/E_Truoc/E_Sau (trigger)`, `MoveStyle (float, chỉ ClimbUp)`. Chuyển trạng thái chung (đã loại bỏ các transition mồ côi không được state nào tham chiếu): `Move→Shoot` khi `isMoveDone`; `Shoot→Reload` khi `isReload` (exit ~0.88); `Reload→Shoot` `hasExit ~0.87`; `*→Death` khi `isDead`; `ANY→Explosion_*` theo trigger `E_*`; `Move/Shoot→Hit` khi `isHit`. Transition ngắn: duration 0.25 s (Move→Shoot 0.085 s ở một số). Mọi clip walk/run là **in-place**.

### 6.1 Bảng tổng hợp (nguồn: `ManhGV/Bot/*.prefab`, `NAMHP/Prefab/bot/*.prefab`, controller trong `ManhGV/Map/bot_nor/Animation/` và `Animator/`)

| Prefab | BotType/pool thực dùng | Config (Net / HumanMove) | Controller | Start | Clip Move (loop) | Clip Attack ↔ Reload | Clip Chết | SFX |
|---|---|---|---|---|---|---|---|---|
| `bot_zombie_nor_suit` (`ManhGV/Bot`) | 8 zombieNorsuit | suit (100HP, **0.79**) | `AC_ZomSuit` (FBX Humanoid) | không (`haveStart=0`) | `walk_2` 1.067 s | `Attack` 2.933 s lặp ↔ `idle` 3.333 s | `Dead` 2.733 s | atk `zom_attack`; dead `zom_dead_man1/2`; vol 0.4 |
| `bot_zombie_nor_nurse` | 9 zombieNornurse | nurse (100HP, **2.7**) | `AC_ZomNorNurse` (Animator root-motion=1, clip in-place) | không | `Run_2` 0.733 s | `Attack_2` 2.4 s lặp ↔ `idle` | `Dead`; nổ: 4 clip `ZombieNormal_Explosion_Death*` | atk `zom_attack`,`zom_dead_woman2`; dead `zom_dead_woman1/2`; vol 0.2 |
| `bot_zombie_nor_nurse_mix` | 10 zombieNornursemix | nurse_mix (100HP, **3.0**) | `AC_ZomNorNurse_mix` | không | `Run_1` 0.6 s | `Attack_2` ↔ `idle` | như nurse | như nurse; vol 0.3 |
| `bot_zombie_nor_woman_mix` | 11 zombieNorwormanmix | woman_mix (100HP, **3.0**) | `AC_ZomNorWormanmix` (FBX `BotZom_2_3/…/bot_zom_Women_Mix.fbx`) | không | `walk_1` 2.133 s | `Attack_1` 1.933 s **không lặp** ↔ `idle` | `Dead` | atk `zom_attack`; dead `zom_dead_woman1/2`; vol 0.4 |
| `bot_zombie_nor_woman_mixTestClim` | 12 …Clim | Clim (100HP, **3.0**) | `AC_ZomNorWormanmixTestClim` (root-motion=0) | **có**: `timeDelay=2.3`, `BatTu=1`, `changeAnimEqualBool=0` | `ZombieNormal_RunNew01` 0.6 s | `ZombieNormal_Attack_New` 1.933 s ↔ `Idle` 1.967 s | `ZombieNormal_Fall01` 2.733 s; nổ: `AnimFixWoman/*` | như woman_mix |
| `bot_zombie_nor_bikini_Fall` (`NAMHP/Prefab/bot`) | 12 …Clim | bikini_Fall (150HP, **2.0**) | `Animator/AC_ZomNorFall` (root-motion=0) | **có**: `timeDelay=4`, `BatTu=1`, âm `zom_body_drop` ở 0.6 s | `Zombie_Walk_Fast` 0.767 s | `ZombieNormal_Attack_New` ↔ `Idle` | `ZombieNormal_Fall01` | atk `zom_attack`; dead `zom_dead_woman1/2`; vol 0.4 |
| `bot_zombie_nor_bikini` | 12 …Clim (round 0) hoặc 8 zombieNorsuit (Zombie 2) | bikini_Fall | `AC_ZomNorFall` | **KHÔNG** (`haveStart=0`, dù prefab vẫn gắn Start 4 s) | như trên | như trên | như trên | như trên |
| `bot_zombie_nor_crawl_bikini` | 14 zombieNorCrawl | Net: bikini_Fall (150HP,2.0); **HumanMove: bikini_Sewer (150HP,2.0)**; Attack: bikini_Fall | `Animator/AC_ZomNorClimbUp` (root-motion=0) | **có**: `timeDelay=4`, `BatTu=1`, không âm | `MoveStyle` blend tree: `Zombie_Walk_Fast`(0) / `Zombie_Walk 2`(1), chọn ngẫu nhiên 50/50 | `ZombieNormal_Attack_New` ↔ `Idle` | `ZombieNormal_Fall01` | như trên |
| `bot_zombie_nor_nurse_eat` | (đặt tay trong scene; pool khi spawn: 9) | nurse | `AC_ZomNorNurseHaveStart_eat` | **có**: `timeDelay=11`, `BatTu=0`, `changeAnimEqualBool=1` (bật `DoneStart`) | `Run_2` | `Attack_2` ↔ `idle` | `Dead`/nổ | như nurse |
| `bot_zombie_nor_woman_eat` | (đặt tay) | `woman_mix_Clim` (100HP, 3.0) | `AC_ZomNorWormanmixHaveStart_eat` | **có**: `timeDelay=11`, `BatTu=0`, `changeAnimEqualBool=1` | `ZombieNormal_RunNew01` | `ZombieNormal_Attack_New` ↔ `Idle` | `ZombieNormal_Fall01` | như woman_mix |

Ghi chú:
- "Pool thực dùng" luôn do `Spawn.botType` + `BotConfig.botType` quyết định (mục 4), bảng chỉ ghi giá trị trong `ConfigGame`. [C]
- VFX: mỗi bot có `Electric` (ParticleSystem, vị trí cục bộ y=1.054) + `LightningBeam` prefab cho "giật điện lan" (`BotNetwork.GetBotBiGiatDienTheo`, chỉ khi `GamePlayManager.CanPlayEffectGiatDien`, bán kính `_radius=1`, damage 70%). `Dust` particle trên suit. Thanh máu `healthBarRenderer` ở y=2 (suit) hiển thị 2 s sau mỗi hit. [C]
- `crawl_bikini` còn cho thấy lệch config trong prefab (3 SO khác nhau, mục 10). `moveSpeed` thực chạy = **SO của `HumanMoveBase`** (Sewer, 2.0); damage/timeReload = SO của `AttackState` (Fall, 15/3); HP = SO của `BotNetwork` (Fall, 150). Giá trị 2 SO giống nhau ⇒ không khác biệt thực tế. [C]
- "Chết" thông thường: bot chết (đạn) → `Dead`; chết do nổ (Gas) → `Explosion_*` theo hướng; xác ẩn sau 2 s / 5 s.

### 6.2 Trạng thái & tư thế KHỞI ĐẦU lúc spawn (theo biến thể)

Chung (mọi bot sinh từ `Spawn`): vị trí = `WayPoints[0]`; hướng ban đầu `LookAt(player)` (3D); bật `SetActive(true)` ngay → Animator vào **default state của controller**, `BotNetwork` HP đầy, `BatTu` theo Start. Không có hiệu ứng "xuất hiện" (fade/scale) nào trong code. Người chơi nhìn thấy bot ngay tại WayPoints[0] (xa 14–55 m tuỳ scene, nên thường ngoài tầm nhìn/sương). [C]

| Biến thể | Default animator state tại t=0 | Xuất hiện thế nào | Code di chuyển bắt đầu | Bị đánh được không |
|---|---|---|---|---|
| suit / nurse / nurse_mix / woman_mix | `Move` (chạy/đi ngay tại spawn) | Đứng ở `WayPoints[0]`, hướng player, chạy luôn | t=0.1 s | Có (BatTu=0) |
| bikini (`haveStart=0`) | `zom_nhayxuong` (clip `Nhay` 1.35 s, rơi) | Rơi/thả xuống ngay tại chỗ nhưng **code bắt đầu bước sau 0.1 s** ⇒ vừa rơi vừa trượt tiến tới; sau `Nhay` (hasExit=1.0, ở 1.35 s) → `StandUp` → thoát ngay vì `DoneStart` đã true (Move.Init) ⇒ chuyển `Move` (≈1.6 s) | t=0.1 s | Có |
| bikini_Fall (`haveStart=1`) | `zom_nhayxuong` (`Nhay` 1.35 s) → `StandUp` (`Zombie_StandUp` 2.733 s: hips y 0.155→0.94 = từ nằm lên đứng) | **Rơi từ trên cao xuống đúng chỗ spawn, nằm, đứng dậy; đứng yên suốt 4 s**; âm `zom_body_drop` ở 0.6 s | t=4.0+0.1 s | **KHÔNG** trong 4 s (BatTu=1) |
| woman_mixTestClim (Clim) | `zom_nhayxuong` (1.867 s) → `Nhay` | "nhảy xuống" từ trên (clip dịch chuyển dọc, mục 7.2); đứng yên 2.3 s; `Nhay`→`Move` ngay khi `DoneStart` (Move.Init lúc 2.4 s) | t=2.3+0.1 s | **KHÔNG** trong 2.3 s |
| crawl_bikini (cống) | `zom_nhayxuong` = clip `ClimbUp` 5.067 s | **Trồi lên từ lỗ cống**: bone `root` từ y=-2.09 lên 0 trong 1.1 s, rồi bò/ngồi (hips y≈0.17–0.23 ở 1.5–2.6 s), đứng lên 3.2–5.0 s; Start 4 s ⇒ code bắt đầu đi khi clip còn ~1 s (đang lúc đứng dậy, chuyển `MoveStyle` ở exit 0.95 ≈ 4.8 s) | t=4.0+0.1 s | **KHÔNG** trong 4 s |
| nurse_eat | `Eat_StandUp` (`Eat_StandUpDontFix` 11.3 s) | Nằm sấp ăn (hips y≈0.40–0.44, 0–8 s), đứng dậy 8.2–11.3 s; bất động đến **11 s hoặc ngay khi bị bắn trúng** | t=11 s hoặc lúc bị bắn (thức cả nhóm) | **CÓ** (BatTu=0) ⇒ bắn là thức |
| woman_eat | `Eat_StandUpFix` (12.2 s) | Tương tự; đứng dậy 8.3–12.2 s; Start kết thúc ở 11 s (transition `DoneStart` không chờ exit time) | t=11 s hoặc lúc bị bắn | CÓ |

Thông tin thêm về pose: `Eat_StandUp*` — hips đi lùi 0.46–0.69 m (z) trong lúc đứng dậy (Root/Hips z −0.07→−0.69). Thức sớm do trúng đạn ⇒ blend 0.25 s thẳng sang `Move` từ pose đang nằm (không đứng dậy trọn vẹn). [C]

### 6.3 Zombie "Eat" đặt tay trong scene (Map_Pefoment.unity, `GamePlay104_Portrait`)
6 con, nằm trong `BotManager._botzomNorAddBangTay` / `_botNetworkAddBangTay` (`Map_Pefoment.unity` ~dòng 94281). Có `_path` riêng gồm 2 điểm `[Point_a, Point_b]`; vì `moveIndexList[1]=1` và bot **không phải spawn** (không dùng WayPoints[0]), bot đi **thẳng từ chỗ đặt tới `WayPoints[1]`** (điểm đích). Toạ độ đích dưới đây là cục bộ của prefab-instance `GamePlay104_Portrait` (offset (0, 0.38, 5.19)); toạ độ thế giới = cục bộ + offset:

| Bot | Vị trí đặt (world), yaw | Đích (world) | Ghi chú |
|---|---|---|---|
| nurse_eat (3) | (1.45, 0.08, 28.65), 173.6° | (-1.67, 0.38, 8.81) | **chung đích** với woman_eat (4) |
| nurse_eat (5) | (-0.23, 0.08, 16.89), 173.6° | (1.38, 0.38, 8.96) | |
| nurse_eat (4) | (0.27, 0.08, 16.08), 205.8° | (-0.17, 0.38, 9.47) | **chung đích** với woman_eat (3) |
| woman_eat (4) | (0.53, -0.04, 28.62), 94.7° | (-1.67, 0.38, 8.81) | chung đích với nurse_eat (3) |
| woman_eat (3) | (2.52, -0.01, 13.95), 94.7° | (-0.17, 0.38, 9.47) | chung đích với nurse_eat (4) |
| woman_eat (2) | (-1.39, -0.04, 16.69), 94.7° | (-0.43, 0.38, 10.82) | |

(`placedBots` trong summary cho vị trí/yaw; đích tính ở trên bằng cách parse scene, [S] về offset vì prefab-instance gốc còn có thể có xoay/ scale — z đích 8.8–10.8 khớp với điểm cuối các đường thường 8.8–10.6 nên offset hợp lý.) Hai cặp zombie dùng chung đích sẽ **đứng chồng lên nhau** (không có cơ chế tách).
`round_9` có thêm `woman_mixTestClim` đặt tay (0.418, 0, 18.686). [C]

---

## 7. Cơ chế theo địa hình — điều khiển bằng gì?

Bảng chốt (cột "Điều khiển"): (a) vị trí waypoint khác độ cao; (b) animation có chuyển vị/root-motion; (c) code riêng; (d) trigger/Timeline.

| Hiện tượng | Có trong zombie thường? | Điều khiển | Bằng chứng |
|---|---|---|---|
| Đi lên/xuống **cầu thang** | KHÔNG có. Waypoint phẳng ở mọi scene playable | — (nếu muốn: chỉ có (a) MoveTowards 3D + Slerp pitch, không IK chân) | `maxStepDy=0` mọi route zombie thường (mục 9) |
| **Tụt/nhảy xuống từ mái/trần** (Fall / Clim) | CÓ | (b) clip `Nhay`/`zom_nhayxuong` có đường cong vị trí dọc + (c) Start-state giữ bot đứng yên & bất tử đúng thời lượng clip | 7.2 |
| **Leo lên từ cống** (Sewer/NapCong, crawl_bikini) | CÓ | (b) clip `ClimbUp` (root y −2.09→0) + (c) Start 4 s; nắp cống = `SewerController` (vật lý, độc lập) | 7.3 |
| **Leo tường** (`Clim`) | Tên gọi "Clim" nhưng thực chất là rơi/nhảy xuống (clip `zom_nhayxuong` = bản **đảo ngược** của `Zom_normal_climb`); không có clip leo trong controller nào đang dùng | (b)+(c) | 7.2 [S] |
| **Vỡ kính / nhảy qua cửa sổ** | KHÔNG (grep `glass` ra prefab map `Assets_Alpha_glassbrake*` chỉ là props) | — | không có script |
| **Cửa mở** | KHÔNG gắn với zombie | — | không có script |
| Nằm ăn → đứng dậy | CÓ (`*_eat`) | (b) clip dài 11.3/12.2 s + (c) Start `timeDelay=11` + thức khi bị bắn | 6.2 |
| NavMesh / tránh vật cản | KHÔNG | — | grep `NavMesh` rỗng; `ColliderDetectBlock` trên prefab chỉ là collider tag `Body` |
| AnimationEvent / Timeline cho bot thường | KHÔNG | — | không `PlayableDirector` gắn bot; Timeline chỉ dùng cho cutscene boss |

### 7.1 Root motion
- Walk/Run/Attack/Idle/Dead dùng curve **cục bộ** của bone (`Root/Hips…`) — không có curve vị trí ở bone root cho walk/run ⇒ **in-place**. Animator `rootMotion=1` ở nurse/nurse_mix nhưng clip không mang chuyển vị root nên vô hại; các controller mới (`AC_ZomNorFall`, `AC_ZomNorClimbUp`, TestClim, woman_eat) đặt `rootMotion=0`. [C]
- Các clip có chuyển vị **trong clip** (cần mô phỏng thủ công): Eat/Fix (hips), `Nhay`, `zom_nhayxuong`, `ClimbUp`, `Dead/Death_1`, `Explosion_*`. [C]

### 7.2 Rơi/nhảy xuống ("Fall"/"Clim") — dữ liệu clip
Controller `AC_ZomNorFall` (bikini/bikini_Fall) và `AC_ZomNorWormanmixTestClim` (woman_mixTestClim). Hai bone được animate theo chiều dọc:
- **Bone `root`** (con của model), đơn vị m:
  - `Nhay.anim` (1.35 s, 40 fps): y = 5.0 @0 s → 1.06 @0.525 → 0.54 @0.575 → 0.33 @0.625 → 0.30 @0.675 → 0.12 @0.75 → ≈0 @0.8 → −0.002 đến hết. (Rơi nhanh 5 m trong ~0.55 s rồi tiếp đất; 0.8–1.35 s là pose tiếp đất.)
  - `zom_nhayxuong.anim` (1.867 s, 30 fps): y = 1.93 @0 → 1.80 @0.07 → 1.51 @0.17 → 1.14 @0.23 → 0.79 @0.27 → 0.62 @0.30 → 0.61 @0.33 → 0.69 @0.53 → 0.65 @0.70 → 0.48 @0.87 → 0.40 @0.97 → 0.32 @1.17 → 0.23 @1.33 → 0.17 @1.43 → 0.04 @1.6 → 0 @1.87; z lùi nhẹ 0→−0.30→0. (Tụt xuống 1.3 m nhanh trong 0.3 s rồi trượt dần xuống đất.) Hips y 0.587→1.271 (tư thế đứng lên).
  - `Zom_normal_climb.anim` = đúng bản đảo thời gian của `zom_nhayxuong` (root y 0→1.93, hips 1.27→0.587) ⇒ clip này **không được controller nào dùng** (chỉ nằm trong `FR2_Cache`). [C]
- **GameObject Animator (đường dẫn rỗng)**: `Nhay`: y = 1.3 @0 → 0 @0.5 s; `zom_nhayxuong`: y = **2.617 hằng số** suốt clip. Cả hai là offset của chính GameObject model so với bot root (additive với bone `root`). [C]
- Diễn giải [S, cần chạy Unity để chắc]: tại t=0 zombie "Fall" ở độ cao ≈ 1.3 + 5.0 ≈ **6.3 m** trên WayPoints[0] (clip `Nhay`) và rơi xuống mặt đất trong ~0.8 s; zombie "TestClim" bắt đầu ở ≈ 2.617 + 1.93 ≈ **4.5 m** và hạ dần trong 1.87 s (offset 2.617 hằng số của `zom_nhayxuong` chưa giải thích được nếu thật sự giữ đến cuối clip — có thể `Write Defaults` trả về 0 sau khi chuyển sang `Nhay`). Cần đối chiếu bằng cách chạy Unity nếu Studio muốn bám sát.
- Trình tự thực tế của **bikini_Fall** (haveStart=1, 4 s): `Nhay` (0–1.35 s, đã tiếp đất ở 0.8 s) → `StandUp` 2.733 s (1.35–4.08 s, nằm→đứng) → Start kết thúc ở 4.0 s → `DoneStart` → `Move` (blend 0.25 s). Khớp nhau (1.35+2.73 ≈ 4.08 ≈ 4 s) nên khi Start-state hết giờ zombie vừa đứng dậy. [C]
- Trình tự **woman_mixTestClim** (2.3 s): `zom_nhayxuong` 1.867 s → (exit 1.0) `Nhay` → Start hết ở 2.3 s, Move.Init (+0.1 s) set `DoneStart` ⇒ ngắt `Nhay` ở ≈ 0.4–0.5 s (đang trên đường rơi!) rồi blend sang `Move`. Nghĩa là clip `Nhay` bị cắt ngang; có thể là lỗi thiết kế hoặc đúng ý đồ. [S]
- Waypoint: Clim pool chỉ có **2 điểm/đường** (`[spawn, điểm cuối]`), spawn xa z≈19–26 (scene wwz) → cuối z≈5–6; ở `Map_Pefoment` spawn **rất gần** điểm cuối (đường dài 0.45–7 m, spawn z≈10–16). Độ cao waypoint = độ cao mặt đất (y=0.05/0.06/−0.27) ⇒ chiều cao tụt chỉ nằm ở clip. [C]

### 7.3 Chui lên từ cống (crawl_bikini)
- Pool `zombieNorCrawl`: 3 đường (6 ở `wwz03`), mỗi đường 2 điểm `SpawnPoint_i` → `Destination.j`. `SpawnPoint` trùng vị trí **nắp cống** trong scene (vd. SpawnPoint1 (−2.946, −0.346, 17.44) ≈ NapCong (−2.926, −0.009, 17.341); SpawnPoint2 (2.088, −0.346, 13.894) ≈ (2.106, −0.010, 13.835)), thấp hơn nắp 0.34 m. `Destination` y −0.37…−0.39 (`round_9`) hoặc −0.05…−0.07 (`Map6_Zombie`, `wwz02`), cách player ~5.2–5.6 m. [C]
- `ClimbUp.anim` (5.067 s, 60 fps): bone `root` y −2.093 @0 → −0.385 @0.8 → −0.068 @1.0 → 0 @1.1 s (trồi lên 2.1 m trong 1.1 s); hips y 1.109 @0 → 0.073 @0.93 → 0.18 @1.5–2.6 → 0.40 @3.17 → 0.67 @4.4 → 0.94 @5.0 s. ⇒ trồi từ trong lỗ, bò/chồm ở mặt đất, đứng dậy dần. Start 4 s (bất tử) ⇒ bắt đầu đi lúc clip ở ~4.1 s (hips ≈0.67, chưa đứng thẳng), animator ép sang `MoveStyle` khi qua exit 0.95 (≈4.8 s). [C]
- `SewerController` (`NAMHP/Zombie/NapCong/SewerController.cs`): sau `_delayTime=3 s` từ lúc scene bật gọi `ActivePhysicExplosion()` (vật lý đẩy nắp, phát âm, bật particle) — **timer tính từ OnEnable của nắp, không đồng bộ với lúc zombie spawn** (ConfigGame đặt wait 8 s / 16 s). `radius 20, power 500` (dữ liệu từ summary). [C]

### 7.4 Waypoint z vs tiến độ
Waypoint liên tiếp chỉ khác X/Z (độ cao 0): bot đi các đoạn thẳng nối đỉnh, quay bằng Slerp hệ số 10 ⇒ góc cua mềm nhưng không cắt góc (vẫn chạm trong 0.1 m rồi mới chuyển điểm). [C]

---

## 8. Điểm dừng tấn công & xử lý chồng

**Quy tắc**: bot đi hết `WayPoints` (bỏ index 0), khi chạm điểm cuối (<0.1 m, MoveTowards nên về đúng 0) → `isMoveDone` → Attack. Không đọc `AttackWayPoints`, không kiểm tra khoảng cách tới player, không có "vùng tấn công". Sau khi vào Attack: bot đứng cố định tại điểm cuối, **quay tức thì về phía player (chỉ yaw, mỗi frame)**, và mỗi 5 s gây 15 sát thương (qua event, không cần va chạm). Bot không bao giờ rời Attack trừ khi chết.

**Khoảng cách điểm cuối → player** (`endToTargetXZ` = khoảng cách XZ từ điểm cuối tới `targetPoint` của player; nguồn summary + đã cross-check cấu trúc route):

| Scene | Player target (x,y,z) | suit | nurse | nurse_mix | woman_mix | Clim | Crawl | Suicide (dog/bomber) |
|---|---|---|---|---|---|---|---|---|
| Map_Pefoment (WWZ8) | (0.05, 0.18, 5.07) | 3.67–5.64 | 4.02–6.21 | 3.77–6.04 | — | 4.04–6.17 | — | — |
| Map_1 / WWZ08-section1 | (0.05, 0.18/0.5, 5.07) | 4.64–7.13 | 4.41–6.96 | 4.32–7.35 | 4.32–7.35 | — | — | — |
| Map6_Zombie(_Test) / wwz02 / wwz03 / CreateZombie | (0.05, 0.5, 0.75) / (0, 0.8, 0.75) | 4.6–6.92 | 5.64–7.76 | 5.39–7.58 | — | 4.4–6.16 | 5.16–5.59 | 3.21–3.94 (wwz02: 3.2–3.5) |
| scene_wwz_map_6_round_9 | (0.05, 0.18, 0.75) | 4.6–6.92 | 5.64–7.76 | 5.39–7.58 | — | 4.4–6.16 | 5.16–5.33 | 3.21–3.94 |

⇒ Zombie thường tấn công đứng ở **~4–7.8 m trước player** (tức vẫn ngoài tầm với, đúng kiểu "cắn/bắn" bằng animation). Boss Ogre/Chainsaw có thêm `AttackWayPoints` (3 điểm) — ngoài phạm vi.

**Chồng nhau / xếp hàng**: không có (không steering, không collider giữa zombie, không kiểm tra điểm cuối bị chiếm). Cách duy nhất: (1) mỗi đường một điểm cuối hơi khác nhau (x trải ~−2…+2 m, z trải ~1.2–3 m tuỳ pool) ⇒ pool 12–30 đường với `IsUse` tránh trùng; (2) `PathManager` chia sẻ đường khi hết đường (ngẫu nhiên) ⇒ có thể **chồng chính xác** lên nhau; (3) zombie "eat" đặt tay dùng chung đích (6.3). Số đường vs số bot đồng thời: suit 20, nurse 12, nurse_mix 12, Clim 10, Crawl 3 (6 ở wwz03), Suicide 4. Đợt lớn nhất của `BotConfigGameZombie`: nurse 4+nurse_mix 3+nurse 4+... (spawn cách 0.25–0.35 s, mỗi con chạy 17–50 m) có thể vượt 12 đường/ pool ⇒ có chồng. [C/S]

**Hướng nhìn lúc dừng**: yaw hướng thẳng về `LocalPlayer._localPlayer.position` (lấy từ Transform `LocalPlayer` trong scene, thường là camera/đầu), không làm mượt. Khi di chuyển thì hướng theo waypoint kế tiếp (Slerp 10/s).

---

## 9. Số liệu đường đi theo scene (đã trích từ scene)

Tất cả zombie thường: số điểm/đường = **3** (suit/nurse/nurse_mix/woman_mix: `Point1→Point2→Point3`; điểm 2 là điểm "ngoặt" ở z≈44–48 ở Map_Pefoment/Map_1 hoặc z≈18–19 ở Map6), **2** (Clim, Crawl). `attackPts=0`. `maxStepDy=0` (0.02–0.04 với Crawl/Ogre — là nhiễu y của cống).

| Scene | Route (số đường × điểm) | len (m) | y | Ghi chú |
|---|---|---|---|---|
| Map_Pefoment | suit 12×3, nurse 12×3, nurse_mix 12×3, Clim 7×2, BossChainsaw 2×3(+3 attack) | 39.7–49.4; Clim 0.45–7.0 | 0.06 | đường dài dọc hành lang z≈48→9; Clim spawn z≈10–16 ngắn |
| Map_1, WWZ08-section1 | suit/nurse/woman_mix/nurse_mix 30×3 mỗi loại | 29.8–54.6 | 0.06/0.05 | không có config bot (null) |
| Map6_Zombie(+Test), wwz02, wwz03, CreateZombie | suit 20×3, nurse 12×3, nurse_mix 12×3, Clim 10×2, Crawl 3×2 (wwz03: 6×2), Ogre 1×2(+2), Chainsaw 2×3(+3), Suicide 4×3 | suit 18.9–27.6; nurse 16.8–23.1; Clim 14.1–21.8; Crawl 8.2–15.8 | 0.05 | wwz02: Suicide 4 điểm, y −4.953→−0.093 |
| scene_wwz_map_6_round_9 | như Map6 | như Map6 | −0.27 (Crawl −0.346→−0.39, Ogre −0.32) | có 6 eat + 1 TestClim đặt tay (round_9) |

Ví dụ đường (round_9): suit `(13.7,-0.27,18.25)→(3.49,-0.27,18.91)→(0.17,-0.27,7.35)` (đi ngang từ phải sang rồi hướng vào player); Clim `(-0.43,-0.27,20.41)→(-2.38,-0.27,6.41)`; Crawl `(-2.946,-0.346,17.44)→(-1.516,-0.372,5.848)`. [C]

---

## 10. Chỗ không chắc / không tìm thấy / mâu thuẫn

1. **Offset 2.617 m hằng số của GameObject Animator trong `zom_nhayxuong`**: không rõ có giữ đến cuối clip hay không (phụ thuộc `Write Defaults` của state). Không thể xác nhận độ cao thực khi bắt đầu rơi mà không chạy Unity; con số "6.3 m"/"4.5 m" là suy ra từ curve. [?]
2. **`woman_mixTestClim`**: Start 2.3 s < tổng `zom_nhayxuong` (1.867) + `Nhay` (1.35) ⇒ `Nhay` bị cắt. Có thể chủ ý hoặc lỗi. [?]
3. **`bot_zombie_nor_suit`**: thiếu component `botZomNorsuitDeadExplosion` nhưng `botZomNorsuit.Init` luôn `GetComponent<…DeadExplosion>().Initialize` ⇒ sẽ NullReference ở `Awake`. Prefab này không có trong `BotConfigGameZombie*.asset` (legacy). Cũng có thể scene override thêm component. [?]
4. **`isHit`** là Bool trong controller nhưng code gọi `SetTrigger`; không có code reset ⇒ nếu zombie thường bị `isHit` nó sẽ kẹt `Hit` (clip 0.167 s, giữ frame cuối) cho tới khi chết; thực tế chỉ rocket kích hoạt và rocket giết luôn. [S]
5. **`AC_ZomNorNurseHaveStart_Idle`** (Start = idle thay vì ăn): được tham chiếu trong `scene_wwz_map_6_round_9`, `Map_Pefoment*` — chưa lần ra prefab/biến thể scene nào gán nó (có thể variant override trong scene). [?]
6. **Tên "Clim" (leo tường)**: không tìm thấy clip leo tường nào được dùng; clip `Zom_normal_climb` không được gán. Thực tế đang dùng clip rơi/nhảy xuống. [S]
7. **Chó/bomber/BigHand/Ogre** (`ZombieSuicide`, `bot_zom_dog`, `bot_zom_bomber`, `bot_zom_bighand`, `boss_zom_ogre`): dùng `ZombieBaseState`/state riêng (`NAMHP/Zombie/Bot_*`), chỉ liệt kê config; chưa phân tích chi tiết (ngoài yêu cầu). `bot_zom_dog.prefab` (`_Game/Resources/Bot`) có tham chiếu GUID `botZomNorsuit` — chưa kiểm tra component thực.
8. **Đích của eat-zombies**: offset prefab-instance (0, 0.38, 5.19) lấy từ `m_Modification`; có thể còn phần cha trong prefab nguồn chưa cộng. [S]
9. **`attackDuration`, `fireRate`, `timeAttack`, `HealthThreshold`, `damageScales`, `Weekness` multiplier** trong `BotConfigSO` của zombie thường: không được code zombie thường đọc (hoặc =1/0) ⇒ không ảnh hưởng. `WeaknessHealth` cũng không dùng. [C]
10. Clip/tốc độ khớp bước chân: walk/run in-place với tốc độ code 2.7–3 m/s nên trong Unity chân có thể trượt; Studio nên chỉnh tốc độ clip theo `moveSpeed` nếu muốn khớp, nhưng **bản gốc không làm vậy** (animator speed=1 cố định). [C]

---

## 11. Gợi ý áp dụng vào Studio (Three.js) — tóm tắt hành vi cần mô phỏng

1. Mỗi bot: `pos = path[0]`, bắt đầu đi từ `path[1]`; trạng thái `Start → Move → Attack → Dead/DeadExplosion`.
2. Move: `pos += clamp(dir) * moveSpeed*dt` (MoveTowards, 3D); `yaw/pitch` Slerp hệ số `10*dt` về hướng waypoint; đổi waypoint khi `dist < 0.1`; đứng yên 0.1 s đầu khi vào Move.
3. Attack: đứng tại điểm cuối, quay tức thì yaw về player; sát thương `15` sau 1 s, rồi mỗi 5 s (1+1+timeReload 3); anim: attack ↔ idle.
4. Start theo biến thể: Fall/bikini_Fall = anim rơi 1.35 s + đứng dậy 2.73 s, bất tử 4 s; Clim = 2.3 s bất tử; Crawl (cống) = `ClimbUp` 4 s bất tử, root bone −2.09→0 trong 1.1 s; Eat = nằm 11 s (không bất tử), thức ngay khi bị bắn (thức cả nhóm).
5. Chết: đạn ⇒ `Dead` 2.0 s rồi ẩn; Gas/rocket ⇒ `Explosion_*` theo hướng (|dx|>|dz| ? trái/phải : trước/sau), ẩn sau 5 s; mọi chết đều trả đường (`IsUse=false`).
6. Chọn đường: ngẫu nhiên trong đường `!IsUse`; hết thì ngẫu nhiên toàn pool; không tách chồng. Điểm cuối cách player 3.7–7.8 m.
7. Không cần mô phỏng cầu thang/leo tường/kính — không tồn tại ở zombie thường; độ cao chỉ đến từ curve clip (Nhay, zom_nhayxuong, ClimbUp).
