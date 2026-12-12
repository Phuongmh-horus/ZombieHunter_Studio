# PLAYABLE2_REF — phân tích playable tham chiếu cho "Order playable 2" (2026-12-03)

Tệp: `/home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html` (4,2 MB, Luna / AppLovin, nhắm `com.horus.zombie.war`, dọc). Mã game là C# biên dịch sang JS (Bridge.NET) nên đọc được từ trình duyệt; giá trị serialize đọc từ thể hiện sống. Cách làm lại: `docs/analysis/data/playable2/` (`dump3.mjs` mã lớp, `dump5.mjs` / `dump6.mjs` giá trị, `play2.mjs` chơi tự động chụp ảnh, `instances.json` `lists.json` `boss.json` kết quả). Cần Chrome + `playwright-core` (`studio/node_modules`).

## Luồng (từ mã + khung hình)

1. Màn đầu: bảng "HOLD TO SHOOT" (nhân vật nữ + chữ vàng), vòng đỏ 3 lớp quay trên zombie, vùng giữ nét đứt, bàn tay trắng mờ + mũi tên cong. Giữ = vừa ngắm vừa bắn (`Input.GetMouseButton(0)`), không có nút bắn.
2. HUD (ảnh `Screenshot … 09-47-41.png`): thanh tiêu diệt (dog tag đầu lâu + thanh vàng `14 / 16`), hàng **5 huy hiệu** có số đếm (mờ khi chưa có), thanh máu **dọc** màu đổi theo máu, ô đạn lục giác `41 | 150` = **nút nạp đạn**.
3. `Weapon26.InstructReload`: bắn xuống **3 viên** thì ép băng đạn = 3, `PauseGame`, mở `Canvas_ReloadIntroduction` (làm tối, tiêu điểm ô đạn, "TAP THIS BUTTON TO RELOAD"), và 1,5 s sau bật `giftWeapon81` (súng đôi đỏ rơi, bắn trúng thì đổi súng).
4. Nạp đạn (`WeaponBase.Reload`): `timeScale = 0,5` trong lúc nạp, thanh "RELOADING 1.9 — Tap to speed up", **chạm bất kỳ đâu** (`Btn_ReloadFast`) kết thúc ngay: con trỏ còn xa cuối thanh (> 272,5 px) = "Perfect" `OnReloadFast(80)`, ngược lại "Good" `OnReloadFast(40)`; băng đạn = `bulletCount + bonus`.
5. Đợt zombie (`ConfigGame_Tutorial`): 2 + 4 + 3 + 2 + 1 + 2 = 14, `AllBotsToSpawn` = 14 + 2 = 16 (thanh tiêu diệt `/16`). Khi còn ≤ 1: `IECallBossZomSwat(1.8)` → `StartCutScene` (ẩn HUD, camera `MoveFromAToB(0, 1, 2.5, 70)`), 1,5 s sau kích hoạt boss; sau 26 s `RocketController.InstructRocket` (đóng băng + `Canvas_BazookaIntroduction`).
6. **Boss** `BossZomSwat`: máu **11 500**, sát thương 50, tốc độ **1,35**, nghỉ 2 s (`coolDownAttack`). Ba chiêu (`DataAttackBoss._dataSkill`): 0 = đấm nhanh (2,14 s; một cú ở 0,9 s), 1 = rage (7 s; làm chậm hoạt ảnh `Rage_AnimSpeedScale` 0,2 từ 0,4 s đến 2,7 s; hai cú ở 2,8 s và 3,67 s), 2 = swing (5,55 s; chậm 0,9→2,85 s; một cú ở 2,76 s). Mỗi cú: `ShakeCamera` + `OnTakeDamagePlayer(damage)`. Chiêu 1, 2 bật `Detector` (điểm yếu: 3 chỉ báo 800 máu, sống 5 s; hết máu → `BossZomSwat_Attack.Stun()` → trạng thái `Stun_1/2`). Giáp (`BallisticArmor` 1000 máu mỗi mảnh) bị bắn thì nhận 1/3 sát thương. Rocket nổ trúng: `ExplosinArrmor` → `Stun_2`.
7. **Bình gas** `OxygenTanks.Explosion` (lớp `gasLayerMask`): `OverlapSphere` rồi mọi `BotNetwork` trong bán kính nhận `DamageType.Gas`; zombie thường chết ngay (`IsDeadExplosion`), boss chỉ trừ máu.
8. **Huy hiệu** `AchievementEvaluator`: mỗi kill 1,8 điểm (giảm 0,5× trong 3 s sau huy hiệu), xét sau 1 s kể từ kill cuối, hồi huy hiệu 3 s, tối đa 10 điểm; 5 bậc `GOOD JOB 3 kill/3 điểm/3 s · WELL DONE 4/5/3 · GREAT 5/6/4 · EXCELLENT 6/8/5 · PERFECT 7/10/6`.
9. Tên lửa (`RocketController`): hồi 2,5 s, 3 quả, là **đạn bay** (`Rocket.Update`) nổ khi chạm, rung camera. Súng LMG (`Weapon26`): 20 sát thương, 0,1 s, lệch 0,01, giật 0,008, **50 viên**, nạp 2 s. Máu người chơi trừ theo hàng đợi mỗi 0,2 s, `EffectUI` (vệt máu + viền đỏ) khi bị đánh.
10. Thua: "YOU LOSE / LASER UNLOCKED / TRY AGAIN" (đã có ở ADR 0012).

## Không có trong hai dự án nguồn (đã thế chỗ, ADR 0013)

`boss_zom_swat` (prefab, hoạt ảnh choáng), giọng/bước chân boss SWAT, nhạc đánh boss, âm nạp nhanh, ảnh nhân vật hướng dẫn (đúng bản tham chiếu), ảnh mũi tên cong / vùng giữ, thanh nạp nhanh. Ảnh/âm còn lại có sẵn trong PLA (`ManhGV/BinhGa`, atlas battle, `Texture/Detector`, `HandTut`, Medal) hoặc WWZ (`Tutoriall`, `Sound/UI/Battle/Medal`).

## Khác với bản tham chiếu (cố ý)

Minigun rơi khi còn ≤ 14 zombie (Studio v11; bản 03/12 là ≤ 2, ref: sau hướng dẫn nạp); boss Ogre 10.000 máu thay SWAT (bản 03/12 dùng BigHand, +máu ×1,7); slowmo của boss là hoạt ảnh (giống ref), không phải `timeScale`; tên lửa vẫn là hỗ trợ tìm mục tiêu của KICHBAN 1.
