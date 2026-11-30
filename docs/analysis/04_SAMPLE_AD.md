# 04 — Phân tích playable mẫu "Zombie Fire 3D: Offline Game" (PA46_Subways_Vulcan_Gun)

> TRẠNG THÁI: HOÀN THÀNH vòng phân tích 1 (có ASSUMPTION ở mục 6). Cập nhật cuối: 2026-11-30.
> Nguồn: `/home/phuongmh/Downloads/Zombie Fire 3D_ Offline Game-2026-11-27-0.html` (870.888 byte). Bản sao làm việc: `/tmp/zh_scratch/sample-ad/` (không chạy ngoài trình duyệt headless).

## 1. Cấu trúc file (đã xác minh bằng đọc trực tiếp)

| Mục | Giá trị | Ghi chú |
|---|---|---|
| Loại | Luna Playground build (Unity -> LunaUnity runtime trên nền PlayCanvas), `targetPlatform: "mintegral"` | `window.$environment` |
| LUCID | `LPG-44RE-F9C` | |
| applicationName | `Zombie Fire 3D: Offline Game ` | |
| Startup scene | id `-1`, tên `PA46_Subways_Vulcan_Gun` | = bối cảnh Subway + súng Vulcan Gun |
| Store URL | Android `https://play.google.com/store/apps/details?id=com.cover.zombie.fire.shooter`; iOS rỗng | `packageConfig` |
| orientation | `unspecified`, languages `["en","en"]` | |
| playgroundOverrides | `BulletCollisionEffectManager.EnableBulletCollisionEffect = true`, `Localization.lang = 0` | |
| resourceConfig | json/image/video inline, sound/blob `compress` | `inlineScripts:false`, `inlineJsons:false`, `inlineBlobs:false` |
| runtimeAnalysisModules | physics3d, physics2d, particle_system, reflection, prefabs | |
| SDK hook | `window.install()`, `window.gameStart()`, `window.gameEnd()`, `window.gameReady()`, `window.gameClose()`; `Luna.Unity.Playable.InstallFullGame` -> `pi.logCta(); window.install()` | Kiểu Mintegral. KHÔNG có `mraid`/`dapi` trong file |

### Điểm quan trọng: file mẫu KHÔNG tự đủ (không chạy offline)

- Chỉ ~830 KB là ảnh nhúng base64 (webp/png/jpeg, ~60 ảnh: id dạng `assets/bundles/-1/<id>.png`). Engine, mã game, JSON scene, model 3D, animation, âm thanh KHÔNG nằm trong file.
- 7 thẻ `<script src>` trỏ tới CDN `sp2cdn-idea-global.zingfront.com/sp_opera/...` (engine Luna/PlayCanvas, `DynamicLoader.js` của Mobvista, v.v.) + `js/web-audio-check.js` (đường dẫn tương đối, thiếu).
- Hệ quả cho studio: mẫu chỉ cho (a) thông số kịch bản (tên scene, súng, bối cảnh, store URL, SDK hook) và (b) ảnh UI/texture; dữ liệu model/animation phải lấy từ Unity gốc, không phải từ file này.

### Danh sách script ngoài (ghi nhận, studio KHÔNG được dùng CDN)

1. `cdad9eb3ff33d4cb45791f3d1b36caab.js` (1.826.849 B) — đã tải để phân tích
2. `1f8e31ced68ffaa408deb22543715ba6.js` (167.127 B) — đã tải để phân tích
3. `71313b25d915d3753f94dc27c88a4c90.js`, `9eaf7013a013611555fa6316f06edfb0.js`, `6fc3954b01d8c4d4a79a87366c21c5af.js`, `3b36d1f981bd888888ae91fedd474658.js`, `mobvista_playable_js/DynamicLoader.js` — chưa tải được (xem mục ASSUMPTION)
4. Ngoài ra chuỗi `mrdoob.github.io/stats.js` và `spectorcdn.babylonjs.com/spector.bundle.js` xuất hiện trong mã (debug, không nạp mặc định)

### 1b. Giải mã bundle (đã làm, bằng Chrome headless + hook)

Cách làm: mở file trong Chrome headless (swiftshader), hook `window.jsons` / `window.blobs` / `window.sounds` / `window.eval` bằng Proxy trước khi script chạy, ghi mọi giá trị ra đĩa. Nén = **brotli** (không phải gzip), rồi base64. Script: `/tmp/zh_scratch/tools/dump.mjs`; kết quả: `/tmp/zh_scratch/sample-ad/out/dump/` (không đưa vào repo).

| Gói CDN | Kích thước tải | Nội dung giải mã |
|---|---|---|
| `cdad…js` | 1.826.849 B | 1 chuỗi mã (`window.eval`) = **2.917.824 B JS** (engine Luna/PlayCanvas + toàn bộ code game C# đã dịch bằng Bridge.NET) + 8 file mp3 (mỗi file nạp 2 lần trong 2 bundle) |
| `1f8e…js` | 167.127 B | 6 JSON: `bundles.json`, bundle `0`, `1`, `-2` ($Builtin 42 KB), `-1` ($Main **1.765.501 B**), `shaders.json` (51 KB) |
| `71313…js` | 1.255.308 B | `assets/bundles/-1/data.blob` = **5.013.234 B** (đỉnh/chỉ số mesh, key animation, dữ liệu nhị phân) |
| `9eaf…js` | 8.018 B | `MW_CONFIG` Mintegral (`close_time:15`, `disable_auto_click:true`, store_url = Play Store) |
| `6fc3…`, `3b36…`, `DynamicLoader` | 45.8K / 5.1K / 1.3K | SDK/loader Mintegral (gzip) |
| Ảnh nhúng trong HTML | ~830 KB | ~60 `<img>` base64 (webp/png/jpeg): texture, UI sprite, font atlas |

Tổng "thực" của playable ≈ 0,87 MB HTML + 3,3 MB script/blob nén = ~4,1 MB (tại thời điểm tải; hợp giới hạn 5 MB mạng).

### 2a. Kho asset thật của mẫu (từ `bundle.json` -1)

Đường dẫn Unity gốc còn nguyên trong bundle: project nguồn là **GameCore-DeadTarget / GameCore-SZ (MadProject) / "ZH Scenes" (= Zombie Hunter)**, scene `Assets/Scenes/PA46-Subway-Vulcan-Gun/PA46_Subways_Vulcan_Gun.unity` (nền `PA28 - Subways`).

| Loại | Số lượng | Chi tiết chính |
|---|---|---|
| Mesh | 167 | tổng vertex buffer 1.613.600 B + index 137.082 B (stride ~40 B/vertex). Lớn nhất: `Vulcan_Mesh_H` 6.826 v; `Object001` (zombie Male) 2.103 v; `ZFemale_Mesh_M` 1.773 v; `Z_FatMan` 1.572 v; `CP_Hand_Mesh` (tay FPS) 1.498 v; `M4A1` 3.011 v (+ BD_Mesh 377 v); `Vulcan_Mag_H` 888 v. Còn lại: bối cảnh ga tàu (wall/polySurface/Box/Container, hàng trăm clone) |
| Texture | 48 | 512x512 cho zombie (3), tay, tàu/ga (EVR_Train, Transtation_*, metro); Vulcan 1024x1024 (`VulcanMat_8.tga`); M4A1 512x256; lightmap `Lightmap-0_comp_light.exr` 512x512; UI nhỏ (heart 35x30, bullet 33x24, reload 79x79, shoot2 140x140, circle 200x200, crosshair 128x128, avatar 251x251, tutorial_arrow 58x72, tutorial_hand 75x139, M4A1 icon 122x45, Vulcan icon 90x40); VFX 128–512 |
| Animation clip | 44 | Tay FPS M4A1: Idle 0.933s, RaiseUp 0.6s, Shoot 0.133s, ShootBegin 0.1s, ShootEnd 0.167s, Reload 1.733s, TookDown 0.533s (252 curve = xương tay Bip001); súng M4A1 tương ứng (40–75 curve); Vulcan: RaiseUp 1.167s, Idle 1.333s (tay 467 curve); camera: Cam_M4A1_Shoot/ShootBegin/ShootEnd, Cam_Behit_Center 0.667s, Cam_Player_Move 0.733s; zombie: Male_30 (Lie, RunIdle 0.967, Growl 1.133, JumpOnTarget 1.367, BeHit 1.133, Attack1 1.6, AttackLoop 1.567), FatMan_30 (Walk 1.6 / Walk1 1.4 / Walk2 3.133), Female_30 (Attack2Loop 1.433, DuBamCar 2.333), Zombie_0001 StandDieHeavy_Head 1.767s; UI: Hand_Swipe, bounce, circle (5.04s), HitEffect |
| Animator controller | 9 | Hand_M4A1, Gun_M4A1, Cam_M4A1, Hand_Vulcan, Gun_Vulcan, Zombie_Controller_Legacy, UI (Play, Hand, Image) |
| Prefab | 14 | Zombie_Male1 / Zombie_Female 1 / Zombie_FatMan 1 (3 biến thể zombie), M4A1_Fullmesh_Skin4, Gun_Vulcan, Vulcan_8_par, Bullet, FireEffect_M4A1, HP, HurtEffect, SmokeBlood, baseLineEffect (tracer), tran.fbx (tàu), Container_01 |
| ScriptableObject | 25 | EnemyCharacterData (3 loại), EnemyAnimatorData, M4A1_/Vulcan_CharacterData, M4A1_GunData_Skin4, Vulcan_GunData, Localization (en) |
| Âm thanh | 8 mp3 (unique) | BGMMainGame 309.794 B; SFXShootM4A1 9.657 B; SFXReloadM4A1 29.719 B; SFXZomAttack 31.808 B; SFXZomHit 27.629 B; SFXZomDie 30.973 B; SFXClick 3.387 B; SFXFootstep 3.387 B |
| Font | 2 | Oswald-SemiBold (HUD chữ), LiberationSans SDF (TMP fallback); atlas SDF 1024x1024 |
| Shader | 7 | TMP Distance Field/Sprite, MuzzleGun, … |

Chi tiết máy-đọc: `data/sample_ad.json`.

### 2b. Logic game đọc từ mã (2,9 MB JS, Bridge.NET) — đã xác minh bằng đọc mã

| Thành phần | Quy tắc đọc được |
|---|---|
| Luồng chính | `MissionManager` -> `Mission` -> các `SessionMission` (wave). Mỗi session phát `EnemyEvent.SpawnEnemy`; khi mọi zombie của session chết -> `SessionMissionComplete` -> `PlayerMoveToNextPoint` (người chơi di chuyển/xoay sang điểm kế) -> session kế. Session cuối xong -> `MissionComplete` -> `ReleaseAllEnemy` + `GameOver` |
| Tham số session | `delayTime`, `spawnNodes` (EnemySpawnNode: `characterType`, `actionType`, `defaultState` mặc định IDLE, `hp` mặc định **90**, `customSpeed` -1), `enemyWalkSpeed/CrawlSpeed/RunSpeed`, `multipleAnimWalk/RunSpeed`, `npcSpeed 0.5`, `startActionOnStart`, `movableEnemy`, `attackable`, `isPresentation` |
| Thua | `PlayerDie` (HP về 0) hoặc `NPCDead` (NPC cần bảo vệ chết, lớp `ExtendGameController`) hoặc `GameTimeOut(false)` -> `GameFail` + `GameEnd` |
| Thắng | hết session -> `GameOver` (`Luna.Unity.LifeCycle.GameEnded()` -> `luna:ended` -> `window.gameEnd()`; log `EndCardShown`) |
| **Quà vũ khí (Gift)** | Zombie loại `BAT_QUEEN` (boss) bị tiêu diệt, HOẶC `GameFail`, HOẶC `GameOver` (ExtendGift) -> rơi hộp vũ khí Vulcan (rơi theo `MovingOnDRoute`, raycast xuống đất, đáp xuống rồi quay vòng 250°/s) -> `GiftReadyToPickUp` |
| Nhặt quà (`PA46Player`) | quay về phía hộp quà (`rotateInterval` 0.5s) -> đợi `delayedPickupGun` **1s** -> `SwitchWeapon(VULCAN)` -> đợi 0.5s -> quay về `lastPos` -> bật nút CTA (`CTAButton.SetActive`, `ShowCTAButton`) + `AllowInteractiveButtonShoot(true)` ; `ExtraSession.StartSession()` = phiên thưởng (bắn Vulcan) |
| CTA | `CTAButton.OnClick` -> `Luna.Unity.Playable.InstallFullGame()` -> `pi.logCta(); window.install()` + SFXClick. Không thấy tự chuyển store theo timer trong mã game; `disable_auto_click:true` bên Mintegral |
| Tutorial | `TutorialView`, `TutorialAim`, `TutorialShoot`, `TutorialDragToZoom`, sự kiện `ShowTutorial/HideTutorial/TutorialTurnTouched/SkipTutorialShoot/TutorialComplete`; chữ "SWIPE TO KILL ZOMBIES" + 2 mũi tên trái/phải + bàn tay `Hand_Swipe` |
| Điều khiển | `RotateByTouch` (giới hạn trái-phải, trên-dưới, `_sensitivity`), `CameraPlayer` (crosshair, raycast mask, `MaxTargetDistance`), `PA46Player.RaycastInterval`, crosshair đổi màu khi trúng (`OnHitCrosshairColor`), nút bắn (`ButtonShoot`), nút nạp đạn (R), nút đổi vũ khí (`PlayerChangeWeapon`) |
| Hồi máu/HP | `HPProgressBar`, `HPFlyer` (số HP bay), `HurtEffect` (vệt máu trên màn hình khi bị đánh, `Cam_Behit_Center` rung camera), `BossScratch` |
| Cảm giác bắn | `Cam_M4A1_Shoot*` rung camera mỗi phát; `FireEffect_M4A1` (muzzle), `baseLineEffect` (tracer), `BulletCollisionEffect` bật; viền đỏ (OutlineMask/OutlineFill) quanh zombie |

Chỉ số súng (từ ScriptableObject, đã giải mã theo thứ tự trường của factory):

| | M4A1 (type 2, skin 4) | Vulcan (type 9) |
|---|---|---|
| bulletInMagazine / bulletInStock | 30 / 480 (khớp HUD "30/480") | 30 / 720 |
| damage | 30 | 30 |
| shootRate (s) | 0.1 | 0.1 |
| accurateRate / speed | 100 / 200 | 100 / 200 |
| numSegment / isMachine | 1 / false | 1 / false |
| handPos (landscape) | (0.2, -1.762, 0.35) | (0.2, -1.96, 0.40) |
| handPosPortrait | (0.05, -1.762, 0.35) | (-0.23, -2.14, 0.68) |
| Animator tay/súng/camera | Hand_M4A1 / Gun_M4A1 / Cam_M4A1 | Hand_Vulcan / Gun_Vulcan / Cam_M4A1 |

Zombie: 3 prefab (Male1, Female 1, FatMan 1) dùng `Zombie_Controller_Legacy` + `EnemyCharacterData` (HP/tốc độ theo EnemySpawnNode, mặc định hp 90).

### 3. Bố cục HUD (đo trên ảnh chụp 412x915, dọc; sai số ±2 px) — ảnh: `img/sample_hud_top.png`, `img/sample_hud_bottom.png`

Neo theo cạnh: HUD trên bám góc trên-trái và trên-phải, nút dưới bám góc dưới-phải; các toạ độ dưới đây là px trên khung 412x915 (đơn vị Unity UI có Canvas Scaler, tỉ lệ theo chiều rộng).

| Thành phần | Toạ độ (x, y, w x h) | Chi tiết |
|---|---|---|
| Khung HP (trái-trên) | 7, 7 → 228 x 22 | nền đen ~55% alpha; icon tim trắng `heart.png` (35x30) ở x 14–29, y 10–22; thanh máu x 35–220, y 11–25, màu **#8E0000** (đỏ sẫm), rỗng khi HP=0 |
| Khung mục tiêu | 7, 33 → 221 x 41 | avatar tròn r≈16 tâm (32, 53) (`avatar.png` 251x251, cô gái tóc vàng); chữ "KILL THEM ALL" trắng, Oswald-SemiBold ~17 px, căn giữa tại (138, 53) |
| Khung đạn (phải-trên) | 277, 7 → 128 x 68 | biểu tượng súng trắng (`M4A1.png` 122x45 / `Vulcan.png` 90x40) tại x 288–398, y 14–47; chữ "30/480" (băng trong / dự trữ) ~20 px tại x 292–357, y 55–70; icon 3 viên đạn trắng x 372–398 |
| Crosshair | tâm (206, ~437) = giữa màn, hơi lệch lên | `Crosshair.png` 128x128, chấm nhỏ đỏ, đổi màu khi trúng (`OnHitCrosshairColor`) |
| Nút bắn | tâm (334, 844), r trong ≈56, vòng ngoài ≈66 | `shoot2.png` 140x140 + `circle.png` 200x200; trạng thái tutorial: vòng đứt nét xanh cyan **#72B2CD** nhấp nháy; mờ đi khi không tương tác |
| Nút nạp đạn "R" | tâm (228, 850), r≈20 | `reload.png` 79x79, vòng đứt nét trắng, nền xám mờ |
| Tutorial bước 1 | dải tối full-width y 335–400, chữ "SWIPE TO KILL ZOMBIES" tâm (206, 368), ~26 px | 2 mũi tên chevron trái (90, 457) và phải (320, 457), màu trắng-xanh; bàn tay `Hand_Swipe` (clip 2 s) |
| Tutorial bước 2 | chữ "TAP TO SHOOT" tâm (290, 696), ~30 px trắng; mũi tên chevron cyan chỉ xuống nút bắn (305, 748) | xuất hiện sau khi người chơi vuốt; ẩn khi bấm nút bắn lần đầu (`SkipTutorialShoot`) |
| Hiệu ứng trúng đòn | vệt xước đỏ góc màn (`BossScratch.tga`), nhấp đỏ toàn màn (`HurtEffect`) | rung camera `Cam_Behit_Center` 0.667 s |
| Font | Oswald-SemiBold (HUD), LiberationSans SDF (TMP fallback) | chữ trắng, đổ bóng nhẹ |

Hướng ngang: Luna dùng `_crosshairScaleLandscape` và `handPos` (landscape) khác `handPosPortrait`; chưa chụp bản ngang (xem ASSUMPTION).

### 4. Cách đóng gói 3D và mức chất lượng cần đạt

- Engine: LunaUnity (Unity -> JS qua Bridge.NET) chạy trên PlayCanvas; nén toàn bộ bằng brotli + base64. Mesh/animation nằm trong một `data.blob` 5,0 MB (giải nén) — vertex 40 B/đỉnh (position, normal, uv, ... không nén meshopt), 167 mesh (~1,6 MB vertex + 0,14 MB index); texture: ảnh webp/jpeg/png nhúng base64, 48 texture, tối đa 512x512 cho nhân vật/bối cảnh (Vulcan 1024x1024); lightmap EXR 512x512 nén riêng; 44 animation clip dạng curve key (tay FPS 252–467 curve/clip, zombie 79–640 curve); âm thanh 8 mp3 (BGM 310 KB, SFX 3–32 KB), nạp 2 lần trong gói (lãng phí ~0,3 MB).
- Nhân vật: 3 zombie (Male "Object001" 2.103 v, Female 1.773 v, FatMan 1.572 v) đều ~1,5–2,1 nghìn đỉnh, texture 512x512, có viền đỏ (outline mask/fill) để dễ ngắm; tay FPS `CP_Hand_Mesh` 1.498 v + `CP_Hand_Tex00` 512x256; M4A1 3.011 v texture 512x256; Vulcan 6.826 v texture 1024x1024. => **mức chất lượng cần đạt: mô hình thấp-trung bình (<7k đỉnh/đối tượng), texture <=512 (Vulcan 1024), ánh sáng lightmap 512 + ~95 đèn điểm, sương mù nhẹ, bloom/muzzle flash, particle máu/khói**.
- Bối cảnh Subway (PA28): hàng trăm clone mesh (wall/polySurface/Box/Container) dùng chung ít material (EVR_Train, Transtation_Roof/Wall/Floor03, metro, Asset_Rycycle...), 95 đèn `Light`, lightmap 1 tấm.
- Ngân sách mẫu: 0,87 MB HTML + 3,3 MB gói nén = ~4,1 MB; studio có thể giữ đủ chất lượng này và vẫn <5 MB nếu dùng cùng mức texture/mesh và loại bỏ âm thanh nạp đôi.
- Lưu ý bản quyền/chuẩn xác: dữ liệu giải mã chỉ để ĐỐI CHIẾU thông số; model/animation của studio phải lấy từ Unity gốc (`WorldWarZ`/`PLA_ZombieHunter`), không tái sử dụng blob của mẫu.

### 2c. Kịch bản đã chạy thực tế (headless Chrome 158, 412x915, dùng CDP touch; ảnh trong `img/`)

Mốc thời gian đo trên máy này (SwiftShader, chậm hơn thiết bị thật; số giây tương đối):

| Thời điểm | Sự kiện | Bằng chứng |
|---|---|---|
| 0,0–1,3 s | nạp: nền tím #914AFA + logo Luna (preloader), `luna:ready/build/start/started`; `PLAYABLE:gameStart` gọi ngay khi nạp xong | log + `probe.json` |
| ~1,3 s | vào cảnh: ga tàu, 4 zombie đứng cách ~10–15 m; HUD hiện đủ; **trò chơi đứng yên chờ người chơi** (idle 70 s không có gì thay đổi) | `img/sample_01_tutorial_swipe.png` |
| tutorial 1 | "SWIPE TO KILL ZOMBIES" + mũi tên trái/phải; người chơi vuốt để xoay camera (không giới hạn thời gian) | idem |
| tutorial 2 | sau khi vuốt: "TAP TO SHOOT", nút bắn sáng viền cyan, tay chỉ | `img/sample_02_tutorial_tap_to_shoot.png` |
| wave 1 | 4 zombie (Fat Daddy hp120 + Female hp90 + Male hp120 + Female hp120) đi bộ chậm (walk 0,8) + 1 NPC; ~3–5 s sau khi bắt đầu bắn là tới sát người | `img/sample_timeline_03_14s_m4a1.png` |
| wave 2–5 | mỗi wave 1 zombie chạy: Male(90) -> Female(90) -> Female(90, anim x1.5) -> Fat Daddy(120, run 3); nối tiếp nhau trong 1–3 s, người chơi tự xoay tới mục tiêu kế (PlayerMoveToNextPoint) | idem + `state.json` |
| đạn | 30 viên/băng, hết băng tự nạp (R ~1,7 s), kho 480 -> 450 -> 420...; HUD cập nhật từng phát | HUD |
| bị đánh | viền đỏ + vệt xước + rung camera; HP bar thu dần; HP về 0 = `isLost` | `img/sample_timeline_15_26s_lose_gift_vulcan.png` |
| **Thua (HP=0)** | KHÔNG hiện màn thua: súng Vulcan vàng rơi từ trên xuống (≈1 s), người chơi nhặt, đổi sang Vulcan (30/720), zombie bị đóng băng (`SetIdleStateAll`), nút bắn mờ; sau đó **không có hành động nào kích hoạt install/gameEnd trong 20 s** (lưới chạm 15 ô x 3 lượt: không có `install()`/`window.open`) | `img/sample_03_lost_vulcan_frozen_horde.png` |
| **Thắng (diệt 8 zombie, thử bằng HP vô hạn)** | `GameOver` -> `luna:ended` (-> `window.gameEnd()`) ~26 s; camera cúi xuống đất, Vulcan rơi, đổi súng, nút bắn sáng trở lại, zombie Fat Daddy đi tới liên tục và cào (vệt xước) | `img/sample_timeline_win_16_38s_gift_vulcan.png`, `img/sample_timeline_win_40_85s_vulcan_horde.png` |

Kết luận về CTA/store: trong cả hai nhánh, mã gọi `InstallFullGame -> window.install()` chỉ qua `CTAButton.OnClick`; nút CTA được bật ở bước Vulcan nhưng KHÔNG thấy nút CTA hữu hình trong khung hình (có thể là lớp phủ do Mintegral end card đảm nhiệm — `close_time:15`, `disable_global_click:false`). Phần "end card" thực sự do nền tảng Mintegral vẽ sau `gameEnd()`, không nằm trong file (chưa xác minh được vì SDK thiếu `window.MW_CONFIG` hoàn chỉnh ngoài mạng Mintegral — log lỗi `reading 'locale'`, `getAppName`).

### 5. Đề xuất "kịch bản khởi đầu" (Scenario 0 = "Subway Vulcan" mô phỏng mẫu) cho studio

Tất cả tham số dưới đây phải là trường chỉnh được trong studio (preset lưu lại); giá trị mặc định lấy từ mẫu:

| Nhóm | Tham số | Mặc định (từ mẫu) |
|---|---|---|
| Bối cảnh | map = Subway (ga tàu), tia sáng/sương, camera FPS cố định, FOV Unity (cần đối chiếu), dọc 412x915 | Subway PA28 |
| Người chơi | súng khởi đầu M4A1 skin4: mag 30, kho 480, dmg 30, rate 0,1 s, HP bar (giá trị HP chưa trích được — ASSUMPTION), nạp đạn tự động khi hết băng, nút R thủ công | như bảng súng |
| Điều khiển | vuốt xoay (giới hạn trái-phải/trên-dưới theo `RotateByTouch`), giữ nút bắn, auto-reload, crosshair đổi màu khi trúng | |
| Tutorial | bước 1 "SWIPE TO KILL ZOMBIES" (chờ vuốt), bước 2 "TAP TO SHOOT" (chờ bấm bắn); bật/tắt từng bước; thời gian chờ tối đa (mẫu: vô hạn) | bật cả hai |
| Waves | 5 wave: W1 = FatDaddy120/Female90/Male120/Female120 đi bộ 0,8 m/s + 1 NPC; W2 Male90 chạy; W3 Female90 chạy; W4 Female90 chạy nhanh (anim x1.5); W5 FatDaddy120 chạy 3 m/s | như `state.json` |
| Nhịp độ | delay giữa wave 0 s, người chơi xoay sang điểm kế mỗi wave | 0 |
| Pre-lose / thua | HP=0 hoặc NPC chết -> KHÔNG kết thúc: rơi Vulcan, đóng băng zombie, mở CTA; bật/tắt "thua mềm" | bật |
| Quà thưởng | hộp Vulcan rơi sau wave cuối / sau thua / khi boss chết; Vulcan 30/720, tay + animation Vulcan RaiseUp 1,167 s | Vulcan |
| Phiên thưởng | horde Fat Daddy tiến tới liên tục, bắn Vulcan không giới hạn thực tế | ExtraSession |
| CTA/end card | nút CTA bật sau nhặt Vulcan; click -> `install()`; end card sau thời lượng/số kill cấu hình; auto-redirect: mẫu KHÔNG có (`disable_auto_click:true`) — để tuỳ chọn | 1 store URL cho mọi mạng |
| Âm thanh | BGMMainGame, SFXShootM4A1/ReloadM4A1/ZomHit/ZomDie/ZomAttack/Click/Footstep | 8 clip |

Gợi ý mở rộng (nằm trong luật game): camera lệch/zoom lúc nhặt Vulcan, slow-motion khi HP thấp (near-lose), hiệu ứng "double kill/multi kill" (có `SFX_DOUBLEKILL/MULTIKILL/HEADSHOT` trong SoundConfig), đổi thứ tự/loại zombie theo wave, đẩy Vulcan lên sớm (sau kill thứ N) — các biến thể này sẽ ở tài liệu thiết kế scenario riêng.

### 6. ASSUMPTION / chưa chắc chắn

| # | Nội dung | Mức | Cách kiểm chứng tiếp |
|---|---|---|---|
| 1 | HP tối đa và sát thương zombie chưa trích (chỉ biết `ExtendCharacter.hp` có trường, EnemyCharacterData không đọc được) | chưa biết | đọc trực tiếp từ Unity gốc / `ExtendCharacter` runtime |
| 2 | Hành vi nút bắn Vulcan ở nhánh THẮNG (có bắn được liên tục không, có end card/CTA hiện không) | chưa xác minh | 1 lượt thắng (HP vô hạn) thấy Vulcan trang bị, nút bắn sáng, horde Fat Daddy tiến tới; bot mù không bắn lại được sau khi đổi súng và 2 lượt sau không thắng -> cần bot ngắm tự động trong studio để chứng minh |
| 3 | Nút CTA hữu hình / end card Mintegral không thể quan sát trong môi trường ngoài mạng | không xác minh được | chỉ có thể kiểm bằng công cụ preview của Mintegral |
| 4 | Số giây tuyệt đối (SwiftShader chậm) và tốc độ zombie theo m/s thật | thấp | đo bằng mô phỏng riêng trong studio |
| 5 | Layout ngang (landscape), máy tablet | chưa chụp | chạy lại 1280x720 |
| 6 | Wave: số lượng zombie từ `EnemySpawnNode` đọc runtime (8 zombie + 1 NPC); độ lệch spawn/vị trí chưa trích | trung bình | đọc `ObjectSpawner`/vị trí spawn node |
| 7 | `isMachine=false`/`range=0.2` của ScriptableGun đọc theo thứ tự trường factory; có thể lệch tên trường | thấp | so với `WorldWarZ` |
| 8 | Dữ liệu giải mã từ CDN Mintegral chỉ để phân tích (không nhúng vào studio) | quy tắc | |

Chi tiết máy-đọc: `data/sample_ad.json`.
