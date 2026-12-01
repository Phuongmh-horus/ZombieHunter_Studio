# GAMEPLAY — luật chơi trong studio và nguồn của từng luật

Cập nhật 2026-11-30. Mã: `template-project/studio/src/game/sim/` (`scenario.mjs`, `sim.mjs`). Dữ liệu: `data/gameplay/pla.json` (trích bằng `pipeline/gameplay/extract-pla.mjs`), `data/gameplay/maps/wwz02.json` và `data/gameplay/hitboxes.json` (sinh bằng `pipeline/gameplay/map-geometry.mjs` từ bản chuyển đổi Unity của `pipeline/unity`).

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
| Nút tên lửa | WWZ support 2 | 50 sát thương, bán kính 5 m, tìm mục tiêu 15 m, hồi chiêu 5 s |
| Giật điện lan | PLA `CanPlayEffectGiatDien` (wwz02 = 0) | 70 % sát thương, bán kính 1 m |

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
