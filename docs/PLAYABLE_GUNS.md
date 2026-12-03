# PLAYABLE_GUNS — súng góc nhìn thứ nhất của WWZ `_Game/Playable` (carbine, lmg, minigun)

Ngày: 2026-12-02. Mã: `studio/pipeline/unity/convert-playable-guns.mjs` (+ `lib/play-fbx.mjs`), runtime `studio/src/game/engine/fps-weapon.js`, test `studio/tools/tests/zh_fps_weapon_test.mjs`. Dữ liệu: `studio/data/unity/{original,production,lite}/…/play_*`, `studio/data/unity/models/play_*.json`, bảng tổng `studio/data/unity/playable-guns.json`. **Chưa** ghi vào `data/unity/manifest.json` (người tích hợp nối).

## 1. Nguồn (chỉ đọc)

Thư mục `GameGoc/WorldWarZ/Assets/_Game/Playable/`, mỗi gói có `source/arms@<gun>.fbx` (cánh tay có skin + các bộ phận súng là mesh tĩnh gắn vào node), `source/arms@<gun>_<gun>_{Idle,Fire,Reload,Inspect}_Baked.anim` và `textures/*.png` (2048x2048). Ảnh tham chiếu: `Screenshot from 2026-11-30 11-28-50.png`.

| Gói | FBX | 3 clip dùng (YAML) | texture PNG |
|---|---|---|---|
| carbine | 1,53 MB | 3,41 MB | 20,1 MB |
| lmg | 1,39 MB | 4,64 MB | 28,6 MB |
| minigun | 2,38 MB | 2,41 MB | 29,5 MB |

Phát hiện khi đọc file thật:
- Không có `.mat`, prefab hay scene nào trong WWZ tham chiếu GUID của các texture/FBX này (đã grep toàn `Assets`). Vật liệu (texture nào cho mesh nào, kênh nào là gì) do converter gán theo **tên file** — xem mục 6.
- Các clip `_Baked` là đoạn cắt của take FBX `CINEMA_4D_Main` (30 fps): `carbine_Idle` = frame 180–202, `Fire` = 0–6, `Reload` = 6–135, `Inspect` = 135–180; clip `arms@<gun>_<gun>_Baked.anim` (4–11 MB) là cả take, **bỏ qua** vì ba clip riêng đã đủ. Đường dẫn đường cong (`Null/Joint/L_arm/…`, `carbine`, `Main/MINIGUN/…`) khớp 100 % với cây node của FBX (0 đường thiếu ở cả 3 gói × 4 clip).
- Clip chỉ chứa đường cong đổi (Idle: 20–40 đường). Node không có đường cong giữ pose nghỉ của FBX (Unity và three đều vậy).
- Chiều Idle: file có `loopTime 0`; game lặp Idle (xem 5).

## 2. Đã chuyển đổi gì và vì sao tin được

**Phép đổi hệ trục** (kiểm bằng số, không đoán): FBX cm, tay phải → Unity m, tay trái: `pos (x,y,z)→(−x,y,z)·0,01`, `quat (x,y,z,w)→(x,−y,−z,w)`, đỉnh `x→−x`, đảo thứ tự đỉnh tam giác, normal `x→−x`, UV giữ nguyên, weld đỉnh trùng (pos+normal+uv+skin). Oracle: đánh giá take FBX (FBXLoader) tại các frame của từng clip `_Baked` rồi đổi hệ trục và so với đường cong của clip: **sai vị trí ≤ 8,6e-4 m ở trường hợp xấu nhất, thường ≤ 1e-6 m**; sai góc 0,01–0,13 rad do Unity nén đường cong (`animationRotationError 0.5` trong `.meta`). Clip dùng bản của Unity (không phải take FBX). `scratch/gun_xform_check2.mjs` tạo lại phép so này.

**Mesh** (`.zmesh`, codec `engine/mesh-codec.js`): original = float32; production = lượng tử u16/i8, delta+zigzag, giữ skin (u8, tổng trọng số = 255/đỉnh); lite = meshoptimizer 0,6 như các súng khác. Không có tangent (shader dùng đạo hàm màn hình khi có normal map). Mỗi mesh một vật liệu. Số đỉnh sau weld: carbine 19 566 / 25 111 tam giác, lmg 16 511 / 21 445, minigun 15 526 / 19 908 (FBX chưa weld: ví dụ arms carbine 41 100 đỉnh → 7 436).
**Skin**: carbine 48 xương, lmg 46, minigun 48 (đúng số xương `SkinnedMeshRenderer` của FBX); `bindpose = M·(boneInverse·bindMatrix)·M⁻¹` với M = đổi hệ trục ở trên. Một xương gốc (`Joint` / `root`) không gắn trọng số nào, đã báo `warnings`.

**Texture** (mỗi vật liệu 3 ảnh thay vì 5): `color` (sRGB giữ nguyên, WWZ chạy Gamma), `normal`, và một ảnh gộp `orm` = R ambient occlusion, G roughness (= 1 − smoothness, hoặc map Roughness có sẵn), B metallic. original = PNG nguyên độ phân giải (color/normal copy nguyên byte, orm gộp lossless); production và lite = **WebP, cạnh dài ≤ 512 px**; chất lượng production q85 (color, orm) / q90 (normal), lite q70 / q80. Kính ngắm `lens` dùng `redDot.png` (RGBA, 256 px).

**Clip**: Idle, Fire, Reload (Inspect chỉ ở original, game không phát). Pipeline giống `lib/anim.mjs` (Hermite của Unity → bake các key + lưới 120 Hz → giảm key có sai số chặn), dùng lại `bake`/`reduce`/`BOUNDS` (không sửa lib). Production: vị trí ≤ 0,2 mm, quaternion ≤ 0,001 rad (≈ 0,057°) khi giảm key; bỏ track đơn-key bằng pose nghỉ; thời gian lưu 5 chữ số thập phân. Dạng file: `{tracks:[[nodeIndex,'q'|'p'|'s',times,values],…]}`.

Sai số **đo trên dữ liệu đã lưu** (so mọi mẫu bake dày; track bị bỏ = pose nghỉ):

| Clip | thời lượng | key (production) | sai góc max | sai vị trí max |
|---|---|---|---|---|
| carbine Idle / Fire / Reload | 0,733 / 0,2 / 4,3 s | 189 / 144 / 3439 | 0,065° / 0,057° / 0,068° | 4 µm / 8 µm / 0,20 mm |
| lmg Idle / Fire / Reload | 0,833 / 0,133 / 3,3 s | 262 / 154 / 4888 | 0,062° / 0,065° / 0,070° | 5 µm / 5 µm / 0,20 mm |
| minigun Idle / Fire / Reload | 1,667 / 0,133 / 2,267 s | 126 / 61 / 1982 | 0,056° / 0,045° / 0,069° | 0,14 mm / 3 µm / 0,19 mm |

Chưa tính sai số của chính bước bake (nội suy tuyến tính giữa mẫu 120 Hz so với Hermite, đo ở điểm giữa, `maxBakeError` trong `playable-guns.json`): đa số ≤ 0,03 (rad hoặc m) nhưng `play_lmg-Reload` 0,061 và `play_minigun-Fire` 0,024 — chuyển động nhanh của ngón/nòng. Lần chạy đầu của tôi làm tròn thời gian 4 chữ số và đo được sai góc tới 0,0037 rad (vượt giới hạn 0,001); đã sửa lên 5 chữ số, test không bị hạ ngưỡng.

## 3. Dung lượng (byte thô / gzip -9; gói xuất dùng deflate + base85 nên gzip sát thực tế hơn)

| Súng | production tổng | meshes | textures | clips | model json | tier `ad` (mesh+clip production, texture lite) | lite tổng | original |
|---|---|---|---|---|---|---|---|---|
| play_carbine | 861 558 / 522 650 | 469 136 | 209 854 | 149 431 | 33 137 | 783 814 / 444 881 | 542 935 / 344 528 | 27,96 MB |
| play_lmg | 862 823 / 517 419 | 394 092 | 235 054 | 200 839 | 32 838 | 770 205 / 424 761 | 540 325 / 337 796 | 33,23 MB |
| play_minigun | 676 252 / 413 976 | 360 160 | 201 102 | 87 311 | 27 679 | 598 234 / 335 933 | 430 588 / 272 762 | 37,15 MB |

Ba súng cộng lại, **chỉ clip production**: 437 581 B (gzip 123 359 B) — dưới 1 MB. Texture: mỗi súng 6–7 tệp WebP ≤ 512 px.
**Cảnh báo ngân sách**: một súng production ≈ 0,41–0,52 MB gzip (≈ ×1,33 sau base85) — nặng hơn Weapon50 hiện có (~0,18 MB). Các bản xuất cũ đã 4,13–4,70 MB, nên chỉ nên nhúng **một** súng và có thể phải dùng lite (0,27–0,34 MB gzip); phần lớn byte là mesh cánh tay (arms 7,4k đỉnh skin = ~239 KB thô ở carbine). Chưa làm giảm tam giác ở production (giữ nguyên hình), đó là quyết định cho người tích hợp.

## 4. Mất mát chất lượng (nói rõ)

- **Texture giới hạn 512 px** (nguồn 2048): mất 16× số pixel; normal map nén WebP có mất mát (q90 production, q80 lite); ORM gộp mất mát (q85/q70). Ảnh `redDot` thu về 256 px.
- Smoothness/roughness/metallic/AO bị gộp vào một ảnh và nén lossy.
- Lite: mesh giản 0,6 (≤ 2 % sai số tương đối), clip giới hạn rộng hơn (≤ 0,004 rad, 1 mm).
- Không có tangent: normal map dùng khung TBN tính bằng đạo hàm màn hình (khác Unity một chút ở đường nối UV).
- Ánh sáng không phải Unity: không có vật liệu Unity để tái tạo, shader là phép tính ánh sáng cố định trong không gian view (xem 6). **Hình dạng, texture, hoạt ảnh khớp nguồn; cảm giác ánh sáng thì không**.

## 5. Runtime `fps-weapon.js`

```js
import { createFpsWeapon } from './engine/fps-weapon.js';
const w = createFpsWeapon({ THREE, bank, id: 'play_carbine', tier: 'ad' /* | production | lite */, loadTexture?, light?, mount? });
weaponRoot.add(w.object);        // child của camera (render/view.js), giống weaponView(id).object
w.update(dt, snap);              // snap = ảnh chụp sim { firing, reloading, events }; hoặc tự gọi:
w.play('Fire'); w.play('Reload', { duration: 2 }); w.setFireHeld(true); w.fxParent(); await w.ready; w.dispose();
```
- Bank: đường dẫn `unity/models/<id>.json`, `unity/<tier>/…` như `engine/provider.js`; tier `ad` = hình học + clip production, texture lite (như `TIERS`). File model json giữ dạng `zh-unity-model` (`meshes`, `textures`, `clips`, `tiers`) nên `unityFilesFor` gom đúng tệp nếu thêm `play_*` vào danh sách prefab (chưa thử, đó là phần của người tích hợp).
- Dựng trong không gian Unity dưới nhóm `scale.z = −1` (như `createUnityRoot`), xương = `THREE.Bone`, `SkinnedMesh.bind(skeleton, identity)` như `unity-model.js`. Vật liệu `MeshBasicMaterial` + `onBeforeCompile` (ánh sáng cố định theo không gian view, không cần đèn của scene để khỏi làm đổi mặt map); `transparent + NoBlending`, `renderOrder 1000` (kính 1001) để vẽ sau khi xóa depth của weapon layer (view.js).
- Máy trạng thái: Idle lặp (**Idle của lmg dùng ping-pong** vì đầu và cuối clip lệch 0,26 rad ≈ 15° ở ngón tay — nếu lặp thường sẽ giật; carbine 0,009 và minigun 0,045 lặp thường); Fire một lần mỗi phát, hoặc lặp khi `setFireHeld(true)` (thả cò thì chạy nốt vòng rồi về Idle); Reload một lần, không bị Fire ngắt, `duration` kéo giãn clip cho khớp `reloadTime` của kịch bản. `muzzle` (điểm cuối nòng) là **xấp xỉ**: điểm xa nhất theo +Z của mesh tĩnh lớn nhất (gói không có node nòng).
- Tư thế trong weapon layer lấy từ `json.view` (camera ở gốc nhìn +Z, FOV 37 của weapon camera, view.js đã scale theo FOV map): carbine pos (0,03; −0,28; 0,6) Euler (−7, −3, 0)°; lmg (0,03; −0,22; 0,9) (−6, −3, 0)°; minigun (0,04; −0,34; 1,4) (−8, −3, 0)°. **Đây là giá trị tôi chỉnh bằng mắt so với ảnh tham chiếu**, không đọc từ Unity (không có prefab/scene). Chỉnh bằng `mount: {pos, eulerDeg, scale}` hoặc sửa `VIEW` trong converter.

## 6. Giả định không kiểm chứng được

1. Gán vật liệu theo tên file; carbine gun: `carbinespecular.png` được dùng làm smoothness (gói không có smoothness cho súng; có thể thực ra là specular màu xám); lmg arms không có metallic → 0. minigun dùng `*Roughness.png` trực tiếp. Ghi lại trong `materials.<id>.assumption`.
2. Quy ước normal map Y+ (OpenGL/Unity) — trông đúng trên ảnh nhưng không có ảnh Unity để đối chiếu.
3. Shader/ánh sáng (hướng sáng, độ sáng môi trường, spec) do tôi chọn để không bị đen và có khối; không phải Unity Standard.
4. Pose trong màn hình (mục 5), vị trí `muzzle`.
5. Texture arms của carbine rất tối (màu trung bình ~31/255): tay áo/găng đen — đúng texture nguồn, nên khác ảnh tham chiếu (tay trần da cam của Weapon50 gốc). lmg và minigun có da tay.
6. Chỉ kiểm bằng Chrome headless (SwiftShader), chưa đo FPS trên máy thật; chưa tích hợp vào `weaponView`/sim nên chưa kiểm khớp nhịp bắn thật.
7. Inspect không đóng gói (chỉ original).

## 7. Kiểm tra đã chạy

- `node tools/tests/zh_fps_weapon_test.mjs`: 274 kiểm tra pass, 0 fail (số xương, thời lượng clip = `.anim`, chỉ số skin trong khoảng và tổng trọng số 255, không NaN ở node/mesh/bindpose/clip/đỉnh sau skin ở 5 thời điểm của mỗi clip, mọi tệp ghi trong `playable-guns.json` đúng sha256, ngân sách ≤ 650 KB gzip/súng và ≤ 1 MB clip cho cả ba, texture ≤ 512 px, máy trạng thái phát clip, pose Reload tất định).
- `node pipeline/unity/convert-playable-guns.mjs --check`: chạy hai lần, **198 tệp sha256 giống nhau**.
- Ảnh headless (xem bằng mắt, `studio/scratch/guns/`): `final_carbine_cmp.png`, `final_lmg_cmp.png`, `final_minigun_cmp.png` (ảnh tham chiếu | Idle | Fire | Reload giữa chừng), `carbine_orbit2.png`, `lmg_orbit.png`, `mini_orbit.png` (nhìn quanh). Nhận xét: hướng đúng (nòng về +Z, camera sau báng), không bị lộn trong ra ngoài, texture đủ (da tay, gỗ báng PKM, găng, sleeve), không đen; Reload di chuyển tay/băng đạn hợp lý, không méo; Fire chỉ giật nhẹ (clip 0,13–0,2 s). So với ảnh tham chiếu: bố cục tương tự (tay ở dưới, nòng hướng vào giữa) nhưng khung hình, màu da/tay áo và ánh sáng không giống vì là súng khác và tôi chỉnh tay.

## 8. Chạy lại

```bash
cd studio
node pipeline/unity/convert-playable-guns.mjs            # ~20 s; có thể thêm id: play_lmg; --check chạy hai lần và so sha256
node tools/tests/zh_fps_weapon_test.mjs
# ảnh: CHROME_PATH=/usr/bin/google-chrome node scratch/gun_multi.mjs scratch/guns/x play_carbine "||1|clip=Idle&t=0.3"
```
Đường dẫn Unity lấy từ `ZH_WWZ_ROOT` (mặc định `/mnt/DULIEU/GameGoc/WorldWarZ`); chỉ đọc.
