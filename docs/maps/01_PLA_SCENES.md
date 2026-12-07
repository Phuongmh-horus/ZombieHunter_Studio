# 01 — Các scene của playable Unity (PLA_ZombieHunter): vị trí spawn, đường đi, điểm dừng tấn công

> Phạm vi: dự án Unity `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` (Unity 2022.3.62f3), mở bằng Unity MCP ngày 2026-12-04.
> Cách làm: mở từng scene ở chế độ *Additive*, đọc `SerializedObject` của mọi component điều khiển màn (`PathManager`, `Spawn`, `SpawnRewardManager`, `LocalPlayer`, `PlayerView`, `GamePlayManager`, `SewerController`, `HumanMoveBase`, `BinhGa`…), xuất toạ độ THẾ GIỚI, rồi đóng scene **không lưu** (Unity chỉ đọc, không file nào trong dự án Unity bị sửa).
> Dữ liệu thô: `docs/analysis/data/maps/unity/<scene>.components.json` (dump đầy đủ), `docs/analysis/data/maps/<scene>.summary.json` (đã gom), ảnh ở `docs/analysis/data/maps/img/`. Công cụ: `docs/analysis/data/maps/tools/` (xem mục 8).
> Mọi con số dưới đây đọc từ scene thật; chỗ nào là suy luận được ghi rõ **[suy luận]**.

## 1. Có những scene nào và scene nào là "playable thật"

| Scene (trong Unity) | Vai trò | Config (`GamePlayManager.configBotInGame`) | Ghi chú |
|---|---|---|---|
| `Assets/Map/Map WWZombie2/Scene/scene_wwz02_section1` | **Playable đóng gói hiện tại** (`luna.json`) | `BotConfigGameZombie 1` | Quảng trường bệnh viện ngoài trời; có 2 nắp cống; chó tự sát ra từ hố ngầm |
| `Assets/Map/Map WWZombie3/Scene/scene_wwz03_section3` | Bản thử Map 3 s3 (đã dán sẵn bighand + ogre + bikini đặt tay, tắt) | `BotConfigGameZombie 1` | Ảnh camera: hầm xe buýt; Ogre T-pose đặt tay ngay trước camera (đồ test) |
| `Assets/Scenes/Map6_Zombie` | Map 6 (hầm cao tốc) — kịch bản có boss Ogre + 3 Big Hand + bikini rơi/bò | `BotConfigGameZombie 2` | 2 nắp cống `SewerController`; `Spawn` chỉ 9 (không có `ZombieSuicide`) |
| `Assets/Scenes/Map6_Zombie_Test` | Bản thử của Map 6: đặt tay bomber, dog, dog_suicide, bikini, bikini_Fall (đều tắt) | `BotConfigGameZombie 1` | Là nơi dev kiểm các prefab zombie mới |
| `Assets/Scenes/scene_wwz_map_6_round_9` | Bệnh viện **trong nhà** (sàn xanh, ống gió) — không có `GamePlayManager` kịch bản, 6 zombie "eat" đặt tay + 3 bình oxy | `BotConfigGameZombie 1` | Là map "Playable 2" (KICHBAN 2) theo ADR 0013 |
| `Assets/ManhGV/Map/Map WWZombie8/Scene/scene_WWZ08-section1`, `Map_1` | Map 8 (WWZ08), chỉ có 4 loại đường (suit, nurse, woman_mix, nurse_mix); camera lùi ra `z=2.7` | `null` | Không có boss/crawl/clim/dog |
| `…/Map_Pefoment*` (4 biến thể), `Map_Pefoment_DontDestroychildObject` | Bản thử hiệu năng của Map 8; có 6 zombie "eat", boss chainsaw đặt tay | `BotConfigGameZombie` (bản cũ) | `_DontDestroychildObject` là scene dùng chung rocket/UI |
| `Assets/ManhGV/CreateZombie` | Sân thử zombie của dev: suit, nurse, nurse_mix, woman_mix đặt tay | `null` | Nguồn tốt để xem từng prefab đứng yên |
| `SampleScene`, `TestScene`, `SampleScene 1` | Thử laser/UI | — | Bỏ qua |

Build Settings của Unity (`Map6_Zombie`, `Map6_Zombie_Test`, `scene_wwz02_section1`) không quyết định gì; Luna lấy scene từ `luna.json`.

## 2. Cấu trúc chung của một scene chơi được

Tất cả scene chơi được dùng chung prefab `Assets/Prefabs/GamePlay104_Portrait` (bố cục dọc), gồm:

```
GamePlay104_Portrait
├─ Canvas / EventSystem                  (HUD + End card)
├─ Shooting Underground Map/TurretBunker (vị trí NGƯỜI CHƠI: PlayerPosition/MainRoot/gunSpring/LocalPlayer/…/MainCamera)
├─ GameManager                           (GamePlayManager, PathManager, SpawnRewardManager, BotManager, RewardManager, GameResultManager, LocalPlayer…)
├─ PathWayPoint            (inactive)    (các nhóm đường đi: tên nhóm = BotType, mỗi Way = một WayPoint {WayPoints[], AttackWayPoints[]})
├─ LimitPath               (inactive)    (listLimitWayPoint: vùng giới hạn đường)
├─ SpawnRewardPoint        (inactive)    (điểm thả vật phẩm theo RewardType)
├─ SpawnBot  → 8 đối tượng `Spawn` (mỗi cái một BotType)      ┐  `Spawn` KHÔNG có vị trí riêng
└─ SpawnReward → 2 đối tượng `Spawn` (RapidFire, ChangeMachineGun) ┘
```

Quy tắc runtime (đọc từ `Spawn.cs` và `PathManager.cs`):

1. **Vị trí xuất hiện** = `WayPoint.WayPoints[0]` của một đường *chưa dùng* (`IsUse == false`) trong danh sách đúng `BotType`, chọn **ngẫu nhiên**; đánh dấu `IsUse = true`. Hết đường rảnh thì **dùng chung** một đường ngẫu nhiên (không khoá). `PathManager.ResetPath()` mở khoá lại khi sang lượt mới.
2. **Hướng ban đầu**: `BotManager` quay mặt bot về `LocalPlayer.GetTranformPlayer()` (`LocalPlayer._localPlayer`).
3. **Đường đi**: bot đi lần lượt `WayPoints[0] → [1] → …` bằng `MoveTowards` (không NavMesh), tới điểm cách < 0,1 m thì sang điểm kế; **hết `WayPoints` thì chuyển sang trạng thái Attack tại điểm cuối cùng đó** (đứng yên, xoay mặt về người chơi, đánh theo chu kỳ).
4. `AttackWayPoints[]` chỉ được điền cho boss (3 điểm cho Chainsaw, 2 cho Ogre); zombie thường để trống. Ý nghĩa chính xác xem `02_ZOMBIE_CATALOG.md` mục boss.
5. `Spawn.OnSpawnBot` lặp `botQuantity` lần, mỗi lần `GetWayPoint` mới ⇒ mỗi con một đường khác nhau cho tới khi hết đường.
6. Vật phẩm: `SpawnRewardManager.spawnRewardList[rewardType].spawnPointPoint[0].SpawnPoint[0]` (cố định một điểm mỗi loại).

## 3. Người chơi: vị trí, tầm nhìn, điểm bị tấn công

Người chơi **đứng yên** trong turret, chỉ xoay. Toàn bộ scene PLA có cùng cấu hình xoay: ngang ±37°, dọc ±30°, `_sensitivity 1`, `_slerpFactor 20`, `_totalRotate` ban đầu (−27°, −0,4°), FOV 37, pitch camera 3,5°.

| Scene | Camera (x, y, z) | Điểm bị tấn công `LocalPlayer._localPlayer` | Điểm nổ `_posExplosion` |
|---|---|---|---|
| wwz02 s1 | (0, 2,05, −1,96) | (0, 0,8, 0,75) | (0, 1,41, 1,41) |
| wwz03 s3, Map6_Zombie, CreateZombie | (0,05, 1,75, −1,62) | (0,05, 0,5, 0,75) | — |
| map_6_round_9 | (0,05, 1,43, −1,62) | (0,05, 0,18, 0,75) | — |
| WWZ08 s1 | (0,05, 1,75, 2,70) | (0,05, 0,5, 5,07) | — |
| Map_1, Map_Pefoment | (0,05, 1,43, 2,70) | (0,05, 0,18, 5,07) | — |

⇒ Zombie "đánh" người chơi ở điểm cách camera ≈ 2,7 m về phía trước (xz), nhưng **dừng lại cách điểm đó 4,3–7,8 m** (bảng mục 4). Tức người chơi bị đánh *từ xa*: đòn đánh là trừ máu + hiệu ứng viền máu (`EffectUI`), không phải va chạm thật. Khoảng cách dừng này là thứ phải tái hiện để cảm giác "zombie áp sát" đúng.

## 4. Đường đi theo scene (toạ độ thế giới, hệ Unity: x phải, y lên, z tiến vào cảnh)

Cột "Dừng cách" = khoảng cách 3D từ điểm cuối của đường tới điểm bị tấn công. Số đường = số `WayPoint` trong `PathManager.Listwaypoint[botType]`.


### 4.wwz02 s1 (ga/quảng trường bệnh viện)

- Người chơi: camera (0.0, 2.0, -2.0), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.0, 0.8, 0.8)
- Config: `BotConfigGameZombie 1`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 20 | 3 | x 12.9…17.2, z 18.2…21.3, y 0.05 | x -2.1…2.1, z 5.3…7.3, y 0.05 | 19–30 | 4.7–6.9 | 0 |
| zombieNornurse | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y 0.05 | x -2.0…2.4, z 6.3…8.3, y 0.05 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y 0.05 | x -1.7…2.4, z 6.1…8.0, y 0.05 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y 0.05 | x -2.6…1.8, z 5.0…6.6, y 0.05 | 14–22 | 4.5–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y 0.05 | x -1.3…-0.8, z 6.7…7.1, y 0.05 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 3 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.03 | x -1.5…1.2, z 5.8…5.9, y -0.07 | 8–16 | 5.2–5.4 | 0 |
| BossOgre | 1 | 2 | x 14.3…14.3, z 14.8…14.8, y -0.00 | x 4.2…4.2, z 20.1…20.1, y 0.02 | 11–11 | 19.8–19.8 | 2 |
| ZombieSuicide | 4 | 4 | x 4.3…7.4, z 39.8…43.4, y -4.95 | x -1.5…1.2, z 3.9…3.9, y -0.09 | 41–45 | 3.3–3.6 | 0 |

### 4.wwz03 s3

- Người chơi: camera (0.1, 1.8, -1.6), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.5, 0.8)
- Config: `BotConfigGameZombie 1`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 20 | 3 | x 11.0…15.2, z 16.0…19.2, y 0.05 | x -2.1…2.1, z 5.3…7.3, y 0.05 | 19–28 | 4.6–6.9 | 0 |
| zombieNornurse | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y 0.05 | x -2.0…2.4, z 6.3…8.3, y 0.05 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y 0.05 | x -1.7…2.4, z 6.1…8.0, y 0.05 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y 0.05 | x -2.6…1.8, z 5.0…6.6, y 0.05 | 14–22 | 4.4–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y 0.05 | x -1.3…-0.8, z 6.7…7.1, y 0.05 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 6 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.03 | x -2.0…1.1, z 5.9…6.0, y -0.07 | 8–16 | 5.3–5.6 | 0 |

### 4.Map6_Zombie (hầm cao tốc)

- Người chơi: camera (0.1, 1.8, -1.6), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.5, 0.8)
- Config: `BotConfigGameZombie 2`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 20 | 3 | x 11.0…15.2, z 16.0…19.2, y 0.05 | x -2.1…2.1, z 5.3…7.3, y 0.05 | 19–28 | 4.6–6.9 | 0 |
| zombieNornurse | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y 0.05 | x -2.0…2.4, z 6.3…8.3, y 0.05 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y 0.05 | x -1.7…2.4, z 6.1…8.0, y 0.05 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y 0.05 | x -2.6…1.8, z 5.0…6.6, y 0.05 | 14–22 | 4.4–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y 0.05 | x -1.3…-0.8, z 6.7…7.1, y 0.05 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 3 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.03 | x -1.5…1.2, z 5.8…5.9, y -0.07 | 8–16 | 5.2–5.4 | 0 |
| BossOgre | 1 | 2 | x 14.3…14.3, z 14.8…14.8, y -0.00 | x 4.2…4.2, z 20.1…20.1, y 0.02 | 11–11 | 19.8–19.8 | 2 |

### 4.Map6_Zombie_Test

- Người chơi: camera (0.1, 1.8, -1.6), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.5, 0.8)
- Config: `BotConfigGameZombie 1`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 20 | 3 | x 11.0…15.2, z 16.0…19.2, y 0.05 | x -2.1…2.1, z 5.3…7.3, y 0.05 | 19–28 | 4.6–6.9 | 0 |
| zombieNornurse | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y 0.05 | x -2.0…2.4, z 6.3…8.3, y 0.05 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y 0.05 | x -1.7…2.4, z 6.1…8.0, y 0.05 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y 0.05 | x -2.6…1.8, z 5.0…6.6, y 0.05 | 14–22 | 4.4–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y 0.05 | x -1.3…-0.8, z 6.7…7.1, y 0.05 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 3 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.03 | x -1.5…1.2, z 5.8…5.9, y -0.07 | 8–16 | 5.2–5.4 | 0 |
| BossOgre | 1 | 2 | x 14.3…14.3, z 14.8…14.8, y -0.00 | x 4.2…4.2, z 20.1…20.1, y 0.02 | 11–11 | 19.8–19.8 | 2 |
| ZombieSuicide | 4 | 3 | x -4.2…13.1, z 20.0…41.8, y 0.01 | x -1.8…1.7, z 3.7…4.3, y 0.01 | 23–40 | 3.2–4.0 | 0 |

### 4.map_6_round_9 (bệnh viện trong nhà)

- Người chơi: camera (0.1, 1.4, -1.6), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.2, 0.8)
- Config: `BotConfigGameZombie 1`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 20 | 3 | x 11.0…15.2, z 16.0…19.2, y -0.27 | x -2.1…2.1, z 5.3…7.3, y -0.27 | 19–28 | 4.6–6.9 | 0 |
| zombieNornurse | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y -0.27 | x -2.0…2.4, z 6.3…8.3, y -0.27 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y -0.27 | x -1.7…2.4, z 6.1…8.0, y -0.27 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y -0.27 | x -2.6…1.8, z 5.0…6.6, y -0.27 | 14–22 | 4.4–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y -0.27 | x -1.3…-0.8, z 6.7…7.1, y -0.27 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 3 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.35 | x -1.5…1.2, z 5.8…5.9, y -0.39 | 8–16 | 5.2–5.4 | 0 |
| BossOgre | 1 | 2 | x 14.3…14.3, z 14.8…14.8, y -0.32 | x 4.2…4.2, z 20.1…20.1, y -0.30 | 11–11 | 19.8–19.8 | 2 |
| ZombieSuicide | 4 | 3 | x -4.2…13.1, z 20.0…41.8, y -0.31 | x -1.8…1.7, z 3.7…4.3, y -0.31 | 23–40 | 3.2–4.0 | 0 |

### 4.WWZ08 s1

- Người chơi: camera (0.1, 1.8, 2.7), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.5, 5.1)
- Config: `null`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 30 | 3 | x 7.3…15.8, z 43.5…53.5, y 0.05 | x -2.8…2.1, z 9.4…12.0, y 0.05 | 40–55 | 4.7–7.1 | 0 |
| zombieNornurse | 30 | 3 | x -15.6…-7.0, z 43.6…54.0, y 0.05 | x -2.9…3.1, z 9.3…11.4, y 0.05 | 42–54 | 4.4–7.0 | 0 |
| zombieNorwormanmix | 30 | 3 | x -13.8…-5.5, z 34.8…37.4, y 0.05 | x -2.9…2.6, z 9.2…12.1, y 0.05 | 30–41 | 4.3–7.4 | 0 |
| zombieNornursemix | 30 | 3 | x -13.8…-5.5, z 34.8…37.4, y 0.05 | x -2.9…2.6, z 9.2…12.1, y 0.05 | 30–41 | 4.3–7.4 | 0 |

### 4.Map_1 (WWZ08)

- Người chơi: camera (0.1, 1.4, 2.7), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.2, 5.1)
- Config: `null`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 30 | 3 | x 7.3…15.8, z 43.5…53.5, y 0.06 | x -2.8…2.1, z 9.4…12.0, y 0.06 | 40–55 | 4.6–7.1 | 0 |
| zombieNornurse | 30 | 3 | x -15.6…-7.0, z 43.6…54.0, y 0.06 | x -2.9…3.1, z 9.3…11.4, y 0.06 | 42–54 | 4.4–7.0 | 0 |
| zombieNorwormanmix | 30 | 3 | x -13.8…-5.5, z 34.8…37.4, y 0.06 | x -2.9…2.6, z 9.2…12.1, y 0.06 | 30–41 | 4.3–7.3 | 0 |
| zombieNornursemix | 30 | 3 | x -13.8…-5.5, z 34.8…37.4, y 0.06 | x -2.9…2.6, z 9.2…12.1, y 0.06 | 30–41 | 4.3–7.3 | 0 |

### 4.Map_Pefoment

- Người chơi: camera (0.1, 1.4, 2.7), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.2, 5.1)
- Config: `BotConfigGameZombie`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 12 | 3 | x 4.7…8.9, z 43.4…50.6, y 0.06 | x -1.7…1.7, z 8.7…10.7, y 0.06 | 40–46 | 3.7–5.6 | 0 |
| zombieNornurse | 12 | 3 | x -11.0…-6.8, z 44.6…49.4, y 0.06 | x -2.0…2.4, z 9.0…11.0, y 0.06 | 41–49 | 4.0–6.2 | 0 |
| zombieNornursemix | 12 | 3 | x 6.0…7.9, z 44.5…50.3, y 0.06 | x -1.7…2.4, z 8.8…10.7, y 0.06 | 42–46 | 3.8–6.0 | 0 |
| zombieNorwormanmixClim | 7 | 2 | x -2.2…2.0, z 10.6…16.6, y 0.06 | x -1.0…2.2, z 9.1…10.8, y 0.06 | 0–7 | 4.0–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 46.8…48.9, y 0.06 | x -1.3…-0.8, z 9.4…9.8, y 0.06 | 43–43 | 4.5–4.8 | 3 |

### 4.CreateZombie

- Người chơi: camera (0.1, 1.8, -1.6), pitch 3.5°, góc ngang ±37°, dọc ±30°, điểm bị tấn công (`LocalPlayer._localPlayer`) (0.1, 0.5, 0.8)
- Config: `null`

| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |
|---|---:|---|---|---|---|---|---:|
| zombieNorsuit | 12 | 3 | x 9.5…13.6, z 16.2…21.1, y 0.05 | x -2.0…2.4, z 6.3…8.3, y 0.05 | 17–23 | 5.7–7.8 | 0 |
| zombieNornursemix | 12 | 3 | x 10.2…12.5, z 17.3…19.5, y 0.05 | x -1.7…2.4, z 6.1…8.0, y 0.05 | 17–22 | 5.4–7.6 | 0 |
| zombieNorwormanmixClim | 10 | 2 | x -2.2…3.3, z 19.1…26.9, y 0.05 | x -2.6…1.8, z 5.0…6.6, y 0.05 | 14–22 | 4.4–6.2 | 0 |
| BossChainsaw | 2 | 3 | x 5.9…7.3, z 44.1…46.2, y 0.05 | x -1.3…-0.8, z 6.7…7.1, y 0.05 | 43–43 | 6.1–6.4 | 3 |
| zombieNorCrawl | 3 | 2 | x -2.9…5.7, z 13.9…21.0, y -0.03 | x -1.5…1.2, z 5.8…5.9, y -0.07 | 8–16 | 5.2–5.4 | 0 |
| BossOgre | 1 | 2 | x 14.3…14.3, z 14.8…14.8, y -0.00 | x 4.2…4.2, z 20.1…20.1, y 0.02 | 11–11 | 19.8–19.8 | 2 |
| ZombieSuicide | 4 | 3 | x -4.2…13.1, z 20.0…41.8, y 0.01 | x -1.8…1.7, z 3.7…4.3, y 0.01 | 23–40 | 3.2–4.0 | 0 |


## 5. Phát hiện quan trọng từ dữ liệu

1. **Bộ đường PLA là một khuôn mẫu sao chép.** Walker (suit/nurse/nurse_mix), Clim, Crawl, Chainsaw, Ogre ở `wwz03`, `Map6`, `round_9`, `CreateZombie` có *cùng toạ độ spawn/điểm cuối* với `wwz02` (chỉ đổi `y` theo sàn: 0,05 / −0,27). Nghĩa là đường đi chưa được thiết kế riêng theo địa hình từng map (zombie ở Map 6 xuyên qua dải phân cách giữa đường — xem `img/Map6_Zombie_routes.png`). Studio đã tốt hơn ở điểm này: 17 map WWZ dùng đường thật từ `MapConfigBehaviour` (`docs/GAMEPLAY.md` mục 6).
2. **Gần như mọi đường PLA đều phẳng** (`maxStepDy = 0`). Ngoại lệ duy nhất: `ZombieSuicide` của wwz02 bắt đầu ở **y = −4,95** (điểm 1) rồi lên **y = −0,09** ở điểm 2 (rơi/tăng 4,86 m trong một đoạn) — chó cảm tử xuất phát từ **hố/cống ngầm dưới mặt đường** rồi lao lên (xem mục 6.3). Các hành vi "leo/rơi/bò/ngồi ăn" còn lại **không nằm trong toạ độ waypoint mà nằm trong animation + trạng thái `Start` của prefab** (chi tiết ở `02_ZOMBIE_CATALOG.md` và `03_TERRAIN_BEHAVIOURS.md`).
3. **Điểm dừng boss khác zombie thường.** Chainsaw dừng ở 3 `AttackWayPoints` cách người chơi 5–6 m (z = 5,1–6,1) và đổi điểm; Ogre đi tới điểm cuối của `WayPoints` (4,2, 0,0, 20,1) để gầm (Roar 5 s), rồi **luân phiên giữa hai `AttackWayPoints`** `Destination.1` (3,46, −0,04, 16,83) và `Destination.2` (−2,07, 0,02, 16,73), cách người chơi ≈ 17–18 m theo XZ (code: `BossOgreMoveState.OnMoveAttackPoint`, dừng khi < 0,5 m). Nó đánh bằng *đạn máu Bezier* và *chuỗi nổ mặt đất* (`BulletBezier`, `ExplosionOgre`) chứ không áp sát. Cột "Dừng cách" ở bảng mục 4 cho Ogre (19,8 m) là khoảng cách tới điểm Roar, không phải điểm đánh.
4. **Hệ số phân bố spawn**: walker xuất hiện thành "dải" 4–6 m bề ngang (x 9,5…17,2, z 16…21) ở **mép phải** khu chơi rồi cắt sang trái; Clim ở **chính giữa phía trước** (x −2…3, z 19…27) nên *đi thẳng về phía người chơi*; Chainsaw ở rất xa (z 44–46, đường dài 43 m); Crawl ở sát (z 14–21, dài 8–16 m).
5. **Nắp cống**: `SewerController` (kế thừa `physicexplo`) trong wwz02 tại (1,56, −0,08, 13,81) và (7,61, −0,02, 25,20); Map6 tại (−2,93, −0,01, 17,34) và (2,11, −0,01, 13,84). **Chỉ là một cú bật nắp theo timer**: `_delayTime = 3 s` kể từ `Update` đầu tiên của nắp, nắp bị đẩy bay (bán kính 20, lực 500, trọng lực −18, vật lý 5 s) kèm âm `Sewerblast_sfx` và hạt `Effect`. Nó **không sinh zombie và không phản ứng khi bị bắn** (đọc `SewerController.cs`, xác nhận bởi agent đọc code). Zombie `bot_zombie_nor_crawl_bikini` (pool `zombieNorCrawl`) spawn đúng miệng cống (Crawl SpawnPoint (−2,95, −0,35, 17,44) ≈ nắp (−2,93, 17,34)) ở t = 8 s và 16 s theo `BotConfigGameZombie 2`, không đồng bộ với timer của nắp ⇒ nắp bay lúc 3 s, zombie trồi lên sau đó. Cơ chế trồi lên nằm trong animation `ClimbUp` (xem `02_ZOMBIE_CATALOG.md`, `03_TERRAIN_BEHAVIOURS.md`).
5b. **Clim = tụt từ trên cao** (đã lấy mẫu clip trên prefab thật, `docs/analysis/data/maps/unity/clip_world_sampling.md`): zombie loại `zombieNorwormanmixClim` xuất hiện ở độ cao 4–5 m ngay trên điểm spawn (waypoint vẫn ở mặt đất), tụt/rơi rồi mới chạy. Bikini_Fall rơi từ ≈ 6,3 m. Đây là hành vi "tụt xuống từ mái nhà" của playable.
6. **Zombie "eat" đặt tay** (`round_9`, `Map_Pefoment`): 3 `nurse_eat` ở (1,45, 0,08, 28,65), (−0,23, 0,08, 16,89), (0,27, 0,08, 16,08) (quay ≈ 174° và 206°) + 3 `woman_eat` ở (0,53, −0,04, 28,62), (2,52, −0,01, 13,95), (−1,39, −0,04, 16,69) (quay 94,7°). Chúng **đã nằm sẵn trên bản đồ từ đầu** (hành vi ngồi ăn → đứng dậy: `Eat_StandUpDontFix` 11,3 s, `Eat_StandUpFix` 12,2 s; xem 02). Bình oxy nổ (`BinhGa`, sát thương 8000, bán kính 4) ở (−2,42, 0,08, 29,02), (1,08, 0,08, 14,08), (1,03, 0,08, 39,05).
7. **Điểm nhặt vật phẩm**: RapidFire (2,60, 0,35, 20,63) và ChangeMachineGun (−2,27, 0,50, 12,86) ở wwz02/Map6; ở bản Map 8 là (2,60, 0,03–0,35, 10,38) và (−2,27, 0,18–0,5, 12,86).

## 6. Ảnh minh hoạ (toạ độ khớp với bảng)

| Scene | Ảnh nhìn từ camera người chơi | Đường đi vẽ trên bản đồ nhìn từ trên xuống |
|---|---|---|
| wwz02 s1 | `docs/analysis/data/maps/img/scene_wwz02_section1_pov.png` | `…/scene_wwz02_section1_routes.png` |
| wwz03 s3 | `…/scene_wwz03_section3_pov.png` | `…/scene_wwz03_section3_routes.png` |
| Map6_Zombie | `…/Map6_Zombie_pov.png` | `…/Map6_Zombie_routes.png` |
| round_9 (trong nhà) | `…/scene_wwz_map_6_round_9_pov.png` | `…/scene_wwz_map_6_round_9_routes.png` |

Chú giải ảnh `*_routes.png`: chấm tròn = điểm spawn, ô vuông trắng = `AttackWayPoints`, tam giác xanh = người chơi, vòng lục lam = điểm vật phẩm, vòng cam = nắp cống. Camera nhìn xuống chính tâm (3, 24) nửa cạnh 34 m, cắt phần mái bằng near-plane nên thấy được sàn trong nhà.

### 6.1 Cảm giác từng map (nhìn từ camera người chơi)
- **wwz02**: quảng trường bệnh viện ngoài trời, cầu thang sắt dẫn lên tầng cầu vượt phía sau, xe taxi, xe cứu thương; ánh sáng ngày; đủ rộng để thả bầy từ cạnh phải.
- **Map6 / wwz03**: hầm cao tốc tối, xe buýt vàng chắn giữa, lửa phía xa; cảm giác "hẻm" hẹp, zombie đến từ xa trong bóng tối.
- **round_9**: phòng bệnh viện sàn xanh, ống gió trên trần, xác + giường bệnh; zombie "đang ăn" ở giữa phòng.
- **WWZ08**: ảnh chụp bằng camera scene tối đen (lightmap chưa nạp trong editor); cần chụp bằng Game view nếu muốn xem — **chưa xác minh bằng ảnh**.

### 6.2 Thứ tự khoảng cách (để dựng nhịp xuất hiện)
Zombie thường đi 17–30 m với tốc độ 2–3 m/s ⇒ **6–12 s** từ lúc xuất hiện tới lúc đứng trước mặt người chơi; Clim ngắn nhất (14–22 m); Chainsaw dài nhất (43 m, `moveSpeed 3,3` ⇒ ≈ 13 s); chó cảm tử 23–45 m với 5 m/s ⇒ 5–9 s.

### 6.3 Hố ngầm của chó cảm tử (wwz02)
4 đường `ZombieSuicide` nằm trong 4 nhà `SuicideMapHouse 1…4`, điểm spawn `y = −4,953` tại (4,87, −4,95, 42,88), (4,31, −4,95, 43,36), (7,37, −4,95, 39,84), (6,66, −4,95, 40,68). Điểm kế tiếp ở y = −0,09 (mặt đường) cách ≈ 8–9 m về phía người chơi. `MoveTowards` thẳng 3D nên chó **chạy xiên lên 4,9 m trong ~10 m** (độ dốc ≈ 27°) — trông như một đoạn dốc/cầu thang ngầm. Trong WWZ gốc đây là `SuicideMapHouse` với animator `Zom_Dog_Fall.controller` (xem 02/03).

## 7. Việc còn thiếu / chưa xác minh

| # | Hạng mục | Mức | Cách xác minh |
|---|---|---|---|
| 1 | `LimitPath/listLimitWayPoint` dùng để làm gì (3 phần tử trong scene) | thấp | đọc `HumanMoveBase`/`BotNetwork` — xem 02 |
| 2 | Ảnh WWZ08 tối đen | thấp | chụp bằng Game view khi nạp lightmap |
| 3 | Toạ độ MapHouse (`ZomNormalFallMHs`, `ZombNormalClimbMHs`…) là **local** của prefab; trong scene PLA chúng không được dán nên chưa có toạ độ thế giới | trung bình | lấy từ scene WWZ gốc — `03_TERRAIN_BEHAVIOURS.md` |
| 4 | Số liệu Ogre `AttackWayPoints` là `Destination.1/.2` (không phải `AttackPoint`), tên điểm lệch — cần xác nhận code dùng thật cái nào | trung bình | xem 02 (BossOgreMoveState) |

## 8. Công cụ để chạy lại

```bash
# 1) Trong Unity (qua MCP) chạy dump -> docs/analysis/data/maps/unity/*.components.json   (script C# trong docs/analysis/data/maps/tools/unity_mcp_scripts.md, mục 1)
# 2) Gom
python3 docs/analysis/data/maps/tools/summarize_scene.py
# 3) Bảng + ảnh
python3 docs/analysis/data/maps/tools/gen_scene_tables.py > /tmp/scene_tables.md
python3 docs/analysis/data/maps/tools/overlay_routes.py
```
