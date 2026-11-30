# 01 — Phân tích gameplay game gốc WorldWarZ

Nguồn: `/mnt/DULIEU/GameGoc/WorldWarZ` (Unity 2022.3.62f3, Force Text). Chỉ đọc, không sửa.
Số liệu cân bằng là SỐ THẬT: đã giải mã `Assets/StreamingAssets/battle_data.bytes` + `shared_data.bytes` bằng chính `BulletStrike.ConfigData.dll` + `ConfigDataSerializer` (protobuf-net) của dự án, qua tool .NET ở `/tmp/zh_scratch/wwz-gameplay/dump` (không sửa gì trong dự án Unity).

## 0. Phát hiện quan trọng (đọc trước)

1. Chế độ gameplay của WorldWarZ là **"BeachHead"**: người chơi ngồi CỐ ĐỊNH trong một tháp pháo (turret) và bắn zombie kéo tới → góc nhìn thứ nhất, camera chỉ xoay (X/Y) tại chỗ — đúng nghĩa "on-rails/đứng yên". Vũ khí gồm 1 súng máy (primary, `GunType 6`) + 1 bệ phóng rocket (secondary, `GunType 0`), có nút đổi súng (swap) và nút nạp đạn.
2. Ảnh tham chiếu (súng trường cầm tay, tay người, `28/480`) có vẻ KHÔNG phải chế độ turret của bản gốc mà là biến thể FPS trong dự án playable `PLA_ZombieHunter`/`Zombie Fire 3D` — cần đối chiếu với báo cáo của fork phân tích PLA (xem mục ASSUMPTION #2).
3. Dữ liệu (vòng, bot, vũ khí, turret) nằm trong protobuf, KHÔNG phải ScriptableObject.

## 1. Cấu trúc dự án (đã xác minh)

- Code gameplay: `Assets/_Game/Scripts` (1066 .cs): `Battle/` (117), `Bot/` (51), `BotNew/` (2), `Campaign/Map/` (6).
- Namespace `BeachHead`. 8 bản đồ x 3 section: `Assets/Map/Map WWZombie1..8/Scene/scene_WWZ0X-sectionN.unity`; `MapConfigs` có 25 mục (tên scene).
- Chế độ chơi (prefab `Resources/GameplayMode/`): `ClassicMode` (`IsRoundBase=true`, `SpawnBotByBotManager=true`) và `SurvivalMode` (`IsRoundBase=false`, bot sinh theo "power rating").
- Prefab Resources: `Turrets/FP/Turret1..11`, `Weapons/FP/Beachhead` (178 prefab), `Weapons/FM/Beachhead` (275), `Bot/` (30 prefab: Bot_Zombie_Normal, Bot_Zombie_Horde, Bot_Jumper, Bot_Dog_Mix, Bot_Bomber, Bot_Floater, Bot_Zombie_Armored, Bot_BigHand, Bot_Normal_Ogre, Bot_Flesh_Globe, Bot_Stinger, Zombie_Support_Missile, zom_support_auto_turret, zom_support_laser_trap...), `Supporters/FM/Support1..4`, `Ammos/FM`, `Player/LocalPlayer.prefab`.

## 2. Vòng đời trận (ModeBeachHeadManager) — đã đọc code

File: `Assets/_Game/Scripts/Campaign/Map/ModeBeachHeadManager.cs`.
- Coroutine `StartShowWarning` (~dòng 385) tick mỗi 1 giây (`currentTime`, `totalTime`).
- Đầu vòng (`currentTime==0`): `GetRoundConfig()` → `RoundConfig = FightRounds[currentRound]`, `BotKilled = RoundConfig.BotKilled` (botType→số phải giết), phát `SocketO_NewRound` (banner vòng).
- Thắng vòng khi `BotKilled.Count==0` (mỗi `OnBotDie` giảm `BotKilled[botType]`, xóa key ≤0) → `currentRound++`; hết `FightRounds` → `SocketO_MatchEnd` → thắng trận. Mục tiêu HUD "KILL THEM ALL" = đếm `BotKilled`.
- Còn tổng `<6` bot: `BotManager.ShowWarning()`; còn `<2` (và >0): sau 5 s nếu không còn bot thật (`HaveBot`) thì tự xóa `BotKilled` (chống kẹt) — `CheckBotKilledClear`.
- Sao (star): `MissionBotKilled1` (sao 2), `MissionBotKilled2` (sao 3, chỉ tính bot chết do nổ `deadByExplosion`).
- Người chơi gắn vào `turret.GunSpawnPoint`; máu = `TurretUpgradeInfo.TurretParam.Health * PlayerData.GetHealScale()`.
- Quảng cáo interstitial cuối vòng/trận: không thuộc gameplay.

### SurvivalMode (`Battle/GameMode/SurvivalMode.cs`)
- Không theo vòng. Cứ `SpawnCooldown=8 s` so sánh `desirePower = powerCurve(t/Duration)*MaxPowerRating` với `currentPower` (tổng PowerRating bot còn sống, bot trong 25 m `DistanceToDiscardPower` tính 0); thiếu thì sinh bot ngẫu nhiên theo `WeightCount` trong pool lọc bởi `botMaxPowerCurve`. `CountdownEndGame=10 s` cuối: đếm ngược rồi `GameWin()`. Hết `Duration` = thắng nếu còn sống.

## 3. Cấu trúc dữ liệu cấp (đã giải mã)

`GameConfig.BattleConfig.PVEConfig`:
- `BeachHeadConfigs[9]` = 9 "thế giới": mỗi cái có `FightConfig{Name, MapName, FightLevels[9]}`, `WeaponRequires`, `TurretRequires`, `EnemyTypes`.
- `FightLevel` (48 trường): `MapName`, `TurretIndex`, `FightRounds[]` (vòng), `UndyingRound`, `NearDeath`, `StarConfig`, `LockRotaTurretX/Y`, `DamageRecommended`, `SurvivalMode`, `BotKilled`/`BotKilled2` (nhiệm vụ sao)...
- `FightRound`: `TimeEnd`, `BotKilled{botType:count}`, `BotStatConfig[]` (mỗi dòng: `StatId`, `WeightCount`, `HouseIndex`=điểm spawn, `CustomAttributes{AttackForm, OverrideHouse,...}`).
- `BotArrayConfig.BotLevel[10000]`: bảng chỉ số bot theo cấp (health, armorBody, armorHead, HeadScaleDamage, moveSpeed, BazookaScaleDamage, explosionDamage, damageOnBot...).
- Hằng số: `BeachHeadDamageConfig` HeadScale=2, BodyScale=1, EyeScale=2, Heart=1; `GunSwayConfig` ScaleNormal 0.04, ScaleAim 0.07, Speed 0.05; `AutoAttackState=true`, `AutoAttackType=3`; `BeachHeadReSpawnConfig` (MaxRespawn 2, ProtectTime 2, Health 0.8); `PVEConfig.MaxRespawn 2`.
- Tutorial: Weapon1Id=26 (M2 Browning .50), Weapon2Id=38 (PIAT), TurretId=1, map `scene_BeachHead1_Remake`.

## 4. Người chơi, camera, điều khiển (đã đọc code + số thật)

- Người chơi = turret cố định (`Resources/Turrets/FP/Turret{id}.prefab`, `BaseTurret.GunSpawnPoint`), KHÔNG di chuyển; chỉ xoay nòng/camera. `PlayerController`/`PlayerRotate`/`CameraRotate` (`Battle/Local/`).
- Giới hạn xoay mặc định: yaw (`PlayerRotate`) `minimumX=-35°..maximumX=+35°`; pitch (`CameraRotate`) `minimumY=-70°..maximumY=+70°`. Từng level có thể ghi đè bằng `FightLevel.LockRotaTurretX/Y` (null ở mọi level đã xem). Độ nhạy: `normalSens=6`, `minAimSens` 1–2, `maxAimSens=6`; `FeatureConfig.Sensitivity=6.6`, `SensitivityScope=8.5`; độ nhạy yaw scale theo `camera.fov / Config.FOVSetting`.
- Rung/đung đưa súng: `GunSwayConfig{ScaleNormal 0.04, ScaleAim 0.07, Speed 0.05, Enable true}`; giật (recoil) hồi dần theo `resetSpeed`/`resetDelay` trong `CameraRotate` (`RecoilNormal/RecoilAim` từ dữ liệu vũ khí).
- Bắn: giữ nút `Fire` (CnControls) = bắn liên tục theo `FiringRate`; `AutoAttackState=3` (`Config.AutoAttackState`, ≠2 nghĩa là chế độ tự bắn khi ngắm vào bot theo `PlayerFireAssist`, `EnableFireAssist` mặc định false, `FeatureConfig.AllowAutoAim=false`). `FireAssistInaccuracy=0`.
- Nạp đạn (`LocalWeapon.cs` ~1280–1400): `SetReload()` = `reloadTime * Inventory.GetReloadTime()`; nửa thời gian đầu chờ rồi `HandleReload()` nạp đạn, nửa sau chờ nốt; `autoReloading=true` → tự nạp khi `currentAmmo<=0`; `if (autoReloading && ammo<=0) ammo = clipSize*10` (đạn dự trữ gần như vô hạn ở Beachhead). Tên lửa (GunType 0) `ReloadTime=0`, tốc độ bắn = `FiringRate` (0.25–1 phát/s) làm "cooldown".
- Sát thương (`PlayerShooter.HandleHit`, dòng ~1456–1700): theo collider trúng — `Head`, `Eye`, `Body`, `Heart`, `Bird`, `Autopodium`, `WeakPoint/Enemy`; công thức: `dam = max(1, dam - (armor - armor*piercingArmorPower/100))`; Body nhân `BodyScaleDamage` nếu >0; secondary (rocket) nhân `BazookaScaleDamage` nếu ≠0/1; cuối cùng `dam *= botNet.totalDamageScale`. Hệ số vùng trúng `BeachHeadDamageConfig`: Head ×2, Eye ×2, Body ×1, Heart ×1, Autopodium ×1, Bird ×1. Bot có `Weaknesses[]` (vd. Bot_Bomber `Bone001` DamageScale 1.5).
- Xuyên: `PiercingWallPower` (100 ở mọi vũ khí turret), `PiercingArmorPower` theo vũ khí (0–220).
- Kill-cam/slow-motion: xem mục 7.

## 5. Vũ khí (số thật từ `shared_data.bytes` → `Weapons[62]`)

Bảng đầy đủ 62 vũ khí nằm trong `data/wwz_gameplay.json` (`weapons`). Hai loại dùng ở Beachhead: **súng máy** `GunType 6` (Automatic) và **tên lửa/bazooka** `GunType 0`; 2 súng trường `GunType 8` (BulletDropSemiAutomatic: SCAR Light id 7, AKM id 67).
Thuộc tính: `PVEDamage` (sát thương PVE thật), `MagazineSize`, `ReloadTime`, `FiringRate` (phát/s), `SpreadNormal/SpreadAim`, `RecoilNormal/RecoilAim`, `ZoomX`, `AimFOV`, `PiercingArmorPower`, `ProjectileCount`, `Range`, `MaxVelocity`, `Gravity`.

| Id | Tên | Loại | PVEDamage | Mag | Reload s | FireRate/s | Spread (thường/ngắm) | AimFOV | PierceArmor |
|---|---|---|---|---|---|---|---|---|---|
| 26 | M2 Browning .50 (**vũ khí 1 mặc định + tutorial**, Level 3) | MG | 35 | 40 | 3 | 5 | 0.5/0.3 | 15 | 0 |
| 38 | PIAT (**vũ khí 2 mặc định + tutorial**, Level 0) | Rocket | 280 | 5 | 0 | 0.25 | 0/0 | 40 | 100 |
| 42 | Russian Soviet | MG | 55 | 65 | 3.2 | 6 | 1/0.7 | 10 | 20 |
| 39 | M1A2 | Rocket | 315 | 5 | 0 | 0.27 | – | 40 | 110 |
| 44 | Kord | MG | 65 | 70 | 3.3 | 7 | 1.1/0.7 | 10 | 25 |
| 46 | Maxim MG 08 | MG | 85 | 85 | 3.2 | 8 | 1.1/0.7 | 10 | 40 |
| 25 | RPG 7 | Rocket | 350 | 5 | 0 | 0.3 | – | 40 | 120 |
| 35 | Minigun M134 | MG | 135 | 130 | 3.2 | 10 | 1.1/0.7 | 20 | 45 |
| 47 | M.82 HMG | MG | 90 | 70 | 3.2 | 9 | 1.1/0.7 | 20 | 45 |
| 37 | Sentry ChainGun | MG | 100 | 90 | 3.2 | 9 | 1.1/0.7 | 20 | 45 |
| 51 | Sci-fi Gatling | MG | 190 | 300 | 3 | 12 | 1.1/0.7 | 15 | 55 |
| 82 | Gilded Royal Minigun | MG | 200 | 500 | 3.2 | 12 | 1.1/0.7 | 15 | 55 |
| 66 | Heavy Sentry Gun | MG đôi | 230 | 400 | 2.8 | 12 | 1.2/0.8 | 15 | 55 |
| 60 | UNSC | Rocket x3 | 900 | 20 | 2 | 1 | – | 40 | 220 |
| 53 | Sci-fi Launcher | Rocket | 800 | 16 | 0 | 0.6 | – | 40 | 200 |
| 7/67 | SCAR Light / AKM | Súng trường (GunType 8) | 28 | 6 | 4 | 4 | 0/0.1 | 8 (ZoomX 5) | 0 |

Quy luật: MG tier cao = sát thương/băng lớn + tốc độ bắn 5→12; "Twin" (nòng đôi) có spread 1.2/0.8; rocket tier cao = 280→900 sát thương, băng 5→20. Tất cả dùng `Range 10000` (MG) / 400–1000 (rocket). Nâng cấp vũ khí (`LevelUpgradeInfos`, `AccessoryInfos` — Body/Scope/Muzzle/Magazine/Flashlight/Charm...) cộng thêm vào `GunAttribute` qua `LocalWeapon.GetMoreAttributeWithAccessory`; `PowerConfig` quy đổi điểm nâng cấp ra % sát thương/tốc độ bắn/băng đạn.
Prefab: model súng góc nhìn thứ nhất `Resources/Weapons/FP/Beachhead/{Primaries,Secondaries}` (178 prefab gồm Skins/DecoItems), model người ngoài `Weapons/FM/Beachhead` (275), đạn tên lửa `Resources/Ammos/FM/Ammo{n}_9.prefab`, icon `Weapons/Icon`.

## 6. Zombie / địch (số thật `BotStats[28]` + `BotArrayConfig.BotLevel`)

Chỉ số gốc ở `BotStats` bị **ghi đè theo cấp** bằng `BotArrayConfig.BotLevel[level]` (cột: `health, armorBody, armorHead, HeadScaleDamage, moveSpeed, BazookaScaleDamage, explosionDamage, damageOnBot, damageOnBot1, damageOnBot2`, ví dụ level đầu `[50,5,0,0,2,1,20,20,20,20]`, cấp 2 `health 200`). 10000 hàng → scale máu theo level (xem `data/wwz_gameplay.json: botLevelSample`).

| StatId | Tên | Model prefab | HP gốc | moveSpeed | PowerRating | Ghi chú/hành vi (`CustomAttributes`) |
|---|---|---|---|---|---|---|
| 1,2,25 | Zombie Horde (1 hit / thường / tut) | `Bot_Zombie_Horde` | 200 | 2 (25: 1) | 5 | spawn `SpawnPoints(50m)`, `DamageInstanceToStun=30` (30 dmg 1 lần → choáng) |
| 3,4 | Zombie Normal (không/ có vỏ người) | `Bot_Zombie_Normal` | 200 | 1 | 8 | |
| 5 | Normal 1-hit | `Bot_Zombie_Normal` | 200 | 2 | 8 | |
| 6 | Chết đi sống lại | `Bot_Zombie_Normal` | 200 | 2 | 8 | `Behaviour=ChetDiSongLai` (giả chết rồi bật dậy) |
| 7 | Xác chết | Normal | 200 | 1 | – | `XacChet`, spawn `SpawnPointsEatCorpse1` |
| 8 | Ăn xác | Normal | 200 | 2 | – | `AnXac` |
| 9–11 | Đứng yên / đi lưng thùng / vừa đi vừa đứng | Normal | 200 | 1–2 | – | `DungYen`, `DiLungThung`, `VuaDiVuaDung` (`SpawnPointsIdle`) |
| 12 | Nhảy từ trên cao | Normal | 200 | 1 | – | `JumpMapHouse`, route `BotDestinationsWalk;BotDestinationsEndJump;AttackPoints` |
| 13 | Bò (từ gầm xe) | Normal | 200 | 1 | – | `CrawlMapHouse`, `OverrideMoveSpeedCrawl=0.2` |
| 14,15 | Licker / Jumper | `Bot_Jumper` | 110 | 0 | 15 | `Behaviour=Licker/Jumper` (nhảy tấn công) |
| 16,17 | Chó (17 = tự sát) | `Bot_Dog_Mix` | 110 | 4 | 10 | 17: `AttackForm=Suicide` |
| 18 | Bomber | `Bot_Bomber` | 100 | 2 | 15 | `Weaknesses: Bone001 ×1.5`, `DamageInstanceToStun=50` |
| 19 | Floater (nổ bay) | `Bot_Floater` | 80 | 0 | 20 | `explosionDamage 10, radius 5` |
| 20 | Armored | `Bot_Zombie_Armored` | 80 | 1 | 10 | giáp (armor từ BotLevel) |
| 21 | BigHand | `Bot_BigHand` | 80 | 5 | 5 | `explosionDamage 50, radius 10` |
| 22 | Ogre (mini-boss, mang theo Flesh Globe) | `Bot_Normal_Ogre` | 500 | 2 | 15 | `Carry0.StatId=23`, `MoveType 2`, `BulletSpeed 5` |
| 23 | Flesh Globe (`Type 1`) | `Bot_Flesh_Globe` | 250 | 2 | 15 | nổ `50/r5` |
| 24 | Stinger | `Bot_Stinger` | 100 | 4 | 15 | `MoveType 2` |
| 1000 | ZombieSupportMissile (do địch dùng) | tên lửa | – | 80 | – | `explosionDamage 50, r5, attackRate 0.5` |
| 1001 | zom_support_laser_trap | – | 80 | – | – | `attackRate 0.1`, `laserDamageRadius 0.5`, `timeExist 10` |
| 1002 | zom_support_auto_turret | – | 80 | – | – | `attackRate 0.05`, `shootingRadius 20`, `timeExist 10`, `attackHitRate 80` |

Ghi chú: `damageOnBot` (50) = sát thương zombie gây lên turret mỗi đòn; `BotName` có nhiều tên tiếng Việt (Chết đi sống lại, Ăn xác...). `Slowmotion`, `Point`, `CashDrop/ExpDrop` có trong bảng. Prefab trong `Resources/Bot/`: thêm `Boss_Crasher`, `Bot_Boss_Revenant`, `Bot_Revenant_Boss`, `boss_zom_thrower`, `Bot_Lava_Ball`, `Bot_Taliban`, `Zom_Builder_Mix`, `Aircraft_RedBaron`, `Barrel1A`, `Generator_KillMe`, `cluster_mine_green` — KHÔNG có trong `BotStats[28]` của bản `shared_data.bytes` đã giải mã (ASSUMPTION #5).
AI/animation: `BotAnimatorController.cs` (24 KB), `EnemyNavMesh.cs` (20 KB, di chuyển theo NavMesh tới `AttackPoints`/`BotDestinations`), `BotNew/Zomb_Normal_Controller.cs` + `Zomb_Normal_StateMachine.cs` (máy trạng thái zombie thường), `Bot/EnemyJump.cs` (nhảy), `EnemyExplosion.cs`, `EnemyHealth.cs`; hành vi tuỳ biến (`Behaviour=...`) chạy qua `HorusFW.BonsaiBT` (`BotBonsaiBridge`).

## 7. Booster / Supporter / vật phẩm rơi (đã xác minh một phần)

Lưu ý: bảng `Boosters/Supporters/Armors` KHÔNG nằm trong `shared_data.bytes` (server cấp lúc chạy) → chỉ có dữ liệu trong code/prefab và `Tickets`.

### 7.1 Support trong trận = "Ticket" (3 ô, `UIBeachHead.supportBtn[0..2]`)
Nút bấm → `SupportManager.UseSupportClick(id)` → `_supports[id-1].Action()` (`HUY/Script/SupportManager.cs`, prefab `Prefabs/Battle/GameClient.prefab`). Mỗi ô: icon + số lượng còn lại (`ListBoosterEquiped[i].Amount`) + vòng cooldown (`fill`); `cooldownTime = 5 s` (serialized ở cả 3 support đọc được). Bấm khi cooldown đang chạy, hoặc (Ticket 1) khi máu đầy → bị chặn (`CanUseSupport`).

| Ticket Id | Tên (`Tickets`) | Hành vi | Giá trị thật |
|---|---|---|---|
| 1 | Healing (`support_name_healing`) | `RepairKitSupport` → `PlayerInventory.UseRepairKit(%)` hồi máu turret | `_healthPercent = 50` (50% máu tối đa), cooldown 5 s; chỉ dùng được khi chưa đầy máu |
| 2 | Ballistic Missile | `ZombieSupportMissileSpawn` sinh tên lửa (prefab `Bot/ZombieSupportMissile`, BotStats 1000) tìm zombie trong `RadiusFindZombies 15`, bán kính bắn ngẫu nhiên 2 | `moveSpeed 80`, `explosionDamage 50`, `explosionRadius 5`, `attackRate 0.5`; cooldown 5 s |
| 3 | Laser Trap | `LazerTrapSpawner` đặt bẫy laser (BotStats 1001) | tồn tại `timeExist 10 s`, `attackRate 0.1`, `laserDamageRadius 0.5`, `damageOnBot 5`; cooldown thực tế: xem `ASSUMPTION #6` |
| 4 | Automatic Turret | `AutoTurretSupportSpawner` đặt tháp tự bắn (BotStats 1002) | `timeExist 10 s`, `shootingRadius 20`, `attackRate 0.05`, `attackHitRate 80` (% trúng), `damageOnBot 15`, `explosionDamage 50 r3`; cooldownTime 5 s |

Mỗi lần dùng: `Config.PlayerStats.AddSupporter(id)` + tiêu 1 vé. Giá mua (`BuyInfoWithLevel`): Healing 5 gold/5000 cash (tăng dần theo level người chơi), Missile 8/8000, Laser 8/8000, Turret 10/10000. Mặc định người chơi mới KHÔNG có vé (`PlayerDefaultConfig.TicketInfos` Amount 0 ×3 Equipped; `BuyMoreSupporterConfig.BzkAmount=5` + bậc theo điểm là số "bzk" cấp thêm).
Các loại cũ vẫn còn trong enum/UI nhưng bị comment/ẩn ở bản này: `Bzk`, `ArmySupport` (lính), `HelicopterSupport`, `NapalmStrike` (`InitNapalmStrike()` bị comment ở `ModeBeachHeadManager`), `Airdrop`, `MachineGunDrone`, `FollowKillerDrone`, `ShockRC`, `DefenseGun`, `AntiAircraft*`, `DroneSupport` (`BoosterType`/`UsingSupporterType` có đủ 24 giá trị) — `PVEConfig.MaxArmy/MaxHeli/MaxNapalm = 1`. Tiện ích khác còn trong code: `Finder` (radar chỉ điểm bot, `UIControl.RadarClicked`), `PowerDrink`, `Piercing`, `DoubleReward`, `Anesthetic`.

### 7.2 Vật phẩm rơi (`Network/BoosterDropManager.cs`) — nhặt bằng cách BẮN trúng
- **HP drop** (`HPPrefab`): bắn trúng → `HandlePickupHP`: hồi `Random(BeachHeadHPDrop.Min..Max)=30`% máu tối đa (`InfoExtensions.HealthRegen`); nếu `NearDeath` bật thì giá trị = `Random(MinHpRecove, MaxHpRecove)`%. Fallback cũ: lớn 50–60, nhỏ 20–30.
- **Rocket drop**: đạn thường (`RocketMapPrefab`), nổ (`RocketExplosionMapPrefab`), làm chậm (`RocketSlowMapPrefab`), điện từ (`RocketElectricMapPrefab`) → cộng đạn rocket/hiệu ứng đạn trong thời gian `EffectTime` (`SocketO_OnEndRocketBuster`); `Slow` = `Affect.Slow`, `Poison` (`SkillPoison`).
- **Cash drop** (`CashPrefab`/`CashMapPrefab`), **Ticket/Booster/Ammo** drop (`PickupTicket/PickupBooster/PickupAmmo`), **boss reward** (`KillBossReward`, Copper/Gem/Iron/LegendaryChest ở `Resources/RewardItemDrop`).
- Vị trí rơi lấy từ `MapHouseConfig.DropPositions` (theo map) hoặc `turret.RandomPointForBooster`; chuyển động bay về phía người chơi (bezier, `PlayerFireAssist`), "vật phẩm rơi" cũng được nhặt tự động khi tâm ngắm lại gần (`HandleProActiveImbibeReward`, bán kính `radius=33px × Screen.width/1920`, ×2 khi FOV<50).
- Tutorial: `BoosterDropManager` tự huỷ (`IsTutorialMode`).

## 8. Cơ chế ẩn & trạng thái "pre-lose" (mỗi mục: điều kiện — giá trị — có trong bản gốc?)

| # | Cơ chế | Điều kiện / giá trị | Trạng thái trong bản gốc |
|---|---|---|---|
| 1 | Cảnh báo máu thấp | `UIDamageEffect.OnHealthLow`: máu ≤ 30% bật `lowHPWarning` + `_lowHealthEff` (viền đỏ); ≥30% tắt | CÓ (code chạy) |
| 2 | Heartbeat theo % máu | `PlayerHealth.HeartBeatSound[]` (`hpPercent`, clip, volume; phát clip có `hpPercent` nhỏ nhất ≥ % máu hiện tại, lặp) | CÓ (số ngưỡng nằm trong prefab) |
| 3 | Rung/flash khi trúng đòn | `UIDamageEffect`: `ShowEffect`, `ApplyFlashImage` (flash alpha giảm `SpeedFlash*dt`) + `HealthEffect` coroutine ở `UIControl` | CÓ |
| 4 | **NearDeath** (giảm sát thương nhận khi sắp chết + bong bóng HP) | `TUNG/Scripts/NearDeath/NearDeathController.cs`: sau `TimeActive` giây; HP% > `MaxPercentHPReduceDamageGet` → ×1; < `MinPercentHPReduceDamageGet` → ×`MinPercentDamageGet`; giữa hai ngưỡng nội suy tuyến tính `1-(1-Min)*(Max-hp)/(Max-Min)`; khi HP% rơi qua `PercentHPSpawmHPBooster` sinh `NumberHPBoosterSpawmAtTime` bong bóng HP (tối đa `NumberTimesSpawmBooster`) hồi `Random(MinHpRecove,MaxHpRecove)`% | Code CÓ, nhưng **`FightLevel.NearDeath = null` ở cả 72 level + tutorial → TẮT trong dữ liệu gốc** (`IsOn=false` → controller tự `SetActive(false)`). Không có số cấu hình thật → studio tự đặt, mặc định tắt |
| 5 | **UndyingRound** ("bất tử"/Game kit) | `FightLevel.UndyingRound` (`0` = tắt; `-1` = mọi vòng; `n` = vòng n): khi HP ≤ 20% → `SocketO_GameKitStart(30% maxHealth)` (hồi cứu) | CÓ trong code; mọi level thật `UndyingRound=0`, chỉ tutorial `-1` |
| 6 | Tutorial không chết | `PlayerShooter.HandleHit`: trong tutorial `dam` bị kẹp để máu không xuống dưới 1 | CÓ (chỉ tutorial) |
| 7 | Hồi sinh (continue) | `UIDeath`: đếm ngược `PVEConfig.TimeEnd = 15` s; `BeachHeadReSpawnConfig`: `MaxRespawn 2`, trả bằng Cash (`500@lần1, 1000@10, 2000@20 ... 7000@70` theo level) hoặc Gold (`0→5, 1→20`) hoặc xem quảng cáo (`AdRespawn {0:1,1:0}`), `ProtectTime 2 s` bất tử sau hồi sinh, hồi `Health 0.8` (80%) | CÓ |
| 8 | Thêm thời gian | `MoreTimeConfig`: `Golds{0:5}`, `Ads{0:10}`, `Times{0:60}` (+60 s), `CountDonwTimes{0:5}`, `MaxRespawn 1` | CÓ (config) |
| 9 | Cảnh báo "còn ít địch" | còn tổng `BotKilled` < 6 → `BotManager.ShowWarning()`; còn <2 → tự dọn sau 5 s nếu không còn bot thật | CÓ |
| 10 | Slow-motion (kill-cam) | `SlowmotionManager`: `timeScale 0.3` trong `slowmotionTime 5 s` (thực/real-time); kích khi: ≥4 lính chết do nổ trong ≤0.5 s, hoặc 1 phương tiện nổ, hoặc ≥10 phương tiện bị bắn, hoặc bắn thùng phuy (botType 20/22); boss chết luôn có slow-mo (`ShowBulletCam`) | CÓ (bot Beachhead zombie dùng `Slowmotion` field của `BotStats`, =0 ở mọi zombie → chủ yếu boss/ kill-cam) |
| 11 | Headshot/kill streak/medal | `UIBattleMedalManager.ShowMedal(MedalType.Headshot…, bonusAppendScore)`; `KillsType` (KillHeadShot, KillTwo..KillSix, Wallbuster, LongShot, KillByExplosion…) | CÓ (hệ điểm/huy chương, thưởng) |
| 12 | Boss cảnh báo / kill-boss | `UIBossWarning`, `UIKillBoss`, `UIKillBossEffect`, `UIBossReward`, `UIBossWarning` | CÓ |
| 13 | Sao (3 sao) | sao 1 = thắng; sao 2 = `BotKilled1` mission; sao 3 = `BotKilled2` chỉ tính bot chết do nổ; `StarConfig` mốc (vd. `{"3":1,"5":330}` = nhiệm vụ type 3 đạt 1, type 5 trong 330 s) | CÓ |
| 14 | Chết bởi dùng sai (tự giết) | `isKillMySelf` (rocket nổ gần) | CÓ (hiếm) |
| 15 | Lightning/mưa sét, đèn nhà | `Battle/Map/HouseLightning.cs`, `LightningTrigger.cs` (hiệu ứng môi trường bản đồ) | CÓ (trang trí) |
| 16 | Zombie giả chết/ăn xác/bò/nhảy | `Behaviour` của BotStats (mục 6) | CÓ |

## 9. HUD & UI trong trận (`Battle/UI/`, đã đọc tên trường/luồng)

| Thành phần | Script/trường | Logic |
|---|---|---|
| Thanh máu + chữ `hp/max` | `UIControl.healthText`, `HPSliderController.SetSliderValue(hp/max)` | cập nhật qua `SocketO_HealthChange`; kẹp `currentHealth ≤ maxHealth`; hiệu ứng `HealthEffect` khi đổi; `OnHealthLow` ≤30% bật viền đỏ cảnh báo (mục 8) |
| Mục tiêu / số địch còn lại | `UIMission` (`matchStatusImage`), `UITarget`, `UIMatch` | đếm theo `BotKilled` (`SocketO_Mission`); banner vòng "x/y" từ `SocketO_RoundChange`; `SocketO_NewRound` hiện banner đầu vòng |
| Đồng hồ | `UITime` (`SocketO_TimeChange`) | giây của trận (`totalTime`) |
| Súng: icon + `ammo / maxAmmo` + tên | `UIWeaponItem` (`iconImg`, `ammoTxt`, `maxAmmoTxt`, `nameWeaponTxt`, `outOfAmmoImg`, `fireActiveImg`, `fireLoadingImg`) / `UIManagerWeapon` | hiện đạn trong băng và dự trữ; tên lửa có `fireLoadingImg` (cooldown giữa các phát) ; hết đạn hiện `outOfAmmoImg` |
| Nút Fire (chính) / Fire tên lửa | `UIControl.fireControls`, `fireRocketControls`, `joystickFire` (CnControls "Fire") | giữ để bắn; nút rocket riêng cho vũ khí 2 |
| Nút đổi súng | `UIControl.changeWeapon`, `switchActiveWeapon`, `UIWeaponItem.changeRocketBtn` | đổi giữa vũ khí 1 (MG) và vũ khí 2 (rocket); event `SocketO_WeaponChanged` |
| Nút nạp đạn | `UIControl.reloadButton`/`reloadWeapon` | `LocalWeapon.ReloadClick`; `UIReloaderLine` vẽ vạch tiến trình nạp |
| Nút ngắm (zoom) | `UIControl.aimButton`, `aimSetting` (slider độ nhạy), `zooms`, `zoomXs` | thu FOV theo `AimFOV` của súng; độ nhạy giảm khi ngắm |
| 3 ô Support + nút gọi | `UIBeachHead.supportBtn[0..2]`, `fill[]` cooldown, `callSupportButton` | mục 7.1 |
| Tâm ngắm | `UIControl.crosshair`, `UIDynamicCrosshair` (`DynamicCrosshair{MinSpread, MaxSpread, SpreadPerSecond, DecreaseSpeed, ShootScale, RunScale, WalkScale, TimeRecoil, CrosshairType}`) | tâm nở ra khi bắn (`ShootScale`), thu lại theo `DecreaseSpeed`; prefab theo `Resources/Crosshairs` |
| Chỉ báo mục tiêu ngoài màn hình | `UITargetIndicator` (25 KB), `UITarget.targetIndicatorPanelRect` | mũi tên tới địch/boss ngoài khung |
| Hướng bị bắn / flash | `UIDamageEffect` | nhấp nháy đỏ, hướng sát thương |
| Số sát thương / dấu trúng | `UIDamageRender(er)`, `UIBulletDropHit`, `UIBulletTrail`, `UICashEffect`, `UIFullScreenEffect` | số nổi trên đầu, vệt đạn |
| Huy chương/điểm | `UIBattleMedalManager`, `MedalItem`, `UIStarInfo` (60 KB: 3 sao + nhiệm vụ) | Headshot, Kill x2..x6, PickHealthKit... |
| Boss | `UIBossWarning`, `UIKillBoss`, `UIKillBossEffect`, `UIBossReward`, `MultilLayerHealthBarBoss` (HUY/Script) | cảnh báo, thanh máu nhiều lớp |
| Kết thúc | `UIEndGame` (104 KB), `UIDeath` (hồi sinh), `UIMatchResult`, `UILeaderboard` | thắng/thua, phần thưởng, nút hồi sinh/continue |
| Cài đặt/tutorial | `UISetting`, `UITutorial`, `CameraTutorial` | |

## 10. Kinh tế/tiến trình chỉ trong phạm vi ảnh hưởng gameplay trong trận

- Máu turret theo `Turrets[id].UpgradeInfos[level].TurretParam.Health` (Turret 1 "Pickup Truck": cấp 0..5 → 1000/1050/1100/1200/1350/1500 máu, `Reduce` 0/1/3/6/11/15 giảm sát thương nhận (`TUtilities.GetDamageReduce`)); mặc định người chơi: Turret 1 cấp 5 (1500 máu), vũ khí 26 (cấp 3) + 38 (cấp 0); `GetHealScale()` nhân máu thêm; 6 loại turret trong `Turrets[6]`, prefab `Turrets/FP/Turret1..11`.
- Mặc định tài khoản mới: 15000 cash, 25 gold (`PlayerDefaultConfig`). Thưởng trận/sao/rương (`BattleChestConfig`, `BeachheadRewardConfig`, `ScaleFactor`) KHÔNG ảnh hưởng gameplay → bỏ qua cho playable.
- Điểm số/sao: mục 8 #13.

## 11. Trả lời câu hỏi "có chế độ nào cầm súng trường như ảnh tham chiếu không?" (ASSUMPTION #2)

KẾT LUẬN: **Không tìm thấy** trong WorldWarZ chế độ cầm súng trường FPS (ammo `28/480`, tay người, nhân vật di chuyển/nhìn tự do) như ảnh ref. Bằng chứng:
1. Mọi level thật chạy `ModeBeachHeadManager` với người chơi gắn cứng vào `turret.GunSpawnPoint` (mục 2); `ConfigDataHelper`/`Helper.Config` chỉ có mode `Classic` + `Survival` (cả hai đều Beachhead).
2. Vũ khí thật = 62 súng máy/bệ phóng rocket gắn turret (mục 5); chỉ 2 súng trường (`SCAR Light` id 7, `AKM` id 67, `GunType 8`, băng 6 viên, `PVEDamage 28`, ZoomX 5) nhưng thuộc loại "bắn tỉa có rơi đạn" của chế độ cũ, không có trong `WeaponRequires` của 9 thế giới Beachhead (chỉ có 26/38, 42/39, 44/25, 46/97, 47/28, 37/102, 50/101, 51/54).
3. Prefab FP: `Resources/Weapons/FP/Weapon{id}.prefab` có Hand/Arm nhưng là góc nhìn thứ nhất của khẩu súng gắn turret; `Resources/Weapons/FP/Beachhead` chỉ có `Skins`, `DecoItems`.
4. `Assets/fpsWeapons` và `Assets/RifleAnimsetPro` là asset pack bên thứ ba, KHÔNG được prefab/scene/code trong `_Game` hay `Map` tham chiếu.
5. Chuỗi "kill them all" không tồn tại trong code/dữ liệu/I2 của WorldWarZ.
6. `_Hunting` + `HuntingConfig`/`ZHuntingConfig` là chế độ săn thú cũ (đã tắt: `HuntingConfigs=null`).
→ Ảnh ref (FPS cầm súng trường, 28/480, "KILL THEM ALL", nút reload/đổi súng kiểu hiện đại) gần như chắc chắn thuộc dự án **PLA_ZombieHunter / Zombie Fire 3D** (do fork khác phân tích), tái sử dụng zombie + map của WorldWarZ nhưng đổi điều khiển. Khi mô phỏng, lấy số liệu zombie/map/vòng từ WWZ (mục 3, 6) nhưng điều khiển/súng/HUD theo PLA + sample HTML.

## 12. Cấu trúc level thật (tóm tắt số liệu đã giải mã)

- 9 thế giới (`PVEConfig.BeachHeadConfigs`), mỗi thế giới 9 level (thế giới 9 `scene_MapNew` chưa có level). `FightRounds`: 1 vòng ở level chỉ số 0,1,3,4,6,7; **0 vòng** ở level 2 và 5 (đo trên dữ liệu: 17/72 level không có `FightRounds`; 24/72 level có khối `SurvivalMode` — nhiều khả năng các level 0-vòng chạy Survival, chưa đối chiếu từng level); 3 vòng ở level 8 (thế giới 2–8; thế giới 1 chỉ 0–1 vòng/level), map theo bộ ba section (`scene_WWZ0X-section1..3`, level 0–2 section1, 3–5 section2, 6–8 section3). Vũ khí yêu cầu theo thế giới: W1 [26,38], W2 [42,39], W3 [44,25], W4 [42,39], W5 [46,97], W6 [47,28], W7 [37,102], W8 [50,101], W9 [51,54]; turret yêu cầu 1/1/2/1/3/11/5/5/3.
- Vòng ví dụ (thế giới 7, level 9): `TimeEnd 300`, `BotKilled {"0": 49}` (49 zombie "type 0" phải giết), `BotStatConfig` liệt kê các `StatId` (3,4,2...) kèm `WeightCount`, `HouseIndex` (điểm spawn) và `CustomAttributes` (`AttackForm: SpawnPointsEatCorpse2`, `OverrideHouse`...). Level có `SurvivalMode` kèm `ListEnemy`, `Duration`, `MaxPowerRating`, `PowerCurve`.
- Bảng chỉ số bot theo level: `BotArrayConfig.BotLevel[10000]` (xem JSON mẫu).

## 13. ASSUMPTION / chưa chắc chắn

| # | Nội dung | Trạng thái |
|---|---|---|
| 1 | Số liệu vòng/bot/vũ khí/turret giải mã từ `battle_data.bytes`+`shared_data.bytes` đúng như game đọc (cùng DLL + `ConfigDataSerializer`) | ĐÃ XÁC MINH (đọc được 28 BotStats, 62 vũ khí, 6 turret, 9×9 level) |
| 2 | Không có chế độ cầm súng trường FPS như ảnh ref trong WorldWarZ (mục 11) | Xác minh bằng tìm kiếm code/dữ liệu/asset; ảnh ref thuộc PLA/Zombie Fire 3D |
| 3 | Bảng Booster/Supporter/Armor không nằm trong `.bytes` (server cấp) | Chưa có số liệu server; chỉ có 4 Ticket + giá trị prefab (`cooldown 5`, hồi 50%) |
| 4 | `NearDeath` bật/tắt: `null` ở cả 72 level + tutorial → tắt trong data gốc; không có số mặc định thật | Studio tự đặt tham số khi bật |
| 5 | Prefab boss (`Boss_Crasher`, `Bot_Boss_Revenant`, `boss_zom_thrower`...) có trong Resources nhưng không có `BotStats` trong `shared_data.bytes` bản này | Chưa rõ chỉ số boss thật |
| 6 | Cooldown/sát thương chi tiết của Laser Trap (`LazerTrapSpawner`) và số lượng tên lửa mỗi lần của Ballistic Missile chưa đọc từ prefab | Cần đọc prefab `Supporters/FM/Support2..4` ở bước sau |
| 7 | Công thức `BotLevel[level]` (cột nào là máu/giáp...) suy từ `DataName[0].List` (health, armorBody, armoHead, HeadScaleDamage, moveSpeed, BazookaScaleDamage, explosionDamage, damageOnBot...) | Khớp tên cột; chưa kiểm chứng trong runtime |
| 8 | Ý nghĩa `AutoAttackType=3` / `AutoAttackState=3` (không phải 2) | Suy từ `C_LCustomControl` (`==2` = bật chế độ khác); chưa chạy thật |
| 9 | Số liệu camera (yaw ±35°, pitch ±70°, sens 6) là mặc định trong script; prefab/scene có thể ghi đè | Chưa đối chiếu YAML từng scene |
| 10 | Máy trạng thái animation chi tiết từng zombie (clip/controller) chưa liệt kê ở báo cáo này | Thuộc phạm vi fork phân tích asset (`02_WWZ_ASSETS.md`) |
