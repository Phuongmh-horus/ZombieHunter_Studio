# Khảo sát nhà (house) zombie của WorldWarZ: spawn, đường đi, điểm dừng tấn công, địa hình

Sinh bởi `docs/analysis/data/maps/tools/survey_wwz_houses.mjs --md` từ `wwz_houses_survey.json` (2026-12-04T02:24:00.037Z). Nguồn: `/mnt/DULIEU/GameGoc/WorldWarZ` (chỉ đọc). 24 scene: Map WWZombie1..8, khu 1, 2, 3.

## 1. Phương pháp (và giới hạn)

- Đọc YAML bằng thư viện của Studio (`pipeline/unity/lib/context.mjs`, `xform.mjs`: flatten prefab, transform thế giới Unity, không đổi trục) và ghép đường bằng `housePaths()` của `wwz-map-geometry.mjs` (điểm spawn trái ghép với đích trái, điểm tấn công trái; cùng quy tắc Studio). Toạ độ trong báo cáo là toạ độ THẾ GIỚI Unity (x phải, y lên, z tới) với người chơi = camera trên turret `TurretIndex0` (sibling đầu tiên của `TurretSpawnPointObject`) + `Turret<N>.GunSpawnPoint` + `LocalPlayer/FPCamera/Anim` (mức "mặt sàn turret" = y gốc turret; mắt cao hơn 2.184 m).
- Nhà "dùng được lúc chạy" = danh sách nhà (`AllHouses/<list>`) có `activeSelf = true` (đúng `MapConfigBehaviour.ValidateAllHouses`: danh sách nhà inactive bị bỏ; nhà con và điểm KHÔNG bị lọc theo active). `active` của từng nhà/điểm vẫn được ghi trong JSON.
- Ngưỡng địa hình (theo yêu cầu): Fall = một đoạn đi xuống ≥ 3 m (spawn cao hơn đích); Climb = đích cao hơn điểm đầu ≥ 1.5 m (hoặc một đoạn lên ≥ 1.5 m); Stairs = ≥ 3 điểm liên tiếp có y đổi dần cùng chiều, tổng ≥ 1 m, mỗi bước ≤ 1.2 m; Sewer/Pit (đoán) = Climb từ spawn thấp hơn sàn turret ≥ 1.5 m. Scene KHÔNG có marker "sewer": nhãn này chỉ suy từ độ cao.
- Chuỗi route theo từng loại nhà: Zom `SpawnPoints > BotDestinations > AttackPoints`; Jump `SpawnPoint > BotDestinationsWalk > BotDestinationsEndJump > AttackPoints`; Crawl `SpawnPoint > BotDestinationsCrawl > AttackPoints`; BigHand `SpawnPoint > BotDestination (chuỗi 3 điểm) > AttackPoints`; Dog/Ogre/Stinger `Spawn > AttackPoints`. Zom (horde), Jump và Crawl có `OverrideRouteAttackRoute` trong `wwz_gameplay.json`; BigHand/Dog/Ogre/Stinger theo quy ước của Studio (`docs/GAMEPLAY.md` mục 6), BotStats chỉ ghi `OverrideHouse`. Các chuỗi của Licker, Jumper, Fence, Stinger/Revenant Ambush>JumpKing, Dog StartJump, Floater EntryRoute, Thrower là SUY ĐOÁN thứ tự (tên list + `BFChooseDestination.cs`, `BFAttackJumpClaw.cs`), không có `OverrideRoute` xác nhận. Báo cáo ghi rõ "(đoán)" ở chỗ đó.

## 1b. Tóm tắt nhanh

- **24 scene, 418 nhà** (345 dùng được lúc chạy; phần còn lại là `PVEMapHouses*` của bot người, danh sách inactive). `MapConfigBehaviour` KHÔNG có cấu hình thêm cho zombie (xem mục 8).
- **Điểm dừng tấn công rất gần người chơi**: zombie cận chiến (Walk, Crawl, Eater, Idle, Dog, BigHand, Bomber, Jump) dừng cách camera turret 2-9.9 m (TB 4.7) theo phương ngang, thấp hơn mắt 1.8-2.7 m (TB 2.2); tầm xa (Ogre, Stinger, Revenant, Thrower, Licker) dừng 7-31.1 m (TB 14.8).
- **Fall (rơi từ mái)**: 244/275 đường của `JumpMapHouse` rơi ≥ 3 m, độ rơi 3.6-18.2 m (TB 9.2); Dog có StartJump (đoán) 47 đường, rơi 3.8-13.4 m (TB 8.1). Pha rơi kết thúc ở mức mặt đường (y -2.5..0.15 tuỳ sàn turret), cách người chơi 2-6.7 m (TB 4.6) tại điểm dừng cuối. Nhà Jump có ở 20/24 scene (không có ở M3-K1, M4-K2, M4-K3, M8-K3); Map 7 nhiều nhất (9/8/8 nhà Jump ở K1/K2/K3).
- **Toạ độ nhà gần như riêng cho từng map**: chỉ 27/345 nhà dùng được có toàn bộ danh sách điểm trùng khớp với nhà ở scene khác, và chỉ ở các cặp cùng nguồn (M4-K3 và M8-K3 trùng nhà Zom `30mHouse`/`50mHouse`; M8-K1 và M8-K2 trùng Crawl/Floater/Stinger; M6-K1 với M7-K1/K2 trùng Licker/Stinger/Revenant/BarrelStatic). Các map còn lại phải dựng toạ độ riêng.
- **Sewer / hố**: không có marker trong scene. Hai dấu hiệu từ độ cao: (a) M2-K3, nơi turret nằm ở y = -2 và spawn Zom/Crawl/Dog/BigHand/Licker ở y ≈ -7.4 (hố sâu ~5 m, đi lên qua dốc 4-5 điểm), và (b) `SpawnPoints` của Zom nằm thấp hơn đường 2.1-6.3 m ở M1-K1 (-2.73), M1-K2 (-2.1..-3.4), M1-K3 (-3.17), M2-K1 (-3.3..-3.8), M2-K2 (-6.27), M4-K3 và M8-K3 (-2.73, cùng prefab nhà với M1-K1); M1 có node `Asset_Stair` gần đó. Stinger/Licker/Floater/Ogre ở M2-K1 và M2-K2 cũng có spawn -3.2..-6 m.
- **Stairs / dốc**: chỉ M4-K1, M4-K2 (dốc 1.1-1.5 m trên đường Zom) và M2-K3 (BigHand lên khỏi hố qua 5 điểm); các nhà Zom khác phẳng (y ±0.05).
- **Eater / Idle / Bomber** (list `SpawnPointsEatCorpse1/2`, `SpawnPointsIdle`, `SpawnPointsBomber`) nằm trong `ZomMapHouse` của mọi scene (Bomber từ map 2 trở đi trừ M4, M8-K3): Eater chỉ cách người chơi 8.4-26.6 m (TB 13.3) (cụm ≤ 2.5 m rộng, 5 điểm/cụm), Idle 7.6-25.8 m (TB 15.3).
- **Hành vi Licker/Jumper/Stinger/Revenant** dùng các list `HidePoints`, `JumpKingPoints`, `AttackJumpPoint`. `JumpKingPoints` cao 9 m (mái nhà, cách người chơi 14-17 m) ở M1-K1, M1-K3 (Stinger) và M6-K1, M7-K1/K2/K3 (Revenant); ở scene khác thấp hơn (-3 .. 8.9 m). `AttackJumpPoint` cách người chơi 3.4-3.9 m (Jumper nhảy tới turret). Thứ tự route của chúng là suy đoán (mục 1).

## 2. Số điểm spawn theo loại nhà (nhà dùng được lúc chạy)

Số điểm trong các list spawn (SpawnPoint / SpawnPoints / SpawnPoints(50m) / Idle / EatCorpse / Bomber ...). Floater tính cả `EntryRoute_N`. Cột "Nhà" = số nhà dùng được / tổng số nhà trong scene (PVEMapHouses* là nhà bot người, inactive).

| Scene | Nhà | Walk (Zom) | Idle | Eater | Bomber | Crawl | Jump (roof/ledge) | Dog | BigHand | Ogre | Stinger | Revenant | Licker/Jumper | Floater | Hulk | Thrower | Fence climb | KillMe | BarrelStatic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| M1-K1 `wwz01_s1` | 12/18 | 18 | 6 | 10 | . | 6 | 6 | . | 4 | . | 3 | . | 2 | . | . | 4 | 4 | . | 4 |
| M1-K2 `wwz01_s2` | 8/8 | 18 | 6 | 10 | . | 6 | 6 | . | 4 | . | 3 | . | 2 | . | . | . | . | . | . |
| M1-K3 `wwz01_s3` | 7/14 | 18 | 6 | 10 | . | 6 | 6 | . | 4 | . | 3 | . | . | . | . | . | . | . | . |
| M2-K1 `wwz02_s1` | 15/21 | 17 | 6 | 10 | 3 | 6 | 6 | 8 | 4 | 3 | 3 | . | 2 | 5 | . | . | . | 3 | 4 |
| M2-K2 `wwz02_s2` | 14/20 | 16 | 6 | 10 | 3 | 4 | 6 | 8 | 3 | 3 | 3 | . | 2 | 3 | . | . | . | 3 | 4 |
| M2-K3 `wwz02_s3` | 15/21 | 12 | 6 | 10 | 3 | 4 | 8 | 8 | 2 | 2 | 3 | . | 2 | 2 | . | . | . | 3 | 4 |
| M3-K1 `wwz03_s1` | 14/20 | 17 | 6 | 10 | 3 | 6 | . | 8 | 3 | 3 | 3 | 3 | 2 | 3 | 3 | . | . | 3 | 4 |
| M3-K2 `wwz03_s2` | 13/19 | 17 | 6 | 10 | 3 | 4 | 2 | 6 | 4 | 2 | 4 | . | 2 | 3 | . | . | . | 4 | 4 |
| M3-K3 `wwz03_s3` | 13/19 | 14 | 6 | 10 | 3 | 3 | 1 | 6 | 4 | 2 | 4 | . | 2 | 3 | . | . | . | 3 | 4 |
| M4-K1 `wwz04_s1` | 3/9 | 21 | 6 | 10 | . | 5 | 2 | . | . | . | . | . | . | . | . | . | . | . | . |
| M4-K2 `wwz04_s2` | 1/7 | 18 | 6 | 10 | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . |
| M4-K3 `wwz04_s3` | 2/8 | 18 | 6 | 10 | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . |
| M5-K1 `wwz05_s1` | 33/33 | 48 | 12 | 20 | 4 | 6 | 12 | 8 | 8 | 3 | 6 | 3 | 2 | 5 | 4 | . | . | 3 | 6 |
| M5-K2 `wwz05_s2` | 30/30 | 23 | 6 | 10 | 5 | 6 | 14 | 8 | 4 | 3 | 3 | . | 2 | 5 | . | . | . | 3 | 6 |
| M5-K3 `wwz05_s3` | 21/21 | 25 | 6 | 10 | 7 | 6 | 5 | 8 | 4 | 3 | 3 | . | 2 | 12 | . | . | . | 3 | 6 |
| M6-K1 `wwz06_s1` | 16/16 | 20 | 6 | 10 | 5 | 4 | 6 | 12 | 4 | 5 | 7 | 3 | 4 | 7 | . | 6 | . | . | 5 |
| M6-K2 `wwz06_s2` | 16/16 | 15 | 6 | 10 | 5 | 4 | 21 | 16 | 6 | 5 | 5 | . | 6 | 10 | . | . | . | . | 5 |
| M6-K3 `wwz06_s3` | 14/14 | 20 | 6 | 10 | 6 | 4 | 6 | 10 | 6 | 4 | 5 | . | 4 | 10 | . | 3 | . | . | 5 |
| M7-K1 `wwz07_s1` | 29/29 | 20 | 6 | 10 | 6 | 7 | 34 | 18 | 8 | 2 | 7 | 3 | 4 | 6 | . | 4 | . | . | 5 |
| M7-K2 `wwz07_s2` | 24/24 | 30 | 6 | 10 | 6 | 1 | 33 | 19 | 5 | 3 | 5 | 3 | 4 | 6 | . | 4 | . | . | 5 |
| M7-K3 `wwz07_s3` | 23/23 | 24 | 6 | 10 | 6 | 2 | 49 | 15 | 5 | 3 | 5 | 3 | 4 | 6 | . | 4 | . | . | 5 |
| M8-K1 `wwz08_s1` | 13/13 | 18 | 6 | 10 | 9 | 6 | 4 | 10 | 4 | . | 3 | . | . | 5 | . | . | . | . | 4 |
| M8-K2 `wwz08_s2` | 7/7 | 18 | 6 | 10 | 9 | 6 | 2 | . | 4 | . | 3 | . | . | 5 | . | . | . | . | . |
| M8-K3 `wwz08_s3` | 2/8 | 18 | 6 | 10 | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . |
| **Tổng** |  | **483** | **150** | **250** | **86** | **102** | **229** | **168** | **90** | **46** | **81** | **18** | **48** | **96** | **7** | **25** | **4** | **28** | **80** |

## 3. Hành vi địa hình theo map × khu

Mỗi ô: số điểm spawn riêng biệt có (ít nhất một đường) mang cờ đó / độ chênh lớn nhất (m). "Từ dưới lên" = Climb mà spawn thấp hơn đích (Zom/Crawl/Dog/BigHand/...), "Mái/tường" = Climb của Licker/Jumper/Stinger/Revenant (đích nằm trên cao, ví dụ `JumpKingPoints`). Cột Ladder = số node tên Ladder/Stair/Ramp... trong scene (không tính cột Tunnel_Pillar), tín hiệu cho đường leo; Pit = đoán sewer.

| Scene | Sàn turret y | Fall (điểm / drop m) | Từ dưới lên (điểm / +m) | Mái/tường (điểm / +m) | Stairs | Pit đoán (điểm / +m) | Crawl | Eater | Idle | HidePoints | Fence | Ladder/Stair node |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| M1-K1 | 0 | 9 / -11 | . | 4 / +11.2 | . | 5 / +2.8 | 6 | 10 | 6 | 3 | 4 | 1 |
| M1-K2 | 0 | 6 / -6.7 | . | 3 / +7.4 | . | 6 / +3 | 6 | 10 | 6 | 3 | . | 1 |
| M1-K3 | 0 | 5 / -15.5 | . | 3 / +9 | . | 4 / +3.1 | 6 | 10 | 6 | 3 | . | . |
| M2-K1 | 0 | 7 / -6.8 | . | 2 / +8.9 | . | 8 / +8.2 | 6 | 10 | 6 | 3 | . | . |
| M2-K2 | 0 | 8 / -6.6 | . | 4 / +6.3 | . | 5 / +7.5 | 4 | 10 | 6 | 3 | . | . |
| M2-K3 | -2 | 8 / -11.1 | 3 / +2.4 | . | 1 | 59 / +5 | 4 | 10 | 6 | 3 | . | . |
| M3-K1 | 0 | . | . | 4 / +2.1 | . | . | 6 | 10 | 6 | 6 | . | 2 |
| M3-K2 | 0 | . | . | 4 / +2.2 | . | . | 4 | 10 | 6 | 3 | . | 1 |
| M3-K3 | 0 | 1 / -4.3 | . | 4 / +1.9 | . | . | 3 | 10 | 6 | 3 | . | 3 |
| M4-K1 | 0 | . | . | . | 2 | . | . | 10 | 6 | . | . | 2 |
| M4-K2 | 0 | . | . | . | 1 | . | . | 10 | 6 | . | . | 1 |
| M4-K3 | 0 | . | . | . | . | 3 / +2.7 | . | 10 | 6 | . | . | 3 |
| M5-K1 | 0 | 21 / -36.3 | . | 8 / +9.9 | . | . | 6 | 20 | 12 | 6 | . | 3 |
| M5-K2 | 0 | 19 / -7.8 | . | 4 / +7.8 | . | . | 6 | 10 | 6 | 3 | . | . |
| M5-K3 | 0 | 11 / -7.6 | . | 5 / +6.4 | . | . | 6 | 10 | 6 | 2 | . | 1 |
| M6-K1 | -0.38 | 9 / -4.7 | . | 11 / +9 | . | . | 4 | 10 | 6 | 4 | . | . |
| M6-K2 | 0.40 | 30 / -13.4 | . | 5 / +6.9 | . | . | 4 | 10 | 6 | 3 | . | . |
| M6-K3 | 0 | 9 / -4.1 | . | 6 / +3.7 | . | . | 4 | 10 | 6 | 3 | . | . |
| M7-K1 | 0 | 44 / -15.8 | . | 11 / +9 | . | . | 7 | 10 | 6 | 4 | . | 15 |
| M7-K2 | 0 | 48 / -11.5 | . | 9 / +9 | . | . | 1 | 10 | 6 | 4 | . | 4 |
| M7-K3 | 0 | 60 / -18.2 | . | 9 / +9 | . | . | 2 | 10 | 6 | 4 | . | 12 |
| M8-K1 | 0 | 8 / -3.9 | . | 2 / +4.2 | . | . | 6 | 10 | 6 | 3 | . | . |
| M8-K2 | 0 | 2 / -3.9 | . | 2 / +4.2 | . | . | 6 | 10 | 6 | 3 | . | . |
| M8-K3 | 0 | . | . | . | . | 3 / +2.7 | . | 10 | 6 | . | . | . |

## 4. Ma trận loại hành vi × cờ địa hình (toàn bộ 24 scene, điểm spawn riêng biệt)

| Loại (route) | Spawn riêng biệt | Fall | Climb | Stairs | Pit đoán | Δy spawn→dừng TB (m) |
|---|---|---|---|---|---|---|
| BigHand | 89 | . | 4 | 1 | 4 | 0.10 |
| Bomber | 86 | . | 3 | . | 3 | 0.12 |
| Crawl | 97 | . | 5 | . | 5 | 0.09 |
| Dog | 168 | 47 | 8 | . | 8 | -2.08 |
| Dog (StartJump) | 47 | 47 | . | . | . | -8.10 |
| Eater | 250 | . | 10 | . | 7 | 0.15 |
| Fence climb | 4 | 2 | . | . | 2 | 0 |
| Floater | 84 | 1 | 3 | . | 3 | 0.05 |
| Floater EntryRoute | 12 | . | . | . | . | 0.05 |
| Hulk | 7 | . | . | . | . | -0.15 |
| Idle | 150 | . | 6 | . | 6 | 0.12 |
| Jump (roof/ledge) | 274 | 244 | 4 | . | 12 | -7.59 |
| Licker | 48 | 15 | 17 | . | 4 | 1.40 |
| Ogre | 46 | . | 3 | . | 3 | 0.18 |
| Revenant | 15 | . | . | . | . | -0.08 |
| Revenant Ambush>JumpKing | 15 | . | 12 | . | . | 7.30 |
| Revenant special | 18 | 3 | . | . | . | -4.81 |
| Stinger | 81 | . | 4 | . | 4 | 0.09 |
| Stinger Ambush>JumpKing | 81 | . | 79 | . | 4 | 4.59 |
| Thrower | 25 | . | . | . | . | -0.01 |
| Walk (Zom) | 472 | 3 | 36 | 3 | 36 | 0.15 |

## 5. Khoảng cách theo loại (ngang, mét)

Chỉ số tính trên từng đường (mỗi điểm spawn một đường) của nhà dùng được. "Dừng→người chơi" là khoảng ngang từ điểm cuối (AttackPoints...) tới camera turret, "3D" tính cả độ cao, "dy mắt" = y điểm dừng − y mắt người chơi.

| Loại | Đường | Spawn→dừng H (min/TB/max) | Dừng→người chơi H | Dừng→người chơi 3D | dy dừng−mắt | Spawn→người chơi H |
|---|---|---|---|---|---|---|
| BigHand | 89 | 13.7 / 36.3 / 55.7 | 4.6 / 6.6 / 9.9 | 5.1 / 7 / 10.1 | -2.7 / -2.2 / -1.8 | 13.4 / 42.6 / 62.4 |
| Bomber | 86 | 5.6 / 36.1 / 69 | 2.8 / 4.8 / 6.5 | 3.5 / 5.3 / 6.8 | -2.6 / -2.2 / -1.8 | 7.8 / 40.6 / 73.4 |
| Crawl | 97 | 10.4 / 22.1 / 39.6 | 3.7 / 4.9 / 8.6 | 4.3 / 5.4 / 8.9 | -2.6 / -2.2 / -1.8 | 14.5 / 26.6 / 44.3 |
| Dog | 168 | 12.2 / 38.4 / 66.5 | 3 / 5 / 6.5 | 3.7 / 5.5 / 7 | -2.7 / -2.2 / -1.8 | 15.6 / 43.1 / 70.4 |
| Dog (StartJump) | 47 | 12.2 / 33.2 / 52.1 | 3 / 4.7 / 6 | 3.7 / 5.2 / 6.4 | -2.6 / -2.2 / -2.2 | 15.6 / 37.5 / 55.7 |
| Eater | 250 | 4.3 / 9.3 / 22.7 | 2.8 / 4.5 / 6.5 | 3.5 / 5 / 6.8 | -2.6 / -2.2 / -1.8 | 8.4 / 13.3 / 26.6 |
| Fence climb | 4 | 54.7 / 56.4 / 58 | 4.1 / 4.4 / 4.7 | 4.6 / 4.9 / 5.2 | -2.2 / -2.2 / -2.2 | 58.9 / 60.4 / 62 |
| Floater | 84 | 16.1 / 32.1 / 60.8 | 7.4 / 10.3 / 12.4 | 7.7 / 10.6 / 12.6 | -3.8 / -2.2 / -1.7 | 25.1 / 42.2 / 71.8 |
| Floater EntryRoute | 12 | 2.8 / 13.1 / 23.1 | 6.3 / 8.7 / 11.4 | 6.6 / 8.9 / 11.7 | -2.2 / -2.1 / -2 | 11.2 / 21 / 34.5 |
| Hulk | 7 | 21.4 / 35.1 / 46.6 | 2.9 / 5.4 / 7.3 | 3.6 / 5.9 / 7.6 | -2.2 / -2.2 / -2.2 | 25.5 / 40.1 / 49.4 |
| Idle | 150 | 2.6 / 10.9 / 21 | 2.8 / 4.6 / 6.5 | 3.5 / 5.1 / 6.8 | -2.6 / -2.2 / -1.8 | 7.6 / 15.3 / 25.8 |
| Jump (roof/ledge) | 275 | 12.5 / 40.9 / 73.4 | 2 / 4.6 / 6.7 | 2.9 / 5.1 / 7.2 | -2.6 / -2.2 / -1.8 | 17 / 45 / 78.3 |
| Licker | 48 | 10.5 / 40.6 / 65.8 | 7 / 15.1 / 31.1 | 7.4 / 15.2 / 31.4 | -2.5 / -0.3 / 5.3 | 17.1 / 53.6 / 78.3 |
| Ogre | 46 | 14.2 / 37.3 / 54.3 | 8.8 / 14.9 / 21.6 | 9 / 15.1 / 21.7 | -5 / -2.3 / -1.8 | 25.1 / 51.5 / 73.5 |
| Revenant | 15 | 14.6 / 25.5 / 36.4 | 12.5 / 18.7 / 25.7 | 12.6 / 18.8 / 25.8 | -2.2 / -2.1 / -1.8 | 27.3 / 43.6 / 55.5 |
| Revenant Ambush>JumpKing | 15 | 12.8 / 30.7 / 40 | 14 / 15.3 / 17.8 | 15.5 / 16.5 / 19.1 | -2.2 / 5.3 / 7.2 | 27.3 / 43.6 / 55.5 |
| Revenant special | 54 | 7.5 / 27.9 / 48.5 | 5.6 / 17.6 / 26.8 | 6 / 17.7 / 26.9 | -2.2 / -2.1 / -0.7 | 25.1 / 42.4 / 55.5 |
| Stinger | 81 | 10.2 / 29.7 / 51 | 8 / 13.8 / 24.6 | 8.3 / 14 / 24.7 | -5 / -2.3 / -1.7 | 24.1 / 42.7 / 62.5 |
| Stinger Ambush>JumpKing | 81 | 5.2 / 25.1 / 45.5 | 12 / 20.6 / 38.3 | 12 / 20.9 / 38.8 | -3.2 / 2.2 / 7.5 | 24.1 / 42.7 / 62.5 |
| Thrower | 50 | 9.2 / 24.5 / 55.3 | 9.5 / 14.9 / 22.2 | 9.7 / 15.1 / 22.3 | -2.3 / -2.1 / -1.8 | 27.1 / 38.3 / 66.4 |
| Walk (Zom) | 472 | 3.6 / 33.2 / 69.2 | 2.8 / 4.5 / 6.5 | 3.5 / 5 / 6.9 | -2.6 / -2.2 / -1.8 | 8.3 / 37.5 / 73.9 |

### 5.1. Kích thước vùng spawn (mỗi list spawn)

bbox ngang của list (rộng × sâu), đường chéo lớn nhất giữa hai điểm, và biên độ y của list.

| Loại | List | Số điểm | Đường chéo m | Rộng m | Sâu m | Biên độ y m | Cách người chơi H (TB list) |
|---|---|---|---|---|---|---|---|
| Walk (Zom) | 50 | 3 / 9.7 / 18 | 3.8 / 29.6 / 57 | 3.3 / 27.7 / 51.7 | 0.7 / 11.8 / 44.2 | 0 / 1 / 7.4 | 9.8 / 37.2 / 65.2 |
| Idle | 25 | 6 / 6 / 6 | 7.4 / 12.1 / 19.2 | 7.4 / 11.6 / 17.9 | 2.3 / 4.8 / 11.9 | 0 / 0.2 / 2.6 | 10.9 / 15.3 / 19.9 |
| Eater | 50 | 5 / 5 / 5 | 1 / 1.6 / 2.5 | 0.8 / 1.5 / 2.3 | 0.8 / 1.2 / 1.5 | 0 / 0 / 0.4 | 9 / 13.3 / 26.2 |
| Bomber | 17 | 3 / 5.1 / 9 | 21 / 35.7 / 52.5 | 13.6 / 30 / 49.7 | 1.3 / 18.3 / 36.2 | 0 / 0.1 / 0.5 | 27.4 / 42.2 / 61 |
| Crawl | 45 | 1 / 2.3 / 5 | 0 / 5.5 / 26.9 | 0 / 3.9 / 26.9 | 0 / 3.5 / 19.1 | 0 / 0.2 / 1.9 | 14.5 / 26.9 / 44.3 |
| Jump (roof/ledge) | 88 | 1 / 2.6 / 9 | 0 / 1.7 / 9.3 | 0 / 1.2 / 8.7 | 0 / 0.6 / 4.1 | 0 / 0 / 0.1 | 17 / 36.9 / 76.1 |
| Dog | 44 | 1 / 3.8 / 12 | 0 / 12.2 / 56.5 | 0 / 10.7 / 49.1 | 0 / 6.4 / 48.4 | 0 / 0.1 / 1.4 | 15.6 / 38.1 / 64.2 |
| BigHand | 21 | 2 / 4.3 / 8 | 10.2 / 36 / 52.3 | 10.2 / 31.5 / 48.6 | 0.5 / 22.6 / 48 | 0 / 0.7 / 5.3 | 30.3 / 42.6 / 59.1 |
| Ogre | 15 | 2 / 3.1 / 5 | 8.3 / 33.7 / 53.1 | 7.7 / 31.1 / 49.3 | 1 / 15.7 / 29.8 | 0 / 0.5 / 5.9 | 34.1 / 50.5 / 62.2 |
| Stinger | 21 | 3 / 3.9 / 7 | 13.3 / 33.6 / 52.6 | 9.4 / 27.1 / 52.6 | 1.4 / 20 / 30.3 | 0 / 0.5 / 5.3 | 34.2 / 42.8 / 57.8 |
| Revenant | 6 | 3 / 3 / 3 | 38.3 / 39.6 / 46 | 23.5 / 25.5 / 35.5 | 29.3 / 30.1 / 30.3 | 0 / 2.5 / 13.6 | 36.4 / 42.4 / 44.4 |
| Licker/Jumper | 24 | 2 / 2 / 2 | 2.3 / 22 / 46.8 | 2.3 / 14.1 / 46.8 | 0.3 / 13.5 / 32.1 | 0 / 1 / 10.9 | 21.9 / 53.6 / 68.3 |
| Floater | 19 | 2 / 5.1 / 10 | 12.2 / 33 / 63.1 | 7.3 / 28.1 / 51.1 | 0.9 / 19.9 / 47.8 | 0 / 0.5 / 4.6 | 19 / 37.5 / 56.8 |
| Hulk | 2 | 3 / 3.5 / 4 | 21.7 / 27.2 / 32.8 | 21.6 / 24.4 / 27.3 | 3.7 / 15.6 / 27.5 | 0 / 0.3 / 0.7 | 36.7 / 40.7 / 44.7 |
| Thrower | 7 | 3 / 3.6 / 4 | 31.5 / 35.9 / 47.3 | 30.2 / 32.8 / 41.3 | 3 / 17.8 / 34.3 | 0 / 0.1 / 0.1 | 27.1 / 38 / 52 |
| Fence climb | 2 | 2 / 2 / 2 | 6.1 / 6.1 / 6.1 | 5.2 / 5.2 / 5.2 | 3.2 / 3.2 / 3.2 | 0 / 0 / 0 | 60.4 / 60.4 / 60.4 |
| KillMe | 9 | 3 / 3.1 / 4 | 6.6 / 11.2 / 23 | 4.1 / 8.5 / 16 | 4.9 / 8.6 / 16.5 | 0 / 0.2 / 1.3 | 11.5 / 16.6 / 29.4 |
| BarrelStatic | 17 | 4 / 4.7 / 6 | 8.2 / 12.5 / 17.5 | 4.4 / 7.6 / 15.6 | 6.8 / 11.6 / 16.7 | 0 / 0.1 / 1.3 | 11.9 / 14.2 / 16.2 |

## 6. Ví dụ cụ thể để dựng lại trên Studio

Mỗi ví dụ: map-khu, nhà, danh sách điểm (x, y, z) từ spawn tới điểm dừng, Δy (dừng − spawn), khoảng cách ngang spawn→dừng và dừng→người chơi (mắt turret). Chọn ưu tiên khác map.

### 6.1. Fall (rơi từ mái / bậc cao ≥ 3 m)

JumpMapHouse: đi trên mái (`BotDestinationsWalk`, y cao) rồi nhảy xuống `BotDestinationsEndJump` (y mặt đất) rồi tới AttackPoints. Đoạn rơi là leg có Δy ≤ -3.

- **M7-K3** `JumpMapHouse/House 0 (5)` (Jump from height (Walk > EndJump > Attack)): (-7.01, 18.13, 61.99) → (-9.01, 18.13, 52.70) → (-9.55, -0.07, 47.44) → (-1.94, -0.03, -3.53); Δy -18.16 m, spawn→dừng 65.7 m, dừng→người chơi 5.2 m (eye (0, 2.18, -8.36)).
- **M7-K1** `JumpMapHouse/House 0 (8)` (Jump from height (Walk > EndJump > Attack)): (-16.04, 15.74, 74.95) → (-11.73, 15.74, 69.69) → (-11.70, -0.05, 62.66) → (-1.82, -0.03, 4.22); Δy -15.78 m, spawn→dừng 72.1 m, dừng→người chơi 4.6 m (eye (0, 2.18, 0)).
- **M1-K3** `JumpMapHouse/House 0` (Jump from height (Walk > EndJump > Attack)): (-0.66, 15.51, 57.15) → (-5.57, 15.51, 50.84) → (5.17, 0, 31.13) → (1.46, 0.11, 4.13); Δy -15.40 m, spawn→dừng 53.1 m, dừng→người chơi 4.4 m (eye (0, 2.18, 0)).
- **M6-K2** `JumpMapHouse/House 0 (2)` (Jump from height (Walk > EndJump > Attack)): (-1.01, 13.36, 39.19) → (-1.42, 13.36, 20.94) → (-4.09, 0.17, 20.75) → (-1.95, 0.15, 5.48); Δy -13.22 m, spawn→dừng 33.7 m, dừng→người chơi 5.2 m (eye (0, 2.58, 0.71)).
- **M7-K2** `JumpMapHouse/House 0 (4)` (Jump from height (Walk > EndJump > Attack)): (13.76, 11.43, 38.63) → (9.19, 11.43, 40.14) → (6.59, -0.08, 39.65) → (-1.13, 0, 3.64); Δy -11.43 m, spawn→dừng 38 m, dừng→người chơi 3.8 m (eye (0, 2.18, 0)).

### 6.1b. Fall của Dog (StartJump, đoán) / Fence / Jumper

- **M6-K2** `DogMapHouse/House 1` (Dog with StartJump (assumed order)): (6.26, 13.36, 35.95) → (6.26, 13.36, 21.73) → (3.06, -0.05, 5.58); Δy -13.41 m, spawn→dừng 30.5 m, dừng→người chơi 5.8 m (eye (0, 2.58, 0.71)).
- **M7-K1** `DogMapHouse/House 0 (2)` (Dog with StartJump (assumed order)): (-21.21, 9.27, 40.25) → (-17.64, 9.27, 44.61) → (-1.69, 0, 3.67); Δy -9.27 m, spawn→dừng 41.5 m, dừng→người chơi 4 m (eye (0, 2.18, 0)).
- **M7-K2** `DogMapHouse/House 0 (2)` (Dog with StartJump (assumed order)): (-15.28, 9.23, 45.96) → (-2.59, 9.23, 42.36) → (-1.88, 0, 3.68); Δy -9.23 m, spawn→dừng 44.4 m, dừng→người chơi 4.1 m (eye (0, 2.18, 0)).
- **M7-K3** `DogMapHouse/House 0 (2)` (Dog with StartJump (assumed order)): (20.27, 9.21, 43.50) → (-2.88, 9.21, 37.85) → (-1.88, 0, -3.62); Δy -9.21 m, spawn→dừng 52.1 m, dừng→người chơi 5.1 m (eye (0, 2.18, -8.36)).
- **M5-K2** `DogMapHouse/House 0 (3)` (Dog with StartJump (assumed order)): (10.31, 7.13, 25.83) → (7.22, 7.13, 25.46) → (0.89, 0, 5.54); Δy -7.13 m, spawn→dừng 22.4 m, dừng→người chơi 5.6 m (eye (0, 2.18, 0)).

### 6.2. Climb từ dưới lên (spawn thấp hơn đích ≥ 1.5 m, không phải sewer)

- **M2-K3** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (-4.25, -4.78, 14.20) → (-1.12, -3.39, 7.93) → (-1.97, -2.40, 2); Δy 2.38 m, spawn→dừng 12.4 m, dừng→người chơi 4.5 m (eye (0, 0.18, -2)).
- **M2-K3** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (-3.81, -4.77, 13.48) → (-0.42, -3.39, 7.91) → (-0.89, -2.41, 2.02); Δy 2.36 m, spawn→dừng 11.8 m, dừng→người chơi 4.1 m (eye (0, 0.18, -2)).
- **M2-K3** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (-2.99, -4.79, 13.84) → (0.89, -3.40, 7.90) → (2.03, -2.46, 2.02); Δy 2.33 m, spawn→dừng 12.8 m, dừng→người chơi 4.5 m (eye (0, 0.18, -2)).

### 6.3. Climb lên mái/tường (Licker, Jumper, Stinger/Revenant `JumpKingPoints`; thứ tự route là đoán)

- **M1-K1** `LickerHouse/House 0` (Licker (BotDestination1 > 2 > AttackPointLick, assumed order)): (-1.69, 0.02, 61.97) → (-9.73, 11.20, 44.80) → (-9.53, 11.12, 48.09) → (1.24, 1.71, 18.52); Δy 1.69 m, spawn→dừng 43.5 m, dừng→người chơi 18.6 m (eye (0, 2.18, 0)).
- **M5-K1** `LickerHouse/House 0` (Licker (BotDestination1 > 2 > AttackPointLick, assumed order)): (-4.75, 0.02, 61.35) → (-6.59, 9.93, 38.55) → (0.31, 9.96, 38.23) → (-9.98, 7.14, 19.29); Δy 7.12 m, spawn→dừng 42.4 m, dừng→người chơi 19.4 m (eye (0, 2.18, 2.62)).
- **M2-K3** `LickerHouse/House 0` (Licker (BotDestination1 > 2 > AttackPointLick, assumed order)): (-11.67, -7.38, 54.46) → (-11.57, -5.15, 46.85) → (2.35, -5.92, 46.43) → (-12.99, 3.75, 26.17); Δy 11.13 m, spawn→dừng 28.3 m, dừng→người chơi 31 m (eye (0, 0.18, -2)).
- **M7-K2** `RevenantMapHouse/House 1` (Revenant Ambush > JumpKing (assumed order)): (13.35, 0, 46.59) → (6.28, 0, 22.74) → (10.90, 9, 8.81); Δy 9 m, spawn→dừng 37.9 m, dừng→người chơi 14 m (eye (0, 2.18, 0)).
- **M1-K3** `StingerMapHouse/House 1` (Stinger Ambush > JumpKing (assumed order)): (-9.40, 0, 53.70) → (1.15, 0, 7.09) → (-10, 9, 13.67); Δy 9 m, spawn→dừng 40 m, dừng→người chơi 16.9 m (eye (0, 2.18, 0)).

### 6.4. Cầu thang / dốc (≥ 3 điểm liên tiếp y đổi dần)

Chỉ route có thứ tự chắc chắn (không tính Licker/Jumper/Stinger Ambush đoán).

- **M4-K2** `ZomMapHouse/30mHouse` (Walk (normal, 50 m ring)): (4.70, 1.55, 33.37) → (2.63, 0.35, 15.10) → (3.15, 0.07, 3.95); Δy -1.48 m, spawn→dừng 29.4 m, dừng→người chơi 5.1 m (eye (0, 2.18, 0)).
- **M4-K1** `ZomMapHouse/House 1` (Walk (normal, 50 m ring)): (16.10, -1.24, 46.29) → (3.33, -0.46, 13.48) → (1.83, 0, 4.06); Δy 1.24 m, spawn→dừng 44.6 m, dừng→người chơi 4.5 m (eye (0, 2.18, 0)).
- **M2-K3** `BigHandHouse/House 1` (BigHand (chains of BotDestination)): (1.91, -7.38, 56.85) → (2.27, -6.86, 27.73) → (2.31, -6.38, 19.54) → (1.87, -4.80, 12.61) → (2.78, -2.48, 2.63); Δy 4.90 m, spawn→dừng 54.2 m, dừng→người chơi 5.4 m (eye (0, 0.18, -2)).
- **M4-K1** `ZomMapHouse/House 1` (Walk (normal, 50 m ring)): (17.22, -1.14, 46.51) → (3.69, -0.61, 13.47) → (1.83, 0, 4.05); Δy 1.14 m, spawn→dừng 45.2 m, dừng→người chơi 4.5 m (eye (0, 2.18, 0)).

### 6.5. Sewer / hố thấp hơn sàn turret (đoán)

Không có marker; chỉ là spawn nằm thấp hơn sàn turret ≥ 1.5 m và phải leo lên điểm dừng.

- **M2-K2** `ZomMapHouse/House 1` (Walk (horde / normal)): (-15.29, -6.27, 19.86) → (-0.90, -0.06, 5.85) → (-1.95, -0.06, 4.07); Δy 6.21 m, spawn→dừng 20.7 m, dừng→người chơi 4.5 m (eye (0, 2.18, 0)).
- **M2-K1** `NormalOgreHouse/House 1` (Ogre): (3.89, -5.95, 41.57) → (3.80, -0.03, 9.76); Δy 5.92 m, spawn→dừng 31.8 m, dừng→người chơi 10.5 m (eye (0, 2.18, 0)).
- **M2-K3** `DogMapHouse/House 0` (Dog (rush)): (-11.07, -7.38, 51.82) → (-2.40, -2.40, 3.16); Δy 4.98 m, spawn→dừng 49.4 m, dừng→người chơi 5.7 m (eye (0, 0.18, -2)).
- **M1-K3** `ZomMapHouse/House 1` (Walk (horde / normal)): (-12.86, -3.17, 5.84) → (-6, -0.02, 15.89) → (-1.82, 0.08, 3.37); Δy 3.25 m, spawn→dừng 11.3 m, dừng→người chơi 3.8 m (eye (0, 2.18, 0)).
- **M1-K2** `ZomMapHouse/House 1` (Walk (horde / normal)): (-4.62, -3.38, 11.97) → (-1.17, -0.34, 13.56) → (-0.94, -0.34, 3.91); Δy 3.04 m, spawn→dừng 8.9 m, dừng→người chơi 4 m (eye (0, 2.18, 0)).

### 6.6. Crawl (bò từ gầm xe)

- **M3-K3** `CrawlMapHouse/House 0` (Crawl from under cars): (-3.72, 0.02, 44.16) → (-4.26, 0.02, 37.99) → (-0.86, 0.01, 4.62); Δy -0.02 m, spawn→dừng 39.6 m, dừng→người chơi 4.7 m (eye (0, 2.18, 0)).
- **M2-K1** `CrawlMapHouse/House 0` (Crawl from under cars): (10.57, 0.03, 39.37) → (5.79, -0.02, 33.65) → (1.53, -0.05, 4.09); Δy -0.09 m, spawn→dừng 36.4 m, dừng→người chơi 4.4 m (eye (0, 2.18, 0)).
- **M1-K3** `CrawlMapHouse/House 1` (Crawl from under cars): (0, 0.01, 39.90) → (-2.62, -0.03, 13.61) → (0.77, 0.10, 4.99); Δy 0.09 m, spawn→dừng 34.9 m, dừng→người chơi 5 m (eye (0, 2.18, 0)).
- **M2-K3** `CrawlMapHouse/House 1` (Crawl from under cars): (-11.28, -7.38, 34.56) → (-7.25, -7.38, 34.03) → (-1.18, -2.42, 2.10); Δy 4.96 m, spawn→dừng 34 m, dừng→người chơi 4.3 m (eye (0, 0.18, -2)).
- **M7-K1** `CrawlMapHouse/House 0 (3)` (Crawl from under cars): (1.55, -0.05, 37.85) → (2.47, -0.05, 29.47) → (-1.21, -0.03, 4.21); Δy 0.01 m, spawn→dừng 33.8 m, dừng→người chơi 4.4 m (eye (0, 2.18, 0)).

### 6.7. Eater (SpawnPointsEatCorpse1/2, đi tiếp BotDestinations > AttackPoints)

- **M1-K2** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (-3.22, -0.33, 7.81) → (4.42, -0.31, 13.36) → (0.81, -0.34, 3.14); Δy -0.01 m, spawn→dừng 6.2 m, dừng→người chơi 3.2 m (eye (0, 2.18, 0)).
- **M2-K2** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (3.27, -0.08, 7.93) → (-0.78, -0.07, 7.42) → (-0.75, -0.08, 4.03); Δy 0 m, spawn→dừng 5.6 m, dừng→người chơi 4.1 m (eye (0, 2.18, 0)).
- **M3-K1** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (0.56, 0.02, 10.16) → (-0.75, 0.02, 7.45) → (-0.81, 0.02, 4.04); Δy 0 m, spawn→dừng 6.3 m, dừng→người chơi 4.1 m (eye (0, 2.18, 0)).
- **M3-K3** `ZomMapHouse/House 1` (Eater (AnXac / XacChet)): (2.54, 0.01, 9.86) → (-0.78, 0.01, 8.12) → (-0.90, 0.01, 4.06); Δy 0 m, spawn→dừng 6.8 m, dừng→người chơi 4.2 m (eye (0, 2.18, 0)).
- **M5-K1** `ZomMapHouseTut/House 1` (Eater (AnXac / XacChet)): (3.45, 0.02, 12.33) → (-0.56, 0.02, 11.34) → (-1.35, 0.02, 5.39); Δy 0 m, spawn→dừng 8.4 m, dừng→người chơi 3.1 m (eye (0, 2.18, 2.62)).

### 6.8. Idle (SpawnPointsIdle: đứng yên/đi lững thững)

- **M5-K2** `ZomMapHouse/House 1` (Idle / IdleWalk / DiLungThung): (-5.49, 0.01, 25.19) → (-1.09, 0, 9.20) → (-0.57, 0.02, 5.28); Δy 0.01 m, spawn→dừng 20.5 m, dừng→người chơi 5.3 m (eye (0, 2.18, 0)).
- **M2-K3** `ZomMapHouse/House 1` (Idle / IdleWalk / DiLungThung): (-3.70, -7.37, 22.81) → (-0.60, -2.75, 7.17) → (-0.89, -2.41, 2.02); Δy 4.96 m, spawn→dừng 21 m, dừng→người chơi 4.1 m (eye (0, 0.18, -2)).
- **M6-K1** `ZomMapHouse/House 1` (Idle / IdleWalk / DiLungThung): (-4.47, 0.04, 20.22) → (-4.66, 0.01, 16.40) → (-1.36, 0.01, 4.41); Δy -0.03 m, spawn→dừng 16.1 m, dừng→người chơi 4.6 m (eye (0, 1.80, 0.02)).
- **M1-K3** `ZomMapHouse/House 1` (Idle / IdleWalk / DiLungThung): (-8.68, 0.03, 18.49) → (-8.40, -0.03, 12.64) → (-2.48, -0.02, 4.69); Δy -0.05 m, spawn→dừng 15.1 m, dừng→người chơi 5.3 m (eye (0, 2.18, 0)).
- **M1-K1** `ZomMapHouse/House 1` (Idle / IdleWalk / DiLungThung): (-9.04, -0.01, 17.34) → (-4.14, -0.01, 12.96) → (-0.95, 0.02, 3.98); Δy 0.04 m, spawn→dừng 15.6 m, dừng→người chơi 4.1 m (eye (0, 2.18, 0)).

### 6.9. Stinger / Revenant Ambush > JumpKing (HidePoints rồi `JumpKingPoints` trên cao, thứ tự đoán)

- **M5-K1** `StingerMapHouse/House 1` (Stinger Ambush > JumpKing (assumed order)): (14.77, 0.70, 24.02) → (14.93, 0.70, 24.02) → (9.29, 9.73, 25.40); Δy 9.03 m, spawn→dừng 5.7 m, dừng→người chơi 24.6 m (eye (0, 2.18, 2.62)).
- **M7-K2** `RevenantMapHouse/House 1` (Revenant Ambush > JumpKing (assumed order)): (13.35, 0, 46.59) → (6.28, 0, 22.74) → (10.90, 9, 8.81); Δy 9 m, spawn→dừng 37.9 m, dừng→người chơi 14 m (eye (0, 2.18, 0)).
- **M1-K3** `StingerMapHouse/House 1` (Stinger Ambush > JumpKing (assumed order)): (-9.40, 0, 53.70) → (1.15, 0, 7.09) → (-10, 9, 13.67); Δy 9 m, spawn→dừng 40 m, dừng→người chơi 16.9 m (eye (0, 2.18, 0)).
- **M7-K3** `RevenantMapHouse/House 1` (Revenant Ambush > JumpKing (assumed order)): (13.35, 0, 39.29) → (6.28, 0, 15.44) → (10.90, 9, 1.51); Δy 9 m, spawn→dừng 37.9 m, dừng→người chơi 14.7 m (eye (0, 2.18, -8.36)).
- **M2-K1** `StingerMapHouse/House 1` (Stinger Ambush > JumpKing (assumed order)): (-27.15, -0.05, 29.04) → (14.75, -0.03, 22.34) → (-18.28, 8.85, 23.68); Δy 8.90 m, spawn→dừng 10.4 m, dừng→người chơi 29.9 m (eye (0, 2.18, 0)).

### 6.10. Stinger đứng bắn (SpawnPoints > AttackPoints)

- **M2-K3** `StingerMapHouse/House 1` (Stinger (ranged, MoveType 2)): (-2.29, -7.38, 59.30) → (-0.49, -3.62, 8.38); Δy 3.76 m, spawn→dừng 51 m, dừng→người chơi 10.4 m (eye (0, 0.18, -2)).
- **M6-K3** `StingerMapHouse/House 1` (Stinger (ranged, MoveType 2)): (16.01, 0.01, 60.41) → (5.84, 0.03, 12.46); Δy 0.03 m, spawn→dừng 49 m, dừng→người chơi 13.8 m (eye (0, 2.18, 0)).
- **M3-K3** `StingerMapHouse/House 1` (Stinger (ranged, MoveType 2)): (5.75, 0.01, 55.47) → (2.51, 0.01, 8.45); Δy 0 m, spawn→dừng 47.1 m, dừng→người chơi 8.8 m (eye (0, 2.18, 0)).

### 6.11. Dog (SpawnPoint > AttackPoints)

- **M5-K1** `DogMapHouse/House 0 (4)` (Dog (rush)): (13.76, 4.36, 14.64) → (0.81, 0.02, 5.53); Δy -4.34 m, spawn→dừng 15.8 m, dừng→người chơi 3 m (eye (0, 2.18, 2.62)).
- **M7-K1** `DogMapHouse/House 0` (Dog (rush)): (-17.29, 0.08, 38.91) → (-0.94, 0, 3.69); Δy -0.08 m, spawn→dừng 38.8 m, dừng→người chơi 3.8 m (eye (0, 2.18, 0)).
- **M7-K2** `DogMapHouse/House 0 (2)` (Dog (rush)): (-15.28, 9.23, 44.86) → (-1.39, 0, 3.68); Δy -9.23 m, spawn→dừng 43.5 m, dừng→người chơi 3.9 m (eye (0, 2.18, 0)).

### 6.12. Floater EntryRoute (bay vào, đoán)

- **M5-K3** `FloaterMapHouse/House 1` (Floater EntryRoute (flies in)): (-3.54, 0.23, 34.31) → (-1.86, 0, 11.29); Δy -0.23 m, spawn→dừng 23.1 m, dừng→người chơi 11.4 m (eye (0, 2.18, 0)).
- **M5-K3** `FloaterMapHouse/House 1` (Floater EntryRoute (flies in)): (-1.45, 0, 24.71) → (-0.01, 0.20, 6.26); Δy 0.20 m, spawn→dừng 18.5 m, dừng→người chơi 6.3 m (eye (0, 2.18, 0)).
- **M5-K3** `FloaterMapHouse/House 1` (Floater EntryRoute (flies in)): (-13.15, 0.08, 24.55) → (-1.86, 0, 11.29); Δy -0.08 m, spawn→dừng 17.4 m, dừng→người chơi 11.4 m (eye (0, 2.18, 0)).

## 7. Map nhiều địa hình nhất

Điểm = tổng điểm spawn riêng biệt có Fall + Climb (dưới lên, mái/tường) + Stairs + Pit + Fence. "Đa dạng" = số nhóm địa hình khác nhau có mặt trong {Fall, Climb dưới lên, Climb mái/tường, Stairs, Pit, Fence, HidePoints, Ladder node}.

| Hạng | Scene | Điểm | Đa dạng | Fall | Dưới lên | Mái/tường | Stairs | Pit | Fence |
|---|---|---|---|---|---|---|---|---|---|
| 1 | M2-K3 `wwz02_s3` | 71 | 5 | 8 | 3 | 0 | 1 | 59 | 0 |
| 2 | M7-K3 `wwz07_s3` | 69 | 4 | 60 | 0 | 9 | 0 | 0 | 0 |
| 3 | M7-K2 `wwz07_s2` | 57 | 4 | 48 | 0 | 9 | 0 | 0 | 0 |
| 4 | M7-K1 `wwz07_s1` | 55 | 4 | 44 | 0 | 11 | 0 | 0 | 0 |
| 5 | M6-K2 `wwz06_s2` | 35 | 3 | 30 | 0 | 5 | 0 | 0 | 0 |
| 6 | M5-K1 `wwz05_s1` | 29 | 4 | 21 | 0 | 8 | 0 | 0 | 0 |
| 7 | M5-K2 `wwz05_s2` | 23 | 3 | 19 | 0 | 4 | 0 | 0 | 0 |
| 8 | M1-K1 `wwz01_s1` | 22 | 6 | 9 | 0 | 4 | 0 | 5 | 4 |
| 9 | M6-K1 `wwz06_s1` | 20 | 3 | 9 | 0 | 11 | 0 | 0 | 0 |
| 10 | M2-K1 `wwz02_s1` | 17 | 4 | 7 | 0 | 2 | 0 | 8 | 0 |
| 11 | M2-K2 `wwz02_s2` | 17 | 4 | 8 | 0 | 4 | 0 | 5 | 0 |
| 12 | M5-K3 `wwz05_s3` | 16 | 4 | 11 | 0 | 5 | 0 | 0 | 0 |
| 13 | M1-K2 `wwz01_s2` | 15 | 5 | 6 | 0 | 3 | 0 | 6 | 0 |
| 14 | M6-K3 `wwz06_s3` | 15 | 3 | 9 | 0 | 6 | 0 | 0 | 0 |
| 15 | M1-K3 `wwz01_s3` | 12 | 4 | 5 | 0 | 3 | 0 | 4 | 0 |
| 16 | M8-K1 `wwz08_s1` | 10 | 3 | 8 | 0 | 2 | 0 | 0 | 0 |
| 17 | M3-K3 `wwz03_s3` | 5 | 4 | 1 | 0 | 4 | 0 | 0 | 0 |
| 18 | M3-K1 `wwz03_s1` | 4 | 3 | 0 | 0 | 4 | 0 | 0 | 0 |
| 19 | M3-K2 `wwz03_s2` | 4 | 3 | 0 | 0 | 4 | 0 | 0 | 0 |
| 20 | M8-K2 `wwz08_s2` | 4 | 3 | 2 | 0 | 2 | 0 | 0 | 0 |
| 21 | M4-K3 `wwz04_s3` | 3 | 2 | 0 | 0 | 0 | 0 | 3 | 0 |
| 22 | M8-K3 `wwz08_s3` | 3 | 1 | 0 | 0 | 0 | 0 | 3 | 0 |
| 23 | M4-K1 `wwz04_s1` | 2 | 2 | 0 | 0 | 0 | 2 | 0 | 0 |
| 24 | M4-K2 `wwz04_s2` | 1 | 2 | 0 | 0 | 0 | 1 | 0 | 0 |

Gộp 3 khu của mỗi map:

| Hạng | Map | Điểm | Fall | Dưới lên | Mái/tường | Stairs | Pit | Fence | HidePoints | Ladder/Stair node |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Map 7 | 181 | 152 | 0 | 29 | 0 | 0 | 0 | 12 | 31 |
| 2 | Map 2 | 105 | 23 | 3 | 6 | 1 | 72 | 0 | 9 | 0 |
| 3 | Map 6 | 70 | 48 | 0 | 22 | 0 | 0 | 0 | 10 | 0 |
| 4 | Map 5 | 68 | 51 | 0 | 17 | 0 | 0 | 0 | 11 | 4 |
| 5 | Map 1 | 49 | 20 | 0 | 10 | 0 | 15 | 4 | 9 | 2 |
| 6 | Map 8 | 17 | 10 | 0 | 4 | 0 | 3 | 0 | 6 | 0 |
| 7 | Map 3 | 13 | 1 | 0 | 12 | 0 | 0 | 0 | 12 | 6 |
| 8 | Map 4 | 6 | 0 | 0 | 0 | 3 | 3 | 0 | 0 | 6 |

Nhiều địa hình nhất theo điểm: **Map 7** (181), tiếp theo Map 2 (105) và Map 6 (70). Ít nhất: Map 4 (6). Theo scene đơn lẻ: `wwz02_s3` (71).

## 8. MapConfigBehaviour: cấu hình thêm cho zombie

- Trường serialize của component: `AllPoints`, `AllPointLists`, `AllHouses`, `DrawGizmos`, `ShowLabel`, `DrawLineLink`, `DrawPoints`, `DrawListPoints`, `DrawHouses`, `PointsAreSelectable`, `PointsSize`. Ngoài `AllPoints`, `AllPointLists`, `AllHouses` chỉ có cờ vẽ gizmo (`DrawGizmos`, `ShowLabel`, `DrawLineLink`, `DrawPoints`, `DrawListPoints`, `DrawHouses`, `PointsAreSelectable`, `PointsSize`) và `HideGizmos` ở từng danh sách nhà. KHÔNG có số điểm tối thiểu, KHÔNG có `DropPositions` trong scene (`MapConfig.DropPositions` nằm trong dữ liệu cấu hình `StreamingAssets/battle_data.bytes`, chưa giải mã ở đây).
- `MapHouseData.ToMapHouse()` đóng gói mỗi nhà thành `PointsData` (điểm có tên trong `Points/`, ví dụ `AttackPoint`, `Bot0`) và `ListPointsData` (các list trong `ListPoints/`). Runtime gọi theo tên list nên tên list chính là "hợp đồng" với BotStats.
- `AllPoints` / `AllPointLists` (điểm chung của map): M1-K1: AllPoints 3, AllPointLists 2; M1-K2: AllPoints 3, AllPointLists 1; M1-K3: AllPoints 3, AllPointLists 2; M2-K1: AllPoints 3, AllPointLists 2; M2-K2: AllPoints 3, AllPointLists 2; M2-K3: AllPoints 3, AllPointLists 2; M3-K1: AllPoints 3, AllPointLists 2; M3-K2: AllPoints 3, AllPointLists 2; M3-K3: AllPoints 3, AllPointLists 2; M4-K1: AllPoints 3, AllPointLists 2; M4-K2: AllPoints 3, AllPointLists 2; M4-K3: AllPoints 3, AllPointLists 2; M5-K1: AllPoints 3, AllPointLists 3; M5-K2: AllPoints 3, AllPointLists 2; M5-K3: AllPoints 3, AllPointLists 2; M6-K1: AllPoints 3, AllPointLists 2; M6-K2: AllPoints 3, AllPointLists 2; M6-K3: AllPoints 3, AllPointLists 2; M7-K1: AllPoints 3, AllPointLists 2; M7-K2: AllPoints 3, AllPointLists 2; M7-K3: AllPoints 3, AllPointLists 2; M8-K1: AllPoints 3, AllPointLists 2; M8-K2: AllPoints 3, AllPointLists 2; M8-K3: AllPoints 3, AllPointLists 2.

Danh sách nhà trong scene:

| Danh sách nhà | Số scene có |
|---|---|
| `ZomMapHouse` | 24/24 |
| `BigHandHouse` | 20/24 |
| `CrawlMapHouse` | 20/24 |
| `JumpMapHouse` | 20/24 |
| `StingerMapHouse` | 20/24 |
| `LickerHouse` | 17/24 |
| `BarrelStaticHouse` | 17/24 |
| `FloaterMapHouse` | 17/24 |
| `DogMapHouse` | 16/24 |
| `NormalOgreHouse` | 15/24 |
| `PVEMapHouses1 (inactive)` | 12/24 |
| `PVEMapHouses2 (inactive)` | 12/24 |
| `PVEMapHouses (inactive)` | 12/24 |
| `KillMeHouse` | 9/24 |
| `RevenantMapHouse` | 6/24 |
| `ThrowerHouse` | 5/24 |
| `HulkHouse` | 2/24 |
| `ThrowerMapHouse` | 1/24 |
| `FencesHouse` | 1/24 |
| `ZomMapHouseTut` | 1/24 |

Tên nhà / list chứa từ khoá (Climb, Fall, Jump, Crawl, Eat, Idle, Ambush, Crash, Jumper, Suicid, Stinger, Static...): 

| Từ khoá | Tên khớp (duy nhất) |
|---|---|
| bighand | `BigHandHouse` |
| bomb | `SpawnPointsBomber` |
| crawl | `CrawlMapHouse`, `BotDestinationsCrawl`, `SpawnPointCrawl` |
| dog | `DogMapHouse` |
| eat | `SpawnPointsEatCorpse1`, `SpawnPointsEatCorpse2`, `FireAttackPoints`, `PokeAttackPoints` |
| fence | `FencesHouse`, `FenceEnterRun`, `FenceTopClimb`, `FenceExitJump` |
| floater | `FloaterMapHouse` |
| hide | `HidePoints` |
| hulk | `HulkHouse` |
| idle | `SpawnPointsIdle` |
| jump | `JumpMapHouse`, `BotDestinationsEndJump`, `JumpKingPoints`, `AttackPointJumpClaw`, `AttackJumpPoint`, `SpawnPointJump`, `BotDestinationsJump`, `StartJump` |
| killme | `KillMeHouse` |
| licker | `LickerHouse` |
| ogre | `NormalOgreHouse` |
| revenant | `RevenantMapHouse` |
| static | `BarrelStaticHouse` |
| stinger | `StingerMapHouse` |
| thrower | `ThrowerMapHouse`, `ThrowerHouse` |

Không có nhà/list tên `Climb`, `Fall`, `Ambush`, `Crasher`, `Suicid...`: hành vi leo, rơi, phục kích suy ra từ list con (`FenceTopClimb`, `BotDestinationsEndJump`, `HidePoints`, `JumpKingPoints`, `StartJump`...) và từ `BotStats[].CustomAttributes.Behaviour` (ChetDiSongLai, XacChet, AnXac, DungYen, DiLungThung, VuaDiVuaDung, Licker, Jumper) trong `wwz_gameplay.json`.

### 8.1. Node tên gợi ý địa hình trong scene (Ladder / Stair / Ramp / Tunnel ...; không tính Tunnel_Pillar)

| Scene | Số node | Tên | Vài toạ độ (cách người chơi H) |
|---|---|---|---|
| M1-K1 | 1 | Asset_Stair x1 | (-4.37, 1.39, 21.71) (22.1 m) |
| M1-K2 | 1 | Asset_Stair_001 x1 | (-11.72, 5.10, 14.45) (18.6 m) |
| M3-K1 | 2 | Core_Stair_01. x1, Core_Stair_01.002 x1 | (7.42, 0.16, 10.67) (13 m) (-21.35, 0.39, 10.55) (23.8 m) |
| M3-K2 | 1 | Core_Stair_01.002 x1 | (-7.64, 0.16, 29.56) (30.5 m) |
| M3-K3 | 3 | Core_Stair_01.002 x3 | (-7.01, 0.16, 11.01) (13.1 m) (13.57, 0.16, -2.89) (13.9 m) (10.75, 0.16, -3.66) (11.4 m) |
| M4-K1 | 2 | Tunnel x1, Stair x1 | (12.04, 3.46, 69.39) (70.4 m) (25.13, -0.74, 10.71) (27.3 m) |
| M4-K2 | 1 | Tunnel x1 | (24.91, 4.90, 18.67) (31.1 m) |
| M4-K3 | 3 | Stair x2, Tunnel x1 | (-1.13, 4.78, 55.98) (56 m) (14.01, -0.17, 9.38) (16.9 m) (14.01, -0.11, 24.89) (28.6 m) |
| M5-K1 | 3 | Trans_Ladder_building_far. x1, Assets_Ladder_building_far x1, Assets_ladder x1 | (-7.96, 25.97, 95.12) (92.8 m) (-7.96, 8.24, 95.35) (93.1 m) (-1.16, 4.78, 87.37) (84.8 m) |
| M5-K3 | 1 | Assets_ladder x1 | (30.65, 4.78, 84.74) (90.1 m) |
| M7-K1 | 15 | Ladder1 x8, Ladder x7 | (7.35, 1.89, 19.88) (21.2 m) (7.35, 1.89, 27.86) (28.8 m) (27.22, 3.48, 7.80) (28.3 m) |
| M7-K2 | 4 | Ladder x4 | (-8.46, 1.28, 18.50) (20.3 m) (8.75, 3.55, 5.57) (10.4 m) (9.58, 3.55, 30.67) (32.1 m) |
| M7-K3 | 12 | Ladder1 x7, Ladder x5 | (-10.89, 3.61, 13.41) (24.3 m) (-17.98, 12.08, 42.68) (54.1 m) (-17.98, 7.76, 42.68) (54.1 m) |

## 9. Điều chưa chắc / giới hạn

1. **Thứ tự route đoán**: chỉ Zom (`BotDestinations;AttackPoints`), Jump (`BotDestinationsWalk;BotDestinationsEndJump;AttackPoints`) và Crawl (`BotDestinationsCrawl;AttackPoints`) có `OverrideRouteAttackRoute` xác nhận trong `wwz_gameplay.json`; BigHand/Dog/Ogre/Stinger dùng chuỗi tối thiểu theo Studio. Licker (BotDestination1 > 2 > AttackPointLick), Jumper (BotDestination1 > AttackPointJumpClaw > AttackJumpPoint), Fence (EnterRun > TopClimb > ExitJump), Stinger/Revenant (HidePoints > JumpKingPoints), Dog `StartJump`, Floater `EntryRoute_N`, Thrower (Punch/Throw), Revenant special attack là suy từ tên list và `BFChooseDestination.cs` / `BFAttackJumpClaw.cs`; cần xác nhận bằng prefab bot + behaviour tree nếu muốn dựng đúng. Các route này được ghi "(assumed order)" trong JSON và không tính vào cột Stairs.
2. **Một đường / một điểm spawn là quy ước của Studio** (ghép trái-trái theo hướng nhìn turret). WWZ chọn ngẫu nhiên một điểm mỗi list rồi đi NavMesh, nên đường thật có thể chéo nhau. Số "điểm spawn riêng biệt" ở các bảng là số điểm trong scene, KHÔNG phải tần suất zombie xuất hiện (tần suất nằm ở `FightRounds[].BotStatConfig`, không phải scene).
3. **Chọn nhà theo bot**: `OverrideHouseIndex = 0` với bot Zom (StatId 1-11, 16-20, 24) nghĩa là chỉ nhà index 0 của `ZomMapHouse`; JumpMapHouse/CrawlMapHouse/BigHandHouse/StingerMapHouse dùng `-1` (ngẫu nhiên giữa các nhà). Báo cáo này liệt kê MỌI nhà của loại đó (kể cả `30mHouse`, `50mHouse`, `Big Hand House` trong `ZomMapHouse` của M4/M8-K3), nên các tổng số Zom cao hơn số điểm thực sự được chọn.
4. **Fall = cú nhảy thật**: `BotDestinationsEndJump` là điểm đáp, quỹ đạo nhảy do `BFMoveJump` (animation/duration trong prefab bot) quyết định, không có trong scene; độ cao rơi lấy từ y của hai list (Walk trên mái, EndJump dưới đường). Y của điểm là y viết tay, NavMesh thật có thể lệch vài chục cm.
5. **Sewer**: không có marker, chỉ suy từ y thấp hơn sàn turret ≥ 1.5 m rồi phải leo lên; có thể là hầm/trũng thật hoặc chỉ là tầng thấp của map.
6. **Cấu hình xuất (`battle_data.bytes`)**: `MapConfigBehaviour.LoadConfig` sinh `MapConfig.AllHouses/AllPoints/AllListPoints` và kho cấu hình có thể lưu bản xuất (`ExportMapConfig.cs`); chưa kiểm tra bản xuất có khác scene hay không, nên coi scene là nguồn dữ liệu và `DropPositions` (vị trí thả booster) là chưa biết.
7. **Người chơi**: lấy `TurretIndex0` + `GunSpawnPoint` của `Turret<N>` (N theo `MAP_TURRET` của Studio) + camera `LocalPlayer`. Ở M2-K3 turret ở (0, -2, -2); M5-K1 z = 2.62; M6-K1 y = 1.80; M6-K2 y = 2.58, z = 0.71; M7-K3 z = -8.36; còn lại (0, 2.18, 0). Scene có nhiều `TurretSpawnPointObject` được ghi trong JSON (`turrets`), nhưng mọi `FightLevel.TurretIndex` = 0.
8. **Stairs**: ngưỡng ≥ 3 điểm liên tiếp cùng chiều; đường chỉ có 2-5 điểm nên cầu thang thật ngắn (≤ 2 bậc) không bị bắt. Các node `Asset_Stair`, `Core_Stair_01`, `Stair`, `Ladder` ở bảng 8.1 là gợi ý bổ sung, không chứng minh zombie đi qua.

## 10. Phụ lục: toàn bộ nhà theo scene

Mỗi nhà: danh sách `tên n [y min..max] d=khoảng cách ngang tới người chơi min-max`. Nhà inactive hiển thị "OFF". Toạ độ từng điểm có trong JSON (`scenes.<id>.houses[].lists.<list>.pts`).

### M1-K1 `wwz01_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `BigHandHouse` | House 1 | ON | BotDestination 11 [y 0..1.3] d=6-21; AttackPoints 3 [y 0..0] d=6-7; SpawnPoint 4 [y 0..0] d=27-55 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0.5..0.5] d=21-24; BotDestinationsCrawl 4 [y -0..-0] d=15-17; AttackPoints 4 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0] d=26-27; BotDestinationsCrawl 3 [y -0..-0] d=18-19; AttackPoints 3 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 11.1..11.1] d=48-48; BotDestinationsWalk 3 [y 11.1..11.1] d=50-52; BotDestinationsEndJump 3 [y 0.1..0.1] d=50-53; AttackPoints 9 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 4 [y 6.4..6.4] d=62-62; BotDestinationsWalk 4 [y 6.4..6.4] d=56-57; BotDestinationsEndJump 3 [y 0.1..0.1] d=54-56; AttackPoints 9 [y 0..0] d=4-5 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y -2.7..0.5] d=22-29; SpawnPoints(50m) 9 [y -0..0] d=44-56; SpawnPointsEatCorpse1 5 [y -0..0] d=11-12; SpawnPointsEatCorpse2 5 [y -0..0] d=12-13; SpawnPointsIdle 6 [y -0..-0] d=15-20; BotDestinations 12 [y -0..-0] d=10-14; AttackPoints 9 [y 0..0] d=4-6 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.1] d=13-25; HidePoints 3 [y 0..0.5] d=24-28; SpawnPoints 3 [y 0..0] d=27-54; JumpKingPoints 2 [y 9..9] d=14-17 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=59-62; BotDestination1 3 [y 6.5..11.2] d=31-58; BotDestination2 3 [y 5..11.1] d=19-49; AttackPointJumpClaw 4 [y 0.3..1.8] d=16-24; AttackPointLick 3 [y 1.5..6.7] d=19-29; AttackJumpPoint 3 [y 0..0] d=3-4 |
| `ThrowerMapHouse` | House 1 | ON | SpawnPoints 4 [y 0..0] d=27-55; PunchPoints 3 [y 0..0] d=11-12; ThrowPoints 3 [y 0..0] d=18-22 |
| `FencesHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=59-62; FenceEnterRun 1 [y -0..-0] d=33-33; FenceTopClimb 1 [y 1.7..1.7] d=33-33; FenceExitJump 1 [y 0..0] d=33-33; AttackPoints 9 [y 0..0] d=4-6 |
| `FencesHouse` | House 1 (1) | ON | SpawnPoint 2 [y 0..0] d=59-62; FenceEnterRun 1 [y -0..-0] d=26-26; FenceTopClimb 1 [y 2.6..2.6] d=26-26; FenceExitJump 1 [y -2.7..-2.7] d=25-25; AttackPoints 9 [y 0..0] d=4-6 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=11-23 |

### M1-K2 `wwz01_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y -0.3..-0.3] d=21-44; BotDestination 11 [y -0.3..-0.3] d=6-27; AttackPoints 3 [y -0.3..-0.2] d=7-8 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y -0.3..-0.3] d=14-19; HidePoints 3 [y -0.3..-0.3] d=15-27; SpawnPoints 3 [y -0.3..1.6] d=27-43; JumpKingPoints 2 [y 4.5..7.1] d=21-26 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y -2.1..-0.3] d=16-28; BotDestinationsCrawl 4 [y -0.3..-0.3] d=8-10; AttackPoints 4 [y -0.3..-0.3] d=5-6 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y -0.3..-0] d=20-29; BotDestinationsCrawl 3 [y -0.3..-0.3] d=8-12; AttackPoints 3 [y -0.3..-0.3] d=5-6 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 6.3..6.3] d=33-34; BotDestinationsWalk 3 [y 6.3..6.3] d=31-32; BotDestinationsEndJump 3 [y -0.3..-0.3] d=22-28; AttackPoints 9 [y -0.3..-0.3] d=4-5 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 4 [y 6.1..6.1] d=26-28; BotDestinationsWalk 4 [y 6.1..6.1] d=19-23; BotDestinationsEndJump 3 [y -0.3..-0.3] d=14-22; AttackPoints 9 [y -0.3..-0.3] d=5-7 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y -3.4..-0.3] d=13-28; SpawnPoints(50m) 9 [y -2.1..1.1] d=26-43; SpawnPointsEatCorpse1 5 [y -0.3..-0.3] d=8-9; SpawnPointsEatCorpse2 5 [y -0.3..-0.3] d=12-13; SpawnPointsIdle 6 [y -0.3..-0.3] d=10-20; BotDestinations 12 [y -0.3..-0.2] d=10-18; AttackPoints 9 [y -0.3..-0.3] d=3-4 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y -0.3..-0.3] d=45-47; BotDestination1 3 [y 1.2..2.4] d=32-41; BotDestination2 3 [y -0.3..-0.2] d=19-29; AttackPointJumpClaw 4 [y -0.3..1] d=15-20; AttackPointLick 3 [y -0.3..-0.3] d=14-15; AttackJumpPoint 3 [y 0..0] d=3-4 |

### M1-K3 `wwz01_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y -3.2..2.1] d=13-53; BotDestination 11 [y -0..0.6] d=10-45; AttackPoints 3 [y -0..0.1] d=5-6 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0.1..0.1] d=24-26; BotDestinationsCrawl 4 [y -0..-0] d=10-18; AttackPoints 4 [y 0..0.1] d=4-5 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y -0..0] d=29-40; BotDestinationsCrawl 3 [y -0..-0] d=14-24; AttackPoints 3 [y 0.1..0.1] d=5-6 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 15.5..15.5] d=55-57; BotDestinationsWalk 3 [y 15.5..15.5] d=51-54; BotDestinationsEndJump 3 [y -0..0] d=28-37; AttackPoints 9 [y 0.1..0.1] d=3-4 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 4 [y 6.1..6.1] d=28-29; BotDestinationsWalk 4 [y 6.3..6.3] d=21-22; BotDestinationsEndJump 3 [y -0.3..-0.3] d=22-24; AttackPoints 9 [y -0.3..-0.3] d=6-7 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=13-17; HidePoints 3 [y 0..0] d=7-28; SpawnPoints 3 [y 0..0.4] d=28-55; JumpKingPoints 2 [y 9..9] d=14-17 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y -3.2..2.1] d=13-51; SpawnPoints(50m) 9 [y 0..0.1] d=41-50; SpawnPointsEatCorpse1 5 [y -0..-0] d=16-17; SpawnPointsEatCorpse2 5 [y -0..-0] d=12-13; SpawnPointsIdle 6 [y -0..0] d=10-20; BotDestinations 12 [y -0..-0] d=9-17; AttackPoints 9 [y -0..0.1] d=3-5 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | Big Hand House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=51-55; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=5-7 |

### M2-K1 `wwz02_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y -0..-0] d=11-18 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y -4.7..-0] d=41-56; BotDestination 11 [y -0.1..0] d=10-30; AttackPoints 3 [y -0.1..-0.1] d=5-6 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=40-41; BotDestinationsCrawl 2 [y -0..-0] d=34-35; AttackPoints 3 [y -0.1..-0.1] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y -0..-0] d=19-20; BotDestinationsCrawl 2 [y -0..-0] d=19-19; AttackPoints 3 [y -0.1..-0.1] d=4-4 |
| `CrawlMapHouse` | House 2 | ON | SpawnPoint 2 [y -0..-0] d=24-25; BotDestinationsCrawl 2 [y -0..-0] d=23-24; AttackPoints 3 [y -0.1..-0.1] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 8 [y -0..-0] d=50-58; AttackPoints 9 [y -0..-0] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 5 [y -4.6..0] d=26-44; BotDestination 15 [y -0..0] d=11-26; AttackPoints 3 [y -0..-0] d=9-12 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y -0..-0] d=8-14 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 6.7..6.9] d=52-54; BotDestinationsWalk 1 [y 6.6..6.6] d=48-48; BotDestinationsEndJump 2 [y 0..0.1] d=44-44; AttackPoints 3 [y -0..-0] d=4-4 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 2 [y 6.2..6.2] d=43-44; BotDestinationsWalk 1 [y 6.2..6.2] d=37-37; BotDestinationsEndJump 2 [y -0..-0] d=35-36; AttackPoints 3 [y -0..-0] d=4-4 |
| `JumpMapHouse` | House 2 | ON | SpawnPoint 2 [y 6.2..6.2] d=38-39; BotDestinationsWalk 1 [y 6.2..6.2] d=32-32; BotDestinationsEndJump 2 [y -0..-0] d=30-31; AttackPoints 3 [y -0..-0] d=4-4 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y -4.2..6.8] d=40-52; BotDestination1 3 [y -0..0] d=17-29; BotDestination2 3 [y -0..-0] d=20-30; AttackPointLick 3 [y -0..2.1] d=11-17; AttackPointJumpClaw 2 [y -0..-0] d=13-13; AttackJumpPoint 2 [y -0..0] d=6-6 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 3 [y -6..-0] d=42-57; ShowCasePoints 2 [y -0..-0] d=17-20; AttackPoints 3 [y -0..-0] d=10-11 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 3 [y -5.3..-0] d=40-54; JumpKingPoints 2 [y 8.2..8.8] d=30-38; AttackPoints 3 [y -0.1..-0] d=10-11; HidePoints 3 [y -0..-0] d=27-27 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 8 [y -0.1..-0] d=22-26; SpawnPoints(50m) 9 [y -3.8..-0] d=37-52; SpawnPointsBomber 3 [y -0..-0] d=47-54; SpawnPointsEatCorpse1 5 [y -0.1..-0.1] d=11-12; SpawnPointsEatCorpse2 5 [y -0.1..-0.1] d=11-13; SpawnPointsIdle 6 [y -0.1..-0] d=11-14; BotDestinations 10 [y -0..0] d=7-10; AttackPoints 9 [y -0.1..-0.1] d=4-5 |

### M2-K2 `wwz02_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 3 [y 0..0] d=20-43; AttackPoints 3 [y 0..0] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 4 [y 0..0.1] d=14-43; AttackPoints 3 [y 0..0] d=7-11 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 3 [y 0..0] d=20-43; AttackPoints 3 [y 0..0] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 4 [y 0..0.1] d=14-43; AttackPoints 3 [y 0..0] d=7-11 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 3 [y 0..0] d=20-43; AttackPoints 3 [y 0..0] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0..0] d=43-44; BotDestinations 4 [y 0..0.1] d=14-43; AttackPoints 3 [y 0..0] d=7-11 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y -0.1..-0.1] d=9-17 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 3 [y -0.1..-0.1] d=35-45; BotDestination 9 [y 0..0.1] d=11-26; AttackPoints 3 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=26-27; BotDestinationsCrawl 2 [y 0.1..0.1] d=24-25; AttackPoints 3 [y 0..0] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=20-20; BotDestinationsCrawl 2 [y 0.1..0.1] d=15-17; AttackPoints 3 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 8 [y -0.1..-0.1] d=36-43; AttackPoints 9 [y -0.1..-0.1] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 3 [y -0.1..-0] d=35-42; BotDestination 9 [y -0.1..-0.1] d=11-28; AttackPoints 3 [y -0.1..-0.1] d=8-10 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 6.7..6.7] d=41-42; BotDestinationsWalk 2 [y 6.5..6.5] d=32-32; BotDestinationsEndJump 2 [y -0.1..-0.1] d=30-30; AttackPoints 3 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 2 [y 4.3..4.3] d=30-32; BotDestinationsWalk 2 [y 4.3..4.3] d=26-26; BotDestinationsEndJump 2 [y 0..0.3] d=24-24; AttackPoints 3 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 2 | ON | SpawnPoint 2 [y 6.3..6.3] d=35-37; BotDestinationsWalk 2 [y 6.3..6.3] d=32-33; BotDestinationsEndJump 2 [y -0.1..-0.1] d=30-31; AttackPoints 3 [y 0..0] d=4-4 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y -0.1..-0.1] d=8-15 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y -3.2..-0.1] d=17-27; BotDestination1 2 [y 0..4.3] d=25-26; BotDestination2 2 [y 2.4..6.3] d=25-29; AttackPointJumpClaw 3 [y 0..0] d=11-17; AttackJumpPoint 3 [y -0.1..-0.1] d=5-5; AttackPointLick 2 [y 1.5..2.6] d=13-18 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 3 [y -0.1..-0.1] d=35-48; ShowCasePoints 3 [y -0.1..-0] d=16-20; AttackPoints 3 [y -0..-0] d=9-13 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 3 [y -0.1..-0.1] d=33-43; JumpKingPoints 1 [y 3.3..3.3] d=29-29; AttackPoints 3 [y -0.1..0] d=9-19; HidePoints 3 [y 0..0] d=26-26 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 8 [y -6.3..-0.1] d=24-26; SpawnPoints(50m) 8 [y -0.1..-0.1] d=32-43; SpawnPointsBomber 3 [y -0.1..-0.1] d=41-44; SpawnPointsEatCorpse1 5 [y -0.1..-0.1] d=12-13; SpawnPointsEatCorpse2 5 [y -0.1..-0.1] d=9-10; SpawnPointsIdle 6 [y -0.1..-0.1] d=10-15; BotDestinations 5 [y -0.1..-0.1] d=6-8; AttackPoints 8 [y -0.1..-0.1] d=4-5 |

### M2-K3 `wwz02_s3`

Người chơi (mắt) (0, 0.18, -2), yaw 0, sàn turret y -2; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 3 [y 0.1..0.1] d=22-58; AttackPoints 3 [y -0.7..1] d=15-19 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 4 [y 0.1..0.1] d=16-56; AttackPoints 3 [y -0.7..1] d=9-13 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 3 [y 0.1..0.1] d=22-58; AttackPoints 3 [y -0.7..1] d=15-19 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 4 [y 0.1..0.1] d=16-56; AttackPoints 3 [y -0.7..1] d=9-13 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 3 [y 0.1..0.1] d=22-58; AttackPoints 3 [y -0.7..1] d=15-19 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=62-66; BotDestinations 4 [y 0.1..0.1] d=16-56; AttackPoints 3 [y -0.7..1] d=9-13 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y -5.4..-4.1] d=12-19 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 2 [y -7.4..-7.4] d=59-59; BotDestination 6 [y -7.4..-4.8] d=14-30; AttackPoints 3 [y -2.5..-2.4] d=5-7 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y -7.4..-7.4] d=36-36; BotDestinationsCrawl 2 [y -7.4..-7.4] d=31-32; AttackPoints 3 [y -2.5..-2.4] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y -7.4..-7.4] d=37-38; BotDestinationsCrawl 2 [y -7.4..-7.4] d=35-37; AttackPoints 3 [y -2.5..-2.4] d=4-5 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 8 [y -7.4..-7.4] d=54-56; AttackPoints 9 [y -2.5..-2.4] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 2 [y -7.4..-7.4] d=51-53; BotDestination 6 [y -7.4..-4.8] d=14-30; AttackPoints 3 [y -4.8..-3.2] d=11-13 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y -2.5..-2.5] d=36-36; BotDestinationsWalk 2 [y -2.5..-2.5] d=31-31; BotDestinationsEndJump 2 [y -7.4..-7.4] d=29-30; AttackPoints 4 [y -2.4..-2.4] d=4-5 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 2 [y -2.5..-2.5] d=35-36; BotDestinationsWalk 2 [y -2.5..-2.5] d=31-31; BotDestinationsEndJump 2 [y -7.4..-7.4] d=29-29; AttackPoints 4 [y -2.5..-2.4] d=5-5 |
| `JumpMapHouse` | House 2 | ON | SpawnPoint 2 [y 3.8..3.8] d=34-35; BotDestinationsWalk 2 [y 3.8..3.8] d=31-31; BotDestinationsEndJump 2 [y -7.4..-7.4] d=27-27; AttackPoints 3 [y -2.4..-2.4] d=4-4 |
| `JumpMapHouse` | House 3 | ON | SpawnPoint 2 [y 3.8..3.8] d=34-34; BotDestinationsWalk 2 [y 3.8..3.8] d=30-31; BotDestinationsEndJump 2 [y -7.4..-7.4] d=30-30; AttackPoints 3 [y -2.5..-2.4] d=4-4 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y -4.8..-3.5] d=10-17 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y -7.4..-7.4] d=57-58; BotDestination1 2 [y -5.2..-2.5] d=32-50; BotDestination2 2 [y -5.9..-2.5] d=33-48; AttackPointLick 3 [y -4.1..3.8] d=15-31; AttackPointJumpClaw 2 [y -6..-4.8] d=16-21; AttackJumpPoint 2 [y -2.4..-2.4] d=6-6 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 2 [y -7.4..-7.4] d=54-56; ShowCasePoints 2 [y -7.1..-7.1] d=26-26; AttackPoints 3 [y -4.8..-4] d=11-16 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y -4.8..-3.6] d=10-15; HidePoints 3 [y -7.4..-7.4] d=17-17; SpawnPoints 3 [y -7.4..-7.4] d=56-61; JumpKingPoints 2 [y -3..-3] d=25-27 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 6 [y -7.4..-7.4] d=13-17; SpawnPoints(50m) 6 [y -7.4..-7.4] d=53-55; SpawnPointsBomber 3 [y -7.4..-7.4] d=40-53; SpawnPointsEatCorpse1 5 [y -4.8..-4.8] d=16-17; SpawnPointsEatCorpse2 5 [y -7.4..-7.4] d=26-27; SpawnPointsIdle 6 [y -7.4..-4.8] d=16-25; BotDestinations 7 [y -3.4..-2.8] d=9-10; AttackPoints 9 [y -2.5..-2.4] d=4-5 |

### M3-K1 `wwz03_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=9-22 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 3 [y 0..0] d=46-48; BotDestination 6 [y 0..0.1] d=10-21; AttackPoints 3 [y 0..0] d=5-6 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=29-30; BotDestinationsCrawl 2 [y 0..0] d=26-27; AttackPoints 3 [y 0..0] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=24-24; BotDestinationsCrawl 2 [y 0..0] d=21-22; AttackPoints 3 [y 0..0] d=4-4 |
| `CrawlMapHouse` | House 2 | ON | SpawnPoint 2 [y 0..0] d=29-30; BotDestinationsCrawl 2 [y 0..0] d=22-23; AttackPoints 3 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 8 [y 0..1.4] d=28-51; AttackPoints 9 [y 0..0] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0] d=35-37; BotDestination 9 [y 0..0] d=9-20; AttackPoints 3 [y -0.1..0] d=8-9 |
| `HulkHouse` | House 1 | ON | SpawnPoint 3 [y 0..0] d=44-45; BotDestinations 3 [y 0..0] d=14-18; AttackPoints 3 [y 0..0] d=7-7; ShowcasePoints 1 [y 0..0] d=23-23; CameraShowcasePoints 1 [y 0..0] d=18-18 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=10-17 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=47-47; BotDestination1 3 [y 0..2.1] d=15-32; BotDestination2 3 [y 0..3.2] d=16-34; AttackPointJumpClaw 4 [y 0..1.4] d=10-21; AttackJumpPoint 3 [y 0..0] d=5-5; AttackPointLick 2 [y 0.9..2.6] d=12-14 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=54-60; ShowCasePoints 3 [y 0..0] d=15-16; AttackPoints 3 [y 0..0] d=10-11 |
| `RevenantMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=12-25; HidePoints 3 [y 0..1.4] d=24-27; SpawnPoints 3 [y 0..1.4] d=27-54; JumpKingPoints 2 [y 0..1.4] d=15-17; FireAttackPoints 3 [y 0..1.4] d=19-27; SmashAttackPoints 3 [y 0..0] d=13-17; PokeAttackPoints 3 [y 0..0] d=8-9 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=36-38; JumpKingPoints 1 [y 1.6..1.6] d=12-12; AttackPoints 3 [y 0..0] d=8-9; HidePoints 3 [y 0..0] d=37-37 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y 0..0.2] d=17-32; SpawnPoints(50m) 8 [y 0..1.4] d=28-39; SpawnPointsBomber 3 [y 0..0] d=35-40; SpawnPointsEatCorpse1 5 [y 0..0] d=10-11; SpawnPointsEatCorpse2 5 [y 0..0] d=10-11; SpawnPointsIdle 6 [y 0..0] d=10-15; BotDestinations 5 [y 0..0] d=7-8; AttackPoints 8 [y 0..0] d=4-5 |

### M3-K2 `wwz03_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=10-18 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=32-35; BotDestination 6 [y 0..0] d=8-17; AttackPoints 3 [y 0..0] d=6-6 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=23-23; BotDestinationsCrawl 2 [y 0..0] d=19-20; AttackPoints 3 [y 0..0] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=20-22; BotDestinationsCrawl 2 [y 0..0] d=17-18; AttackPoints 3 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 6 [y 0..0] d=33-35; AttackPoints 9 [y 0..0] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0] d=25-27; BotDestination 9 [y 0..0] d=9-16; AttackPoints 3 [y 0..0] d=7-8 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 1.4..1.4] d=35-35; BotDestinationsWalk 1 [y 1.4..1.4] d=31-31; BotDestinationsEndJump 2 [y 0..0] d=28-28; AttackPoints 3 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 1 [y 1.4..1.4] d=35-35; BotDestinationsWalk 1 [y 1.4..1.4] d=29-29; BotDestinationsEndJump 2 [y 0..0] d=26-26; AttackPoints 3 [y 0..0] d=5-5 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 4 [y 0..0] d=12-17 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=34-34; BotDestination1 3 [y 1.4..2.2] d=22-30; BotDestination2 3 [y 1.2..2.1] d=14-30; AttackPointJumpClaw 3 [y 0..0] d=9-13; AttackJumpPoint 3 [y 0..0] d=5-6; AttackPointLick 3 [y 0..0] d=7-9 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 2 [y 0..0] d=32-36; ShowCasePoints 3 [y 0..0] d=12-16; AttackPoints 3 [y 0..0] d=10-12 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 4 [y 0..0] d=32-37; JumpKingPoints 1 [y 2.2..2.2] d=13-13; AttackPoints 3 [y 0..0] d=9-10; HidePoints 3 [y 0..0] d=27-27 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y 0..0] d=23-26; SpawnPoints(50m) 8 [y 0..0] d=32-34; SpawnPointsBomber 3 [y 0..0] d=27-34; SpawnPointsEatCorpse1 5 [y 0..0] d=11-12; SpawnPointsEatCorpse2 5 [y 0..0] d=11-11; SpawnPointsIdle 6 [y 0..0] d=12-15; BotDestinations 5 [y 0..0] d=6-7; AttackPoints 8 [y 0..0] d=4-5 |

### M3-K3 `wwz03_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=12-18 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=54-55; BotDestination 6 [y 0..0] d=13-23; AttackPoints 3 [y 0..0] d=7-8 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 1 [y 0..0] d=44-44; BotDestinationsCrawl 1 [y 0..0] d=38-38; AttackPoints 2 [y 0..0] d=4-5 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 1 [y 0..0] d=38-38; BotDestinationsCrawl 1 [y 0..0] d=32-32; AttackPoints 2 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 2 | ON | SpawnPoint 1 [y 0..0] d=15-15; BotDestinationsCrawl 1 [y 0..0] d=21-21; AttackPoints 2 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 6 [y 0..0] d=54-57; AttackPoints 9 [y 0..0] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0.1] d=25-53; BotDestination 9 [y 0..0] d=13-23; AttackPoints 3 [y 0..0] d=9-10 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 1.4..1.4] d=26-26; BotDestinationsWalk 1 [y 1.4..1.4] d=27-27; BotDestinationsEndJump 2 [y 0..0] d=26-28; AttackPoints 3 [y 0..0] d=4-5 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=11-18 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=54-55; BotDestination1 3 [y 1.4..4.3] d=19-44; BotDestination2 3 [y 0..1.9] d=20-45; AttackPointJumpClaw 3 [y 0..0] d=11-16; AttackJumpPoint 3 [y 0..0] d=6-6; AttackPointLick 3 [y 0..1.5] d=10-13 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 2 [y 0..0] d=56-61; ShowCasePoints 3 [y 0..0] d=20-25; AttackPoints 3 [y 0..0] d=12-15 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 4 [y 0..0] d=55-56; JumpKingPoints 2 [y 1.8..1.9] d=12-14; AttackPoints 3 [y 0..0] d=9-10; HidePoints 3 [y 0..0] d=39-39 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 6 [y 0.1..0.1] d=21-24; SpawnPoints(50m) 8 [y 0..0] d=54-58; SpawnPointsBomber 3 [y 0..0] d=56-61; SpawnPointsEatCorpse1 5 [y 0..0] d=10-12; SpawnPointsEatCorpse2 5 [y 0..0] d=10-11; SpawnPointsIdle 6 [y 0..0] d=12-16; BotDestinations 5 [y 0..0] d=7-8; AttackPoints 8 [y 0..0] d=4-5 |

### M4-K1 `wwz04_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 3 [y 0..0] d=20-51; AttackPoints 3 [y -0.5..0] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 4 [y -1.2..0] d=14-51; AttackPoints 3 [y -0.7..0] d=7-13 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 3 [y 0..0] d=20-51; AttackPoints 3 [y -0.5..0] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 4 [y -1.2..0] d=14-51; AttackPoints 3 [y -0.7..0] d=7-13 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 3 [y 0..0] d=20-51; AttackPoints 3 [y -0.5..0] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y -1.2..-1.2] d=58-60; BotDestinations 4 [y -1.2..0] d=14-51; AttackPoints 3 [y -0.7..0] d=7-13 |
| `JumpMapHouse` | House 1 | ON | SpawnPointJump 2 [y 0..0] d=50-50; SpawnPointCrawl 5 [y 0..0.1] d=25-29; BotDestinationsRun 6 [y -0.1..0] d=14-19; BotDestinationsWalk 6 [y -0.2..0] d=12-14; BotDestinationsJump 3 [y 0..0] d=48-50; BotDestinationsEndJump 3 [y 0..0] d=48-50; AttackPoints 9 [y 0..0] d=4-5 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y 0..0.1] d=22-29; SpawnPoints(50m) 9 [y -1.2..0] d=36-50; SpawnPointsEatCorpse1 5 [y 0..0] d=11-12; SpawnPointsEatCorpse2 5 [y -0.7..-0.3] d=12-13; SpawnPointsIdle 6 [y -0.3..0.1] d=15-19; BotDestinations 12 [y -0.6..0] d=10-14; AttackPoints 9 [y 0..0] d=4-5 |
| `ZomMapHouse` | Big Hand House | ON | SpawnPoints 3 [y -1.2..0] d=51-53; BotDestinations 4 [y -1.2..0] d=14-51; AttackPoints 3 [y 0..0] d=4-7 |

### M4-K2 `wwz04_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 3 [y 0.3..1.6] d=20-47; AttackPoints 3 [y 0.2..0.3] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 4 [y 0.2..1.6] d=14-48; AttackPoints 3 [y 0.1..0.1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 3 [y 0.3..1.6] d=20-47; AttackPoints 3 [y 0.2..0.3] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 4 [y 0.2..1.6] d=14-48; AttackPoints 3 [y 0.1..0.1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 3 [y 0.3..1.6] d=20-47; AttackPoints 3 [y 0.2..0.3] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 1.6..1.6] d=47-47; BotDestinations 4 [y 0.2..1.6] d=14-48; AttackPoints 3 [y 0.1..0.1] d=7-12 |
| `ZomMapHouse` | 30mHouse | ON | SpawnPoints(50m) 9 [y 1.6..1.6] d=34-49; SpawnPoints 9 [y 0..1.6] d=22-29; SpawnPointsEatCorpse1 5 [y 0.1..0.1] d=10-11; SpawnPointsEatCorpse2 5 [y 0.1..0.2] d=12-13; SpawnPointsIdle 6 [y 0..0.3] d=15-20; BotDestinations 6 [y 0.1..0.3] d=13-15; AttackPoints 9 [y 0..0.1] d=4-5 |

### M4-K3 `wwz04_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `ZomMapHouse` | 30mHouse | ON | SpawnPoints 9 [y -2.7..0.5] d=22-29; SpawnPointsEatCorpse1 5 [y -0..0] d=11-12; SpawnPointsEatCorpse2 5 [y -0..0] d=12-13; SpawnPointsIdle 6 [y -0..-0] d=15-20; BotDestinations 6 [y -0..-0] d=13-15; AttackPoints 9 [y 0..0] d=4-5 |
| `ZomMapHouse` | 50mHouse | ON | SpawnPoints 9 [y -0..0] d=44-56; BotDestinations 6 [y -0..-0] d=13-15; AttackPoints 9 [y 0..0] d=4-5 |

### M5-K1 `wwz05_s1`

Người chơi (mắt) (0, 2.18, 2.62), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `DogMapHouse` | House 0 | ON | SpawnPoint 2 [y 0.2..0.2] d=31-31; AttackPoints 5 [y 0..0] d=3-3 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 2 [y 0..0] d=30-30; AttackPoints 5 [y 0..0] d=3-3 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; StartJump 2 [y 6.8..6.9] d=34-34; AttackPoints 4 [y 0..0] d=3-4 |
| `DogMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; StartJump 3 [y 6.8..6.9] d=34-34; AttackPoints 4 [y 0..0] d=3-3 |
| `DogMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 4.4..4.4] d=18-18; StartJump 1 [y 4.4..4.4] d=14-14; AttackPoints 4 [y 0..0] d=3-3 |
| `DogMapHouse` | House 0 (5) | ON | SpawnPoint 1 [y 7.1..7.1] d=21-21; StartJump 1 [y 7.1..7.1] d=19-19; AttackPoints 4 [y 0..0] d=3-3 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=59-59; BotDestination1 3 [y 7.6..9.9] d=19-37; BotDestination2 3 [y 1.4..10] d=15-36; AttackPointJumpClaw 4 [y 0..4.3] d=14-28; AttackPointLick 3 [y 2.6..7.1] d=15-24; AttackJumpPoint 3 [y 0..0.1] d=2-2 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y 0.1..0.2] d=17-22 |
| `ZomMapHouseTut` | House 1 | ON | SpawnPoints 9 [y 0..0.7] d=23-27; SpawnPoints(50m) 18 [y 0..0.2] d=35-58; SpawnPointsEatCorpse1 5 [y 0..0] d=11-12; SpawnPointsEatCorpse2 5 [y 0..0] d=10-12; SpawnPointsIdle 6 [y 0..0.3] d=14-18; BotDestinations 12 [y 0..0.2] d=8-27; AttackPoints 9 [y 0..0] d=3-4 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0.2..0.2] d=32-33; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0.2..0.2] d=32-33; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0..0] d=33-33; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0..0] d=33-33; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 7.2..7.2] d=38-38; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0.2..0.2] d=32-33; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (5) | ON | SpawnPoint 1 [y 7.2..7.2] d=39-39; BotDestinationsWalk 1 [y 6.8..6.8] d=34-34; BotDestinationsEndJump 3 [y 0..0] d=31-32; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (6) | ON | SpawnPoint 1 [y 7.1..7.1] d=22-22; BotDestinationsWalk 1 [y 7.1..7.1] d=20-20; BotDestinationsEndJump 3 [y 0.2..0.2] d=18-19; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (7) | ON | SpawnPoint 1 [y 7.1..7.1] d=21-21; BotDestinationsWalk 1 [y 7.1..7.1] d=19-19; BotDestinationsEndJump 3 [y 0.2..0.2] d=16-17; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (8) | ON | SpawnPoint 1 [y 7.1..7.1] d=20-20; BotDestinationsWalk 1 [y 7.1..7.1] d=18-18; BotDestinationsEndJump 3 [y 0.2..0.2] d=14-16; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (9) | ON | SpawnPoint 1 [y 4.4..4.4] d=19-19; BotDestinationsWalk 1 [y 4.4..4.4] d=14-14; BotDestinationsEndJump 3 [y 0.2..0.2] d=13-13; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (10) | ON | SpawnPoint 1 [y 4.4..4.4] d=19-19; BotDestinationsWalk 1 [y 4.4..4.4] d=14-14; BotDestinationsEndJump 3 [y 0.2..0.2] d=12-13; AttackPoints 3 [y 0..0] d=3-3 |
| `JumpMapHouse` | House 0 (11) | ON | SpawnPoint 1 [y 4.4..4.4] d=19-19; BotDestinationsWalk 1 [y 4.4..4.4] d=13-13; BotDestinationsEndJump 3 [y 0.2..0.2] d=12-12; AttackPoints 3 [y 0..0] d=3-3 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 12 [y 0..0.7] d=24-35; SpawnPointsBomber 4 [y 0..0.2] d=27-35; SpawnPoints(50m) 9 [y 0..0] d=36-49; SpawnPointsEatCorpse1 5 [y 0..0] d=11-11; SpawnPointsEatCorpse2 5 [y 0..0] d=11-12; SpawnPointsIdle 6 [y 0..0.2] d=9-13; BotDestinations 12 [y 0..0.2] d=8-26; AttackPoints 9 [y 0..0] d=3-3 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.7] d=27-51; BotDestination 11 [y 0..0.2] d=6-28; AttackPoints 3 [y 0..0] d=7-8 |
| `BigHandHouse` | House 2 | ON | SpawnPoint 4 [y 0..0.7] d=28-53; BotDestination 11 [y 0..0.2] d=8-30; AttackPoints 3 [y 0..0] d=9-10 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0..0.6] d=23-27; BotDestinationsCrawl 4 [y 0..0.2] d=14-24; AttackPoints 4 [y 0..0] d=4-5 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0.7] d=17-25; BotDestinationsCrawl 3 [y 0..0] d=15-17; AttackPoints 3 [y 0..0] d=4-5 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=12-17; HidePoints 3 [y 0..0.7] d=4-26; SpawnPoints 3 [y 0.2..0.7] d=26-52; JumpKingPoints 5 [y 4.5..9.7] d=8-33 |
| `StingerMapHouse` | House 2 | ON | AttackPoints 3 [y 0..0.2] d=11-18; HidePoints 3 [y 0..0.7] d=5-24; SpawnPoints 3 [y 0.2..0.7] d=24-53; JumpKingPoints 2 [y 4.4..4.8] d=21-33 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 5 [y 0..0.7] d=26-37; BotDestination 15 [y 0..0] d=4-16; AttackPoints 3 [y 0..0] d=8-11 |
| `RevenantMapHouse` | House 1 | ON | SpawnPoints 3 [y 22.7..36.3] d=25-54; FireAttackPoints 3 [y 0..0.2] d=17-24; SmashAttackPoints 3 [y 0..0.2] d=11-15; PokeAttackPoints 3 [y 0..0.2] d=6-6 |
| `NormalOgreHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=12-19; SpawnPoints 3 [y 0.2..0.7] d=26-52; ShowCasePoints 1 [y 0..0] d=19-19 |
| `HulkHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.7] d=25-49; BotDestinations 3 [y 0..0] d=10-19; AttackPoints 3 [y 0..0] d=3-6; ShowcasePoints 1 [y 0..0] d=28-28; CameraShowcasePoints 1 [y 4.3..4.3] d=16-16 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 6 [y 0..0.2] d=5-22 |

### M5-K2 `wwz05_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `DogMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0.2] d=32-36; AttackPoints 5 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 2 [y 0.6..0.6] d=31-33; AttackPoints 5 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 0..0] d=53-53; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7.1..7.1] d=28-28; StartJump 1 [y 7.1..7.1] d=26-26; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 4.4..4.4] d=26-26; StartJump 1 [y 4.4..4.4] d=26-26; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (5) | ON | SpawnPoint 1 [y 3.8..3.8] d=53-53; StartJump 1 [y 3.8..3.8] d=49-49; AttackPoints 4 [y 0..0] d=5-6 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 6 [y 0..0] d=8-22 |
| `NormalOgreHouse` | House 1 | ON | AttackPoints 3 [y 0..0.2] d=13-15; SpawnPoints 3 [y 0..0.2] d=51-55; ShowCasePoints 1 [y 0..0] d=19-19 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 5 [y 0..0.6] d=29-52; BotDestination 15 [y 0..0] d=7-19; AttackPoints 3 [y 0..0.2] d=10-12 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0..7.1] d=39-54; BotDestination1 3 [y 1.9..9.1] d=35-46; BotDestination2 3 [y 2.1..5.7] d=31-47; AttackPointJumpClaw 3 [y 0..1.3] d=21-24; AttackPointLick 3 [y 2.5..7.8] d=17-23; AttackJumpPoint 3 [y 0..0.1] d=5-5 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.6] d=30-55; BotDestination 11 [y 0..0.2] d=6-30; AttackPoints 3 [y 0..0] d=5-6 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y -0..0.2] d=21-26; BotDestinationsCrawl 4 [y 0..0] d=21-26; AttackPoints 4 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 1 | OFF(self) | SpawnPoint 3 [y 0..0.7] d=18-28; BotDestinationsCrawl 3 [y 0..0] d=18-19; AttackPoints 3 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 4.4..4.4] d=26-26; BotDestinationsWalk 1 [y 4.4..4.4] d=24-24; BotDestinationsEndJump 3 [y 0.2..0.2] d=24-24; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 1 | ON | SpawnPoint 1 [y 4.4..4.4] d=27-27; BotDestinationsWalk 1 [y 4.4..4.4] d=26-26; BotDestinationsEndJump 3 [y 0..0] d=26-26; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 2 | ON | SpawnPoint 1 [y 4.4..4.4] d=27-27; BotDestinationsWalk 1 [y 4.4..4.4] d=25-25; BotDestinationsEndJump 3 [y 0..0] d=25-25; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 3 | ON | SpawnPoint 1 [y 7.1..7.1] d=26-26; BotDestinationsWalk 1 [y 7.1..7.1] d=24-24; BotDestinationsEndJump 3 [y 0.2..0.2] d=23-23; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 4 | ON | SpawnPoint 1 [y 7.1..7.1] d=27-27; BotDestinationsWalk 1 [y 7.1..7.1] d=25-25; BotDestinationsEndJump 3 [y 0.2..0.2] d=24-24; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 5 | ON | SpawnPoint 1 [y 7.1..7.1] d=31-31; BotDestinationsWalk 1 [y 7.1..7.1] d=29-29; BotDestinationsEndJump 3 [y 0.2..0.2] d=28-28; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 6 | ON | SpawnPoint 1 [y 7.1..7.1] d=30-30; BotDestinationsWalk 1 [y 7.1..7.1] d=28-28; BotDestinationsEndJump 3 [y 0.2..0.2] d=27-27; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 7 | ON | SpawnPoint 1 [y 7.1..7.1] d=27-27; BotDestinationsWalk 1 [y 7.1..7.1] d=25-25; BotDestinationsEndJump 3 [y 0.2..0.2] d=23-23; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 8 | ON | SpawnPoint 1 [y 7.1..7.1] d=29-29; BotDestinationsWalk 1 [y 7.1..7.1] d=27-27; BotDestinationsEndJump 3 [y 0.2..0.2] d=25-25; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 9 | ON | SpawnPoint 1 [y 3.8..3.8] d=52-52; BotDestinationsWalk 1 [y 3.8..3.8] d=49-49; BotDestinationsEndJump 3 [y 0..0] d=46-47; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 10 | ON | SpawnPoint 1 [y 3.8..3.8] d=52-52; BotDestinationsWalk 1 [y 3.8..3.8] d=50-50; BotDestinationsEndJump 3 [y 0.2..0.2] d=46-48; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 11 | ON | SpawnPoint 1 [y 3.8..3.8] d=53-53; BotDestinationsWalk 1 [y 3.8..3.8] d=50-50; BotDestinationsEndJump 3 [y 0.2..0.2] d=46-48; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 12 | ON | SpawnPoint 1 [y 7.1..7.1] d=29-29; BotDestinationsWalk 1 [y 7.1..7.1] d=26-26; BotDestinationsEndJump 3 [y 0.2..0.2] d=25-25; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 13 | ON | SpawnPoint 1 [y 3.8..3.8] d=53-53; BotDestinationsWalk 1 [y 3.8..3.8] d=49-49; BotDestinationsEndJump 3 [y 0..0] d=46-48; AttackPoints 9 [y 0..0] d=5-6 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=13-17; HidePoints 3 [y 0..0.7] d=7-28; SpawnPoints 3 [y 0.2..0.7] d=28-55; JumpKingPoints 2 [y 4.3..4.3] d=18-20 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 14 [y 0.1..0.6] d=23-36; SpawnPoints(50m) 9 [y 0..0.6] d=31-55; SpawnPointsEatCorpse1 5 [y 0..0.2] d=11-12; SpawnPointsEatCorpse2 5 [y 0..0] d=15-17; SpawnPointsIdle 6 [y 0..0.2] d=13-26; BotDestinations 5 [y 0..0] d=9-10; AttackPoints 9 [y 0..0] d=5-6; SpawnPointsBomber 5 [y 0.1..0.6] d=24-39 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y 0..0.2] d=21-39 |

### M5-K3 `wwz05_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `DogMapHouse` | House 0 | ON | SpawnPoint 2 [y 0.2..0.2] d=35-36; AttackPoints 5 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 2 [y 0.2..0.2] d=25-25; AttackPoints 5 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 0.2..0.2] d=52-52; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7.3..7.3] d=28-28; StartJump 1 [y 7..7] d=28-28; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 7.3..7.3] d=16-16; StartJump 1 [y 6.8..6.8] d=19-19; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (5) | ON | SpawnPoint 1 [y 7.3..7.3] d=41-41; StartJump 1 [y 6.8..6.8] d=36-36; AttackPoints 4 [y 0..0] d=5-6 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0.2..0.2] d=25-53; BotDestination 11 [y 0..0.2] d=6-30; AttackPoints 3 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0.1..0.1] d=25-26; BotDestinationsCrawl 4 [y 0.2..0.2] d=20-24; AttackPoints 4 [y 0..0] d=5-6 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0.7] d=20-34; BotDestinationsCrawl 3 [y 0..0] d=17-31; AttackPoints 3 [y 0..0] d=5-5 |
| `FloaterMapHouse` | House 1 | ON | EntryRoute_1 4 [y 0..0.1] d=16-28; EntryRoute_2 4 [y 0..0.2] d=13-35; EntryRoute_3 4 [y 0..0.2] d=11-27; AttackPoints 3 [y 0..0.2] d=6-11 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 7.3..7.3] d=17-17; BotDestinationsWalk 1 [y 6.8..6.8] d=19-19; BotDestinationsEndJump 3 [y 0..0] d=17-18; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 1 [y 7.3..7.3] d=17-17; BotDestinationsWalk 1 [y 6.8..6.8] d=23-23; BotDestinationsEndJump 3 [y 0..0] d=21-22; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 7.3..7.3] d=27-27; BotDestinationsWalk 1 [y 7..7] d=28-28; BotDestinationsEndJump 3 [y 0..0] d=26-27; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7.3..7.3] d=42-42; BotDestinationsWalk 1 [y 7.1..7.1] d=32-32; BotDestinationsEndJump 3 [y 0..0] d=30-31; AttackPoints 9 [y 0..0] d=5-6 |
| `JumpMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 7.3..7.3] d=41-41; BotDestinationsWalk 1 [y 6.8..6.8] d=36-36; BotDestinationsEndJump 3 [y 0..0] d=34-35; AttackPoints 9 [y 0..0] d=5-6 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.1..0.2] d=64-64; BotDestination1 3 [y 0..7.8] d=27-42; BotDestination2 3 [y 0.2..1.1] d=20-26; AttackPointJumpClaw 3 [y 0..0.2] d=12-13; AttackPointLick 3 [y 6.6..7.5] d=14-21; AttackJumpPoint 3 [y 0..0.1] d=5-6 |
| `NormalOgreHouse` | House 1 | ON | AttackPoints 3 [y 0..0.2] d=13-14; SpawnPoints 3 [y 0.2..0.2] d=25-55; ShowCasePoints 1 [y 0..0] d=17-17 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.2] d=13-17; HidePoints 2 [y 0.2..0.2] d=23-24; SpawnPoints 3 [y 0.2..0.2] d=25-52; JumpKingPoints 2 [y 3.6..4] d=14-15 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 13 [y 0..0.1] d=8-12; SpawnPoints(50m) 12 [y 0.2..7.6] d=34-70; SpawnPointsEatCorpse1 5 [y 0..0] d=11-13; SpawnPointsEatCorpse2 5 [y 0..0] d=11-13; SpawnPointsIdle 6 [y 0..0.2] d=8-15; BotDestinations 6 [y 0..0.2] d=10-11; AttackPoints 9 [y 0..0] d=5-6; SpawnPointsBomber 7 [y 0.1..0.2] d=24-33 |
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 6 [y -0..0.2] d=8-24 |
| `KillMeHouse` | House 1 | ON | SpawnPoints 3 [y 0..0.2] d=13-28 |

### M6-K1 `wwz06_s1`

Người chơi (mắt) (0, 1.80, 0.02), yaw 2.5, sàn turret y -0.38; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=8-20 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.6] d=30-55; BotDestination 3 [y 0..0] d=6-30; AttackPoints 6 [y 0..0] d=6-7 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 12 [y 0..0.1] d=32-70; AttackPoints 9 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 3 [y 0.1..0.1] d=44-45; BotDestinationsWalk 3 [y 3.8..3.8] d=34-36; BotDestinationsEndJump 3 [y 0..0.2] d=33-34; AttackPoints 3 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 3 [y 0.1..0.1] d=37-39; BotDestinationsWalk 3 [y 3.8..3.8] d=26-28; BotDestinationsEndJump 3 [y 0..0.2] d=24-26; AttackPoints 3 [y 0..0] d=4-5 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y -0.2..0] d=29-33; BotDestinationsCrawl 2 [y 0..0] d=27-27; AttackPoints 3 [y 0..0] d=6-6 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=20-21; BotDestinationsCrawl 2 [y 0..0] d=15-20; AttackPoints 3 [y 0..0] d=6-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 7 [y -0.2..0.2] d=29-72; BotDestination 10 [y 0..0] d=22-23; AttackPoints 7 [y 0..0.1] d=11-12 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.1..0.2] d=49-72; BotDestination1 2 [y 3.8..6.5] d=32-66; BotDestination2 2 [y 3.8..5.6] d=30-62; AttackPointJumpClaw 3 [y 1..3.6] d=16-30; AttackPointLick 2 [y 0.9..1.6] d=11-15; AttackJumpPoint 3 [y 0..0] d=4-4 |
| `LickerHouse` | House 1 | ON | SpawnPoint 2 [y -0.3..0.2] d=58-77; BotDestination1 2 [y 3.6..3.9] d=47-60; BotDestination2 2 [y 1.9..4] d=48-50; AttackPointJumpClaw 3 [y 0.1..3.9] d=21-30; AttackPointLick 2 [y 1..1.7] d=10-16; AttackJumpPoint 3 [y 0..0] d=4-5 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 5 [y 0.1..0.5] d=45-73; ShowCasePoints 3 [y -0.1..0] d=26-28; AttackPoints 3 [y 0..0] d=20-22 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 7 [y -0.1..0.2] d=28-43; JumpKingPoints 2 [y 4.2..4.8] d=21-22; AttackPoints 4 [y 0..0.1] d=14-17; HidePoints 1 [y -0.1..-0.1] d=26-26 |
| `RevenantMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.1] d=13-25; HidePoints 3 [y 0..0.5] d=24-28; SpawnPoints 3 [y 0..0] d=27-54; JumpKingPoints 2 [y 9..9] d=14-17; FireAttackPoints 3 [y 0..0.1] d=14-26; SmashAttackPoints 3 [y 0..0.1] d=12-25; PokeAttackPoints 3 [y 0..0.1] d=13-25 |
| `ThrowerHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=27-27; PunchPoints 3 [y 0..0] d=10-11; ThrowPoints 3 [y 0..0] d=18-21 |
| `ThrowerHouse` | House 2 | ON | SpawnPoints 3 [y 0..0] d=27-27; PunchPoints 3 [y 0..0] d=10-11; ThrowPoints 3 [y 0..0] d=18-21 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 10 [y 0.1..0.2] d=28-42; SpawnPoints(50m) 10 [y -0.2..0.1] d=44-74; SpawnPointsEatCorpse1 5 [y 0..0] d=16-18; SpawnPointsEatCorpse2 5 [y 0..0] d=14-16; SpawnPointsBomber 5 [y 0..0.1] d=42-73; SpawnPointsIdle 6 [y 0..0.1] d=17-21; BotDestinations 12 [y 0..0.2] d=17-21; AttackPoints 17 [y 0..0] d=4-5 |

### M6-K2 `wwz06_s2`

Người chơi (mắt) (0, 2.58, 0.71), yaw 2.5, sàn turret y 0.40; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=7-19 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 6 [y 0..0.2] d=55-61; BotDestination 3 [y 0..0.2] d=12-29; AttackPoints 6 [y 0..0.2] d=6-8 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y 0..0] d=28-30; BotDestinationsCrawl 2 [y 0..0] d=25-27; AttackPoints 3 [y 0..0] d=5-6 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=28-29; BotDestinationsCrawl 2 [y 0..0] d=23-24; AttackPoints 3 [y -0..0] d=5-6 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 10 [y 0.1..0.2] d=53-62; AttackPoints 10 [y -0.1..0.1] d=6-7 |
| `DogMapHouse` | House 1 | ON | SpawnPoint 6 [y 13.4..13.4] d=34-36; StartJump 6 [y 13.4..13.4] d=20-22; AttackPoints 10 [y -0.1..0.1] d=5-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 10 [y 0..0.2] d=52-62; BotDestination 10 [y 0..13.4] d=21-24; AttackPoints 7 [y 0..0.1] d=10-12 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 7 [y 13.4..13.4] d=37-38; BotDestinationsWalk 3 [y 13.4..13.4] d=21-21; BotDestinationsEndJump 4 [y 0.2..0.2] d=22-23; AttackPoints 5 [y -0..0.1] d=4-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 7 [y 13.4..13.4] d=36-37; BotDestinationsWalk 3 [y 13.4..13.4] d=20-20; BotDestinationsEndJump 4 [y 0.2..0.2] d=20-21; AttackPoints 5 [y -0..0.1] d=4-5 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 7 [y 13.4..13.4] d=38-39; BotDestinationsWalk 3 [y 13.4..13.4] d=20-20; BotDestinationsEndJump 5 [y 0.2..0.2] d=20-21; AttackPoints 5 [y -0..0.1] d=4-5 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 13.4..13.4] d=24-25; BotDestination1 2 [y 3.6..3.9] d=46-60; BotDestination2 2 [y 1.9..4] d=47-49; AttackPointJumpClaw 3 [y 0.1..3.9] d=20-29; AttackPointLick 2 [y 0.8..1.7] d=10-16; AttackJumpPoint 3 [y 0..0] d=4-4 |
| `LickerHouse` | House 0 (1) | ON | SpawnPoint 2 [y 0.2..0.3] d=56-56; BotDestination1 2 [y 0.7..2.1] d=31-37; BotDestination2 2 [y 0.5..2] d=31-34; AttackPointJumpClaw 3 [y 0.5..1.1] d=15-22; AttackPointLick 2 [y 0.5..1.4] d=14-15; AttackJumpPoint 3 [y 0..0.1] d=4-4 |
| `LickerHouse` | House 0 (2) | ON | SpawnPoint 2 [y 0..0] d=48-55; BotDestination1 2 [y 0.2..2.1] d=30-38; BotDestination2 2 [y 0.4..2] d=32-37; AttackPointJumpClaw 3 [y 0.2..2] d=15-22; AttackPointLick 2 [y 0.5..1.2] d=14-15; AttackJumpPoint 3 [y 0..0.1] d=4-4 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 5 [y 0.1..0.5] d=44-73; ShowCasePoints 3 [y -0.1..0] d=25-28; AttackPoints 3 [y 0..0] d=19-21 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 5 [y 0..0.2] d=55-61; AttackPoints 7 [y 0.1..0.2] d=14-18; HidePoints 3 [y -0..0.4] d=62-65; JumpKingPoints 2 [y 6.6..6.9] d=23-26 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 15 [y 0..0.3] d=52-61; SpawnPointsEatCorpse1 5 [y 0.2..0.2] d=13-15; SpawnPointsEatCorpse2 5 [y 0.2..0.2] d=15-16; SpawnPointsBomber 5 [y 0..0.3] d=53-63; SpawnPointsIdle 6 [y 0.2..0.2] d=15-18; BotDestinations 12 [y 0.1..0.1] d=35-38; AttackPoints 15 [y -0..0.1] d=4-5 |

### M6-K3 `wwz06_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=7-19 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 6 [y 0..0.2] d=45-62; BotDestination 3 [y -0..0.1] d=13-30; AttackPoints 6 [y 0..0.1] d=7-9 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 2 [y -0..0] d=19-20; BotDestinationsCrawl 2 [y -0.1..-0.1] d=16-16; AttackPoints 3 [y 0..0] d=4-4 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 2 [y 0..0] d=28-29; BotDestinationsCrawl 2 [y 0..0] d=25-27; AttackPoints 3 [y 0..0.1] d=4-5 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 10 [y 0..0.4] d=30-63; AttackPoints 8 [y 0..0.1] d=4-5 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 10 [y 0..0.5] d=26-63; BotDestination 10 [y -0.1..0] d=22-25; AttackPoints 7 [y 0..0] d=11-12 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.2..0.3] d=47-57; BotDestination1 2 [y 0..3.9] d=23-29; BotDestination2 2 [y 1..3.7] d=31-33; AttackPointJumpClaw 2 [y 0..3.9] d=14-19; AttackPointLick 2 [y 1.1..3.9] d=18-19; AttackJumpPoint 3 [y 0..0.1] d=4-4 |
| `LickerHouse` | House 0 (1) | ON | SpawnPoint 2 [y 0..0.3] d=45-63; BotDestination1 2 [y 1.1..3.9] d=30-37; BotDestination2 2 [y -0..3.9] d=30-31; AttackPointJumpClaw 3 [y -0.1..4.2] d=16-21; AttackPointLick 2 [y -0.1..0.2] d=14-18; AttackJumpPoint 3 [y 0.1..0.1] d=4-4 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 4 [y -0..0] d=42-71; ShowCasePoints 3 [y 0..0] d=20-21; AttackPoints 4 [y -0.1..0] d=14-21 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 5 [y 0..0.2] d=35-63; JumpKingPoints 2 [y 2..2.2] d=19-28; AttackPoints 7 [y -0..0.1] d=12-16; HidePoints 3 [y -0..0.4] d=63-65 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 3 [y -0..0.1] d=40-42; BotDestinationsWalk 3 [y 3.9..4] d=28-29; BotDestinationsEndJump 3 [y 0..0.2] d=24-25; AttackPoints 3 [y 0..0] d=4-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 3 [y 0.1..0.2] d=37-39; BotDestinationsWalk 3 [y 3.9..3.9] d=30-32; BotDestinationsEndJump 3 [y 0..0.2] d=27-29; AttackPoints 3 [y 0..0] d=4-5 |
| `ThrowerHouse` | House 1 | ON | SpawnPoints 3 [y 0..0] d=39-66; PunchPoints 5 [y 0..0] d=10-13; ThrowPoints 4 [y 0..0] d=15-17 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 10 [y 0.1..0.4] d=27-43; SpawnPoints(50m) 10 [y -0.1..0.1] d=42-61; SpawnPointsEatCorpse1 5 [y -0.1..0] d=15-16; SpawnPointsEatCorpse2 5 [y 0..0] d=15-17; SpawnPointsBomber 6 [y 0..0] d=42-64; SpawnPointsIdle 6 [y 0..0.1] d=15-18; BotDestinations 12 [y 0..0.2] d=17-24; AttackPoints 15 [y 0..0.1] d=4-5 |

### M7-K1 `wwz07_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=8-20 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 8 [y -0.1..0.2] d=28-62; BotDestination 3 [y 0..0] d=6-30; AttackPoints 6 [y -0.1..0] d=6-7 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 1 [y -0.1..-0.1] d=24-24; BotDestinationsCrawl 3 [y 0..0] d=20-22; AttackPoints 3 [y -0.1..-0] d=4-4 |
| `CrawlMapHouse` | House 0 (1) | ON | SpawnPoint 1 [y 0.2..0.2] d=29-29; BotDestinationsCrawl 3 [y -0.1..-0.1] d=25-26; AttackPoints 3 [y -0.1..-0] d=4-4 |
| `CrawlMapHouse` | House 0 (2) | ON | SpawnPoint 3 [y 0.1..0.1] d=26-28; BotDestinationsCrawl 3 [y -0.1..-0.1] d=24-26; AttackPoints 3 [y -0.1..-0] d=4-4 |
| `CrawlMapHouse` | House 0 (3) | ON | SpawnPoint 2 [y -0.1..-0.1] d=37-38; BotDestinationsCrawl 3 [y -0.1..-0.1] d=29-30; AttackPoints 3 [y -0.1..-0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 7 [y -0.1..0.2] d=26-43; AttackPoints 5 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 4 [y -0.1..0.1] d=55-70; AttackPoints 5 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 4 [y 9.3..9.3] d=46-49; StartJump 7 [y 9.3..9.3] d=38-52; AttackPoints 4 [y 0..0] d=4-5 |
| `DogMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 5.7..5.7] d=38-38; StartJump 1 [y 4.9..4.9] d=33-33; AttackPoints 4 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 5.5..5.5] d=32-32; StartJump 1 [y 5.6..5.6] d=30-30; AttackPoints 4 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (5) | ON | SpawnPoint 1 [y 5.5..5.5] d=24-24; StartJump 1 [y 5.6..5.6] d=22-22; AttackPoints 4 [y 0..0] d=4-4 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 6 [y -0.1..0.1] d=37-62; BotDestination 8 [y -0.1..-0.1] d=19-19; AttackPoints 7 [y -0.1..-0] d=9-10 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 4 [y 9.3..9.3] d=51-54; BotDestinationsWalk 4 [y 9.3..9.3] d=39-46; BotDestinationsEndJump 9 [y 0..0.2] d=36-41; AttackPoints 7 [y -0.1..0] d=4-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 4 [y 9.3..9.3] d=51-55; BotDestinationsWalk 6 [y 9.3..9.3] d=48-51; BotDestinationsEndJump 9 [y -0.1..-0] d=44-49; AttackPoints 7 [y -0.1..-0] d=4-5 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 3 [y 5.5..5.5] d=39-39; BotDestinationsWalk 3 [y 4.9..5.1] d=33-33; BotDestinationsEndJump 5 [y -0.1..-0.1] d=26-28; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 3 [y 9.8..9.8] d=39-39; BotDestinationsWalk 3 [y 10..10] d=33-33; BotDestinationsEndJump 5 [y -0.1..-0.1] d=27-28; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (4) | ON | SpawnPoint 3 [y 5.5..5.6] d=31-32; BotDestinationsWalk 3 [y 5.6..5.6] d=30-31; BotDestinationsEndJump 5 [y -0.1..-0.1] d=27-28; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (5) | ON | SpawnPoint 3 [y 10..10] d=30-32; BotDestinationsWalk 3 [y 10..10.1] d=30-30; BotDestinationsEndJump 5 [y -0.1..-0.1] d=28-30; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (6) | ON | SpawnPoint 3 [y 5.5..5.5] d=23-24; BotDestinationsWalk 3 [y 5.6..5.6] d=21-22; BotDestinationsEndJump 5 [y -0.1..-0.1] d=19-22; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (7) | ON | SpawnPoint 3 [y 9.9..9.9] d=23-24; BotDestinationsWalk 3 [y 10..10] d=21-22; BotDestinationsEndJump 5 [y -0.1..-0.1] d=20-22; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (8) | ON | SpawnPoint 8 [y 15.7..15.7] d=76-77; BotDestinationsWalk 8 [y 15.7..15.7] d=70-71; BotDestinationsEndJump 9 [y -0.1..-0] d=61-65; AttackPoints 7 [y -0.1..-0] d=4-5 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.1..0.2] d=49-72; BotDestination1 2 [y 3.8..6.5] d=32-66; BotDestination2 2 [y 3.8..5.6] d=30-62; AttackPointJumpClaw 3 [y 1..3.6] d=16-30; AttackPointLick 2 [y 0.9..1.6] d=11-15; AttackJumpPoint 3 [y 0..0] d=4-4 |
| `LickerHouse` | House 1 | ON | SpawnPoint 2 [y -0.3..0.2] d=58-77; BotDestination1 2 [y 3.6..3.9] d=47-60; BotDestination2 2 [y 1.9..4] d=48-50; AttackPointJumpClaw 3 [y 0.1..3.9] d=21-30; AttackPointLick 2 [y 1..1.7] d=10-16; AttackJumpPoint 3 [y 0..0] d=4-5 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 2 [y -0.1..0.1] d=54-62; ShowCasePoints 3 [y -0.1..0] d=18-21; AttackPoints 3 [y 0..0] d=13-15 |
| `RevenantMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.1] d=13-25; HidePoints 3 [y 0..0.5] d=24-28; SpawnPoints 3 [y 0..0] d=27-54; JumpKingPoints 2 [y 9..9] d=14-17; FireAttackPoints 3 [y 0..0.1] d=14-26; SmashAttackPoints 3 [y 0..0.1] d=12-25; PokeAttackPoints 3 [y 0..0.1] d=13-26 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 7 [y -0.1..0.2] d=28-43; JumpKingPoints 2 [y 4.2..4.8] d=21-22; AttackPoints 4 [y 0..0.1] d=14-17; HidePoints 1 [y -0.1..-0.1] d=26-26 |
| `ThrowerHouse` | House 1 | ON | SpawnPoints 4 [y -0.1..0.1] d=28-43; PunchPoints 3 [y 0..0] d=12-13; ThrowPoints 3 [y 0..0] d=16-18 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 12 [y -0.1..0.2] d=27-44; SpawnPoints(50m) 8 [y -0.1..0.1] d=58-71; SpawnPointsEatCorpse1 5 [y 0..0] d=18-20; SpawnPointsEatCorpse2 5 [y -0.1..-0.1] d=16-17; SpawnPointsBomber 6 [y -0.1..0.1] d=38-70; SpawnPointsIdle 6 [y -0.1..-0.1] d=12-15; BotDestinations 10 [y -0.1..0.2] d=17-20; AttackPoints 15 [y 0..0] d=4-5 |

### M7-K2 `wwz07_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=6-18 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 5 [y -0.1..0.1] d=27-51; BotDestination 3 [y 0..0] d=6-30; AttackPoints 6 [y -0.1..0] d=6-7 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 1 [y -0.1..-0.1] d=18-18; BotDestinationsCrawl 3 [y 0..0] d=15-16; AttackPoints 3 [y -0.1..-0] d=4-4 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 7 [y -0.1..0.1] d=26-51; AttackPoints 5 [y 0..0] d=4-5 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 2 [y 5.9..5.9] d=26-27; StartJump 4 [y 5.9..5.9] d=24-25; AttackPoints 4 [y 0..0] d=4-5 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 8 [y 9.2..9.2] d=45-48; StartJump 9 [y 9.2..9.2] d=40-42; AttackPoints 8 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 7..7] d=41-41; StartJump 3 [y 7..7] d=39-40; AttackPoints 4 [y 0..0] d=4-4 |
| `DogMapHouse` | House 0 (4) | ON | SpawnPoint 1 [y 7..7] d=31-31; StartJump 3 [y 7..7] d=29-30; AttackPoints 4 [y 0..0] d=5-5 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 6 [y -0.1..0.1] d=28-54; BotDestination 8 [y -0.1..-0.1] d=17-18; AttackPoints 7 [y -0.1..-0.1] d=8-10 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 5 [y 5.9..5.9] d=26-27; BotDestinationsWalk 5 [y 5.9..5.9] d=23-26; BotDestinationsEndJump 9 [y 0..0.2] d=22-26; AttackPoints 7 [y -0.1..0] d=4-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 5 [y 9.3..9.3] d=45-48; BotDestinationsWalk 6 [y 9.2..9.2] d=43-43; BotDestinationsEndJump 8 [y -0.1..-0.1] d=38-39; AttackPoints 7 [y -0.1..-0] d=4-5 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 5 [y 9.3..9.3] d=45-48; BotDestinationsWalk 6 [y 9.2..9.2] d=42-43; BotDestinationsEndJump 8 [y -0.1..-0.1] d=37-38; AttackPoints 7 [y -0.1..-0] d=4-4 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 6 [y 9.3..9.3] d=46-46; BotDestinationsWalk 6 [y 9.2..9.2] d=40-40; BotDestinationsEndJump 8 [y -0.1..-0.1] d=36-38; AttackPoints 7 [y -0.1..-0] d=4-5 |
| `JumpMapHouse` | House 0 (4) | ON | SpawnPoint 3 [y 11.4..11.4] d=41-42; BotDestinationsWalk 6 [y 11.4..11.4] d=39-41; BotDestinationsEndJump 5 [y -0.1..0.1] d=39-40; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (5) | ON | SpawnPoint 3 [y 7..7] d=41-41; BotDestinationsWalk 6 [y 7..7] d=39-41; BotDestinationsEndJump 5 [y -0.1..0.1] d=37-39; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (6) | ON | SpawnPoint 3 [y 11.4..11.4] d=31-32; BotDestinationsWalk 6 [y 11.4..11.4] d=28-31; BotDestinationsEndJump 5 [y -0.1..0.1] d=28-30; AttackPoints 6 [y 0..0] d=4-4 |
| `JumpMapHouse` | House 0 (7) | ON | SpawnPoint 3 [y 7..7] d=31-32; BotDestinationsWalk 6 [y 7..7] d=28-31; BotDestinationsEndJump 5 [y -0.1..0.1] d=27-29; AttackPoints 6 [y 0..0] d=4-4 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.1..0.2] d=49-72; BotDestination1 2 [y 3.8..6.5] d=32-66; BotDestination2 2 [y 3.8..5.6] d=30-62; AttackPointJumpClaw 3 [y 1..3.6] d=16-30; AttackPointLick 2 [y 0.9..1.6] d=11-15; AttackJumpPoint 3 [y 0..0] d=4-4 |
| `LickerHouse` | House 1 | ON | SpawnPoint 2 [y -0.3..0.2] d=58-77; BotDestination1 2 [y 3.6..3.9] d=47-60; BotDestination2 2 [y 1.9..4] d=48-50; AttackPointJumpClaw 3 [y 0.1..3.9] d=21-30; AttackPointLick 2 [y 1..1.7] d=10-16; AttackJumpPoint 3 [y 0..0] d=4-5 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 3 [y -0.1..0.1] d=36-50; ShowCasePoints 3 [y -0.1..-0.1] d=18-21; AttackPoints 3 [y -0.1..-0.1] d=13-15 |
| `RevenantMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.1] d=13-25; HidePoints 3 [y 0..0.5] d=24-28; SpawnPoints 3 [y 0..0] d=27-54; JumpKingPoints 2 [y 9..9] d=14-17; FireAttackPoints 3 [y 0..0.1] d=14-26; SmashAttackPoints 3 [y 0..0.1] d=12-25; PokeAttackPoints 3 [y 0..0.1] d=13-26 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 5 [y -0.1..0.2] d=28-48; JumpKingPoints 2 [y 5.2..6] d=17-21; AttackPoints 4 [y 0..0.1] d=12-15; HidePoints 1 [y -0.1..-0.1] d=27-27 |
| `ThrowerHouse` | House 1 | ON | SpawnPoints 4 [y -0.1..0.1] d=33-48; PunchPoints 4 [y 0..0] d=11-12; ThrowPoints 3 [y 0..0] d=15-18 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 15 [y -0.1..0.1] d=27-32; SpawnPoints(50m) 15 [y -0.1..0.1] d=44-50; SpawnPointsEatCorpse1 5 [y -0.1..-0.1] d=12-13; SpawnPointsEatCorpse2 5 [y -0.1..-0.1] d=15-16; SpawnPointsBomber 6 [y -0.1..0.1] d=28-52; SpawnPointsIdle 6 [y -0.1..-0.1] d=12-16; BotDestinations 10 [y -0.1..0.2] d=17-20; AttackPoints 15 [y -0.1..-0.1] d=4-4 |

### M7-K3 `wwz07_s3`

Người chơi (mắt) (0, 2.18, -8.36), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 5 [y 0..0] d=8-20 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 5 [y -0.1..0] d=36-60; BotDestination 3 [y 0..0] d=10-31; AttackPoints 6 [y -0.1..-0.1] d=7-8 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 1 [y 0..0] d=29-29; BotDestinationsCrawl 3 [y -0.1..0.1] d=25-27; AttackPoints 3 [y -0.1..-0.1] d=5-5 |
| `CrawlMapHouse` | House 0 (1) | ON | SpawnPoint 1 [y 0..0] d=26-26; BotDestinationsCrawl 3 [y -0.1..0] d=22-23; AttackPoints 3 [y -0.1..-0.1] d=5-6 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 7 [y -0.1..0] d=35-60; AttackPoints 5 [y -0.1..-0.1] d=5-6 |
| `DogMapHouse` | House 0 (1) | ON | SpawnPoint 2 [y 6.9..6.9] d=28-28; StartJump 4 [y 6.9..6.9] d=26-27; AttackPoints 4 [y 0..0] d=5-6 |
| `DogMapHouse` | House 0 (2) | ON | SpawnPoint 6 [y 9.2..9.2] d=53-56; StartJump 10 [y 9.2..9.2] d=46-49; AttackPoints 8 [y 0..0] d=5-5 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 6 [y -0.1..0] d=29-50; BotDestination 8 [y -0.1..-0.1] d=17-19; AttackPoints 7 [y -0.1..-0.1] d=10-11 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 4 [y 6.9..6.9] d=28-29; BotDestinationsWalk 3 [y 6.9..6.9] d=26-27; BotDestinationsEndJump 9 [y -0.1..0] d=24-28; AttackPoints 7 [y -0.1..0] d=5-6 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 6 [y 9.3..9.3] d=53-56; BotDestinationsWalk 6 [y 9.2..9.2] d=49-49; BotDestinationsEndJump 8 [y -0.1..-0.1] d=42-45; AttackPoints 7 [y -0.1..-0] d=5-5 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 6 [y 9.3..9.3] d=53-56; BotDestinationsWalk 6 [y 9.2..9.2] d=46-46; BotDestinationsEndJump 8 [y -0.1..0] d=40-42; AttackPoints 7 [y -0.1..-0] d=5-5 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 3 [y 11.4..11.4] d=36-37; BotDestinationsWalk 6 [y 11.5..11.5] d=30-32; BotDestinationsEndJump 5 [y -0.1..0.1] d=29-31; AttackPoints 6 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 (4) | ON | SpawnPoint 3 [y 11.5..11.5] d=30-31; BotDestinationsWalk 6 [y 11.5..11.5] d=24-26; BotDestinationsEndJump 5 [y -0.1..0.1] d=22-24; AttackPoints 6 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 (5) | ON | SpawnPoint 9 [y 18.1..18.1] d=70-71; BotDestinationsWalk 6 [y 18.1..18.1] d=61-62; BotDestinationsEndJump 8 [y -0.1..-0.1] d=56-57; AttackPoints 7 [y -0.1..-0] d=5-5 |
| `JumpMapHouse` | House 0 (6) | ON | SpawnPoint 9 [y 18.1..18.1] d=71-72; BotDestinationsWalk 5 [y 18.1..18.1] d=55-59; BotDestinationsEndJump 8 [y -0.1..-0.1] d=54-57; AttackPoints 7 [y -0.1..-0] d=5-5 |
| `JumpMapHouse` | House 0 (7) | ON | SpawnPoint 9 [y 18.1..18.1] d=71-73; BotDestinationsWalk 6 [y 18.1..18.1] d=54-55; BotDestinationsEndJump 8 [y -0.1..-0.1] d=49-50; AttackPoints 7 [y -0.1..-0] d=5-5 |
| `LickerHouse` | House 0 | ON | SpawnPoint 2 [y 0.1..0.2] d=49-73; BotDestination1 2 [y 3.8..6.5] d=33-67; BotDestination2 2 [y 3.8..5.6] d=31-63; AttackPointJumpClaw 3 [y 1..3.6] d=17-32; AttackPointLick 2 [y 0.9..1.6] d=11-16; AttackJumpPoint 3 [y 0..0] d=5-6 |
| `LickerHouse` | House 1 | ON | SpawnPoint 2 [y -0.3..0.2] d=58-78; BotDestination1 2 [y 3.6..3.9] d=48-61; BotDestination2 2 [y 1.9..4] d=49-51; AttackPointJumpClaw 3 [y 0.1..3.9] d=22-31; AttackPointLick 2 [y 1..1.7] d=11-17; AttackJumpPoint 3 [y 0..0] d=5-6 |
| `NormalOgreHouse` | House 1 | ON | SpawnPoints 3 [y -0.1..0] d=37-56; ShowCasePoints 3 [y -0.1..-0.1] d=19-22; AttackPoints 3 [y -0.1..-0.1] d=14-16 |
| `RevenantMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0.1] d=14-26; HidePoints 3 [y 0..0.5] d=25-29; SpawnPoints 3 [y 0..0] d=28-55; JumpKingPoints 2 [y 9..9] d=15-18; FireAttackPoints 3 [y 0..0.1] d=15-27; SmashAttackPoints 3 [y 0..0.1] d=13-26; PokeAttackPoints 3 [y 0..0.1] d=14-27 |
| `StingerMapHouse` | House 1 | ON | SpawnPoints 5 [y -0.1..0] d=43-60; JumpKingPoints 2 [y 3.4..5.4] d=22-22; AttackPoints 4 [y -0.1..-0.1] d=14-16; HidePoints 1 [y -0.1..-0.1] d=38-38 |
| `ThrowerHouse` | House 1 | ON | SpawnPoints 4 [y -0.1..0.1] d=38-62; PunchPoints 4 [y -0.1..-0.1] d=13-14; ThrowPoints 3 [y -0.1..-0.1] d=17-19 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 12 [y -0.1..0.1] d=28-37; SpawnPoints(50m) 12 [y -0.1..0] d=47-60; SpawnPointsEatCorpse1 5 [y -0.1..-0.1] d=13-14; SpawnPointsEatCorpse2 5 [y -0.1..0.1] d=17-19; SpawnPointsBomber 6 [y -0.1..0] d=28-55; SpawnPointsIdle 6 [y -0.1..-0.1] d=13-17; BotDestinations 10 [y -0.1..-0.1] d=18-21; AttackPoints 15 [y -0.1..-0.1] d=5-6 |

### M8-K1 `wwz08_s1`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BarrelStaticHouse` | House 1 | ON | SpawnPoint 4 [y 0..0] d=11-25 |
| `DogMapHouse` | House 0 | ON | SpawnPoint 6 [y 0..0] d=35-40; AttackPoints 5 [y 0..0] d=5-5 |
| `DogMapHouse` | House 1 | ON | SpawnPoint 4 [y 3.9..3.9] d=19-20; AttackPoints 4 [y 0..0] d=5-5; StartJump 4 [y 3.9..3.9] d=19-19 |
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.7] d=28-52; BotDestination 11 [y 0..0.2] d=6-29; AttackPoints 3 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0..0.6] d=25-29; BotDestinationsCrawl 4 [y 0..0.2] d=16-27; AttackPoints 4 [y 0..0] d=5-5 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0.7] d=20-28; BotDestinationsCrawl 3 [y 0..0] d=18-19; AttackPoints 3 [y 0..0] d=6-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 5 [y 0..0.7] d=29-39; BotDestination 15 [y 0..0] d=6-19; AttackPoints 3 [y 0..0.2] d=10-12 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 1 [y 3.9..3.9] d=22-22; BotDestinationsWalk 1 [y 3.9..3.9] d=19-19; BotDestinationsEndJump 1 [y 0..0] d=17-17; AttackPoints 9 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 (1) | ON | SpawnPoint 1 [y 3.9..3.9] d=22-22; BotDestinationsWalk 1 [y 3.9..3.9] d=19-19; BotDestinationsEndJump 1 [y 0..0] d=17-17; AttackPoints 9 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 (2) | ON | SpawnPoint 1 [y 3.9..3.9] d=22-22; BotDestinationsWalk 1 [y 3.9..3.9] d=19-19; BotDestinationsEndJump 1 [y 0..0] d=17-17; AttackPoints 9 [y 0..0] d=5-5 |
| `JumpMapHouse` | House 0 (3) | ON | SpawnPoint 1 [y 3.9..3.9] d=22-22; BotDestinationsWalk 1 [y 3.9..3.9] d=19-19; BotDestinationsEndJump 1 [y 0..0] d=17-17; AttackPoints 9 [y 0..0] d=5-5 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=8-16; HidePoints 3 [y 0..0.7] d=6-28; SpawnPoints 3 [y 0.2..0.7] d=28-55; JumpKingPoints 2 [y 0.2..4.3] d=14-17 |
| `ZomMapHouse` | House 1 | ON | SpawnPointsBomber 9 [y 0..0] d=8-40; SpawnPoints 9 [y 0..0] d=31-32; SpawnPoints(50m) 9 [y 0..0] d=38-40; SpawnPointsEatCorpse1 5 [y 0..0] d=14-15; SpawnPointsEatCorpse2 5 [y 0..0] d=14-15; SpawnPointsIdle 6 [y 0..0] d=11-18; BotDestinations 2 [y 0..0] d=11-11; AttackPoints 9 [y 0..0] d=5-5 |

### M8-K2 `wwz08_s2`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `BigHandHouse` | House 1 | ON | SpawnPoint 4 [y 0..0.7] d=28-52; BotDestination 11 [y 0..0.2] d=6-29; AttackPoints 3 [y 0..0] d=6-7 |
| `CrawlMapHouse` | House 0 | ON | SpawnPoint 3 [y 0..0.6] d=25-29; BotDestinationsCrawl 4 [y 0..0.2] d=16-27; AttackPoints 4 [y 0..0] d=8-9 |
| `CrawlMapHouse` | House 1 | ON | SpawnPoint 3 [y 0..0.7] d=20-28; BotDestinationsCrawl 3 [y 0..0] d=18-19; AttackPoints 3 [y 0..0] d=6-6 |
| `FloaterMapHouse` | House 1 | ON | SpawnPoint 5 [y 0..0.7] d=29-39; BotDestination 15 [y 0..0] d=6-19; AttackPoints 3 [y 0..0.2] d=10-12 |
| `JumpMapHouse` | House 0 | ON | SpawnPoint 2 [y 3.9..3.9] d=21-21; BotDestinationsWalk 4 [y 3.9..3.9] d=18-19; BotDestinationsEndJump 4 [y 0..0] d=17-17; AttackPoints 9 [y 0..0] d=6-9 |
| `StingerMapHouse` | House 1 | ON | AttackPoints 3 [y 0..0] d=8-16; HidePoints 3 [y 0..0.7] d=6-28; SpawnPoints 3 [y 0.2..0.7] d=28-55; JumpKingPoints 2 [y 0.2..4.3] d=14-17 |
| `ZomMapHouse` | House 1 | ON | SpawnPoints 9 [y 0..0] d=31-32; SpawnPoints(50m) 9 [y 0..0] d=38-40; SpawnPointsEatCorpse1 5 [y 0..0] d=13-14; SpawnPointsEatCorpse2 5 [y 0..0] d=13-15; SpawnPointsIdle 6 [y 0..0] d=11-15; BotDestinations 12 [y 0..0.2] d=10-28; AttackPoints 9 [y 0..0] d=6-6; SpawnPointsBomber 9 [y 0..0] d=8-40 |

### M8-K3 `wwz08_s3`

Người chơi (mắt) (0, 2.18, 0), yaw 0, sàn turret y 0; số TurretSpawnPointObject 1.

| Danh sách | Nhà | Active | List: số điểm [y] khoảng cách |
|---|---|---|---|
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses1` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses2` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 3 [y 0.1..0.1] d=20-56; AttackPoints 3 [y -0.7..1] d=13-17 |
| `PVEMapHouses` | House | OFF(list) | SpawnPoints 3 [y 0.1..0.1] d=60-64; BotDestinations 4 [y 0.1..0.1] d=14-54; AttackPoints 3 [y -0.7..1] d=7-12 |
| `ZomMapHouse` | 30mHouse | ON | SpawnPoints 9 [y -2.7..0.5] d=22-29; SpawnPointsEatCorpse1 5 [y -0..0] d=11-12; SpawnPointsEatCorpse2 5 [y -0..0] d=12-13; SpawnPointsIdle 6 [y -0..-0] d=15-20; BotDestinations 6 [y -0..-0] d=13-15; AttackPoints 9 [y 0..0] d=4-5 |
| `ZomMapHouse` | 50mHouse | ON | SpawnPoints 9 [y -0..0] d=44-56; BotDestinations 6 [y -0..-0] d=13-15; AttackPoints 9 [y 0..0] d=4-5 |

