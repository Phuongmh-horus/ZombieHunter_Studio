# ADR 0017 — Viền zombie, SFX zombie chết, giới hạn tần suất SFX (task4, 2026-12-08)

Yêu cầu: `Input/Task/task4.md`. Áp dụng cho mặc định của studio và cho 2 kịch bản (KICHBAN = `data/levels/2.json`, KICHBAN 2 = `data/levels/3.json`, cùng `data/sample-overrides/2.json`, `3.json`).

## 1. Viền quanh zombie còn sống
- Mọi zombie còn sống, đã hiện, không ở trạng thái `arrive` có một lớp vỏ BackSide (`engine/provider.js`: `rimOf`, `applyRim`). Độ dày tính theo khoảng cách camera nên gần bằng nhau về pixel ở xa và gần (vỏ cố định 2,2 cm của viền hướng dẫn biến mất ở xa).
- Mặc định bật, màu `#fd171e`: `_Color` (0.985, 0.159, 0.159) của shader `PLCustoms/Fresnel` trong WWZ, cùng đỏ với Weakpoint và vòng nhắm. Chỉnh trong tab Hiệu ứng > Màn hình > "Viền quanh zombie" (`effects.screen.zombieOutline`: enabled, color, width, opacity). Hàm `zombieOutlineSettings` trong `src/game/effects.mjs`.
- Viền đỏ của hướng dẫn (`tutorial.outline`) giữ nguyên, vẽ cùng lúc.
- Nguồn: không có asset viền nào trong cả hai dự án Unity (đã tìm `*outline*`, shader/mat/cs); màu lấy từ shader Fresnel.

## 2. SFX zombie chết (asset lấy từ game gốc WWZ, `/mnt/DULIEU/GameGoc/WorldWarZ/Assets/`)
Nạp bằng `pipeline/unity/convert-audio-extra.mjs` vào `data/unity/audio.json` (3 tier, `usedBy` ghi prefab):

| Âm | Clip | Đường dẫn | Prefab dùng (ZombieAudio `AudioDefines[Die]`) |
|---|---|---|---|
| `zombieDeath` (nữ) | `zombie_woman_die`, `zombie_woman_die2` | `_Game/Sound/Battle/HeartBeat/` | `_Game/Prefabs/Bot/Full_Zom_Nurse.prefab`, `Full_Zom_Nurse_Mix`, `Zom_Bikini` |
| `zombieDeathMan` (nam) | `zombie_normal_die`, `_die2`, `_die3`, `_die4` | `_Game/Sound/Battle/HeartBeat/` | `Full_Zom_Police.prefab`, `Zom_Screamer` |
| `dogDeath` | `ZomDog_DieByGun.mp3` | `_Game/Audio/AudioClips/Bot/ZomDog/` | `_Game/Resources/Bot/M_Zom_Dog.prefab` |
| `headBurst` | `zom_head_explosion.mp3` | `_Game/Sound/Zombie/` | `DismemberParts.SfxDismember` của Nurse / Police |

Các clip PLA cũ (`zom_dead_woman1/2`, `zom_dead_man2`) vẫn nằm trong nhóm. Zombie nữ / nam / chó chọn giọng theo tên (`deathSound` trong `engine/audio.js`); bomber, Big Hand, boss giữ âm riêng. `headBurst` phát khi zombie thường chết do đòn điểm yếu (sự kiện `death` có thêm `weak`).

## 3. Giới hạn tần suất
- `SOUNDS[key].rate` = số lần phát tối đa mỗi giây (cách nhau tối thiểu 1/rate giây); `group` = các âm dùng chung một khoảng (3 giọng chết cùng nhóm `deathVoice`). 0 = không giới hạn. Ghi đè theo kịch bản: `effects.sounds[key].maxPerSecond` (ô "Số lần phát tối đa mỗi giây" trong tab Hiệu ứng > Âm thanh).
- Mặc định: giọng chết 2/s, `multiKill` 0,8/s, `medal` 1,5/s, nổ / tiếp đất / bước chân 3/s, trúng vật phẩm 6/s, tấn công 2/s. Cập nhật 10/12: vật phẩm xuất hiện / nhặt 4/s, nổ tên lửa và ogre 3/s, đạn máu ogre 4/s, súng LMG 8/s, minigun 10/s (phát mỗi lần bắn, lượt bị bỏ qua vẫn để lượt trước chạy tiếp); súng thường vẫn không giới hạn.
- Cổng giới hạn: `createRateGate` (đồng hồ audio), xóa khi chơi lại.

Kiểm thử: `tools/tests/zh_task4_test.mjs`.

## 4. Công tắc thùng dầu (`mechanics.gasProps.barrels`)
Trước đây bật công tắc chỉ đổi vật thể có `index % 3 === 1` (với 2 vật thể chỉ 1 cái), và loại từng vật thể được lưu cùng vị trí nên đổi công tắc sau khi đặt vật thể không có tác dụng. Nay bật = mọi vật thể là thùng dầu WWZ (Barrel1A), tắt = mọi vật thể là bình gas PLA; công tắc trong bảng Kịch bản xóa `layout.explosiveBarrels` đã lưu. Nhãn: `sc.m.p.barrels` ("Thùng dầu thay bình gas").
