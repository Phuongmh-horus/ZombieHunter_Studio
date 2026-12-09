# ASSETS_UNITY — Chuyển asset Unity (PLA/WWZ) sang dữ liệu Three.js, có bằng chứng

Ngày: 2026-11-30. Người làm: agent EXTRACTION. Mã: `studio/pipeline/unity/`, runtime: `studio/src/game/engine/`, dữ liệu: `studio/data/unity/`, công cụ xem và chụp: `studio/tools/assets/`.

Quy ước: **[ĐO]** = số liệu do script tạo trong phiên này (tái tạo được bằng lệnh ở mục 1); **[GIẢ ĐỊNH]** = chưa có bằng chứng; **[XẤP XỈ]** = cố ý không trùng khớp hoàn toàn với Unity. Mỗi số liệu đều ghi rõ lấy từ bản PLA hay WWZ.

## 0. Kết luận ngắn

- **Nguồn hình học là chính kết quả import của Unity**, không dựng lại từ FBX. Script đọc `Library/Artifacts` của PLA (SerializedFile v22, có type tree) bằng `lib/typetree.mjs`, giải mã `Mesh` (cả `CompressedMesh` khi `meshCompression > 0`), `Transform`, bind pose và `SkinnedMeshRenderer`. Khi so với `m_LocalAABB` do Unity lưu, AABB có sai lệch tối đa **4,8e-5 m** ở tier original và **4,83e-5 m** ở production, trên 19/27 mesh có artifact [ĐO, PLA].
- **Animation khớp chính xác với nguồn**: mọi clip mà controller hoặc vũ khí dùng đều là `.anim` dạng generic (đường cong rotation, position, scale theo đường dẫn), không có clip humanoid muscle nào. Script tính đường cong Hermite đúng theo quy tắc của Unity (tangent `inSlope/outSlope`; tangent vô hạn thì giữ bước), rồi bake ở các thời điểm key cộng lưới 120 Hz. Cả 43/43 clip có thời lượng khớp `m_StopTime − m_StartTime`. Khi phát lại bằng nội suy tuyến tính/slerp, sai số ở điểm giữa hai mẫu tối đa là 0,024 (rad hoặc m) [ĐO]. Không cần cắt take FBX theo `.meta` vì controller không trỏ tới clip FBX nào.
- **Mặc định Unity mới hiển thị đúng; PLA đặt màu theo Gamma**: `ProjectSettings m_ActiveColorSpace: 0`. Runtime vì thế chạy ở chế độ gamma: không encode sRGB khi xuất và không chuyển màu texture (`setupUnityRenderer`). Điều này sửa lại giả định "Linear" trong `CONTRACTS.md` mục 2 (xem REQUESTS R1).
- **Không có ảnh chụp từ Unity** trong cả hai dự án hay trong `docs/analysis/img`; Unity Editor 2022.3.62f3 có cài trên máy nhưng nhiệm vụ cấm chạy nó. Vì vậy việc so hình chỉ dựa trên ảnh render của chính chúng ta. Mọi khẳng định khớp đều dựa trên số liệu ở mục 5, không có cặp ảnh Unity/three để đặt cạnh nhau.

## 1. Chạy lại (trong `studio`)

```bash
node pipeline/unity/convert-scene.mjs            # scenes/wwz02_section1.json (+ mesh/texture/lightmap 3 tier); --only gameplay để chỉ lấy dữ liệu sim
node pipeline/unity/convert-models.mjs [id...]   # models/<prefab>.json (+ mesh/texture/clip 3 tier)
node pipeline/unity/convert-audio.mjs            # audio.json + 41 clip 3 tier
node pipeline/unity/convert-vfx.mjs              # vfx/<id>.json (tham số ParticleSystem)
node pipeline/unity/convert-wwz-subway.mjs       # scenes/wwz_subway_*.json (project WWZ)
node pipeline/unity/convert-ui.mjs               # ui/ui.json + sprite HUD 3 tier
node tools/assets/oracle.mjs                     # bảng oracle (mục 5) + data/unity/oracle.json
CHROME_PATH=/usr/bin/google-chrome node tools/assets/shots.mjs all     # contact sheet -> docs/analysis/img/assets_*.png
CHROME_PATH=/usr/bin/google-chrome node tools/assets/ui-sheet.mjs      # assets_ui.png, assets_wwz_subway.png
```
- Đường dẫn Unity lấy từ `ZH_PLA_ROOT` (mặc định `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter`) và `ZH_WWZ_ROOT` (mặc định `/mnt/DULIEU/GameGoc/WorldWarZ`). Script chỉ đọc; không ghi gì vào dự án Unity.
- Thời gian [ĐO]: models ≈ 38 s, scene ≈ 27 s, audio 7 s (ffmpeg), vfx 17 s, ui 90 s, shots models ≈ 2 phút (166 trang). Lần chạy đầu quét `Library/Artifacts` rồi cache tên vào `pipeline/unity/.cache/` (đã gitignore).
- Thư viện YAML `yaml@2.9.1` được vendor vào `pipeline/unity/vendor/yaml` (ISC) vì studio chưa có dependency này, không sửa `package.json`.
- Lấy lại từ AgeEvolution_Studio (có ghi nguồn ở đầu tệp): `unity-yaml.mjs`, `geometry.mjs`, `decodeTga` (có TGA 16-bit), cấu trúc `prefab.mjs` (instance lồng nhau, XOR fileID, stripped, `setPath`), cách mã hóa delta/zigzag/byte-plane của `model-opt.mjs`/`mesh-decoder.js`, cách khóa biên skin khi simplify, và ý tưởng chỉ mục artifact theo tên.

## 2. Định dạng

| Tệp | Nội dung |
|---|---|
| `data/unity/models/<id>.json` | `nodes[]` {n, p, t, r(xyzw), s, off, layer, tag} theo TRS cục bộ của Unity; `parts[]` {node, id mesh, mats, skin{bones[], rootBone, aabb Unity, nullBones}}; `materials` (tên shader cùng mọi thuộc tính và texture); `textures` (thiết lập importer + tệp của từng tier); `meshes` (số đỉnh/tam giác, bindposes column-major, AABB Unity, AABB giải mã, `via`); `colliders[]`; `anchors`; `animators[].controller` (tham số, state, transition); `legacyAnimation[].named` (Fire/Idle/ReloadIn/On/Out); `clips`; `behaviours[]` (mọi field script, tham chiếu được đổi sang `{node}`/`{asset}`); `components[]` (AudioSource, ParticleSystem…) |
| `data/unity/<tier>/meshes/<id>.zmesh` | `[u32 độ dài header][header JSON][block...]`, codec `src/game/engine/mesh-codec.js`. original: float32 cho position/normal/tangent/color/uv/uv1, skinIndex u16, weight f32. production/lite: pos/uv/uv1 u16 lượng tử hóa theo hộp bao, normal i8, color u8, skin u8 (tổng weight = 255), delta + zigzag + byte-plane, chỉ số dạng high-water |
| `data/unity/<tier>/clips/<id>.json` | `{name, duration, loop, legacy, wrapMode, events[], tracks:[{path, prop: quaternion/position/scale, times, values}]}`, giá trị ở không gian cục bộ Unity, path tính tương đối với GameObject của Animator/Animation |
| `data/unity/<tier>/textures/<id>.(png/webp)` | original PNG ở độ phân giải gốc; production/lite WebP |
| `data/unity/scenes/<id>.json` | `gameplay` (paths, rewardPoints, spawns, player, weapons, plasmaGun, playerHP, uiManager, gasTanks, sewers) + `render` (objects có matrix thế giới của Unity, mats, lightmap {index, st}; cameras; lights; fog; ambient; skybox; lightmaps; counts) |
| `data/unity/<tier>/lightmaps/` | original = bản sao EXR float tuyến tính, không đổi; production 1024 / lite 512 = WebP 8-bit lưu `srgb(giá trị tuyến tính)/3`, runtime nhân `lightMapIntensity = 3` |
| `data/unity/audio.json`, `<tier>/audio/` | 41 clip: bản gốc copy y nguyên; production MP3 mono 96 kbps; lite MP3 mono 48 kbps 22,05 kHz; `usedBy` = (tệp, script, field) tham chiếu tới clip |
| `data/unity/vfx/<id>.json` | node + từng ParticleSystem (module đang bật, MinMaxCurve/Gradient đã rút gọn, renderer + material + texture 3 tier) |
| `data/unity/ui/ui.json`, `ui/<tier>/` | 55 sprite (cắt từ atlas theo rect trong `.meta`), `usedBy` (node, anchor, sizeDelta, color, active), `referenceHud` |
| `data/unity/manifest.json` | mỗi tệp đầu ra có: `file, bytes, sha256, tier, kind, id, source{project, path, guid, sha256, fileID}`, với mesh thêm verts/tris/bones, với clip thêm keys/tracks, với model thêm verts/tris/bones/clips; kèm `totals` theo tier |
| `data/unity/oracle.json`, `evidence-*.json` | số liệu oracle; log của từng trang render (lỗi, hộp bao, thời điểm clip) |

**Tọa độ**: mọi giá trị đều giữ ở không gian Unity. Runtime đặt nội dung vào `createUnityRoot()` (Group có `scale.z = −1`), tức `three.z = −unity.z`, áp chung cho đỉnh, xương và clip. three tự đảo winding vì định thức âm. Camera và các vật thể đặt trực tiếp trong không gian three thì dùng `unityPoseToThree`: vị trí `(x, y, −z)`, quaternion `(−x, −y, z, w)`.

## 3. API runtime (src/game/engine)

```js
import { UnityAssets, createUnityRoot, createUnityModel, createUnityScene, createUnitySkybox,
         applyUnityCamera, applyCullingMask, setupUnityRenderer, unityPoseToThree } from './engine/unity-model.js';
const assets = new UnityAssets({ baseUrl: 'data/unity/', tier: 'production', fetchBuffer?, fetchJson?, loadTexture? }); // tier: original|production|lite
setupUnityRenderer(renderer);                       // gamma pipeline của PLA
const world = createUnityRoot(); scene.add(world);
const s = await createUnityScene(assets, 'wwz02_section1', { lightmaps: true });   // {root, objects, cameras, fog, json}
scene.add(s.root); scene.fog = s.fog; scene.add(await createUnitySkybox(assets, s.json));
applyUnityCamera(camera, s.cameras[0]); applyCullingMask(s.objects, s.cameras[0].cullingMask);
const z = await createUnityModel(assets, 'bot_zombie_nor_nurse');  // {json, root, nodes[], parts[{part, mesh, shadow}], animator, legacy}
world.add(z.root); z.root.position.set(x, y, zUnity); z.root.quaternion.set(...);  // giá trị Unity, nằm dưới world
await z.animator.playState('Move', { fade: 0.25 });  // state của controller -> motion + speed; play(clipId,{loop,speed,fade,startTime})
z.animator.update(dt);
const gun = await createUnityModel(assets, 'Weapon50'); await gun.legacy.playLegacy('Fire');   // tốc độ 2.0 theo WeaponController.cs
```
- Muốn đổi cách đọc tệp (gói ad dùng base85/dataURL) thì truyền `fetchBuffer/fetchJson/loadTexture`. Mesh và texture được cache theo `UnityAssets`, các instance dùng chung geometry.
- Root prefab đang `inactive` trong prefab (nurse, các vật thể pool) sẽ được bật khi tạo instance. Cờ gốc nằm ở `root.userData.inactiveInPrefab`.
- `clip.userData.events` giữ `{time, functionName}` để sim/hiệu ứng tự kích hoạt. `missingPaths` liệt kê các track mà model không có xương tương ứng; Unity cũng bỏ qua những track này.

## 4. Tầng (tier) và quy tắc

| Tier | Mesh | Texture | Clip | Lightmap | Audio |
|---|---|---|---|---|---|
| original | float32, giữ toàn bộ đỉnh/tam giác/xương như artifact Unity | PNG lossless ở độ phân giải nguồn | bake Hermite: mọi key + lưới 120 Hz | EXR gốc | bản sao byte |
| production | lượng tử hóa (lỗi vị trí ≤ hộp/65535), không giảm tam giác | max = min(maxTextureSize của importer: override Android nếu có, nếu không lấy mặc định; 1024), WebP q85; texture dữ liệu (normal/mask/noise, `_SpecialMask`, `_DissolveNoise`, `_Mask`) dùng WebP lossless | giảm key với giới hạn: pos 0,2 mm, rot 0,001 rad, scale 5e-4; làm tròn 5 chữ số | 1024, WebP q90 | MP3 mono 96k |
| lite | meshoptimizer `simplifyWithAttributes`, mục tiêu: nhân vật 0,5, vũ khí 0,6, scene 0,7, đạn 1; sai số ≤ 2 % kích thước; khóa biên nhóm material và biên vùng xương chính | max = luật Luna của bản PLA đã phát hành (`luna.json`: 512, riêng icon 256), không vượt production | pos 1 mm, rot 0,004 rad; làm tròn 4 chữ số | 512 | MP3 mono 48k 22,05 kHz |

Luật texture được chọn: tier lite tái hiện đúng giới hạn 512 px mà Luna đã dùng cho ad PLA thật. Tier production giữ tối đa 1024 nếu importer Unity cho phép. Phần lớn texture nhân vật có importer 512 (zombie 512).

**Tổng byte theo tier** [ĐO, `manifest.json totals`, gồm mọi tệp đã xuất: 13 model, scene wwz02, 2 tile subway WWZ, 41 audio, VFX, 55 sprite]: original **139 170 359 B**, production **11 682 145 B**, lite **5 720 226 B**, JSON dữ liệu 868 272 B. Theo từng asset (mesh + texture + clip) [ĐO]:

| Asset | original | production | lite |
|---|---|---|---|
| Big_Hand_Arm | 3 304 600 | 192 782 | 120 922 |
| Powerup_Lazer | 2 167 026 | 238 320 | 134 390 |
| Projectile_Bullet_E | 92 988 | 24 650 | 9 912 |
| Projectile_Bullet_Norman | 59 310 | 10 490 | 10 490 |
| Weapon114 | 2 167 026 | 238 320 | 134 390 |
| Weapon50 (tay + súng) | 2 063 670 | 179 809 | 62 194 |
| Weapon87 | 10 563 374 | 276 364 | 122 438 |
| bot_zom_bighand | 7 207 492 | 828 633 | 460 345 |
| bot_zom_bomber | 4 833 991 | 541 203 | 349 958 |
| bot_zom_dog_suicide | 5 796 912 | 806 356 | 515 383 |
| bot_zombie_nor_nurse (18 clip) | 11 134 222 | 1 867 966 | 891 488 |
| powerup_reward_hitable | 64 683 | 15 924 | 11 968 |
| scene wwz02_section1 (mesh + texture + lightmap) | 45 747 059 | 3 948 190 | 2 030 980 |

Gói Facebook 2 MB: tier lite của scene wwz02 đã chiếm khoảng 2,03 MB (mesh + texture + lightmap), nên với profile này vẫn phải cắt bớt nội dung (chọn texture hoặc clip). Việc cắt là thao tác người dùng bấm, không tự động hạ chất lượng (CONTRACTS mục 5).

## 5. Oracle số liệu (`node tools/assets/oracle.mjs`, bản PLA trừ khi ghi WWZ)

Cách đọc bảng:
- `fbxTris`: số tam giác FBXLoader đọc thẳng từ tệp FBX.
- `unityVerts`: số đỉnh trong artifact Unity.
- `our*`: dữ liệu của chúng ta.
- `aabbErr*`: max |center/extent| của AABB giải mã so với `m_LocalAABB` Unity lưu, đơn vị m.
- `bones`: số bind pose của mesh. `skinBones`: số phần tử `m_Bones` trên SkinnedMeshRenderer.
- Với mesh có artifact, số tam giác của chúng ta bằng số trong artifact Unity, vì mesh được giải mã trực tiếp. So với `fbxTris`, số tam giác trùng ở mọi mesh trừ `Usurper_FP`: 2009 so với 2008, nhiều khả năng do Unity bỏ một tam giác suy biến khi import [GIẢ ĐỊNH]. Số đỉnh khác FBX vì Unity weld/tách đỉnh theo normal và UV.
- Clip: `unityDuration` đọc lại từ YAML `.anim`. `maxBakeError` tính ở điểm giữa hai mẫu, theo rad với rotation và theo m với position.

#### Mesh

| model | mesh | via | fbxTris | unityVerts | ourVerts | ourTris | liteTris | bones | skinBones | aabbErrOriginal | aabbErrProduction | unityAabbExtent |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Big_Hand_Arm | Zom_BigHand_Hand_LOD0 | artifact:PLA | 459 | 508 | 508 | 459 | 412 | 30 | 30 | 0 | 4.56e-7 | 0.996877, 0.703602, 0.525375 |
| Powerup_Lazer | nongsung2 | fbxloader-fallback (by node name) | 1817 | – | 2616 | 1817 | 1296 | 0 | – | – | – | – |
| Powerup_Lazer | thansung | fbxloader-fallback (by node name) | 3194 | – | 4313 | 3194 | 2056 | 0 | – | – | – | – |
| Projectile_Bullet_E | HeadBullet_1 | fbxloader-fallback (ASSUMPTION: fileID->name by shape) | 3 | – | 9 | 3 | 3 | 0 | – | – | – | – |
| Projectile_Bullet_E | HeadBullet_2 | fbxloader-fallback (ASSUMPTION: fileID->name by shape) | 10 | – | 26 | 10 | 10 | 0 | – | – | – | – |
| Projectile_Bullet_Norman | HeadBullet_1 | fbxloader-fallback (ASSUMPTION: fileID->name by shape) | 3 | – | 9 | 3 | 3 | 0 | – | – | – | – |
| Projectile_Bullet_Norman | HeadBullet_2 | fbxloader-fallback (ASSUMPTION: fileID->name by shape) | 10 | – | 26 | 10 | 10 | 0 | – | – | – | – |
| Weapon114 | nongsung2 | fbxloader-fallback (by node name) | 1817 | – | 2616 | 1817 | 1296 | 0 | – | – | – | – |
| Weapon114 | thansung | fbxloader-fallback (by node name) | 3194 | – | 4313 | 3194 | 2056 | 0 | – | – | – | – |
| Weapon50 | tay_Cam | artifact:PLA | 216 | 231 | 231 | 216 | 128 | 0 | – | 0.000013 | 0.0000126 | 0.293234, 0.411175, 0.294417 |
| Weapon50 | Usurper_FP | artifact:PLA | 2009 | 2358 | 2358 | 2008 | 1203 | 2 | 2 | 0.000025 | 0.000025 | 0.256798, 0.173632, 0.71997 |
| Weapon87 | Taycam | artifact:PLA | 780 | 808 | 808 | 780 | 468 | 0 | – | 0.000015 | 0.0000153 | 0.36922, 0.110499, 0.138316 |
| Weapon87 | FP_Skin | artifact:PLA | 3564 | 3252 | 3252 | 3564 | 2138 | 3 | 3 | 0.000029 | 0.0000289 | 0.46324, 0.229412, 0.791298 |
| bot_zom_bighand | oci_1 | artifact:PLA | – | 24 | 24 | 12 | 12 | 0 | – | 0 | 1.01e-7 | 0.07011, 0.035023, 0.061594 |
| bot_zom_bighand | Zom_BigHand_Hand_LOD0 | artifact:PLA | 459 | 508 | 508 | 459 | 412 | 30 | 30 | 0 | 4.56e-7 | 0.996877, 0.703602, 0.525375 |
| bot_zom_bighand | Zom_BigHand_Mun_Break | artifact:PLA | 70 | 54 | 54 | 70 | 70 | 0 | – | 0.000007 | 0.000007 | 0.168052, 0.16252, 0.16802 |
| bot_zom_bighand | Zom_BigHand_Hand_LOD0 | artifact:PLA | 459 | 508 | 508 | 459 | 412 | 6 | 6 | 0 | 4.56e-7 | 0.996877, 0.703602, 0.525375 |
| bot_zom_bighand | Zom_BigHand_LOD0 | artifact:PLA | 1260 | 960 | 960 | 1260 | 906 | 20 | 20 | 0 | 2.59e-7 | 0.562238, 1.099412, 0.353274 |
| bot_zom_bighand | Zom_BigHand_Mun_LOD0 | artifact:PLA | 70 | 54 | 54 | 70 | 70 | 5 | 5 | 0 | 4.96e-7 | 0.183565, 0.177523, 0.18353 |
| bot_zom_bomber | Bot_Explosion_mix_Leg_hurt | artifact:PLA | 322 | 248 | 248 | 322 | 312 | 28 | 28 | 0 | 4.07e-7 | 0.521879, 0.693665, 0.370013 |
| bot_zom_bomber | Bot_Explosion_mix_LOD1 | artifact:PLA | 916 | 711 | 711 | 916 | 780 | 28 | 28 | 0 | 5.1e-7 | 1.614082, 1.280735, 0.615394 |
| bot_zom_bomber | oci_1 | artifact:PLA | – | 24 | 24 | 12 | 12 | 0 | – | 0 | 1.01e-7 | 0.07011, 0.035023, 0.061594 |
| bot_zom_dog_suicide | LOD0 | artifact:PLA | 1736 | 1392 | 1392 | 1736 | 1222 | 31 | 31 | 0 | 4.96e-7 | 0.194603, 0.741699, 0.950058 |
| bot_zom_dog_suicide | oci_1 | artifact:PLA | – | 24 | 24 | 12 | 12 | 0 | – | 0 | 1.01e-7 | 0.07011, 0.035023, 0.061594 |
| bot_zombie_nor_nurse | oci_1 | artifact:PLA | – | 24 | 24 | 12 | 12 | 0 | – | 0 | 1.01e-7 | 0.07011, 0.035023, 0.061594 |
| bot_zombie_nor_nurse | Zom_Nurse_LOD2 | artifact:PLA | 678 | 688 | 688 | 678 | 576 | 25 | 25 | 0.000048 | 0.0000483 | 0.858428, 0.902967, 0.182682 |
| powerup_reward_hitable | Icon_powerup | artifact:PLA | 348 | 384 | 384 | 348 | 176 | 0 | – | 0 | 3.5e-7 | 0.266041, 2.237464, 2.237464 |

#### Clip

| model | name | unityDuration | duration | durationMatch | loop | events | tracks | maxBakeError | weightedKeys | keysOriginal | keysProduction | keysLite |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Weapon50 | FPS_anim_W50_Fire | 0.166667 | 0.166667 | true | false | 0 | 4 | 0.0002129 | 0 | 84 | 14 | 8 |
| Weapon50 | FPS_anim_W50_Idle | 0.041667 | 0.041667 | true | false | 0 | 6 | 0 | 0 | 36 | 6 | 6 |
| Weapon50 | FPS_anim_W50_Reload_In | 0.5 | 0.5 | true | false | 1 | 6 | 0.0000785 | 0 | 366 | 35 | 17 |
| Weapon50 | FPS_anim_W50_Reload_On | 1 | 1 | true | false | 1 | 6 | 0.0000165 | 0 | 726 | 27 | 15 |
| Weapon50 | FPS_anim_W50_Reload_Out | 0.958333 | 0.958333 | true | false | 1 | 6 | 0.0000936 | 0 | 702 | 60 | 26 |
| Weapon87 | FPS_anim_W87_Fire | 0.166667 | 0.166667 | true | false | 0 | 5 | 0.0003638 | 0 | 105 | 23 | 13 |
| Weapon87 | FPS_anim_W87_Idle | 0 | 0 | true | false | 0 | 7 | 0 | 0 | 7 | 7 | 7 |
| Weapon87 | FPS_anim_W87_Reload_In | 0.4 | 0.4 | true | false | 0 | 7 | 0.0001267 | 0 | 343 | 50 | 24 |
| Weapon87 | FPS_anim_W87_Reload_On | 1 | 1 | true | false | 0 | 7 | 0.0000114 | 0 | 847 | 35 | 19 |
| Weapon87 | FPS_anim_W87_Reload_Out | 0.766667 | 0.766667 | true | false | 0 | 7 | 0.0001267 | 0 | 651 | 86 | 36 |
| bot_zom_bighand | Hit | 0.166667 | 0.166667 | true | false | 0 | 51 | 0.0055164 | 0 | 1071 | 309 | 195 |
| bot_zom_bighand | bot_zom_bighand_Attack2 | 3.8 | 3.8 | true | false | 3 | 81 | 0.023094 | 0 | 37133 | 6321 | 3272 |
| bot_zom_bighand | bot_zom_bighand_Idle | 3.333334 | 3.333334 | true | true | 0 | 81 | 0.0000049 | 0 | 32563 | 384 | 221 |
| bot_zom_bighand | bot_zom_bighand_Dead | 2.8 | 2.8 | true | false | 0 | 82 | 0.009384 | 0 | 27734 | 4122 | 1941 |
| bot_zom_bighand | bot_zom_bighand_Walk_Start | 1.033333 | 1.033333 | true | false | 0 | 82 | 0.0027444 | 0 | 10332 | 1087 | 516 |
| bot_zom_bighand | bot_zom_bighand_Walk | 1.033333 | 1.033333 | true | true | 0 | 82 | 0.0013974 | 0 | 10332 | 988 | 482 |
| bot_zom_bighand | bot_zom_bighand_Run | 0.7 | 0.7 | true | true | 0 | 82 | 0.0102102 | 0 | 6970 | 1064 | 538 |
| bot_zom_bomber | bot_zom_bomber_walk | 2 | 2 | true | true | 0 | 62 | 0.0041399 | 0 | 14942 | 2096 | 971 |
| bot_zom_bomber | bot_zom_bomber_hit | 1.333333 | 1.333333 | true | false | 0 | 62 | 0.0109002 | 0 | 10044 | 1777 | 906 |
| bot_zom_bomber | bot_zom_bomber_dead | 3.2 | 3.2 | true | false | 2 | 62 | 0.0129456 | 0 | 23870 | 3832 | 1850 |
| bot_zom_bomber | bot_zom_bomber_explode | 1.533333 | 1.533333 | true | false | 3 | 62 | 0.0185577 | 0 | 11532 | 2047 | 1178 |
| bot_zom_dog_suicide | bot_zom_dog_jump_start_Fixed | 0.2 | 0.2 | true | false | 0 | 93 | 0.0200304 | 0 | 2418 | 680 | 517 |
| bot_zom_dog_suicide | bot_zom_dog_jump_onair_Fixed | 1 | 1 | true | false | 0 | 93 | 0.0243549 | 0 | 11253 | 837 | 640 |
| bot_zom_dog_suicide | bot_zom_dog_jump_landing_Fixed | 0.266667 | 0.266667 | true | false | 0 | 93 | 0.019224 | 0 | 3069 | 686 | 475 |
| bot_zom_dog_suicide | bot_zom_dog_run_Fixed | 1.066667 | 1.066667 | true | true | 0 | 93 | 0.0225593 | 0 | 11997 | 3173 | 1997 |
| bot_zom_dog_suicide | bot_zom_dog_idle_Fixed | 3.2 | 3.2 | true | false | 0 | 93 | 0.0000825 | 0 | 35901 | 1054 | 537 |
| bot_zom_dog_suicide | bot_zom_dog_dead_Fixed | 2.133333 | 2.133333 | true | false | 2 | 93 | 0.0087244 | 0 | 24005 | 2967 | 1522 |
| bot_zom_dog_suicide | bot_zom_dog_dead1_Fixed | 1.133333 | 1.133333 | true | false | 3 | 93 | 0.0236906 | 0 | 12834 | 2705 | 1831 |
| bot_zom_dog_suicide | bot_zom_dog_attack_Fixed | 1.6 | 1.6 | true | false | 0 | 93 | 0.0239704 | 0 | 18042 | 4448 | 3070 |
| bot_zom_dog_suicide | Hit_Fixed | 0.666667 | 0.666667 | true | false | 0 | 93 | 0.0053812 | 0 | 7533 | 895 | 522 |
| bot_zombie_nor_nurse | Attack_2 | 2.4 | 2.4 | true | true | 0 | 75 | 0.0203465 | 0 | 22210 | 2878 | 1407 |
| bot_zombie_nor_nurse | Run_2 | 0.733333 | 0.733333 | true | true | 0 | 52 | 0.0077838 | 0 | 4680 | 1231 | 688 |
| bot_zombie_nor_nurse | idle | 3.333334 | 3.333334 | true | true | 0 | 51 | 0.000061 | 0 | 20507 | 640 | 303 |
| bot_zombie_nor_nurse | Dead | 2.733334 | 2.733334 | true | false | 0 | 51 | 0.0124938 | 0 | 16850 | 3709 | 1884 |
| bot_zombie_nor_nurse | Death_1 | 2.533337 | 2.533337 | true | false | 0 | 75 | 0.0192368 | 0 | 24069 | 3724 | 2038 |
| bot_zombie_nor_nurse | Run_1 | 0.6 | 0.6 | true | true | 0 | 52 | 0.0137012 | 0 | 3796 | 1152 | 624 |
| bot_zombie_nor_nurse | walk_1 | 2.133333 | 2.133333 | true | true | 0 | 52 | 0.0016277 | 0 | 13419 | 1348 | 623 |
| bot_zombie_nor_nurse | walk_2 | 1.066667 | 1.066667 | true | true | 0 | 52 | 0.0033051 | 0 | 6708 | 1066 | 493 |
| bot_zombie_nor_nurse | ZombieNormal_Explosion_DeathBack | 3 | 3 | true | false | 0 | 32 | 0.0111956 | 0 | 11552 | 3872 | 1938 |
| bot_zombie_nor_nurse | ZombieNormal_Explosion_DeathForward 1 | 3 | 3 | true | false | 0 | 27 | 0.0071759 | 0 | 9747 | 4813 | 2446 |
| bot_zombie_nor_nurse | ZombieNormal_Explosion_DeathLeft2 | 3 | 3 | true | false | 0 | 27 | 0.0127373 | 0 | 9747 | 4529 | 2358 |
| bot_zombie_nor_nurse | ZombieNormal_Explosion_DeathRight2 | 3 | 3 | true | false | 0 | 27 | 0.003444 | 0 | 9747 | 3482 | 1580 |
| bot_zombie_nor_nurse | Eat_StandUpDontFix | 11.3 | 11.3 | true | false | 0 | 51 | 0.0028139 | 0 | 70129 | 10022 | 4343 |

#### Scene

| id | project | yamlMeshRendererDocs | yamlPrefabInstances | flattenedMeshRenderers | activeEnabled | exported | lightmapped | lightingDataEntries | lightingDataUnmatched | missingMesh | paths | spawns |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| wwz02_section1 | PLA | 327 | 26 | 841 | 43 | 41 | 25 | 27 | 2 | 2 | 8 | 10 |
| wwz_subway_001 | WWZ | 1 | 0 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | – | – |
| wwz_subway_ench_001 | WWZ | 1 | 0 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | – | – |

#### Tier bytes

| tier | total | mesh | texture | clip | lightmap | audio | ui-sprite | model | scene | vfx |
|---|---|---|---|---|---|---|---|---|---|---|
| lite | 5720226 | 1003768 | 2128662 | 1675671 | 18938 | 598935 | 294252 | – | – | – |
| original | 139170359 | 3377708 | 106398678 | 17475939 | 4842555 | 1351669 | 5723810 | – | – | – |
| production | 11682145 | 1260232 | 5400870 | 3338508 | 40242 | 1035869 | 606424 | – | – | – |
| data | 868272 | – | – | – | – | – | – | 264424 | 208911 | 268788 |


Ghi chú về scene: YAML có 327 tài liệu `MeshRenderer`. Sau khi bung 26 PrefabInstance thì có 841 renderer, nhưng chỉ 43 renderer vừa active vừa enabled (phần lớn là các prefab `MapHouse/*MHs` bị tắt, không dùng trong playable). Chúng ta xuất 41 renderer, thiếu 2 (mục 6). `LightingData.asset` có 27 bản ghi lightmap; 25 bản khớp với renderer đã xuất, 2 bản không khớp vì thuộc renderer không active hoặc thiếu mesh. Tất cả 27 đèn trong scene đều là Baked và đang tắt. Vì vậy không đèn realtime nào ảnh hưởng tới bản Unity; ánh sáng nằm hoàn toàn trong lightmap.

## 6. Khác biệt với Unity (liệt kê thẳng)

1. **Không có artifact Unity cho 4 FBX**: `FPS_anim_W114.fbx` (Weapon114, Powerup_Lazer), `SkyBox/Skybox.fbx` (mesh vòm trời trong scene), `Model/Headbullet.fbx` (đạn). Với các tệp này, mesh được dựng lại bằng FBXLoader theo cách Unity import (bỏ pivot, đổi đơn vị theo `.meta`, lật trục x, đảo winding). Chưa có oracle Unity cho chúng (`via: fbxloader-fallback`). Tệp `Headbullet` không ánh xạ được fileID sang tên mesh, nên tạm gán theo hình dạng **[GIẢ ĐỊNH]**: HeadBullet_2 (vệt dài 4,5 m trước khi nhân scale) là `Trail`, HeadBullet_1 là `Norman`. Bản WWZ có cùng GUID và cùng byte nhưng Library của WWZ cũng không có artifact này. Riêng skybox WWZ có cùng byte nhưng `.meta` khác (meshCompression 0 và 3), nên không dùng thay được.
2. **Màu và blending**: Unity chạy Gamma; runtime mô phỏng bằng cách tắt hoàn toàn quản lý màu. Fog: three tính theo độ sâu view-space, còn Unity linear fog dùng độ sâu clip; hai cách khác nhau ở rìa màn hình **[XẤP XỈ]**.
3. **Lightmap production/lite**: lượng tử hóa 8-bit trên thang `srgb(L)/3` (max của bản bake là 7,06 tuyến tính, tức 2,32 sau mã hóa: không có kênh nào bị cắt [ĐO]) rồi nén WebP q90. Unity Android dùng RGBM (EncodingQuality 1), nên phần lượng tử trong game gốc cũng khác.
4. **Planar shadow `Horus/BakeShadow`**: tái hiện đúng shader gồm pass thứ hai, stencil `Equal 0/IncrWrap` và phép chiếu theo `_LightDirection`. Riêng gốc `objectOriginY` lấy từ transform của node renderer **[GIẢ ĐỊNH]**: với SkinnedMeshRenderer, Unity có thể dùng ma trận của root bone. Thuộc tính dissolve và emission trên material zombie không được shader BakeShadow sử dụng. Shader `Horus/Emission Mask Only` **không xuất hiện** trong closure PLA của 4 zombie (đã kiểm tra shader của mọi material).
5. **Shader xấp xỉ**: `Horus/Unlit/Decoration` (M_FP_W114) bỏ lớp `_Decor/_Mask`; `Horus/GodRay 2` chưa áp `_Fade` của `MyLib.cginc` ngoài phần falloff uv; `UI/HealthBarCustomColor` (thanh máu trên đầu zombie) chỉ vẽ texture, chưa có logic fill. `Custom/CutoutShader` chỉ ghi stencil (ColorMask 0) nên được vẽ vô hình. Không material nào trong scene đọc stencil này.
6. **Animator**: dữ liệu controller (state, transition, điều kiện, exitTime, duration) được xuất đầy đủ. Tuy nhiên `UnityAnimator.playState` chỉ phát motion của state cùng crossfade; việc chạy state machine (điều kiện, exit time, interruption) là phần của sim. Với blend tree 1D (bighand `MoveStyle`), runtime chọn child có threshold gần nhất thay vì blend **[XẤP XỈ]**. Bighand dùng lại `Hit.anim` của nurse. Có 21/51 path không tồn tại trên rig của bighand; runtime bỏ qua các path đó giống như cách Unity bind theo path. 30 path trùng tên vẫn được áp dụng. Mọi clip khác bind đủ 100 % path [ĐO, `evidence-models-production.json` → `missingPaths`].
7. **Weighted tangent**: số key `weightedMode ≠ 0` bằng 0 trên mọi clip [ĐO], nên công thức Hermite không trọng số là đủ.
8. **Clip vũ khí**: Animation của prefab vũ khí rỗng (`m_Animations: []`). Clip được nạp lúc chạy từ `WeaponInfo` (`AssignAnimationClips`), nên converter cũng lấy clip từ đó. `Fire` phát với speed 2.0 (`WeaponController.cs` dòng 314). `FPS_anim_W87_Idle` dài 0 s và `FPS_anim_W50_Idle` dài 0,0417 s, đúng như trong YAML.
9. **Camera đầu game**: `PlayerView._totalRotate = (−27, −0,4)` là giá trị serialized. Ảnh scene dùng transform tĩnh của MainCamera (euler x = 3,5°), chưa áp xoay lúc chạy của PlayerView. Sim/runtime cần áp phần này.
10. **Collider**: `spawnSpace` là pose prefab (T-pose). Lúc chạy phải gắn collider vào node xương (`colliders[].node`) để collider đi theo animation như Unity.
11. **LOD**: không prefab zombie nào có LODGroup; nurse chỉ có renderer `Zom_Nurse_LOD2` dùng mesh `Zom_Nurse_LOD2` (688 đỉnh). Đây là mesh mà PLA thực sự dùng, không phải bản LOD0 1175 đỉnh của FBX.
12. **VFX**: chỉ xuất tham số ParticleSystem; chưa có bộ phát hạt ở runtime. Phát lại sau này chắc chắn là **[XẤP XỈ]**. `LightningBeam` là LineRenderer.
13. **Subway WWZ**: `Asset_Subway_001` và `Asset_SubwayEnch_001` chỉ là **một mesh mỗi prefab**: một module sàn/đường ray, không phải cả ga tàu như trong ảnh mẫu. Prefab không mang lightmap, nên ảnh render dùng đèn trung tính do viewer thêm vào (không phải đèn của Unity).

## 7. Bằng chứng ảnh (đã mở xem)

- `docs/analysis/img/assets_model_<id>.png`: từng model gồm front/side/back với lưới 1 m, pose prefab, và 4 khung (0, ⅓, ⅔, 1) của mỗi clip. Tier production, 166 trang, 0 lỗi console [ĐO]. Đã xem nurse, bomber, dog, bighand, Weapon50.
- `assets_fps.png`: WeaponCamera của wwz02 (FOV 37, near 0,28, depth 1, chỉ clear depth) với Weapon50 (tay + minigun) và Weapon87 ở các clip Fire/Idle/ReloadIn/On/Out, cùng Weapon114 không có clip. 21 trang, 0 lỗi.
- `assets_scene_wwz02.png`, `assets_scene_wwz02_landscape.png`: scene nhìn từ transform MainCamera, có/không lightmap, kèm overlay WayPoint.
- `assets_ui.png` (55 sprite HUD), `assets_wwz_subway.png`.
- Không có ảnh Unity để so. Ảnh mẫu trong `docs/analysis/img/sample_*.png` là của game khác (playable mẫu C), nên không dùng để so asset.

## 8. Âm thanh, VFX, HUD (pass 2)

- Âm thanh: 41 clip trong closure của scene (đi qua 243 tệp), khớp con số 41 của phân tích giai đoạn 1. original 1 351 669 B, production 1 035 869 B, lite 598 935 B. `usedBy` ghi script và field gọi tới clip, ví dụ `WeaponInfo.audioClip` (Firing loop W50/W87), `AudioStartBarrel/EndBarrel`, `AudioReloadIn/Out`, `AudioManager.AttackSounds`, `MedalsUI._medalAudioClips`, `ScreenImpactEffect.audioClips`, `AudioEndGame.*`.
- VFX: 11 tệp. BloodEffectZom 5 hệ hạt, MetalImpact 4, ConcreteImpact 5, BomberExplotion 1 và 2 mỗi cái 12, Electric 2, LightningBeam 1 line, BloodExplotionHead 10, muzzle Weapon50 2. Projectile_Bullet_Norman/_E là mesh nên được xuất như model.
- HUD (`ui.json referenceHud`): Unity có thanh HP (`HealthBar/ProcessBg`, `HPImage`), nút reload (`HUDObject/ReloadButton`, `IconReload`, `ReloadCircle`), crosshair (4 thanh `white`), icon súng (`NormalGroup/IconWeapon`, `WeaponIcon/Weapon53, Weapon98`, `Weapon114`). **Không có nguồn Unity** cho: icon trái tim, avatar cùng dòng "KILL THEM ALL", nút bắn tròn (PLA bắn bằng cách giữ ngón tay ở bất kỳ đâu), icon M4A1 và định dạng "28/240".

## 9. Chưa làm / giới hạn

- Chưa có bộ phát hạt ở runtime cho VFX (mới có dữ liệu). Chưa có ảnh bằng chứng cho VFX.
- Chưa dùng light probe (`LightingData` có 84 probe SH). Nhân vật dùng shader unlit `BakeShadow` nên không cần probe; chỉ ảnh hưởng tới Lambert khi không có lightmap.
- Chưa render tier original/lite thành ảnh (shots có `--tier`, mới chạy production). Tier original của lightmap cần EXRLoader, chỉ dùng trong viewer.
- Chưa so khung hình với Unity vì không có ảnh Unity; muốn so cần chụp từ Editor (không được phép trong nhiệm vụ này).
- `REQUESTS.md` R1: sửa `CONTRACTS.md` mục 2 ("Linear" thành "Gamma" cho PLA).

## 10. Map WWZ: 8 map × khu 1 và 3 (2026-12-01)

```bash
node pipeline/unity/convert-wwz-maps.mjs [wwz01_s1 ...]      # 16 scene -> data/unity/scenes/wwz0N_sK.json + mesh/texture/lightmap 3 tier (~2 phút)
node pipeline/gameplay/wwz-map-geometry.mjs                  # -> data/gameplay/maps/<id>.json + catalog.json (~6 phút: A* tránh collider)
node tools/tests/zh_maps_test.mjs                            # sim trên 17 map + kích thước 3 bản xuất
```
Ảnh thu nhỏ `data/gameplay/maps/thumbs/<id>.webp` (320×180, camera người chơi, HUD ẩn) và ảnh trong game được chụp từ chính bản xuất S0 của từng map bằng `scratch/maps/export_all.mjs` + `CHROME_PATH=/usr/bin/google-chrome node scratch/maps/shots.mjs` (scratch, không phải công cụ giao hàng).

- **Nguồn**: `Assets/Map/Map WWZombie{1..8}/Scene/scene_WWZ0N-section{1,3}.unity` (WWZ02 viết hoa `Scene_WWZ02-Section1`, WWZ06 `scene_WWZ06-Section1`; tên được dò không phân biệt hoa thường). Phần render dùng đúng bộ chuyển đổi của wwz02 (`convert-scene.mjs`, thêm `def.skip` để bỏ renderer dưới `MapConfigBehaviour` — gizmo mà `Start()` tắt). Mesh từ `Library/Artifacts` của WWZ, lightmap từ `LightingData.asset` (nhị phân, đọc bằng `typetree.mjs`) + EXR trong thư mục scene: **lightmap có đủ** ở cả 16 khu (1–2 tấm 2048, ghi 1024/512 như wwz02; không kênh nào bị cắt).
- **Camera**: render.cameras[0] là camera tổng hợp `MainCamera (LocalPlayer FPCamera on turret spawn 0)` = TurretSpawnPoint × `Turret{id}.prefab/GunSpawnPoint` × `LocalPlayer.prefab/head/FPCamera/Anim` (FOV 60, culling mask 638647831); runtime tìm camera tên MainCamera nên không cần đổi.
- **Súng**: scene WWZ mang `gameplay.weaponRig` (WeaponController + MainCamera của wwz02_section1), `provider.js` đặt súng PLA theo đó.
- **Skybox**: map có `Skybox/Panoramic` dùng `createUnitySkybox`; mọi map còn có vòm `Skybox_*` dùng `Assets/SkyBox/Skybox.fbx` (không có artifact): thêm giả định `576fe7c07509…:4300000 → mesh 'Skybox'` (FBX chỉ có một mesh) để dựng bằng FBXLoader.
- **Shader thêm** (`engine/unity-materials.js`, đọc nguồn `.shader` của WWZ): `Horus/Unlit/Transparent`, `Horus/UnlitTransparentWithOpacity`, `Horus/GodRay 3` (falloff hẹp dần theo uv.y), `Horus/Unlit/Texture - No Fog`, `Horus/Terrain/4 Details` / `4 Rotatable Details`; `Unlit/S_Fire*`, `Unlit/S_Bloom`, `PLCustoms/Fresnel`, `Legacy Shaders/Particles/Additive` vẽ cộng sáng [XẤP XỈ, ≤ 1 vật/map]. Sửa: `Mobile/Diffuse` bỏ qua `_Color` (shader không có thuộc tính này; WWZ03 `M_Assets_Z03` để đỏ làm cả map đỏ). Renderer không có lightmap trên map WWZ (cỏ, kính, phông xa) nhận `AmbientLight` = màu sky × intensity [XẤP XỈ SH skybox]; wwz02 không đổi.
- **Cắt sau lưng turret**: vật có mọi góc hộp bao lệch > 115° so với hướng turret và xa > 8 m bị bỏ khỏi `render.objects` (`counts.culledBehindTurret`; thực tế 0–3 vật/khu: các khu chỉ dựng phía trước).
- **Gói ad**: `assetManifest` chỉ gói scene của map đã chọn (`unityFilesFor`) và thay scene json bằng bản gọn (`replace`): bỏ `gameplay.colliders`, `gameplay.mapConfig`, `render.lights`, TRS lặp của từng object (wwz08_s1: 885 KB → 242 KB trước khi nén). Level xuất mang `mapGeo` (map gameplay json không kèm `pathSource`/nguồn) qua hook `GameAdapter.exportLevel` (`src/export/game-hooks.js prepareExportLevel`).

Số byte [ĐO, 2026-12-01]. Cột scene = file bank tier `ad` (mesh production + texture/lightmap lite) mà `unityFilesFor` chọn, json là kích thước trên đĩa (ad gói bản gọn, minify, deflate). `bytes.ad` / `bytes.lite` là hai trường của `catalog.json`. Cột cuối = file HTML xuất S0 (`data/levels/2.json`) mạng generic, base85, đủ model/audio/runtime.

| map | tên | scene ad (mesh / texture / lightmap / json) | `bytes.ad` | `bytes.lite` | ad S0 generic b85 |
|---|---|---|---:|---:|---:|
| wwz02 | PLA · Ga ngầm (wwz02) | 668 956 / 1 174 132 / 18 938 / 199 414 | 2 061 440 | 1 948 616 | 4 542 551 |
| wwz01_s1 | Map 1 · Khu 1 | 529 960 / 321 740 / 36 580 / 456 675 | 1 344 955 | 1 299 951 | 3 481 485 |
| wwz01_s3 | Map 1 · Khu 3 | 417 288 / 321 740 / 44 778 / 422 443 | 1 206 249 | 1 170 585 | 3 404 610 |
| wwz02_s1 | Map 2 · Khu 1 | 266 576 / 683 598 / 25 224 / 628 984 | 1 604 382 | 1 581 082 | 3 814 495 |
| wwz02_s3 | Map 2 · Khu 3 | 328 000 / 669 382 / 21 920 / 799 943 | 1 819 245 | 1 796 597 | 3 861 648 |
| wwz03_s1 | Map 3 · Khu 1 | 540 376 / 203 428 / 34 714 / 477 029 | 1 255 547 | 1 215 971 | 3 385 668 |
| wwz03_s3 | Map 3 · Khu 3 | 598 872 / 203 428 / 31 268 / 597 715 | 1 431 283 | 1 389 851 | 3 438 626 |
| wwz04_s1 | Map 4 · Khu 1 | 631 532 / 811 048 / 25 188 / 588 385 | 2 056 153 | 1 974 141 | 4 093 433 |
| wwz04_s3 | Map 4 · Khu 3 | 645 844 / 816 874 / 18 512 / 660 434 | 2 141 664 | 2 059 596 | 4 104 626 |
| wwz05_s1 | Map 5 · Khu 1 | 455 296 / 371 508 / 25 930 / 534 816 | 1 387 550 | 1 343 138 | 3 540 531 |
| wwz05_s3 | Map 5 · Khu 3 | 439 764 / 374 116 / 46 470 / 640 948 | 1 501 298 | 1 456 078 | 3 556 850 |
| wwz06_s1 | Map 6 · Khu 1 | 623 860 / 763 396 / 41 048 / 493 405 | 1 921 709 | 1 871 269 | 4 147 728 |
| wwz06_s3 | Map 6 · Khu 3 | 589 732 / 737 614 / 35 498 / 585 068 | 1 947 912 | 1 898 684 | 4 107 996 |
| wwz07_s1 | Map 7 · Khu 1 | 470 916 / 542 072 / 18 370 / 672 880 | 1 704 238 | 1 682 986 | 3 659 341 |
| wwz07_s3 | Map 7 · Khu 3 | 427 548 / 540 984 / 19 224 / 659 474 | 1 647 230 | 1 628 498 | 3 645 054 |
| wwz08_s1 | Map 8 · Khu 1 | 414 256 / 218 996 / 24 402 / 884 768 | 1 542 422 | 1 528 434 | 3 347 676 |
| wwz08_s3 | Map 8 · Khu 3 | 383 640 / 218 996 / 15 206 / 564 045 | 1 181 887 | 1 167 863 | 3 284 284 |

**5 map được chọn (2026-12-07, ADR 0016):** `wwz01_s1`, `wwz03_s3`, `wwz07_s1`, `wwz05_s3`, `wwz08_s1`. Số đo xuất Order 1 / Order 2 mới nằm ở `docs/SCENARIOS.md`; cột "ad S0 generic b85" ở trên là số của đợt 01/12 (kịch bản S0 cũ) và đã lỗi thời.

Mọi map WWZ nhẹ hơn wwz02 (3,28–4,15 MB so với 4,54 MB): texture WWZ là atlas (2–12 texture/khu), mesh 13–41 nghìn tam giác.

**Chưa port / khác Unity**
1. 6 renderer (5 vật khác nhau) thiếu mesh (không có artifact trong Library WWZ, FBX nhiều mesh nên không đoán được tên theo fileID): `Z05.fbx` `Trans_alpha.005` (wwz05_s3), `Z06_Cirus.fbx` `Asset_Z06_Float_001` + `Asset_Z06_Window` (wwz06_s1, s3). Vòm `Skybox.fbx` đã có ở cả 16 khu.
2. Light probe, đèn realtime: mọi đèn scene WWZ là Baked và tắt; không dùng probe.
3. Phông xa (ảnh nhà/rừng dạng tấm `Cutout smoothly/Diffuse`) nằm sau fog end nên gần như toàn màu fog, giống công thức linear fog của Unity; chưa có ảnh Unity để so.
4. NavMesh (`NavMesh.asset`, Detour nhị phân) chưa giải mã: đường zombie dựng bằng A* trên collider (docs/GAMEPLAY.md mục 6).
5. Mesh collider (16–20/khu) không dùng làm tường; capsule không có trên đạo cụ.

## 11. Zombie thường có mẫu route (2026-12-07)

Thêm 5 prefab zombie thường của playable PLA vào `pipeline/unity/convert-models.mjs` (Model Lab / Kịch bản › Zombie chọn được ngay):

| Model | Route mẫu trong scene PLA | Clip đi / đánh (Unity) | Ghi chú |
|---|---|---|---|
| `bot_zombie_nor_suit` | `zombieNorsuit` | `walk_2` / `Attack` | 1400 tris, chậm (0,79 m/s Unity; Studio dùng số walker chung) |
| `bot_zombie_nor_nurse_mix` | `zombieNornursemix` | `Run_1` / `Attack_2` | |
| `bot_zombie_nor_woman_mix` | `zombieNorwormanmix` | `walk_1` / `Attack_1` | |
| `bot_zombie_nor_bikini` | botType 8 hoặc 12 (đi bộ, không có trạng thái rơi/trồi) | `Zombie_Walk_Fast` / `ZombieNormal_Attack_New` | controller `AC_ZomNorFall`, không có clip nhảy WWZ (khác tên xương) |
| `bot_zombie_nor_woman_eat` | đặt tay (ăn xác) | `Eat_StandUpFix` | pose `sleep` (nurse_eat đã xóa, mục 12) |

* suit / nurse_mix / woman_mix nhận thêm 3 clip nhảy WWZ (`JumpLoop_1/2`, `JumpEnd_2`) cắt từ `ZombieNormal_Jump.fbx`, retarget theo tên xương như nurse.
* `pla.json` có thêm số liệu `bot_zombie_nor_suit` và `bot_zombie_nor_woman_mix` (chạy `extract-pla.mjs`; scene PLA đã chuyển sang `Assets/Map/Map WWZombie2/Scene/`, truyền `ZH_PLA_SCENE`). Chạy lại sẽ đổi `scene.player.HPMax` 500→1000 và `weaponType` của 2 reward vì dự án Unity đã đổi: phần đó **không** được ghi đè vào `pla.json` lần này.
* Hit volume lấy từ collider prefab (`map-geometry.mjs`); thanh máu nhỏ áp cho mọi `bot_zombie_nor_*`.
* Xác minh: dựng thật + chơi thử cả 4 loại đi bộ trong `dist/ZombieHunter.html` (có texture, đi, đánh), 0 lỗi console. Dung lượng ad level 1 gần như không đổi vì chỉ model dùng trong màn mới được đóng gói.

## 12. Zombie đã xóa khỏi Studio (2026-12-07)

Theo yêu cầu, **gỡ hẳn** 3 loại zombie và mọi thứ chỉ phục vụ chúng: `bot_zombie_nor_woman_mixTestClim` (tụt từ mái), `bot_zombie_nor_crawl_bikini` (trồi từ cống), `bot_zombie_nor_nurse_eat`.

* Model, texture, mesh, clip chỉ của 3 model này bị xóa khỏi `data/unity` (9 file, 1,9 MB); file dùng chung với model khác được giữ (99 file tham chiếu chung: texture/clip/mesh của woman_mix, bikini, bikini_Fall, nurse...). `manifest.json`, `hitboxes.json`, `pla.json` (số liệu + bot trong các config PLA không phải config đang phát) đã cập nhật; `extract-pla.mjs` có danh sách `REMOVED` để lần trích sau không đưa lại.
* Tư thế đến `descend` và `emerge` (và công tắc của chúng trong Kịch bản › Địa hình) bị bỏ; còn `fall` (bikini_Fall) và `sleep` (woman_eat).
* Route: bỏ pool `zombieNorCrawl` (CrawlMapHouse) và `sewer` (nắp cống wwz02); pool `zombieNorwormanmixClim` (JumpMapHouse) **giữ** vì nurse thường vẫn nhảy theo đó. Vai `feature` ở wwz02 giờ là nurse đi làn trái, `emerge` bỏ; vai `opening` kiểu "ăn xác" dùng `bot_zombie_nor_woman_eat`.
* Kịch bản/preset cũ còn tên zombie đã xóa vẫn chạy: `LEGACY_ZOMBIES` (sim/scenario.mjs) đổi `nurse_eat → woman_eat`, `woman_mixTestClim → woman_mix`, `crawl_bikini → bikini`.
* Tốc độ mặc định: zombie đi bộ 2,5 m/s; fall 2 m/s; chó 4,5 m/s (`STUDIO_ZOMBIES` trong `sim/scenario.mjs`, `Playable/Zombie_Weapon_Value.md`).
* Các tài liệu phân tích `docs/maps/01–06` mô tả 3 loại này là số liệu gốc Unity, **không** phản ánh Studio hiện tại.
