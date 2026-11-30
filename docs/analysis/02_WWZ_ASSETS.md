# 02 - WorldWarZ: kiểm kê nội dung và asset (đã dò map, model, animation, audio, VFX, UI; xem mục 8 cho chỗ chưa chắc)

Nguồn: `/mnt/DULIEU/GameGoc/WorldWarZ` (Unity 2022.3.62f3, Force Text, chỉ đọc). Người viết: fork `wwz-assets`.
Script phân tích nằm ở `/tmp/zh_scratch/wwz-assets/` (`guidmap.py`, `scene_sum.py`, `scene_tree.py`, `prefab_sum.py`, `closure.py`).

## 1. Số liệu đã xác minh (lệnh đã chạy)

| Mục | Giá trị |
|---|---|
| Số file `.meta` trong Assets | 20.300 (GUID map dựng đủ 20.300) |
| Dung lượng `Assets/` | 9,9 GB; `_Game` 7,1 GB (Textures 4,2 GB), `Animation_Zombie` 823 MB, `Map` 661 MB, `_Artist asset` 381 MB, `MeshAnimator` 198 MB, `RifleAnimsetPro*` 264 MB |
| Map zombie | 8 map (`Assets/Map/Map WWZombie1..8`), mỗi map 3 section scene -> 24 scene, mỗi scene 0,7-2,6 MB YAML (scene chỉ chứa prefab instance, hình học nằm trong FBX/prefab) |
| Scene trong Build Settings | `scene_Permission`, `scene_Intro`, `scene_Feature`, và `Map WWZombie7/Scene/scene_WWZ07_section1_2.unity` (file này KHÔNG có trên đĩa; trên đĩa chỉ có `scene_WWZ07-section1/2/3.unity`) |
| Thư mục `Tools/` | chứa `.jks/.p12/.keystore/.mobileprovision` - KHÔNG đọc, KHÔNG đưa vào port |
| Converter FBX/Unity tái dùng được | `MobAttack_Studio/pipeline/unity/{fbx,clips,geometry,materials,model-pack,prefab,textures,unity-yaml,audio,sprites,vfx}.mjs` và bộ tương tự trong `AgeEvolution_Studio/pipeline/unity` |

### 1.1 Scene zombie (24 scene, số thực đo)

Cột: objects (số document YAML), prefab instance (tổng / duy nhất), Light theo `m_Type` của Unity (type1 = Directional, type2 = Point, type3 = Rectangle/Area), fog (`m_FogMode` 1 = Linear, 2 = Exp, 3 = ExpSquared), mật độ fog (`m_FogDensity`; với Linear thì dùng Start/End, chưa trích).

| Scene | objects | PI tổng/duy nhất | Light type1/2/3 | Fog mode/density | Skybox material |
|---|---|---|---|---|---|
| WWZ01-s1 | 1388 | 137/63 | 1/5/- | 1 / 0.01 | `Map WWZombie5/Material/M_Sky 3.mat` |
| WWZ01-s2 | 871 | 108/52 | 1/4/- | 1 / 0.01 | (như trên) |
| WWZ01-s3 | 1360 | 104/45 | 1/11/- | 1 / 0.01 | (như trên) |
| WWZ02-s1 | 1516 | 218/60 | -/5/21 | 1 / 0.011 | `Map WWZombie2/Material/M_Sky_Z02.mat` |
| WWZ02-s2 | 1348 | 269/60 | 1/-/- | 1 / 0.005 | M_Sky_Z02 |
| WWZ02-s3 | 1255 | 175/58 | 1/15/22 | 1 / 0.005 | (guid dd76c9b7...) |
| WWZ03-s1 | 1290 | 182/76 | 1/16/34 | 1 / 0.06 | `Map WWZombie3/Material/M_Sky_Z03.mat` |
| WWZ03-s2 | 1366 | 229/79 | 1/17/35 | 1 / 0.06 | M_Sky_Z03 |
| WWZ03-s3 | 1383 | 240/83 | 1/18/37 | 1 / 0.06 | M_Sky_Z03 |
| WWZ04-s1 | 1376 | 114/47 | 1/27/- | 1 / 0.008 | (không skybox: default) |
| WWZ04-s2 | 1502 | 126/44 | 3/-/3 | 1 / 0.008 | (default) |
| WWZ04-s3 | 1583 | 128/44 | 2/-/4 | 3 / 0.022 | `Map WWZombie4/Material/Sky.mat` |
| WWZ05-s1 | 1238 | 170/120 | 1/21/1 | 1 / 0.01 | `M_Sky_Z05 section1.mat` |
| WWZ05-s2 | 1189 | 206/121 | 1/13/2 | 1 / 0.008 | `M_Skybox_Z05 section2.mat` |
| WWZ05-s3 | 1021 | 251/116 | 1/17/- | 1 / 0.008 | `M_Sky_Z05 section1.mat` |
| WWZ06-s1 | 897 | 166/49 | 3/10/7 | 2 / 0.01 | `M_Sky -scene1_Z06.mat` |
| WWZ06-s2 | 799 | 121/39 | 1/10/6 | 2 / 0.012 | `M_Sky-scene2_Z06.mat` |
| WWZ06-s3 | 939 | 189/46 | 3/15/9 | 2 / 0.01 | `M_Sky -scene1_Z06.mat` |
| WWZ07-s1 | 1510 | 175/55 | 1/7/2 | 1 / 0.008 | (default) |
| WWZ07-s2 | 1430 | 172/61 | 1/6/1 | 1 / 0.008 | (default) |
| WWZ07-s3 | 1384 | 181/61 | 1/10/3 | 1 / 0.008 | (default) |
| WWZ08-s1 | 2581 | 304/84 | -/34/42 | 1 / 0.008 | (default) |
| WWZ08-s2 | 1299 | 294/78 | -/28/24 | 1 / 0.008 | (default) |
| WWZ08-s3 | 1570 | 195/69 | -/15/25 | 1 / 0.008 | (default) |

Ghi chú nhận diện chủ đề: Map6 là công viên giải trí (Ferris wheel, wagon, tent, hotdog, cây); Map7 là khu container/ban công/điều hòa/xe cảnh sát; Map8 là khu công nghiệp trong nhà (dây điện, hóa chất, trần/sàn). Chủ đề các map khác sẽ bổ sung ở mục 2.

## 1.2 Rig người chơi FP (LocalPlayer.prefab, đã đọc)

`Assets/_Game/Resources/Player/LocalPlayer.prefab`: `LocalPlayer` -> `head` -> `FPCamera` (CameraRotate, CameraDeath) -> `Anim` (Camera FOV 40? xem dưới, CameraTutorial) -> `weaponcamera` (Camera) -> `weaponroot` -> `gunSpring` (WDragRotation). Có `TurretPos`, `ShockWave`, `DetectEnemyAssistSystem`. Hai camera:
- Camera #1: FOV 40, near 0.1, far 200, ClearFlags=3 (Depth only), depth 0, HDR off -> camera vũ khí (chỉ vẽ lớp súng/tay).
- Camera #2: FOV 60, near 0.1, far 2000, ClearFlags=1 (Skybox), depth -1 -> camera thế giới.
(Cần đối chiếu tên camera nào là camera nào ở bản cuối.)

(Bảng ASSUMPTION / chưa chắc chắn đầy đủ nằm ở cuối file, mục 8.)

## 2. Ánh xạ asset PLA_ZombieHunter -> WorldWarZ (đối chiếu theo GUID, số đo thật)

Cách làm: dựng GUID map của cả hai dự án (WWZ 20.300 GUID, PLA 2.032 GUID), rồi đi theo phụ thuộc (closure) của scene playable thật `Assets/GameplayScenes/scene_wwz02_section1.unity` (Luna đóng gói scene này, xem `03_PLA_PROJECT.md` mục 1.1).

| Số liệu | Giá trị |
|---|---|
| GUID trùng giữa PLA và WWZ | 561 / 2.032 (PLA); tổng 374 MB file PLA trùng GUID với WWZ |
| Trùng GUID nhưng đổi tên/đường dẫn trong PLA | 48 (513 giữ nguyên tên file); PLA đã sắp xếp lại thư mục (vd `Texture/T_FP_W86.tga` <-> WWZ `_Game/Textures/Weapons/FP/T_FP_W86.tga`) |
| Closure scene `scene_wwz02_section1` | 522 asset: .tga 29 file / 111,5 MB (23 file / 81,9 MB trùng WWZ), .png 81 / 54,2 MB, .anim 59 / 47,2 MB, .fbx 26 / 8,8 MB, .mp3 27 + .ogg 14 (~1,3 MB), .mat 94, .prefab 53 |
| Closure `Map6_Zombie` (scene Luna cũ) | 538 asset: .tga 26 / 162,2 MB, .png 91 / 54,6 MB, .fbx 33 / 11,6 MB |

Nhóm dung lượng trong closure `scene_wwz02_section1` (PLA): `ManhGV/Map` 39,7 MB (53 file), `Map/Map WWZombie2` 28,6 MB (47), `_Game/AnimatorAndClip` 23,7 MB, `_Game/Textures` 22,6 MB, `Texture/Turret Break Texture.tga` 16,8 MB (chỉ có trong PLA), `Map/Map WWZombie7` 15,2 MB (texture/mask dùng chung), `Texture/T_FP_W86.tga` 12,6 MB, `Map/Turret Bunkers` 10,9 MB (chỉ PLA), `ManhGV/Effects` 8,0 MB.

### 2.1 FBX scene playable: số đo hình học (FBXLoader của three trong Node, lệnh đã chạy)

QUAN TRỌNG về cách đọc số: FBXLoader trả hình học KHÔNG hàn đỉnh (đỉnh = 3 x tam giác), nên cột "tri" đáng tin, cột đỉnh Unity (đã weld) sẽ nhỏ hơn. Cột "bones" là số node Bone mà FBXLoader đếm (có thể tính cả bone của nhiều LOD).

| FBX (PLA) | KB | mesh/skinned | tri | bones | Có trong WWZ cùng GUID? |
|---|---|---|---|---|---|
| `Map/Map WWZombie2/Mesh/WWZ_02.fbx` (môi trường sewer) | 1.282 | 221/0 | 10.536 | 0 | CÓ nhưng KHÁC: bản WWZ 1.207 KB, 8.576 tri |
| `Map/Map WWZombie2/Mesh/Glass_Z02.fbx` | 166 | 62/0 | 334 | 0 | không (chỉ PLA) |
| `Map/Map WWZombie3/Mesh/StoneDebis.fbx` | 35 | 1/0 | 104 | 0 | không |
| `Map/Turret Bunkers/Mesh/TZHospital.fbx` | 229 | 2/0 | 4.875 | 0 | không |
| `Model/FPS_anim_W50.fbx` (súng FP) | 167 | 4/2 | 2.521 | 3 | CÓ nhưng KHÁC: WWZ 150 KB, 2.305 tri |
| `Model/FPS_anim_W87.fbx` (súng FP) | 169 | 2/1 | 4.344 | 3 | CÓ nhưng KHÁC: WWZ 140 KB, 3.564 tri |
| `_Artist asset/Animations/Weapons/FP/FPS_anim_W114.fbx` (plasma) | 209 | 2/0 | 5.011 | 0 | không (chỉ PLA) |
| `Model/Bullet.fbx`, `Headbullet.fbx`, `lightning.fbx`, `Skybox.fbx` | 28/35/12/38 | 1-2/0 | 28/13/40/544 | 0 | CÓ, giống số liệu |
| `Model/FP_Launcher_HellfireMissile.fbx` | 86 | 9/0 | 945 | 0 | CÓ, giống |
| `Model/Turret_Broken.fbx`, `Turret_Mesh_BH06.fbx` | 248/69 | 1-3/0 | 7.064/1.162 | 0 | không |
| `ManhGV/Bot/bot_zom_Nurse.fbx` (= WWZ `_Game/Meshes/Character/Zom_Nurse.fbx`) | 298 | 3/3 | 3.228 | 75 | CÓ, giống |
| `_Game/MDuc/.../bot_zom_BigHand.fbx` (= WWZ `.../Model/Zombie_Rig.fbx`) | 3.425 | 3/3 | 1.789 | 37 | CÓ, giống |
| `_Game/Meshes/Character/Zom_BigHand.fbx` | 447 | 11/9 | 3.882 | 126 | CÓ, giống |
| `bot_zom_bomber_base.fbx` / `bot_zom_dog_base.fbx` / `Hand.fbx` | 200/479/103 | 3/2, 1/1, 1/1 | 1.274/1.736/459 | 42/32/35 | không (PLA tự có) |
| `Weapon98_Twin GIX-16.fbx` (súng FM) | 218 | 1/0 | 5.717 | 0 | CÓ, giống |

Kết luận quan trọng cho "faithful": PLA chứa BẢN SỬA của vài asset trùng GUID (`WWZ_02.fbx`, `FPS_anim_W50`, `FPS_anim_W87`). Khi port phải chọn nguồn chuẩn: playable = bản PLA (nó là thứ chạy trong sample ad), game gốc = bản WWZ; báo chênh lệch bằng số liệu (bảng trên) thay vì nói "giống 100%".

### 2.2 Model WWZ cần cho zombie "thường" (đã đo)

14 prefab skin `Assets/_Game/Prefabs/Bot/Full_Zom_*.prefab` (Bikini, Builder_Mix, Doctor_Mix, Infector_Z, Lurker, Male, Men, Nurse, Nurse_Mix, Police, Screamer, Slimnaked, Suit, Woman, Women_Mix) dùng chung `Zombie_Normal.controller`. Mỗi skin: SkinnedMeshRenderer LOD0 + LOD1 (cùng FBX, mesh khác fileID), Animator `applyRootMotion=1`, avatar lấy từ chính FBX skin, collider capsule trên các bone (Spine, Spine1, Arm, ForeArm, UpLeg, Leg) gắn `HittableObject.cs`, `StencilShadow` (tắt), `BotRootMotionAnimator`.

| FBX skin (WWZ `_Game/Meshes/Character/`) | KB | skinned mesh | tri (tất cả LOD) |
|---|---|---|---|
| Zom_Woman (trong ảnh ref: zombie nữ tóc trắng) | 173 | 2 | 1.180 |
| Zom_Men (trong ảnh ref: zombie nam có râu) | 181 | 2 | 1.174 |
| Zom_Police / Zom_Slimnaked | 177 / 178 | 2 | 1.264 / 1.262 |
| Zom_Bikini / Zom_Infector_Z / Zom_Lurker / Zom_Nurse_Mix / Zom_Male | 274-299 | 3-4 | 2.784-3.132 |
| Zom_Nurse | 298 | 3 | 3.228 |
| Zom_Screamer / Zom_JumperClaw / Zom_JumperTongue | 306 / 310 / 327 | 3 | 3.116 / 3.304 / 3.648 |
| Zom_Builder_Mix / Zom_Doctor_Mix / Zom_Suit / Zom_Bomber | 386-392 / 359 | 4-5 | 3.144-4.058 |

(Chú ý: nhận định "Zom_Woman/Zom_Men là hai zombie trong ảnh" là SUY LUẬN từ ngoại hình + tên, chưa so ảnh render; ghi vào ASSUMPTION.)

## 3. Animation: controller, clip, importer (số đo thật)

### 3.1 Cài đặt import FBX đọc từ `.meta` (mẫu đại diện, đã đọc)

| FBX | animationType | weld | normals / tangent | meshCompression | isReadable | optimizeGameObjects | importAnimation / clip |
|---|---|---|---|---|---|---|---|
| WWZ `_Game/Meshes/Character/Zom_Woman.fbx` (skin zombie) | **3 = Humanoid** (avatarSetup 1, hasExtraRoot 1) | **0 (không weld)** | normalImportMode 1 (Calculate), tangent 2 | 2 (High) | 1 | 0 | importAnimation 0; maxBonesPerVertex 4; globalScale 1, useFileScale 1 |
| WWZ `.../AnimZombie_Normal/ZombieNormal_RunNew01.fbx` (clip) | Humanoid (3) | 1 | normal 0 (Import), tangent 3 | 0 | 0 | 0 | 1 clip `ZombieNormal_RunNew01` frame 1..19, `loopTime 1`, keepOriginalPositionY |
| WWZ `.../ZombieNormal_AnimFalling2.fbx` | Humanoid | 1 | normal 0 | 0 | 0 | 0 | **6 clip tách theo khung** (`ZombieNormal_AnimFalling2`, `..._Crawl_2`, `..._Falling_2`, `..._Crawl_2_to_Stand`, `..._Crawl_Dead`, `CrawlIdle`; lastFrame 675/400/185...) |
| WWZ `_Game/AnimationClips/Weapons/FP/FPS_anim_W82.fbx` (súng FP) | **2 = Generic** (avatarSetup 0) | 1 | normal 2 (None), tangent 2 | 0 | 0 | 0 | importAnimation 1 |

Hệ quả cho port: (a) clip FBX phải tách theo `firstFrame/lastFrame` trong `.meta` (FBXLoader chỉ thấy một `Take 001`, ví dụ `ZombieNormal_Anim.fbx` có 1 take 36,3 s nhưng Unity tách thành nhiều clip); (b) skin zombie Humanoid -> animation retarget theo Avatar, trong Three.js phải map bone theo tên (skeleton 50/75/100 node tùy skin) và kiểm bằng ảnh/số liệu; (c) skin zombie không weld đỉnh + normal Calculate -> phải tính lại pháp tuyến giống Unity khi so sánh.

### 3.2 `Zombie_Normal.controller` (WWZ, dùng chung 14 skin zombie)

Đường dẫn: `Assets/_Game/AnimatorAndClip/Bots/Zombie/AnimZombie_Normal/Zombie_Normal.controller` (77 KB). Đã phân tích: **35 state, 13 blend tree, 15 transition trực tiếp, 15 parameter (đều Float)**: `PoseType, AttackRandom, ExplosionDirection, IsBlowUpExplode, ParamExplosionDirectionForward, ParamExplosionDirectionRight, MoveSpeed, DieRandom, RunRandom, WalkRandom, RandomStun, JumpRandom, RotateRight, ...` (còn parameter nữa, bị cắt ở 40 ký tự đầu).

State (chọn lọc): `Idle`, `IdleAttack`, `IdleSleep` (ZombieNormal_New_Idle 7,9 s), `Run`, `Turn`, `AttackLeft/Right/FromTop`, `Die`, `DieBack`, `DieExplosionBlendTree`, `Stun`, `RunStuck`, `Shock 1/2` (điện giật, speed 1,5), `Crawl/CrawlStart/CrawlIdle/CrawlEnd`, `PlayDead1/2`, `Jiral1/2`, `EatCorpse`, `EatCorpseStandUp`, `JumpStart/JumpLoop/JumpEnd`, `ClimbFence/ClimbFenceStart/ClimbFenceIdle`, `AnyClip`, `IdleDead`. Thời lượng clip FBX đo thật (FBXLoader): Run 0,63-0,77 s (19-23 khung @30fps), Walk 2,13/1,07/1,33 s, Attack_New 1,67 s, Front_Dead 2,83 s, Explosion_DeathBack 2,0 s, Electric_Shock 0,83-2,67 s, Eat_StandUp 12,2 s, Jump 6,27 s, Reborn 9,7 s.

Thư mục clip zombie thường: 49 FBX anim (`AnimZombie_Normal/`), tổng ~ 25 MB trên đĩa, 45 take đo được. Zombie "Horde"/"Normal"/"Builder_Mix" dùng chung controller này (qua `Resources/Bot/Bot_Zombie_*.prefab` -> child `dummyCharacter`, avatar/skin gắn lúc runtime từ `Prefabs/Bot/Full_Zom_*`).

### 3.3 Bảng controller theo loại enemy (WWZ `Resources/Bot/*`)

| Prefab (`_Game/Resources/Bot/`) | controller | FBX/clip chính | ghi chú |
|---|---|---|---|
| Bot_Zombie_Normal, Bot_Zombie_Horde, Zom_Builder_Mix | `Zombie_Normal.controller` | 9 anim, 13,7 MB | closure tính cả texture 22-71 MB (nhiều skin) |
| Bot_Zombie_Armored | `Bot_Zombie_Armored.controller` | `Armored_Walk.fbx`, `Zom_Armored.fbx` (654 KB) | 7 anim 12,6 MB |
| Bot_BigHand | `Bot_BigHand.controller` | `Zombie_Rig.fbx` (3.426 KB, 1.789 tri) | PLA có cùng file |
| Bot_Stinger | `Bot_Stinger.controller` | `Zom_Stinger*.fbx` (600-690 KB) | |
| Bot_Jumper | `JumperTongue_Claw.controller` | `Zom_Jumper_New.fbx` 1.011 KB | 18 audio |
| Bot_Dog_Mix / M_Zom_Dog | `Zom_Dog.controller`/`ZomDog.controller` | `Zom_Dog.fbx` 179 KB, `Anim_Dog_Full.fbx` 890 KB | |
| Bot_Bomber | `Bot_Explosion_mix_Animator.controller` | `Zom_Bomber_Full.fbx` 1.399 KB | |
| Bot_Floater | `Bot_Floater_Controller.controller` | `Floater_Walk.fbx` | 5 anim |
| Bot_Normal_Ogre | `Bot_Normal_Ogre.controller` | `Ogre_*.fbx` | closure có 173,9 MB texture (rất nặng) |
| boss_zom_thrower / Bot_Hulk_Tut | `boss_zom_thrower.controller`/`Bot_Hulk.controller` | `Zom_Boss_Thrower_AllFix.fbx` 4.685 KB | 12 anim 23,8 MB; texture 167 MB |
| Boss_Crasher | `Bot_Crasher.controller` | `Zom_Boss_Crasher*.fbx` | 22 audio |
| zom_support_auto_turret / laser_trap | `Auto Turret.controller` / `Lazer_Trap.controller` | FBX riêng 325-385 KB | 3 anim mỗi cái |
| Bot_Taliban, Bot_Bazooka (lính người) | `Bot_Riffle.controller`, `Bot_Bazooka.controller` | 22 / 16 anim | không phải zombie |

### 3.4 Animation súng FP

PLA dùng: `Weapon26` (FBX `FPS_anim_W75`), `Weapon38` (`FPS_anim_W89`, anim `FPS_anim_W38_Idle/Fire`), `Weapon50` (`FPS_anim_W50`, anim `Reload_On/...`, 5 anim), `Weapon53`/`Weapon60` (tên lửa/napalm, dùng `FPS_anim_W38_Fire`), `Weapon87` (`FPS_anim_W87` + `T_FP_W86.tga` 12,6 MB + `T_FP_FullSkin.tga` = da tay; 5 anim `Reload_On/...`), `Weapon114` (plasma, `FPS_anim_W114`, `NAMHP/Weapon 114`). Các súng này KHÔNG dùng AnimatorController (`ctrl []`), dùng clip `.anim` legacy/được gọi bằng script. FP weapon FBX đã đo: 1 skinned mesh + 2-3 bone (W86: 1.750 tri 2 bone; W87 PLA 4.344 tri; W114: 5.011 tri; W50: 2.521 tri). WWZ có ~70 prefab súng FP (`Resources/Weapons/FP`), 667 file tổng trong `Resources/Weapons`.

Rig người chơi FP gốc (`LocalPlayer.prefab`) và 2 camera đã nêu ở mục 1.2.

## 4. Audio, VFX, UI cho chế độ zombie (số đo thật cho phần PLA đang dùng)

### 4.1 Audio của scene playable (`scene_wwz02_section1`, đo bằng ffprobe)

41 file, 1.352 KB tổng, tổng thời lượng 96,2 s. PLA ĐÃ nén sẵn mạnh: nhạc nền `AudioClip/Background_BH1.ogg` 22,05 s, 8 kHz mono, 69 KB; `1_2.End_Win.ogg` 12 s 12 kHz 98 KB; `1_3.End_Loss.ogg` 8 s 24 kHz 93 KB; `Firing loop w50 Userper.ogg` 0,92 s 48 kHz 63 KB; tiếng kill (`Monsters kill.mp3` 3,3 s 85 KB, `megakill.mp3`, `unstoppable.mp3`, `Godlike 1.mp3`, `KilledSpecialBoss.mp3`); `S_SW_Rocket _fly.ogg`; `Laser_loop_new.ogg` 16 kHz; `Sewerblast_sfx.mp3`. Trong 41 file có 19 file trùng GUID với WWZ (16 mp3 + 3 ogg, cột `wwz` trong JSON); 22 file còn lại chỉ có trong PLA (đã tối ưu riêng, vd `Background_BH1.ogg`, `1_2.End_Win.ogg`, `1_3.End_Loss.ogg`). Âm zombie: closure WWZ cho `Bot_Zombie_Normal` có 16 audio, `Bot_Jumper` 18, `Boss_Crasher` 22, `Bot_Floater` 7 (qua `BotAudioProfile.cs`), mp3 15 file ~300 KB cho skin zombie.

### 4.2 VFX / particle (prefab thật, PLA closure; kích thước prefab trên đĩa)

Máu: `BloodEffectZom.prefab` 599 KB, `Prefabs/BloodEffect.prefab` 359 KB, `BloodExplotionHead.prefab` 1.185 KB (headshot), texture `B.Splat.04_T.png` 105 KB, `bloodliquid1.png` 1.904 KB; va chạm: `ConcreteImpact.prefab` 579 KB, `MetalImpact.prefab` 468 KB; điện: `Electric.prefab` 234 KB + `LightningBeam`; nổ: `BigExplosion_Rocket.prefab` 124 KB, `BomberExplotion 1/2` 1.427 KB mỗi cái (kèm `WaterSplash2.PNG` 9,97 MB, chỉ có trong PLA), `GravityRocketTungRare` 486 KB; booster: `Powerup_Lazer` 524 KB, `powerup_reward_hitable` 500 KB, `VFX_Harvest` 351 KB; muzzle plasma: `NAMHP/Weapon 114/Plasma/Muzzle_Plasma`, `flash`; đạn: `Projectile_Bullet_Norman`, `Projectile_Bullet_E` (đạn điện). Tracer/trail dùng `Headbullet.fbx` (13 tri) và `Bullet.fbx` (28 tri). Cần đo thêm: số particle system và texture atlas từng effect (chưa làm, xem ASSUMPTION).

### 4.3 UI/HUD trong trận (PLA)

Atlas HUD dọc `_Game/Sprites/UI_BattleAtlas1_Portrait.png` 120 KB (+ bản `ManhGV/Cao/Resources/UI/UI/Gameplay/` 66 KB), atlas multikill `UI_BattleAtlas1_Multykill.png` 214 KB, hiệu ứng ammo glow `Blue/Green_AmmoGlowFx(10/30).png` 184-384 KB, `claw.png` 62 KB, `Flare.png` 196 KB. Font: `SVN-Agency FB bold.ttf` (trong closure scene), thêm `SVN-Agency FB.ttf`, `ArchivoNarrow-Regular.ttf`, `Lacquer-Regular_cutscene.ttf` có trong project. Medal/achievement controller: `Medal.controller`, `RewardArchivementController`.

## 5. Bảng kiểm kê port (ưu tiên asset mà PLA_ZombieHunter thực sự dùng, ánh xạ về WWZ)

Ưu tiên theo chỉ đạo: scene playable thật là `scene_wwz02_section1` (sewer, map WWZombie2). Cột "đích tối ưu" là MỤC TIÊU chưa đo; mọi con số kích thước là số trên đĩa (TGA/EXR gốc, chưa phải bản build).

| Asset | Vai trò | Nguồn / kích thước đo | Cần port | Đích tối ưu (chưa đo, là mục tiêu) |
|---|---|---|---|---|
| Môi trường WWZ02 (sewer): `Map/Map WWZombie2/Mesh/WWZ_02.fbx` | hình học map (221 mesh) | PLA 1.282 KB / 10.536 tri; WWZ 1.207 KB / 8.576 tri (KHÁC) | must | gói mesh lượng tử hóa, mục tiêu đo sau (ước lượng < 40 % bản gốc, chưa đo) |
| Texture `T_Z02_Assets.tga`, `T_Z02_Trans.tga` | atlas vật thể + atlas trong suốt | PLA 4.194 KB / 3,71 MB; WWZ `T_Z02_Assets` 1.803 KB (KHÁC) | must | WebP/KTX hạ cỡ theo lớp tài sản; cần so ảnh |
| Lightmap `Lightmap-0_comp_light.exr` WWZ02-S1 + `ReflectionProbe-0.exr` | ánh sáng nướng của map | PLA 4.842 KB + 313 KB; WWZ 7.370 KB | must (ảnh hưởng nhìn) | EXR -> RGBM/LDR WebP; kiểm bằng ảnh Unity vs Three.js |
| `Sewer.fbx` / `SewerWithEffect.prefab`, `Glass_Z02.fbx`, `GlassBroken.prefab` | vật thể cống + kính vỡ | 40 KB (422 tri); 166 KB (334 tri); prefab 489 KB | must / optional (kính) | giữ nguyên hình, nén mesh |
| Skybox: `Skybox.fbx` + `M_Sky_Z02.mat` | bầu trời map 2 | 38 KB (544 tri) | must | texture hạ cỡ |
| 14 skin zombie `Meshes/Character/Zom_*.fbx` + `T_Zom_*.tga` (+ `dissolve-guide.png` 3.162 KB) | zombie thường (Woman, Men, Nurse, Bikini, ...) | FBX 173-392 KB, 1.174-4.058 tri; mỗi texture 3.145 KB (1024², sRGB) | must (ít nhất 4-6 skin) | GLB/pack skinning giữ nguyên bone; texture WebP 512-1024; bỏ dissolve-guide nếu tắt dissolve |
| `Zombie_Normal.controller` + `AnimZombie_Normal/*.fbx` (49 FBX, 45 take, ~25 MB) | bộ animation zombie thường | 77 KB controller; 35 state, 13 blend tree, 15 param | must (chỉ clip dùng) | chỉ giữ clip dùng theo kịch bản, nén track (định dạng clip compact), tách clip theo `.meta` |
| Zombie đặc biệt: BigHand (`Zombie_Rig.fbx` 3.426 KB), Nurse, Bomber, Dog, Ogre boss, Stinger, Jumper | enemy PLA/WWZ | xem bảng enemy trong JSON; texture Ogre 173,9 MB (closure), Thrower 167 MB | optional theo kịch bản | chỉ nhập khi kịch bản cần; hạ texture nặng |
| Súng FP: `FPS_anim_W87/W50/W75/W89/W53/W60/W114.fbx` + `T_FP_W86.tga`, `T_FP_FullSkin.tga` | súng + tay người chơi | W87 PLA 4.344 tri / WWZ 3.564 tri (KHÁC); `T_FP_W86` PLA 12.582 KB vs WWZ 3.146 KB (KHÁC) | must (súng của kịch bản) | giữ rig 2-3 bone; texture WebP 1024-2048 |
| Đạn/trail: `Bullet.fbx` (28 tri), `Headbullet.fbx` (13 tri) | đạn tracer | 28-35 KB | must | nguyên bản (rất nhỏ) |
| VFX: BloodEffectZom, BloodExplotionHead, ConcreteImpact, MetalImpact, Electric, BigExplosion_Rocket, BomberExplotion, Powerup_Lazer, VFX_Harvest | máu, va chạm, nổ, booster | prefab 124-1.427 KB; texture nặng: `WaterSplash2.PNG` 9,97 MB, `bloodliquid1.png` 1.904 KB | must (máu, va chạm, nổ) / optional | dựng lại particle bằng Three.js từ dữ liệu prefab; hạ texture |
| UI: `UI_BattleAtlas1_Portrait.png` 120 KB, `UI_BattleAtlas1_Multykill.png` 214 KB, ammo glow, `claw.png`, font `SVN-Agency FB bold.ttf` | HUD trong trận | ~0,6 MB tổng sprite chính | must | atlas WebP + subset font |
| Audio 41 file (`Background_BH1.ogg`, `End_Win`, `End_Loss`, firing loop, kill voice, rocket, laser) | nhạc/âm trong trận | 1.352 KB, 96,2 s, PLA đã nén (8-48 kHz) | must | nén thêm theo thang audio trong skill, so nghe |
| Navmesh FBX `Nav_*`/`*_NAV*` (37-52 KB, 419-696 tri) và `NavMesh.asset` | lưới điều hướng Unity | 37-52 KB | optional (PLA dùng waypoint, chưa chắc cần navmesh) | bỏ nếu dùng waypoint |

### 5.1 PLA khác WWZ ở đâu (số đo, 561 GUID trùng nhau)

337 file cùng GUID có cùng số byte; **224 file khác số byte** (109 prefab, 59 material, 8 FBX, 7 shader, 7 cs, 4 exr, 4 png, 4 mp3, 3 tga, 3 asset, 3 lighting...). Chênh lớn nhất: `T_FP_W86.tga` PLA 12.582 KB vs WWZ 3.146 KB; `T_Vehicle_Z03.tga` 16.777 vs 12.582 KB; `T_Z02_Assets.tga` 4.194 vs 1.803 KB; lightmap WWZ02-S1 4.843 vs 7.371 KB; `bot_zom_bighand.prefab` 733 vs 121 KB; `BigExplosion_Rocket.prefab` 123 vs 718 KB. Danh sách 60 mục lớn nhất nằm trong JSON (`shared_guid_size_diff_top`). Khuyến nghị: mọi so sánh "giống Unity" phải nêu rõ so với BẢN NÀO (PLA hay WWZ); bản PLA có thể được cắt/đổi so với gốc.

## 6. Ánh sáng, shader và camera — thứ quyết định "nhìn giống game"

- **Ánh sáng nướng**: 24 scene đều có `LightingData.asset` + `Lightmap-N_comp_light.exr` (tổng 32 file EXR, 281 MB trong `Assets/Map`) + `NavMesh.asset`; 22/24 scene có 1 `LightProbeGroup` (trừ WWZ05-s1, WWZ05-s2). PLA giữ 4 lightmap map + vài `ReflectionProbe-0.exr`. Port trung thực cần dùng lightmap/UV2 + light probe (hoặc xấp xỉ có đo sai khác bằng ảnh), không chỉ đèn realtime.
- **Đèn**: mỗi scene có 0-3 Directional (type1), 0-34 Point (type2), 0-42 Rectangle (type3) (bảng 1.1); `RenderSettings` có fog bật (mode 1 Linear là phổ biến, mật độ 0,005-0,06) và skybox material riêng theo map. Màu fog/ambient, intensity, shadow chưa trích đầy đủ (JSON có `fog.color`, `ambient`).
- **Shader**: zombie dùng `Horus/Emission Mask Only` (`_Game/Shader/EmissionMaskOnly.shader`: surface CustomLambert, `_SpecialMask` R = unlit, G = emission, dissolve có `_DissolveNoise` + `_OutlineColor` HDR, pass bóng phẳng tùy chọn, Stencil 200). Map chủ yếu dùng built-in (fileID 10703/10753/108, nhiều khả năng Legacy Diffuse/Transparent) và shader riêng `THIN/Shaders/CutoutSmooth-Diffuse`, `Unlit-Transparent`, `Unlit-Texture-NoFog`, `GodRay 1/2`, `Terrain-4ModifiableDetails`, `Fresnel`, `MANHPT/FireShader/S_Fire, S_Bloom`.
- **Camera**: FOV 40 (near 0,1/far 200, depth-only, dùng cho súng) và FOV 60 (near 0,1/far 2000, skybox) trong `LocalPlayer.prefab`; camera của scene map: FOV 45, near 0,1, far 2000, HDR bật, ClearFlags 1.
- **Texture import mẫu** (`T_FP_W86.tga`): sRGB 1, mipmap 0, maxSize 2048 mặc định, override nền tảng 1024 (compression 3). Skin zombie: `T_Zom_*.tga` 3.145 KB, sRGB, maxSize 2048.
- **Cảnh theo map** (từ tên prefab/FBX, chưa xem ảnh): Map2 sewer/cống; Map3 có `Env_Z03_Tunnel.fbx` (777 KB, 75 mesh, 16.473 tri, ứng viên cho cảnh hầm/ga tàu trong ảnh ref, CHƯA xác minh); Map6 công viên giải trí; Map7 container/ban công; Map8 công nghiệp trong nhà. Số tam giác môi trường đo được: Z01 17.795, Z03 tunnel 16.473, Z04 atlas 20.014, Z05 12.152, Z06 20.168, Z07 11.044, Z08 12.284 (tri; FBX chỉ ~1 MB mỗi map, phần nặng là texture 21-57 MB/map).

## 7. FBX: đọc hình học chính xác và converter có sẵn

- Định dạng: FBX **nhị phân** (`Kaydara FBX Binary`), phiên bản 7.x; ngoại lệ `Models/Effect/Stone1.FBX` là phiên bản 6100 mà `FBXLoader` của three KHÔNG đọc được (1 file, 8 tri, đạn đá).
- Đã chạy thử: `three` FBXLoader trong Node (dùng `node_modules` của MobAttack_Studio) đọc được 165/170 FBX đã thử; 5 lỗi: `Stone1.FBX` (v6100) và 4 clip `climb.fbx`, `climbfence.fbx`, `climbfencedeath 2.fbx`, `jump.fbx` ("window is not defined": FBX nhúng texture, cần shim DOM/bỏ qua ảnh nhúng như `MobAttack_Studio/pipeline/unity/fbx.mjs` đã làm; chưa thử lại). Trả mesh không weld (đỉnh = 3 x tri), skin weight > 4/đỉnh bị cắt về 4 (khớp `maxBonesPerVertex 4` của Unity), clip chỉ thấy 1 `Take 001` (phải tách theo `.meta`).
- Converter sẵn có để tái dùng (đường dẫn thật, đã đếm dòng): `MobAttack_Studio/pipeline/unity/` — `unity-yaml.mjs` (225), `prefab.mjs` (788), `fbx.mjs` (225, đọc FBX + áp `globalScale/useFileScale/weldVertices/normalImportMode` từ `.meta`, tính lại normal theo Unity), `geometry.mjs` (206, indexed + weld), `model-pack.mjs` (586, mesh lượng tử hóa + cây node), `clips.mjs` (64), `materials.mjs` (245), `textures.mjs` (161), `audio.mjs` (75), `vfx.mjs`, `sprites.mjs`, `ui.mjs`, `tmp-font.mjs`, `localization.mjs`, `unity-artifacts.mjs`; cùng bộ có thêm `merge-models.mjs`, `merge-ui.mjs`, `level-content.mjs`... trong `AgeEvolution_Studio/pipeline/unity/`. Công cụ đo/ảnh: `pipeline/models/{contact-sheet,measure-export,model-rows}.mjs`. `StudioCore-sources/pipeline` chỉ có `export` + `networks` (không có converter Unity).
- Công cụ máy có: `gltfpack` (`~/.nvm/versions/node/v26.13.1/bin/gltfpack`), `meshoptimizer`, `sharp`, `fflate`, `ffmpeg-static` (trong node_modules của MobAttack); `ffprobe`/`ffmpeg` hệ thống. KHÔNG có Blender/assimp/FBX2glTF.
- Cách chứng minh "giống Unity" (đề xuất, chưa làm): (1) oracle số liệu từ Unity (vertexCount, triangle count, bounds, bindposes, số bone của chính mesh import) xuất bằng script editor chạy trên BẢN SAO project hoặc qua UnityMCP đọc-chỉ (không ghi vào `Assets/`); (2) so từng mesh theo tên + tri + bbox với bản đọc bằng converter; (3) ảnh chụp Unity vs Three.js cùng camera (map, skin, súng FP) + sai số pixel; (4) clip: so độ dài, số track, khung đầu/cuối theo `.meta`.

## 8. ASSUMPTION / chưa chắc chắn / chưa làm

| # | Điều | Trạng thái | Cách xác minh |
|---|---|---|---|
| A1 | `scene_WWZ07_section1_2.unity` có trong EditorBuildSettings nhưng không có trên đĩa | đã xác minh `ls`; scene thật không rõ | hỏi chủ dự án / mở Unity |
| A2 | Tên camera trong `LocalPlayer` ứng với FOV 40 (súng) và FOV 60 (thế giới) | suy luận từ ClearFlags/depth | đọc script `CameraRotate`/`WeaponCamera`, so ảnh |
| A3 | FBXLoader trả đỉnh không weld; "bone" là số node Bone đếm được (có thể gồm nhiều LOD) | cách đọc đã nêu | dùng `fbx.mjs` của MobAttack (weld theo `.meta`) và oracle Unity |
| A4 | Zom_Woman và Zom_Men là hai zombie trong ảnh ref | suy luận từ tên/ngoại hình | render + so ảnh |
| A5 | Súng trong ảnh ref (súng trường xanh/xám, 28/480) là `Weapon87` (`FPS_anim_W87` + `T_FP_W86` + `T_FP_FullSkin`) hoặc súng khác | CHƯA xác minh; PLA có W26/38/50/53/60/87/114 | render từng súng, so ảnh; đối chiếu số đạn với báo cáo gameplay |
| A6 | Shader built-in `fileID` 10703/10753/108 là Legacy Diffuse/Transparent... | đoán theo mã built-in Unity | tra bảng built-in resources / đọc Unity |
| A7 | FBX chỉ có trong PLA (`bot_zom_bomber_base`, `bot_zom_dog_base`, `Hand`, `Glass_Z02`, `Sewer`, `TZHospital`, `Turret_*`, `FPS_anim_W114`) có phải bản xuất lại từ asset WWZ | chưa rõ nguồn | so tri/bbox với FBX tương ứng trong WWZ |
| A8 | Closure có thể thừa (đi qua prefab effect dùng chung) nên MB trong bảng là cận trên; kích thước là file nguồn (TGA/EXR), không phải kích thước build Luna (Luna nén texture tối đa 512, quantSize 65) | đã nêu | đo gói build thật sau |
| A9 | Tách clip theo `.meta` mới kiểm 3 FBX mẫu; chưa tách cho toàn bộ 49 FBX zombie | chưa làm | script đọc `clipAnimations` |
| A10 | `Zombie_Normal.controller`: danh sách parameter bị cắt (>15 ký tự đầu liệt kê), điều kiện transition và nội dung blend tree chưa parse | chưa làm | mở rộng `ctrl_sum.py` |
| A11 | Đèn: intensity/màu/shadow/range; fog color/start/end; vị trí light probe; ambient chưa trích hết | chưa làm (JSON có trường thô) | mở rộng `scene_sum.py` |
| A12 | Vị trí camera người chơi và điểm spawn theo scene mới đếm cấu trúc (`MapConfigBehaviour`: AllHouses -> houses -> pointLists), chưa xuất toạ độ | chưa làm | export toạ độ từ `MapHouse` + scene; liên quan fork gameplay |
| A13 | VFX: chưa đếm particle system/texture atlas từng prefab; chưa đo mesh các prefab VFX | chưa làm | phân tích `ParticleSystem` YAML |
| A14 | Controller và cách phát animation của súng FP: closure không thấy `.controller` cho Weapon26/38/50/53/60/87 (chỉ `.anim`) | chưa biết script phát clip | đọc `WeaponController`/Animation component |
| A15 | Chủ đề hình ảnh của Map1/4/5 và vị trí "ga tàu/hầm" trong ảnh ref (ứng viên `Env_Z03_Tunnel.fbx`) | chưa xác minh bằng ảnh | render hoặc mở scene bằng UnityMCP đọc-chỉ |
| A16 | Chế độ gốc (turret BeachHead) khác chế độ FP súng cầm tay của PLA: asset zombie/map/súng FP dùng chung nhưng script/rig khác | theo `01_WWZ_GAMEPLAY.md` | đối chiếu với `03_PLA_PROJECT.md` |
| A17 | `Stone1.FBX` (v6100) và 4 clip FBX leo rào/nhảy không đọc được bằng FBXLoader trong Node | đã nêu mục 7 | shim DOM hoặc bỏ qua ảnh nhúng; Stone1 cần converter khác (không có Blender/assimp) |
| A18 | Các con số "đích tối ưu" là mục tiêu, chưa đo | đã nêu | đo trong giai đoạn tối ưu |

## 9. Tệp liên quan

- Dữ liệu máy đọc: `docs/analysis/data/wwz_assets.json` (24 scene, 30 enemy prefab, 170 FBX đã đo, closure PLA, audio PLA, 60 chênh lệch PLA/WWZ lớn nhất, bảng port).
- Script tái chạy được (scratch, ngoài repo): `/tmp/zh_scratch/wwz-assets/{guidmap,scene_sum,scene_tree,prefab_sum,closure,map_closure,bot_table,pla_closure,ctrl_sum,fbxstat.mjs,build_report}.py|mjs`. Nếu cần giữ lại phải chép vào `pipeline/` của studio (chưa làm, vì fork này không được ghi file khác ngoài hai file được giao).
