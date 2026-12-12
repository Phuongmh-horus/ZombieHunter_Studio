# GAMEPLAY — luật chơi trong studio và nguồn của từng luật

Các giá trị của mẫu đang chạy xem ở [Kịch bản](SCENARIOS.md#ba-mẫu-đang-mở-trong-studio). Bảng nguồn PLA bên dưới lập ngày 30/11/2026. Mã: `studio/src/game/sim/` (`scenario.mjs`, `sim.mjs`). Dữ liệu: `data/gameplay/pla.json` (trích bằng `pipeline/gameplay/extract-pla.mjs`), `data/gameplay/maps/wwz02.json` và `data/gameplay/hitboxes.json` (sinh bằng `pipeline/gameplay/map-geometry.mjs` từ bản chuyển đổi Unity của `pipeline/unity`).

Nguyên tắc: **luật = PLA_ZombieHunter** (playable Luna đang đóng gói, scene `scene_wwz02_section1`). Các cơ chế của game gốc WorldWarZ và của playable mẫu là **công tắc**, mặc định tắt và không ảnh hưởng gì khi tắt (test `zh_sim_test` mục 4). Không cơ chế nào do studio tự nghĩ ra; chỗ nào studio phải tự đặt số thì ghi "giá trị studio".

## 1. Bảng luật (mỗi dòng có nguồn C#)

| Phần | Luật trong sim | Nguồn |
|---|---|---|
| Bước mô phỏng | cố định 0,02 s, RNG có seed (`mulberry32`) | Unity Fixed Timestep; `src/shared/rng.mjs` |
| Ngắm | chỉ khi đang giữ ngón: góc += delta_px × 0,1 × độ nhạy (1); kẹp ngang ±37°, dọc ±30°; camera bám góc đích với hệ số 20/s | `PlayerView.cs`, scene (`_sensitivity 1`, `_slerpFactor 20`), `InputManager.asset` (Mouse X/Y `sensitivity 0.1`) |
| Camera | đầu (pivot) tại (0; 1,45; −1), camera lệch (0; 0,6; −0,96) theo đầu, chúi xuống 3,5°; FOV 37, near 0,28 | scene wwz02 (MainCamera / WeaponCamera) |
| Điều khiển | PLA: giữ ngón = vừa ngắm vừa bắn. Mẫu (công tắc): vuốt để ngắm, giữ nút tròn để bắn, nút R nạp đạn | `WeaponController.OnShooting` (`Input.GetMouseButton(0)`), playable mẫu |
| Bắn | tia từ vị trí camera theo hướng camera + giật ngẫu nhiên ±0,008 mỗi trục + lệch `insideUnitCircle × 0,01°`; aim assist TẮT | `WeaponController.Shoot/FireFromMuzzle`, scene `shootBasedOnGunDirection 1` |
| Minigun (Weapon50) | quay nòng 0,5 s rồi mới bắn; 0,1 s/phát; 100 sát thương; băng 80; hết đạn → tự nạp khi bóp cò tiếp; nạp 2 s chia 3 pha | `Weapon50.asset`, `WeaponController` |
| Trúng | va chạm hộp/cầu/viên nang thật của prefab (tư thế nghỉ); trigger cũng trúng; **tường chặn đạn**: 95 collider tĩnh của layer concrete (9) và "tank" (8) trong scene | `hitboxes.json`, `maps/wwz02.json.occluders`; `DynamicsManager.asset` `m_QueriesHitTriggers: 1`; `WeaponController` raycast mask |
| Sát thương zombie | trừ máu; điểm yếu (layer 10) × hệ số `damageScales` làm tròn lên; ngưỡng bất tử theo `HealthThreshold` | `BotNetwork.TakeDamage/CacularHealth` |
| Nurse (walker) | đứng 0,1 s rồi đi theo waypoint từ điểm 1, 2,7 m/s; tới cuối → vòng: chờ 1 s, trừ 15 máu, chờ 1 s, nạp 3 s | `botZomNorsuitMoveState`, `HumanMoveBase.SetBotMove`, `botZomNorsuitAttackState` |
| Chó / Bomber (suicide) | xoay tại chỗ nếu lệch > 5° rồi đi; tới cuối → quay về người chơi, nổ ở sự kiện anim `TakeDamageToPlayer` (bomber 0,783 s, chó 0 s), trừ máu một lần, tính 1 kill | `BotBomberMoveState`, `BotBomberAttackState`, `AnimEventBomber`, clip events |
| Máu người chơi | 1000; sát thương xếp hàng, mỗi 0,1 s trừ một mục | `PlayerHP.cs` |
| Đợt (round) | mỗi nhóm: chờ `WaitToSpawn`, ra `botQuantity` con cách `botDelaySpawn`; nhóm có `BotkillSpawn` ra khi số kill đạt đúng N; hết đợt khi kill = tổng (trừ nhóm "không tính"); đợt kế sau 1 s; thắng khi hết đợt cuối | `Spawn.cs`, `GamePlayManager.cs`, `GameResultData` |
| Đường đi | chọn ngẫu nhiên một đường chưa dùng của loại bot, hết thì dùng chung; chết thì trả đường | `PathManager.GetWayPoint`, dead states |
| Vật phẩm | bắn đủ máu (150 / 200) để nhặt; 0,2 s sau áp hiệu ứng | `RewardNetwork`, `PowerUpDisplay` |
| RapidFire | mọi súng `FireRate = 0,05`, đạn điện, **vĩnh viễn** | `WeaponEvent.OnUpgradeFireRate`, prefab `powerup_reward_hitable` |
| Powerup_Lazer | đổi sang Weapon87 (60 dmg, vô hạn đạn, 2 nòng): súng cũ lùi về z −0,306 trong 0,25 s, Weapon87 nâng lên y −0,24 trong 0,25 s | `WeaponEvent.OnChangeWeapon` (giá trị scene: `transitionTime 0.25`); `OnLazerGun` không có ai nghe |
| BigHand | bắt đầu sau 0,5 s, đi như nurse (2 m/s); mỗi vòng tấn công chờ ngẫu nhiên 1–4 s, trừ 25 máu, chờ 1 s, nạp 3 s; trúng điểm yếu ×1,5 cộng dồn, đủ 600 thì vỡ điểm yếu và chết ngay (99999 sát thương) | `BotBigHand*State.cs`, `WeaknessExplosionController.cs`, prefab `bot_zom_bighand` |
| Thua | HP = 0 → thua | `UIManager.OnPlayerDead` |

## 2. Công tắc (mặc định tắt)

| Công tắc | Nguồn | Số liệu |
|---|---|---|
| Thua mềm → quà vũ khí | playable mẫu (`GameFail` → `Gift`) | zombie đứng im, 2 s sau đổi súng quà, 2,5 s thì hiện màn kết |
| Cảnh báo máu thấp | WWZ `lowHpWarningThreshold` | 30 % |
| Undying | WWZ `UndyingRound` | máu ≤ 20 % → hồi 30 %, một lần mỗi đợt |
| Respawn | WWZ | tối đa 2 lần, bất tử 2 s, hồi 80 % máu; 1,5 s chờ là **giá trị studio** (WWZ hiện popup trả phí) |
| Near death | WWZ (công thức), **giá trị studio** | 72/72 level của WWZ để rỗng |
| Còn ít zombie | WWZ `fewEnemiesWarning` | ≤ 6 |
| Chậm dần kill cuối | WWZ slowmotion | timeScale 0,3 trong 5 s (studio gắn vào kill cuối) |
| Nút hồi máu | WWZ support 1 | +50 %, hồi chiêu 5 s, khoá khi đầy máu |
| Nút tên lửa | WWZ support 2 | WWZ gốc dùng 50 sát thương, bán kính 5 m, tầm tìm 15 m và hồi 5 s. Hai Order dùng 1000 sát thương, tầm tìm 50 m, hồi 6 s và bán kính đã lưu 5 m ở cả hai. Các trường của Studio gồm `count` (số quả, rỗng = vô hạn), `unlockRound` (nút hiện từ đợt này, kèm sự kiện `missileUnlock`), `getMore` (hết quả: sự kiện `getMore`, HUD đổi nút thành GET MORE → store) |
| Giật điện lan | PLA `CanPlayEffectGiatDien` (wwz02 = 0) | 70 % sát thương, bán kính 1 m |
| Quà súng sau một đợt (`roundGift`) | KICHBAN.md (**studio**) | hết đợt `afterRound` rơi một vật phẩm đổi súng (`reward`); bắn trúng hoặc tự nhặt sau `timeout` 6 s thì đổi sang `weapon`, sự kiện `giftDrop` / `giftTaken`, nút store `ctaSec` 5 s, đợt kế bắt đầu sau 2,5 s. Vật phẩm đổi súng thường vẫn chuyển sang Weapon87 (`CHANGE_GUN`) |

### Playable 2 (2026-12-03, ADR 0013, `docs/analysis/PLAYABLE2_REF.md`)

Công tắc thêm cho kịch bản dựng lại từ playable tham chiếu; tất cả tắt và trơ mặc định (`tools/tests/zh_p2_test.mjs` so `digest` với tài liệu cũ). Số `[ref]` đọc từ đối tượng sống của bản tham chiếu.

| Công tắc | Luật | Số |
|---|---|---|
| `medals` | huy hiệu multikill: mỗi kill cộng điểm, xét sau `delayCheck` kể từ kill cuối, bậc cao nhất thoả mãn được trao; sau huy hiệu: hồi 3 s, điểm giảm 0,5× trong 3 s | `[ref]` `AchievementEvaluator`: 1,8 điểm/kill, tối đa 10; 5 bậc GOOD JOB 3 kill / WELL DONE 4 / GREAT 5 / EXCELLENT 6 / PERFECT 7 (`MEDAL_TIERS`, `sim/p2.mjs`). Sự kiện `medal`; snapshot `medals[]`, `killsAll / totalAll` (thanh tiêu diệt) |
| `gasProps` | bình gas: bắn trúng nổ, giết mọi zombie thường trong `radius`, boss nhận `damage`, bình kề nổ theo sau 0,18 s; kill tính huy hiệu | mặc định bán kính 3,5 m, sát thương 1500. Hai Order đã lưu dùng thùng dầu, bán kính 5 m, sát thương 1000 / 500 lên boss; vị trí suy từ tuyến đi (`explosivePoints`) hoặc `layout.explosives`; mô hình `PLA ManhGV/BinhGa/Oxygen_tanks_02`. Sự kiện `propExplode`; snapshot `props[]` |
| `activeReload` | nạp đạn chạy ở `slow` × tốc độ game; chạm bất kỳ chỗ nào kết thúc ngay, băng đạn = cỡ băng + `goodBonus` (+`perfectBonus` nếu ở `perfectFrac` đầu thanh) | `[ref]` 0,5×, +40 / +80; studio chỉnh: +30 / +50, `perfectFrac` 0,25 (xanh:vàng = 1:3). Sự kiện `reload` pha `fast`; snapshot `reloadFrac` |
| `reloadTutorial` | lần đầu băng đạn còn `atAmmo` thì **đóng băng** (`sim.frozen = {kind:'reload'}`): giờ game đứng yên, chỉ nút nạp (ô đạn) hoạt động | `[ref]` 3 viên. Sự kiện `tutorialFreeze` / `tutorialDone` |
| `missileSupport.tutorial` | khi nút tên lửa mở thì đóng băng cho đến khi bấm nó | `[ref]` `InstructRocket` |
| `roundGift.atLeft` | vật phẩm đổi súng rơi khi đợt còn ≤ `atLeft` zombie (không đợi hết); đợt kế vẫn đợi hết đợt và đã nhặt | KICHBAN: "giết gần hết thì rơi minigun" |
| `bossFight` | zombie được chọn bằng `bossFight.zombie` (mẫu Order 2 hiện dùng `boss_zom_ogre_optimize`): cutscene `cutsceneSec` khi nó ra (`sim.phase = 'cutscene'`, mọi thứ khác đứng), vào ở `startFrac` của tuyến, nghỉ `cooldown`, chiêu ngẫu nhiên theo `BOSS_SKILLS` (cửa sổ chậm, điểm yếu `weakHp` sống `weakLife`, các cú đánh người chơi), điểm yếu hết máu hoặc rocket nổ trúng → choáng `stunSec` | `[ref]` `BossZomSwat_Attack` (thời gian chiêu, cú đánh, 800 máu điểm yếu 5 s); máu / sát thương qua `zombieStats`. Sự kiện `cutscene`, `bossAttack`, `bossSlow`, `bossWeak`, `bossWeakHit`, `bossHit`, `bossStun`, `bossStunEnd`; snapshot `cutscene`, `zombies[].boss` |
| `hitShake` | renderer rung camera khi `playerHit` / `bossHit` (sim không đọc) | `[ref]` `ShakeCamera(0.5, 0.1)` |

Bot kiểm tra có thêm tuỳ chọn `props` (bắn bình khi có zombie kề), `fastReload` (chạm sớm lấy +80), và tự bấm nút đóng băng.

### Súng cầm tay có tay (gói `WWZ/_Game/Playable`, 2026-12-02)

Ba súng dùng chỉ số `PLAYABLE_WEAPONS`, chỉnh ở Kịch bản › Người chơi › Vũ khí. Assault Rifle: 30 sát thương, băng 30, nhịp 0,15 s, nạp 2,5 s, dự trữ 180. LMG: 20 sát thương, băng 50, nhịp 0,11 s, nạp 3 s, dự trữ 300. Minigun: 30 sát thương, băng 100, nhịp 0,08 s, nạp 2,5 s, dự trữ vô hạn; mẫu Order 2 đặt 50 sát thương. `w50` của PLA là súng riêng. [Tư thế và hoạt ảnh](PLAYABLE_GUNS.md).

Ba clip bắn `SN_SCAR_FIRE`, `weapon_M249_new` và `Firing loop w50` phát ở âm lượng 0,38 với giới hạn 5, 6 và 6 lần/s. [Chỉ số và mức âm thanh](../Playable/Zombie_Weapon_Value.md).

## 3. Đính chính so với báo cáo giai đoạn 1

1. RapidFire / đổi súng **không** có thời hạn 6 s / 10 s; đó là thời điểm xuất hiện.
2. Đạn súng **không** làm zombie khựng 1,5 s; chỉ tên lửa (`Rocket.cs`) phát sự kiện đó.
3. Giật điện lan **tắt** trong wwz02.
4. Nurse bắt đầu đi từ waypoint 1 (`moveIndexList = [2, 1]`).
5. Đổi súng mất 0,25 s mỗi pha (giá trị scene), không phải 1 s (mặc định của script).

## 4. Chỗ khác Unity (đã biết)

| # | Khác biệt | Ảnh hưởng | Hướng nâng cấp |
|---|---|---|---|
| G1 | Hitbox ở tư thế nghỉ, không theo xương khi chạy anim | tay/đầu lệch vài cm khi zombie vung tay | lấy pose của xương mỗi bước từ clip |
| G2 | Slerp của Unity chạy theo `deltaTime` thay đổi; sim dùng 0,02 s cố định | góc camera khác vài phần trăm độ khi FPS thấp | không cần |
| G3 | Delta vuốt: Unity tính theo pixel thiết bị; studio quy đổi theo chiều rộng 1080 px | cảm giác vuốt tương đương máy 1080 px | chỉnh "độ nhạy" trong kịch bản |
| G4 | Ogre / Chainsaw / nắp cống chưa có hành vi riêng (BigHand đã có) | không được chọn trong trình sửa | port state machine riêng |
| G5 | Collider tĩnh chỉ hộp/cầu (map wwz02 không có mesh/capsule collider trên hai layer này) | — | thêm khi map khác có |
| G6 | Bot kiểm tra ngắm với tốc độ quay, thời gian phản xạ, ngắm lại mỗi 0,6 s và chỉ bắn mục tiêu nhìn thấy | chỉ ước lượng người chơi, không đo người thật | — |
| G7 | Weapon87 dùng hiệu ứng đầu nòng của Weapon50 (hiệu ứng riêng của Weapon87 chưa trích) | khác nhẹ chớp đầu nòng khi cầm Twin Gun | trích `fireEffects` của Weapon87 |

## 5. Kiểm tra

`node tools/tests/zh_sim_test.mjs` (26 kiểm tra), `node tools/tests/adapter_test.mjs` (129), `node pipeline/gameplay/extract-pla.mjs` (oracle 87/87 so với bản trích giai đoạn 1), `node pipeline/scenarios/build.mjs --check` (bảng bot).

## 6. Map WWZ (8 map × khu 1 và 3): đường đi zombie, camera, tường

Mã: `pipeline/unity/convert-wwz-maps.mjs` (scene) → `pipeline/gameplay/wwz-map-geometry.mjs` → `data/gameplay/maps/<id>.json` (`zh-map-gameplay`, cùng dạng `wwz02.json`) + `catalog.json`. Id: `wwz0N_s1`, `wwz0N_s3` (N = 1..8). Kịch bản nào cũng chạy được trên mọi map (`doc.map = '<id>'`), không đổi gì khác.

**Camera** (`head`, `camOffset = 0`, `camPitch0`, `camYaw0`, `fov`): người chơi ngồi trong turret (`ModeBeachHeadManager.Setup`: `TurretSpawnPointObject` đầu tiên theo sibling, `FightLevel.TurretIndex = 0` ở mọi level) → `LocalPlayer` gắn vào `BaseTurret.GunSpawnPoint` (Turret prefab của thế giới dùng map đó; GunSpawnPoint ở y = 2,184 trong mọi turret FP) → camera `head/FPCamera/Anim` (FOV 60, near 0,1, far 2000, culling mask 638647831). Không có offset đầu → camera xoay tại chỗ. FOV 60 được đưa vào `geo.fov`; `compileLevel` dùng nó khi kịch bản không đặt `camera.fov` (UI chọn map ghi `camera.fov` từ catalog). Súng PLA vẫn chiếu như ở FOV 37: `render/view.js` nhân x/y của lớp súng với tan(fov/2)/tan(18,5°).

**Nhà → loại bot** (dữ liệu: `MapConfigBehaviour/AllHouses/<list>/<house>/ListPoints/<list>`, chỉ phần active như `ValidateAllHouses`; nguồn quy tắc: `BotStats[].CustomAttributes` OverrideHouse / OverrideSpawnPoint / OverrideRouteAttackRoute trong `docs/analysis/data/wwz_gameplay.json`). Mỗi map json có `pathSource` ghi nhà thật sự dùng.

| Bot PLA (khoá sim) | Nhà WWZ (ưu tiên) | Danh sách điểm |
|---|---|---|
| zombieNorsuit, zombieNornurse | ZomMapHouse | SpawnPoints(50m) → BotDestinations → AttackPoints (zombie thường, StatId 3–5) |
| zombieNornursemix | ZomMapHouse | SpawnPoints → BotDestinations → AttackPoints (horde, StatId 1–2) |
| zombieNorwormanmixClim | JumpMapHouse | SpawnPoint → BotDestinationsWalk → BotDestinationsEndJump → AttackPoints (StatId 12; cú nhảy thành đoạn dốc thẳng) |
| zombieNorCrawl | CrawlMapHouse | SpawnPoint → BotDestinationsCrawl → AttackPoints (StatId 13) |
| ZombieSuicide | DogMapHouse, sau đó ZomMapHouse SpawnPoints(50m) | SpawnPoint → AttackPoints (chó, StatId 16–17) |
| BossChainsaw | BigHandHouse | SpawnPoint → một chuỗi trong BotDestination (danh sách này là các chuỗi 3 điểm nối nhau) → AttackPoints (BigHand StatId 21; WWZ không có boss cưa máy) |
| BossOgre | NormalOgreHouse, sau đó StingerMapHouse | SpawnPoints → AttackPoints (Ogre StatId 22) |

Thiếu nhà → dùng tuyến ZomMapHouse (ghi `fallback` trong `pathSource`): wwz01_s1/s3 (chó, ogre), wwz03_s1 (clim), wwz04_s1 (crawl, chó, 2 boss), wwz04_s3 và wwz08_s3 (chỉ có ZomMapHouse: mọi loại trừ 3 loại thường), wwz08_s1 (ogre).

**Cách ghép điểm** (giá trị studio): WWZ chọn ngẫu nhiên một điểm mỗi danh sách rồi đi bằng NavMesh. Sim cần danh sách đường cố định, nên mỗi điểm spawn cho một đường; các điểm của danh sách sau được chọn theo cùng thứ hạng ngang (trái → trái) so với hướng nhìn của turret. `points[0]` luôn là điểm spawn (chỗ sửa `layout.spawns` dựa vào).

**Tránh vật cản thay cho NavMesh**: `NavMesh.asset` là dữ liệu Detour nhị phân, chưa giải mã. Mỗi đoạn thẳng cắt qua collider được thay bằng A* trên lưới 0,25 m của các collider hộp/cầu đứng trong dải 0,45–1,0 m trên mặt đường tại chỗ đó (bậc NavMesh ~0,45 m), nở theo bán kính zombie 0,35 m, rồi kéo dây (string pulling) còn vài góc; không tìm được thì thử vùng rộng hơn, rồi bán kính 0,12 m, cuối cùng giữ đường thẳng (`routing.unroutable`). Đoạn rơi > 1,5 m là cú nhảy khỏi gờ, không kiểm.

**Tường chặn đạn** (`occluders`): collider hộp/cầu active, không trigger, layer Default của đạo cụ map (WWZ không có layer concrete/tank như PLA); bỏ collider chứa mắt hoặc điểm đường đi, bỏ thứ sau lưng turret (> 80°), xa > 80 m, hoặc thấp hơn mặt đường + 0,25 m. `kind` = metal theo tên (Car/Metal/Sign/Fence…), còn lại concrete. Chú ý: vũ khí turret WWZ có `PiercingWallPower 100` (xuyên tường); studio giữ luật PLA (tường chặn đạn).

**Điểm vật phẩm**: WWZ thả booster tại điểm lúc chạy (`turret.RandomPointForBooster` / `MapHouseConfig.DropPositions`), scene không lưu → studio tự đặt 45–55 % quãng đường tới BotDestinations, tối đa 14 m, cao 1,2 m; `rewardPointsSource.derived = true`.

**Kiểm tra**: `node tools/tests/zh_maps_test.mjs` — S0 (`data/levels/2.json`) trên cả 17 map: hình học thật, zombie ra/đi/không kẹt tại chỗ ra, không NaN (bot 20 s), zombie tới tầm đánh và trừ máu khi không ai bắn (40 s), đường không cắt collider (≤ 10 % đoạn), `mapGeo` nhúng khi xuất, và 3 bản xuất generic ≤ 5 000 000 B.

| # | Khác Unity | Ảnh hưởng |
|---|---|---|
| G8 | A* trên collider thay NavMesh; đường thẳng giữa các góc | đường gần đúng, không trùng từng mét với Unity |
| G9 | Một đường cố định / điểm spawn (Unity: chọn ngẫu nhiên mỗi danh sách) | ít tổ hợp đường hơn |
| G10 | Hành vi riêng của WWZ (Licker, Stinger nhảy, Thrower, ăn xác, giả chết) không port; nhà của chúng không dùng | — |
| G11 | Tường chặn đạn trên map WWZ (game gốc xuyên tường 100) | khó hơn bản gốc một chút |
