# 03 — Phân tích dự án playable có sẵn: PLA_ZombieHunter (Unity + Luna Playground)

> TRẠNG THÁI: HOÀN CHỈNH (phiên phân tích 2026-11-30). Dữ liệu thô: `data/pla_config.json`.
> Mọi số liệu dưới đây lấy từ lệnh/đọc file thật; chỗ chưa chắc nằm ở bảng ASSUMPTION cuối file.

## 1. Tổng quan dự án

| Mục | Giá trị |
|---|---|
| Unity | 2022.3.62f3, Force Text (đọc được YAML) |
| Nền tảng playable | Luna Playground 7.0.0 (`luna.json`, package `com.unity.playworks.upp` = `file:../../../Luna plugins/7.0.0/scripts`) |
| Dung lượng `Assets/` | 847 MB |
| Số commit git | 317. Commit cuối 2026-11-30 "Update PLA_ZombieHunter project structure and Luna compatibility fixes" (chuyển `Luna/Assets` -> `Assets`, đổi cấu trúc thư mục, không đổi nội dung asset) |
| C# (không tính FindReference2) | ~24.000 dòng: NAMHP 8175, SONTH 3927, Scripts 2772, ManhGV 2728, Editor 2534, CHUNGTQ 2368, MINHDEV 1538, BotManagerFolder 765, InteractiveEndCardBuilder 687 |

### 1.1 Scene nào là playable thật

- `luna.json` -> `unity.scenes = ["Assets/GameplayScenes/scene_wwz02_section1.unity"]` (scene đang được Luna đóng gói). `startupScene = 0`.
- `luna.json` -> `unity.disabledScenes = [Assets/Scenes/Map6_Zombie.unity, Assets/Scenes/Map6_Zombie_Test.unity]`; đây chính là 2 scene trong `ProjectSettings/EditorBuildSettings.asset`. Tức Build Settings của Unity KHÔNG phải nguồn chọn scene; Luna dùng `luna.json`.
- `luna.json` -> `creativeName = "Zombie_Playable_Map_6"` đã cũ (scene đang chọn là wwz02, không phải Map 6). Chỉ là nhãn.
- Các scene có trong dự án (kích thước file): `GameplayScenes/` scene_wwz02_section1 (3.4 MB), scene_wwz03_section3 (5.1 MB), scene_WWZ08-section1 (2.9 MB), scene_wwz_map_6_round_9 (9.0 MB), Map6_Zombie (6.8 MB), Map6_Zombie_Test (7.1 MB), Map_Pefoment x4 (8.4–10 MB; bản "Performance"/backup, gồm bản CoUILandscape); `Scenes/` có Map6_Zombie, Map6_Zombie_Test, scene_wwz_map_6_round_9, SampleScene, TestScene.
- `Assets/MINHDEV/KichBanPlayableAds/` ("kịch bản") là THƯ MỤC RỖNG (chỉ có .meta). Không có kịch bản dựng sẵn nào ở đó; "kịch bản" thực tế nằm trong các ScriptableObject `ConfigGame`/`BotConfig*` (xem mục 3).

### 1.2 Cấu hình build Luna (luna.json)

`minify`, `forceBase64`, `enableMecanimWASM`, `enableLunaCompilerV2`, `optimiseShaderVariantsExport`, `disableAntiAliasing`, `enableRealtimeShadows = false`, `enableStaticBatching/DynamicBatching = true`, `playerPrefs = true`, `graphicsConstraint = 28`. Texture mặc định: tối đa 512x512, png32, nén `quantSize` quality 65, có override riêng cho từng texture (vd icon 256). Modules giữ cưỡng bức: physics3d, particle-system, prefabs, mecanim-wasm. Package: ironsource packageType 0, facebook.

### 1.3 Lịch sử git (ý đồ)

- 2025-01/02: Sniper mode, HardMode, BZK mode (từ game gốc).
- 2025-03: bỏ asset bundle, tách code.
- 2025-05: "Done playable zombie map1" (merge nhánh `PlayableAds-Zombie`), rocket, tối ưu âm thanh.
- 2025-06: Map 6 (màn 9), các bot: bikini, nắp cống, bighand, boss Ogre (điểm yếu), vỡ kính, tối ưu dung lượng.
- 2025-07: bot bomber, bot dog (thường + tự sát), weapon114 (plasma), powerup, scene 2 zombie (`wwz02`), map wwz02.
- 2026-11-30: chuyển cấu trúc thư mục + sửa tương thích Luna.

## 2. Luồng game (đã đọc xong)

### 2.1 `GamePlayManager` (Assets/Scripts/GamePlayManager.cs)
- Singleton. Giữ `ConfigGame configBotInGame` (danh sách `fightRound[]`, mỗi round có `botConfigs[]` + `rewardConfig[]`), `GameResultData gameResultData` (TurnCount, BotKillCount), `List<Spawn> spawns`.
- `Start`: tính `TotalBotOnTurn` = tổng `botQuantity` của bot không `isNotCount` + số bot đặt tay (`_botNetworkAddBangTay`); `SetData()`, `GameStart()` (mỗi `Spawn` spawn bot/reward nếu loại khớp config và `!isNotUse`).
- `Update`: khi `TotalBotOnTurn == BotKillCount` và chưa hiện end game: `Turn++`, reset kill, tính lại tổng, `PathManager.ResetPath`, sau 1 s dọn bot/reward lượt trước, sau 1 s `TurnDelay` rồi spawn lượt mới. => Game theo LƯỢT (wave): hạ hết lượt mới sang lượt kế.
- Cờ `IsShowLunaEndGame` (nhận qua `EventName.OnShowLunaEndGame`) chặn spawn khi end card đã hiện.
- `LunaClick()` -> `Luna.Unity.Playable.InstallFullGame()`.

### 2.2 `WeaponController` (Assets/Scripts/WeaponController.cs)
- Điều khiển bằng chuột/chạm: giữ chuột = bắn. `WaitToShoot` (độ trễ khởi động, dùng cho minigun), sau đó bắn mỗi `FireRate` giây.
- Hết đạn (`_currentBulletCount <= 0` và không `infiniteBullet`) => tự reload. Reload gồm 3 pha `ReloadIn/On/Out`, mỗi pha `reloadTime/3`, phát âm thanh vào/ra.
- Hướng bắn: mặc định hướng camera, nhưng có AIM ASSIST: `FindPointedTransform` lấy điểm `FireAssistCheckPos` của bot/reward còn sống gần tâm ngắm nhất trong bán kính `radius = 33` (quy đổi theo `ReferenceWidth = 887`) và phải có đường bắn không bị chắn. Sau đó cộng `recoilAmount` ngẫu nhiên trên 3 trục và `inaccuracy` (góc ngẫu nhiên trong vòng tròn).
- Raycast vô hạn lên các layer bot / gas / reward / tank / WeakPoint(layer 10) / concrete. Bot layer => `ITakeDamage.TakeDamage(DamageInfo{type Normal|Weekness, damage})`; reward => `IReward.TakeCollect(damage)`; bình gas => `BinhGa.Explosion()`; concrete => hiệu ứng va chạm bê tông. Hiệu ứng va chạm lấy từ `BulletAndEffect.EffectBullet[0..2]`.
- Đạn hiển thị là viên đạn trail giả (`BulletTrail.InitType2`) bay tới điểm raycast; sát thương là hitscan tức thì.
- Súng nhiều nòng (`isGatlingGun`): tốc độ quay nòng tăng dần khi bắn, giảm khi thả. Có `isDoubleMuzzle`, rung camera, hiệu ứng nòng, `OnChangeFireRate(bool)` đổi sang đạn loại 2 (booster fire-rate), `OnChangeWeapon(bool)` đổi súng phụ (PlayerView.ListWeaponTrans[1]).

### 2.3 `PlayerView` (Assets/Scripts/PlayerView.cs)
- Nhìn theo vuốt/kéo (chuột trái giữ): `rotate = Mouse delta * sensitivity(15) * timeScale`, nội suy Slerp hệ số 12.5. Giới hạn ngang -60..60, dọc -89..89 (nếu `IsLimitRotate`). `WeaponView` = quay súng và tâm ngắm thay vì quay camera (tâm ngắm di chuyển tối đa `_crossHairMovementLimit`).
- Player đứng yên tại chỗ (không di chuyển); đây là FPS on-rails đứng một chỗ.

### 2.4 `BotManager`
- Giữ danh sách `BotNetwork`; spawn bằng `Instantiate(prefab, vị trí)`, gán `WayPoint path`, quay mặt về `LocalPlayer.GetTranformPlayer()`. Khi bot chết: `totalBotOnMap--`, `AchievementEvaluator.OnBotKilled` (huy chương). `ClearAllBots` huỷ bot sau 2 s.

### 2.5 `Spawn` + `ConfigGame` (kịch bản thực chất nằm ở đây)
- `ConfigGame` (ScriptableObject) = `FightRound[] fightRound`; mỗi `FightRound` = `BotConfig[] botConfigs` + `RewardConfig[] rewardConfig`.
- `BotConfig`: `botPrefab (BotNetwork)`, `botType`, `isNotUse` (bỏ qua), `isNotCount` (spawn nhưng không tính vào tổng để qua lượt), `botQuantity`, `botDelaySpawn` (giãn cách giữa các con), `WaitToSpawn` (chờ trước khi bắt đầu), `IsSpawmOnBotKill` + `BotkillSpawn` (spawn khi tổng số bot đã giết đạt mốc — sự kiện `OnBotKillCount`).
- `RewardConfig`: `rewardPrefab`, `rewardType`, `isNotUse`, `rewardQuantity`, `RewardDelaySpawn`, `WaitToSpawn`, `IsSpawmOnBotKill`, `BotkillSpawn`. Mỗi `Spawn` chỉ lấy config reward ĐẦU TIÊN khớp loại (`break`).
- Mỗi điểm `Spawn` trong scene gắn một `BotType` + một `RewardType`; spawn bot lấy `PathManager.GetWayPoint(botType)` (đường đi waypoint), đặt tại `WayPoints[0]`.
- Enum `BotType`: None, Infantry, Parachutist, AirForce, AirForceDetector, FighterF15, Mech_Robot, Tank, zombieNorsuit, zombieNornurse, zombieNornursemix, zombieNorwormanmix, zombieNorwormanmixClim, BossChainsaw, zombieNorCrawl, BossOgre, ZombieSuicide. `RewardType`: None, RapidFire, ChangeMachineGun, ChangeRocket. `WeaponType`: Pistol, MachineGun, LazerGun, RocketLauncher, Shotgun, GrenadeLauncher, Flamethrower (một phần chỉ là enum).

### 2.6 `BotNetwork` (máu, sát thương, bất tử, giật điện)
- Máu lấy từ `BotConfigSO.health`. Hit "Weekness" (WeakPoint layer 10) nhân `damageScale` của `BotConfigSO.GetDamageScale(type)`.
- "Bất tử theo ngưỡng": khi máu <= `health * HealthThreshold/100` thì `isImmortal`; nếu `isCanImmortal` thì không nhận sát thương nữa (dùng cho boss: phải bắn điểm yếu / gas để qua ngưỡng), ngược lại sát thương nhân `damageScale`.
- `BatTu` = bật tay: bất tử tuyệt đối. `DamageType.Gas` (bình gas nổ) làm bot thường `DeadExplosion` (chết kiểu nổ), boss thì chỉ trừ máu.
- Hiệu ứng "giật điện lan" (`CanPlayEffectGiatDien` bật bởi booster điện): mỗi phát trúng bot phát vfx giật điện và gây 70% sát thương lan cho bot trong `_radius` (`OverlapSphere`), tia sét vẽ ngẫu nhiên 50%.
- Thanh máu world-space hiện khi trúng đạn, tắt sau 2 s không bị bắn.

### 2.7 Người chơi: máu, thua, thắng, hết giờ
- `PlayerHP`: `HPMax`, trừ máu theo HÀNG ĐỢI mỗi 0.1 s (không trừ dồn một lần), phát `OnPlayerDead(HP<=0)`, màu thanh máu theo `Gradient`; có `SetImmortal`. Sát thương rocket gây rung camera sau `_thresholdTakeDame` (=5) lần.
- Thua: `UIManager.OnPlayerDead` -> `isLoseGame`, ẩn thanh máu + nút reload, sau 1 s hiện "GAME OVER!", chờ `_timeDelayShowHUD` (3 s), ẩn HUD rồi `UIEndGame.ShowEndGameLose()`. Cũng thua khi `OnTimeOut` (đồng hồ `timeEndConfig` = 30 s, hàm đếm `SetTimeToEndGame` đang bị comment trong `Update`, nên mặc định KHÔNG hoạt động).
- Thắng: `GameResultManager.OnCheckShowEndCard` — khi `TurnCount == TurnEnd` (cấu hình `GameResultData`) và đã hạ hết bot lượt đó: `OnGameWon` -> `UIManager.EndGame()` -> chữ "VICTORY!" (3 s) -> HUD tắt -> `UIEndGame.ShowUIEndGame()`. Điều kiện thắng thay thế: đếm lính nhảy dù hạ cánh (`BotLandingCountConfig`, chỉ mode Parachute).
- Luồng bắt đầu: `Time.timeScale = 0` + nút `tapToPlay`; bấm -> `timeScale = 1`, fade HUD 1 s, `Luna.Unity.LifeCycle.GameStarted()`, analytics `TutorialComplete`. Nút tải (`dowloadButton`) chỉ hiện từ ROUND 2 trở đi.
- HUD text: "ROUND n", "{kill} / {tổng bot}" + thanh tiến trình, "Bullet Count: n" (số đạn băng hiện tại).
- Kết thúc: `UIEndGame.ShowUIEndGame/ShowEndGameLose` fade canvas 1 s, gọi `Luna.Unity.LifeCycle.GameEnded()` + analytics `EndCardShown`. Sau đó `LunaShowEndCard` / `EndCardController.OpenEndCard()` (xem mục 2.9).

### 2.8 Booster / power-up (RewardNetwork + PowerUpDisplay)
- Reward là vật thể 3D xoay (`rotationSpeed` 50 độ/giây) có collider ở layer reward; người chơi BẮN vào để nhặt (`IReward.TakeCollect(damage)`), không cần chạm.
- Khi nhặt: phát hiệu ứng, sự kiện theo loại: `RapidFire` -> `OnUpgradeFireRate(rewardValue)` (đổi sang đạn loại 2, tăng tốc bắn, hiệu ứng UI `_rapidFireEffect`); `ChangeMachineGun` -> `OnChangeWeapon(true)` (đổi sang súng phụ, `PlayerView.ListWeaponTrans[1]`, hiệu ứng `_ChangeGunEffecct`); `LazerGun` -> `OnLazerGun(true)` (súng laser Weapon114/plasma); `ChangeRocket` -> bật nút rocket. Có thêm powerup điện (giật điện lan) và `Powerup_Lazer` trong `Resources/RewardPrefab`.
- Nhãn nổi lên (ContentObj) bay lên rồi mờ dần (moveDuration 1 s, hiển thị 2 s).

### 2.9 End card / CTA (`InteractiveEndCardBuilder/EndCardController`)
- Là mẫu End Card chuẩn của Luna: tham số chỉnh qua Luna Playground (`LunaPlaygroundField/Asset`): màu nền, ảnh nền, icon + màu + kích thước + bo góc, ảnh/màu nút CTA, text mô tả, text CTA, màu/cỡ/font chữ, vị trí (x,y 0..1) riêng cho Portrait và Landscape, canh giữa, `alwaysShowEndcardTESTING`.
- Tuỳ chọn bấm (`EndCardClickableOptionsType`): `CTAButtonOnly` (mặc định), `Fullscreen` (cả màn hình là nút), `FireAppStoreClickOnShow` (mở store ngay khi hiện end card).
- Hoạt ảnh: nút CTA (Scale / Wobble / Opacity), end card vào (Scale / LeftToRight / RightToLeft / BottomToTop / TopToBottom), có biến thể riêng cho dọc / ngang.
- `OpenEndCard()` -> `EndCardOpenedEvent`, analytics "Triggered open endcard", `LifeCycle.GameEnded()`. `ClickCTA()` -> `Luna.Unity.Playable.InstallFullGame()`.
- Trong game thật, end card của trận thắng/thua là canvas `UIEndGame` (EndGameWon / EndGameLose, fade alpha 1 s) với nút gọi `ButtomSyncLink` -> `InstallFullGame()` (cũng có `GamePlayManager.LunaClick`). `LunaShowEndCard.EndGameUI()` chờ 0.5 s rồi `EndCardController.OpenEndCard()` + `Time.timeScale = 0`.

### 2.10 Các API Luna thực sự được gọi (grep toàn bộ C# gameplay)
| API | Nơi gọi | Ý nghĩa |
|---|---|---|
| `Luna.Unity.LifeCycle.GameStarted()` | `UIManager.OnTapToPlay` | báo mạng: người chơi bắt đầu |
| `Luna.Unity.LifeCycle.GameEnded()` | `UIEndGame` (thắng + thua), `EndCardController` | báo mạng: kết thúc |
| `Luna.Unity.Analytics.LogEvent(EventType.TutorialComplete / EndCardShown / "Triggered open endcard")` | UIManager, UIEndGame, EndCardController | sự kiện analytics |
| `Luna.Unity.Playable.InstallFullGame()` | `ButtomSyncLink`, `GamePlayManager.LunaClick`, `EndCardController.ClickCTA` | CTA mở store |
| `Luna.Unity.FacebookInstantGames` (using) | `RewardNetwork`, `RocketOnBot`, `FighterBehindState`, `FighterAfterAttackState` | chỉ `using`, không thấy gọi hàm Facebook ở các file này |
| `LunaPlaygroundField/Asset/FieldStep` | `EndCardController` | tham số chỉnh trong Playground |
Không thấy `LifeCycle.OnPause/OnResume`, `Playable.InstallFullGame` có tham số, hay `Luna.Unity.Analytics` kiểu khác trong phần gameplay.

## 3. Dữ liệu cấu hình thật (JSON đầy đủ: `data/pla_config.json`)

### 3.1 Ba scene dùng khung zombie (có `GamePlayManager`)
| Scene | Kịch bản (ConfigGame) | GameResultData | Súng | Ghi chú |
|---|---|---|---|---|
| `GameplayScenes/scene_wwz02_section1` (**Luna đóng gói**) | `BotConfigGameZombie 1` | `GameResultData 1` (TurnEnd=1) | Weapon50 + Weapon87 | 10 điểm Spawn, 1 vòng, 10 zombie + 8 bot nổ/chó + 2 powerup |
| `GameplayScenes/Map6_Zombie` | `BotConfigGameZombie 2` | `GameResultData 1` | Weapon50 + Weapon87 | Map 6: boss Ogre + bighand + bikini; có `SewerController` (nắp cống), `MedalsUI` |
| `GameplayScenes/Map6_Zombie_Test` | `BotConfigGameZombie 1` | `GameResultData 1` | như trên | bản thử của Map 6 |
Các scene còn lại KHÔNG có `GamePlayManager`: `scene_wwz03_section3` (chỉ 1 Spawn kiểu 14), `scene_WWZ08-section1`, `scene_wwz_map_6_round_9` (6 zombie đặt tay, dùng `botZomNorsuit*`), `Map_Pefoment*` (bản test hiệu năng, 6–7 bot đặt tay; `_DontDestroychildObject` là scene rocket/UI dùng chung), `SampleScene`, `TestScene` (thử laser `WeaponLaser_Pooled`).

### 3.2 Kịch bản của playable đang đóng gói (`BotConfigGameZombie 1`, 1 lượt, `TurnEnd=1`)
| Bot | botType | SL | delay giữa con (s) | chờ đầu (s) |
|---|---|---|---|---|
| bot_zom_dog_suicide (chó tự sát) | 16 ZombieSuicide | 5 | 6 | 0 |
| bot_zom_bomber | 16 ZombieSuicide | 3 | 4 | 2 |
| bot_zombie_nor_nurse | 9 zombieNornurse | 5 | 0.3 | 0 |
| bot_zombie_nor_nurse | 9 | 5 | 0.3 | 5 |
Booster: `powerup_reward_hitable` (RapidFire, loại 1) xuất hiện sau 6 s; `Powerup_Lazer` (ChangeMachineGun, loại 2) sau 10 s. Tổng bot tính thắng = 18. Thắng khi hạ hết 18 con của lượt 0. Không có lượt khác, không có `isNotCount`, không spawn theo số kill.

### 3.3 Kịch bản khác trong `MINHDEV/ScriptableObject/BotConfig`
| Asset | Lượt | Nội dung chính |
|---|---|---|
| `BotConfigGameZombie 2` (Map 6) | 1 | Boss Ogre (chờ 20 s) + 3 bighand (4.5 s) + bikini rơi x5, bikini x5+x5, bikini bò x3+x3; reward ChangeMachineGun @10 s |
| `BotConfigGameZombie` (bản cũ) | 1 | nurse/nurse_mix/woman bám tường theo từng đợt 0/5/8/15 s + bikini + boss chainsaw @15 s; RapidFire @6, MachineGun @10 |
| `BotConfigGameEZMODE` / `HARDMODE` | 3 | lính người (guid không có trong project này); lượt 3 có bot spawn theo kill (@15 EZ, @10 HARD) |
| `BotConfigGameKB101` | 3 | 40 bot lượt 2; có `isNotUse` |
| `BotConfigGameAirCraftShooting`, `KBTest` | 1 | máy bay |
| `GameResultData.asset` (cũ) | | TurnEnd=3, BotLandingCountConfig=30 |
Dữ liệu lính người/máy bay trỏ GUID không tồn tại trong project PLA (prefab bị loại) — không dùng cho studio zombie.

### 3.4 Súng (`WeaponInfo`)
| Asset | damage | FireRate (s) | băng | reload (s) | recoil | inaccuracy | WaitToShoot | quay nòng max | vô hạn |
|---|---|---|---|---|---|---|---|---|---|
| Weapon50 (chính) | 100 | 0.1 | 80 | 2 | 0.008 | 0.01 | 0.5 | 850 | không |
| Weapon87 (phụ/ChangeMachineGun) | 60 | 0.1 | 100 | 2 | 0.008 | 0.01 | 0 | 850 | có |
| Weapon114 (plasma) | 60 | 0.05 | 100 | 0.5 | 0.01 | 0.01 | 0 | – | có |
| Weapon26 | 10 | 0.1 | 30 | 2 | 0.01 | 0.01 | 1 | – | có |
Đạn đồ họa: `Projectile_Bullet_Norman` (thường) / `Projectile_Bullet_E` (điện, sau RapidFire). Hiệu ứng trúng: `BloodEffectZom` (bot), `MetalImpact` (reward/tank), `ConcreteImpact` (bê tông). `Weapon50` cũng có animation FPS `Fire/Idle/Reload_In/On/Out` ở `Assets/Animation/WeaponAnim/Weapon50`.

### 3.5 Zombie (`BotConfigSO`; DamageType 0=Normal, 1=Weekness)
| Bot | health | damage | moveSpeed | scale hit điểm yếu |
|---|---|---|---|---|
| nor_nurse / nurse_mix / woman_mix / bikini | 100 / 100 / 100 / 150 | 15 | 2.7 / 3 / 3 / 2 | – |
| nor_suit | 100 | 15 | 0.79 | – |
| BotBigHand | 800 | 25 | 2 | x1.5 |
| BotDogSuicide | 800 | 20 | 5 | x1.5 |
| bot_zom_bomber (asset `Bot_Zom_Bomber_ConfigSO`, tên ghi "BotBigHand") | 3000 | 25 | 2 | x1.5 |
| Boss Ogre | 12000 | 55 | 3 | x1.5 |
| Boss Chainsaw | 30000 | 100 | 3.3 | – |
Ví dụ cân bằng với Weapon50 (damage 100): nurse chết 1 phát, chó 8 phát, bomber 30 phát, Ogre 120 phát (headshot/điểm yếu x1.5 => 80).

### 3.6 Người chơi & camera (scene wwz02)
`HPMax 1000`; `PlayerView`: sensitivity 1, slerp 20, góc ngang ±37°, dọc ±30°, `WeaponView=0` (xoay cả camera); `WeaponController.shootBasedOnGunDirection = 1` nên scene này BẮN THEO HƯỚNG CAMERA (aim assist `FindPointedTransform` bị tắt, chỉ còn recoil + inaccuracy); `distance 65`; rung camera nhẹ ±0.3. `UIManager`: `timeEndConfig 30` (không hoạt động vì đếm bị comment), `tapToPlay` bật.

### 3.7 So khớp với ảnh tham chiếu (tay súng, HUD "28/480", "KILL THEM ALL")
- KHÔNG khớp với dự án này. `grep "KILL THEM ALL"` toàn bộ `Assets` (scene/prefab/asset/cs) chỉ thấy trong `Editor/BotManagerWindow.cs`, không có trong scene hay HUD runtime. HUD của PLA: chữ "ROUND n" (+ "VICTORY!"/"GAME OVER!"), thanh tiến trình "{kill} / {tổng}", "Bullet Count: n", thanh máu `HPimage` + `HPTxt` (1000), nút reload, nút rocket; không có avatar, không có định dạng "băng/dự trữ" (28/480).
- Ảnh có: tim + thanh máu đỏ, avatar nhân vật nữ + "KILL THEM ALL", biểu tượng súng + "28/480", nút đổi súng/reload và nút bắn tròn. Đây là UI của playable mẫu `Zombie Fire 3D` (package `com.cover.zombie.fire.shooter`, fork khác phân tích), không phải PLA_ZombieHunter. => Studio phải dựng HUD theo ảnh/mẫu, dùng LOGIC chiến đấu của PLA/WorldWarZ.
- Cảnh trong ảnh (hầm tàu điện/ga, zombie cận cảnh, súng trường xanh) cũng khác scene wwz02 (đã xem tên asset: map ngầm `Shooting Underground Map.prefab` trong `Resources/Map` là ứng viên giống nhất — chưa mở để so bằng ảnh, xem bảng ASSUMPTION).

## 3.8 AI zombie (đã đọc `botZomNorsuit*`, `HumanMoveBase`, `BotBomberMoveState`)
- State machine mỗi bot: `Start -> Move -> Attack -> Dead | DeadExplosion` (`botZomState` / `ZombieState`); `GetNextState` kiểm `DeadExplosion` rồi `IsDead` trước mọi thứ.
- Move: đi theo `WayPoint.WayPoints[]` bằng `Vector3.MoveTowards(moveSpeed * dt)`, xoay Slerp tốc độ 10 (bomber: xoay tại chỗ nếu lệch > 5° rồi mới đi, `rotationSpeed 5`). Đến điểm cách < 0.1 thì sang điểm kế; hết waypoint -> `Attack`.
- Bị bắn (`OnTakeDamageBot`) => trigger anim `isHit` và BỊ KHỰNG (`isTakeDame`, không di chuyển) `delayMove` = 1.5 s. Đây là cơ chế "chặn đường" quan trọng của minigun.
- Attack (nurse/suit...): vòng lặp: chờ 1 s -> trừ máu người chơi `BotConfigSO.damage` (15) + hiệu ứng viền máu `EffectUI.Play()` -> chờ 1 s -> anim `isReload` trong `timeReload` giây -> lặp. Luôn xoay mặt về `LocalPlayer`. Chu kỳ ~ 2 s + timeReload. BigHand/Ogre/Chainsaw/Bomber đều gọi `OnTakeDamagePlayer` theo `BotConfigSO.damage` (Bomber: qua `AnimEventBomber`, tức khi animation nổ chạm sự kiện; Ogre: đạn `BulletBezier`).
- Chết: `Dead` (ragdoll/anim) hoặc `DeadExplosion` (khi trúng bình gas / nổ). Xác bị huỷ 2 s sau khi hết lượt.
- Nắp cống (`SewerController`, Map 6): zombie bò lên từ cống, nổ khi bắn trúng nắp (commit "logic vụ nổ của nắp cống").

## 4. Kiểm kê asset của playable đang đóng gói (`scene_wwz02_section1`)
Truy vết phụ thuộc đầy đủ (scene -> prefab -> material -> texture/FBX/anim/audio) từ GUID (script `/tmp/zh_scratch/pla-project`):
| Loại | Số file | Dung lượng nguồn |
|---|---|---|
| .tga | 29 | 111.5 MB |
| .png | 81 | 54.2 MB |
| .anim | 59 | 47.2 MB |
| .prefab | 53 | 12.1 MB |
| .fbx | 26 | 8.8 MB |
| .tif | 2 | 6.6 MB |
| .unity | 1 | 3.5 MB |
| .asset | 25 | 2.4 MB |
| .mp3 / .ogg | 27 / 14 | 0.74 / 0.61 MB |
| .mat / .controller | 94 / 10 | 0.25 / 0.11 MB |
| **Tổng** | **441** | **248.1 MB** (Map6_Zombie: 449 file, 295.6 MB) |
- Lưu ý: 248 MB là dung lượng NGUỒN trước khi Luna nén. Luna (`luna.json`) ép texture <= 512 px, `png32 quantSize q65`, nên không so sánh trực tiếp với bản mẫu 850 KB; phần lớn dung lượng nguồn là texture 2048 px (importer Unity: 64+19+17 ảnh `maxTextureSize 2048`, chỉ 2 ảnh 256/512).
- Texture nặng nhất: `Turret Break Texture.tga` 16.8 MB, `T_FP_W86.tga` 12.6 MB, `T_Mask_Z07.tga` 12.6 MB, `WaterSplash2.PNG` 10.0 MB (hiệu ứng bomber), `T_Assets.png` 5.4 MB (Turret Bunkers), `T_Z02_Assets.tga` 4.2 MB.
- Animation nặng: `Eat_StandUpDontFix.anim` 6.8 MB; tổng 59 clip 47 MB (ghi keyframe dày, cần nén curve khi chuyển sang web).
- FBX (26): bot_zom_BigHand 3.4 MB (animType 2 = Generic... theo `animationType` meta: 0 None, 1 Legacy, 2 Generic, 3 Humanoid), map `WWZ_02.fbx` 1.28 MB, `Pick Up.FBX` 0.64 MB, dog 0.48 MB, nurse `bot_zom_Nurse.fbx` 0.30 MB (Humanoid), bomber 0.20 MB, súng `FPS_anim_W50.fbx` / `W87.fbx` / `W114.fbx` (Legacy, chứa clip bắn/reload tay súng), `Weapon98_Twin GIX-16.fbx`. Importer FBX: `globalScale 1`, `useFileScale 1` (1 mesh `useFileScale 0`), `meshCompression` 0–3, `isReadable` 0 (1 file bật).
- Audio (41 clip): `loadType 0`, `forceToMono` hầu hết = 1; nhạc/âm gồm `Firing loop w50 Userper.ogg`, `MiniGunStart/End.ogg`, reload mp3, `Laser_fire_new.mp3`, `Laser_loop_new.ogg`, vỡ kính, "victory".
- Map: `Map/Map WWZombie2` (`WWZ_02.fbx` + `Glass_Z02.fbx` + prefab `MapHouse/Section1/*MHs` — các prefab "MHs" là điểm đặt kiểu enemy của game gốc, nhiều cái KHÔNG dùng trong playable), `Turret Bunkers` (`TZHospital.fbx`, bệnh viện), skybox + `Directional Light.prefab`. Ghi chú: 21/27 light là `Area` (đã bake), 5 point, realtime shadow tắt trong Luna.
- Prefab bot dùng thật: `bot_zombie_nor_nurse`, `bot_zom_dog_suicide`, `bot_zom_bomber`, `bot_zom_bighand` (+`Big_Hand_Arm`), `powerup_reward_hitable`, `Powerup_Lazer`, `Lazer`, `Sewer(+Effect)`, đạn `Projectile_Bullet_Norman` / `Projectile_Bullet_E`, VFX: `BloodEffectZom`, `MetalImpact`, `ConcreteImpact`, `BloodExplotionHead`, `BomberExplotion 1/2`, `Electric`, `LightningBeam`, `BigExplosion_Rocket`, `GravityRocketTungRare`.
- Camera/ánh sáng cảnh wwz02: 2 camera: `MainCamera` (depth 0) + `WeaponCamera` (depth 1, vẽ súng góc nhìn thứ nhất), cùng FOV 37, near 0.28, far 2000; fog tuyến tính 6.6 -> 193.83 màu (0.80, 0.95, 1.00); ambient mode 3 (Custom) intensity 0.

## 5. Khác biệt PLA_ZombieHunter so với game gốc WorldWarZ
Bằng chứng so sánh (quét `.cs.meta`): PLA có 230 script C# (không tính FindReference2), game gốc 4227; **chỉ 8 script trùng GUID** (Vibration, BulletTrail, ObjectPool, GradientText, MenuItemLibrary, Effect, physicexplo + editor). Các lớp lõi `GamePlayManager`, `WeaponController`, `PlayerView`, `Spawn`, `ConfigGame`, `WeaponInfo`, `PlayerHP`, `BotConfigSO`, `RewardNetwork`, `botZomNorsuit` không tồn tại với tên đó trong game gốc.
| Hạng mục | Game gốc (WorldWarZ) | PLA_ZombieHunter |
|---|---|---|
| Kiến trúc | Mạng/multiplayer (`Network/BotNetwork` 2081 dòng, `BotManager` 2988, `UIManager` 1776, `Sockets`, `Remote`, `Campaign`, `BehaviourTree`) | Offline, 1 người chơi: `BotNetwork` 331 dòng, `BotManager` 73, `UIManager` 305, `GamePlayManager` 182 |
| Cấu trúc màn | Campaign + GameMode, dữ liệu theo ScriptableObject/bảng cấu hình, nhiều súng, kỹ năng, kinh tế | 1 `ConfigGame` -> `FightRound[]` (lượt/đợt), `GameResultData` (thắng khi hết lượt `TurnEnd`) |
| Súng | nhiều súng/đạn thật, nâng cấp | 1 súng chính (Weapon50 minigun) + 1 súng phụ (Weapon87) qua booster; hitscan |
| Booster | hệ thống item/skill của game | 3 loại: RapidFire, ChangeMachineGun, (ChangeRocket / laser Weapon114 / giật điện) bắn để nhặt |
| Máu/thua | HP + hệ thống chiến đấu đầy đủ | `PlayerHP` hàng đợi 0.1 s, 1000 HP; thua khi HP=0 |
| Meta | shop, level, tiến trình, analytics (AppsFlyer/Firebase/IronSource…) | loại bỏ; chỉ Luna (`GameStarted/GameEnded/InstallFullGame`) |
| Map/asset | nhiều map (Map WWZombie2/3/7, Turret Bunkers...) | giữ vài map (wwz02 dùng WWZombie2 + Turret Bunkers) |
=> Studio PHẢI lấy luật chơi tham chiếu từ chính PLA (đơn giản, đã tối ưu cho playable) và từ game gốc cho các phần "hidden mechanic/pre-lose/booster" (fork phân tích WorldWarZ chịu trách nhiệm). Không có cơ chế "pre-lose" riêng trong PLA: chỉ có `PlayerHP` giảm dần và hết giờ (đồng hồ bị tắt). Cảnh báo cận thua phải tự dựng ở Studio (ví dụ ngưỡng HP, viền máu `EffectUI`).

## 6. Phần dành riêng cho Luna và ánh xạ sang web runtime
| Luna / Unity | Làm gì | Ánh xạ web (Three.js) |
|---|---|---|
| `luna.json.unity.scenes` | chọn scene đóng gói | cấu hình "Scenario" trong studio (scene/map + `ConfigGame`) |
| `LifeCycle.GameStarted/GameEnded` | báo mạng bắt đầu/kết thúc | adapter mạng: `gameStart` / `gameEnd` (mraid ready/viewable, `dapi`, `window.install`...) theo `playable-ad-network-export` |
| `Playable.InstallFullGame()` | CTA mở store | `CTA()` của từng adapter, MỘT store link chung (yêu cầu của bạn) |
| `Analytics.LogEvent` | log sự kiện | bỏ hoặc gọi adapter nếu mạng hỗ trợ |
| `EndCardController` + `LunaPlaygroundField` | end card chỉnh tham số | End Card/CTA module của studio (màu, ảnh, chữ, vị trí dọc/ngang, hoạt ảnh, tuỳ chọn bấm) |
| Luna `textures rules` (512 px, quantSize) | nén | bước tối ưu asset: giữ bản gốc + bản production riêng, đo bằng số liệu + ảnh |
| `forceBase64`, `minify`, `mecanim-wasm` | đóng gói 1 file | `build/export-cli` 1 HTML, base85/base64 |
| `Time.timeScale = 0` + `tapToPlay` | chờ chạm đầu | trạng thái "ready" chờ gesture đầu (audio unlock) |
| Unity Physics Raycast, layer mask | hitscan | raycast Three.js/BVH, nhóm va chạm theo layer (bot/reward/gas/concrete/weakpoint) |
| Animator/Mecanim + Legacy `Animation` (tay súng) | clip + state | clip chuyển đổi (AnimationClip) + AnimationMixer; tay súng Legacy: Fire/Idle/Reload_In/On/Out |
| `ObjectPool` | pool đạn/VFX | pool đối tượng Three.js |
| `playerPrefs true` | lưu cục bộ | không cần trong ad |

## 7. ASSUMPTION / chưa chắc chắn
| # | Mục | Mức | Cần làm tiếp |
|---|---|---|---|
| 1 | Playable thật = `scene_wwz02_section1` theo `luna.json`; `creativeName` "Map_6" có thể là ghi chú cũ | cao | hỏi người dùng nếu ad thật là Map 6 (Zombie 2) |
| 2 | Ảnh tham chiếu (HUD "KILL THEM ALL", 28/480) thuộc playable mẫu Zombie Fire 3D chứ không phải PLA | cao (grep không thấy chuỗi) | fork phân tích HTML mẫu xác nhận; đối chiếu map "ga/hầm" với `Shooting Underground Map.prefab` |
| 3 | `shootBasedOnGunDirection = 1` trong wwz02 khiến aim assist không chạy | cao (đọc code + giá trị scene) | kiểm bằng chơi thử trong web |
| 4 | Hệ số damage/HP của zombie nurse ở `BotConfigSO` có thể bị ghi đè bởi prefab (`BotNetwork.botConfigSO`) | trung bình | đọc prefab `bot_zombie_nor_nurse` |
| 5 | Chưa đọc hết logic BigHand, Ogre (điểm yếu, bóng đạn), Chainsaw, dog suicide, nắp cống | trung bình | đọc thêm khi làm kịch bản boss |
| 6 | Vị trí waypoint/Spawn 3D, tên đường đi, toạ độ camera/người chơi chưa xuất ra JSON | trung bình | trích từ scene khi chuyển map (Phase tiếp theo) |
| 7 | Dung lượng sau nén Luna của gói thật chưa đo (không có build output trong repo) | thấp | so sánh với HTML mẫu 850 KB (fork khác) |
| 8 | Các GUID `guid:...` trong `EZMODE/HARDMODE/KB101` trỏ asset không có trong PLA | cao | bỏ qua, không dùng cho zombie |
| 9 | `KichBanPlayableAds` rỗng: kịch bản đa biến thể không có sẵn; "kịch bản" = ConfigGame/GameResultData | cao | studio tự tạo preset kịch bản |
| 10 | Điểm số/huy chương (`MedalsUI`, `AchievementEvaluator`) trong Map 6 là phần nhập từ MuktikillZombie, chưa rõ có hiển thị trong ad | thấp | kiểm khi làm Map 6 |
