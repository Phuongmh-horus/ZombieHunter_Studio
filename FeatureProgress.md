# FeatureProgress — Zombie Hunter Playable Ads Studio

Cập nhật 2026-12-03 (phiên 2026-12-03 "màn mẫu còn 2, xuất hàng loạt, lightmap, âm bắn, thẻ kết", ADR 0012; trước đó 2026-12-02, ADR 0011). Đọc file này rồi `NOTES.md`, `docs/adr/0001…0012` trước khi làm tiếp. Phiên 2026-12-02 đã commit (`aee11b7`); phiên 2026-12-03 (ADR 0012) đã commit `0ab7831`. Order playable 2 (ADR 0013, mục 3.12) từ nhánh `claude/funny-varahamihira-7e053c` đã **merge vào main** (2026-12-03, sau khi cây chính commit ADR 0012); nay `data/levels` có 3 màn: 1 PLA, 2 KICHBAN, 3 KICHBAN 2.

## 1. Mục tiêu tổng thể

Studio Three.js một file HTML (`studio/`, Preact + Three.js) để người không viết code **dựng kịch bản, chơi thử, tối ưu và xuất playable ads** cho 15 mạng quảng cáo (< 5 MB, không CDN) từ game Unity "Zombie War" (WWZ, `/mnt/DULIEU/GameGoc/WorldWarZ`). Luật chơi = playable PLA (`/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter`, scene `scene_wwz02_section1`). Nguồn Unity **chỉ đọc**.

Yêu cầu người dùng đang theo đuổi (gốc, đánh số A/B của lượt đầu):
- **A** giao diện/chức năng studio: A1 menu kịch bản/dự án (nhân bản, đổi tên, xoá, áp về bản gốc), A2 thêm/sửa/xoá đối tượng gameplay và UI, A3 bỏ cột trái rỗng + Hierarchy đổi cỡ, A4 xem trước qua camera game + chế độ thiết bị, A5 kế hoạch cải tiến UI Editor.
- **B** game: B1 Properties không hiện Âm thanh/Camera khi chọn đối tượng, B2 map đúng ánh sáng/camera/thứ tự vẽ, B3 SFX/VFX đúng nguồn (không tự bịa), B4 đường đi zombie chỉnh được, B5 chuỗi playable theo `Assets/_Game/Playable` (`KICHBAN.md`).
- **Lượt 2 (5 điểm đã chốt)**: KICHBAN là kịch bản; số liệu súng theo loại súng; prefab súng người dùng thêm cần rà soát; **tab Tối ưu** ở thanh dưới + bản xuất chỉ chứa asset của kịch bản đang mở; cập nhật README cho `Input/` và `docs/_Docs/`.

## 2. Trạng thái tổng quan

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| A1 menu kịch bản/dự án | **Xong** (ADR 0003, 0009, 0011): thẻ màn mẫu có ảnh map (Thư viện + hộp thoại Chọn màn chơi); sửa màn mẫu rồi **Lưu thay đổi vào mẫu** / **Khôi phục mẫu gốc** | ảnh map chỉ có ở chế độ máy chủ (bản một-file không có catalog); override mẫu lưu trong trình duyệt, không ghi `data/levels` |
| A2 thêm/sửa/xoá đối tượng | Xong: điểm ra, vật phẩm (ADR 0003), **waypoint** (ADR 0007), thêm/xoá lớp UI có từ trước | |
| A3 bỏ cột trái rỗng, Hierarchy đổi cỡ | Xong (ADR 0003); tay nắm hỗ trợ bàn phím (ADR 0009) | |
| A4 camera preview + thiết bị | Xong (ADR 0004) + máy trong UI Editor (U3, ADR 0007) | |
| A5 kế hoạch UI Editor | U1–U3 xong; **U4 (phần chính) + U5 xong**; chưa: trình chọn `when` theo danh sách khoá đầy đủ | thả ảnh vào sân khấu do phiên khác làm (ADR 0009) |
| B1 Properties theo lựa chọn | Xong (ADR 0002) | |
| B2 map đúng | Công thức fog/near/thứ tự vẽ đúng Unity (ADR 0005); xem 5 map KICHBAN bằng ảnh headless: render đúng | **Chưa có ảnh Unity để so từng map** |
| B3 SFX/VFX đúng nguồn | PLA là chuẩn (ADR 0005); thêm âm thanh bắn mới (tạm), hiệu ứng nhặt/tên lửa (ADR 0010, phiên khác) | tracer, viền đỏ zombie: chưa tìm ra nguồn |
| B4 đường đi zombie | Xong (ADR 0007) | |
| B5 chuỗi playable KICHBAN | **Chạy được trên 5 map** (màn 2–6, ADR 0008) | xem mục 3 |
| Tab Tối ưu | **Xong** (ADR 0011, `studio/docs/OPTIMIZE.md`): test 77/77, có số đo trước/sau từng màn | **màn 5 vượt 5 MB** (5.223.211 B) — xem mục 4 |
| Số liệu zombie | **Xong**: `doc.zombieStats`, Kịch bản › Người chơi (cùng Vũ khí; Nhịp độ chỉ còn các đợt) | |
| Ánh sáng map | **Xong phần làm được**: `doc.lighting` (độ sáng khung hình, ánh sáng lên zombie/súng, đèn điểm động dời được trong Scene). Ánh sáng nướng của map **không dời được** | màn KICHBAN 2–6 đã chỉnh màu 1,2 / 1,8 theo yêu cầu "map tối": cần người dùng xác nhận gu |
| Trang Loading + end card trong UI Editor | **Xong**: màn `loading` vẽ lên `#pl-boot` (chỉ màu/chữ/ảnh trong tài liệu), tên trang nêu rõ end card thắng/thua | không chạy trong PlayTest (không qua `entry.js`) |
| **Playable 2 (KICHBAN 2, màn 3)** | **Xong, chọn / xuất được** (ADR 0013, mục 3.12): 6 công tắc mới trơ khi tắt, HUD ref, hướng dẫn đóng băng, huy hiệu, bình gas, boss + cutscene + choáng, tên lửa có hướng dẫn | boss / nhân vật hướng dẫn / vài âm là **đồ thế chỗ**; Map 6 **vượt 5 MB** (BUDGET); màn 1 còn 741 B dưới giới hạn (mục 4) |
| README / Input | Xong (`README.md` mục 1 và 5, `Input/README.md`) | AGENTS.md chưa sửa (mục 5) |

## 3. Đã làm

### Phiên 2026-12-03 (cuối) — Order playable 2 (ADR 0013)

#### 3.12 Playable 2 (KICHBAN 2)
- **Phân tích tham chiếu** `html_ZH14_op4_Playable_Tutorial_Manh.html`: đọc lớp C# (qua `toString`) và giá trị sống của đối tượng trong trình duyệt headless → số thật (huy hiệu, boss 11 500 máu / 3 chiêu / điểm yếu 800 máu 5 s, LMG 20 sát thương 50 viên, đợt 14 zombie, nạp đạn chậm 0,5× +40/+80…). `docs/analysis/PLAYABLE2_REF.md`, script + kết quả `docs/analysis/data/playable2/`.
- **Sim** (`studio/src/game/sim/sim.mjs`, hàm thuần `sim/p2.mjs`): `mechanics.medals`, `gasProps`, `activeReload`, `reloadTutorial`, `bossFight`, `hitShake`, `roundGift.atLeft`, `missileSupport.tutorial` (khai báo ở `scenario.mjs` `MECHANICS`, mỗi cái có `origin` `ref …`; panel Kịch bản › Cơ chế hiện tự động, vi + en). Đóng băng = `sim.frozen`; cutscene = `sim.phase 'cutscene'`; boss = `tickBoss` (`BOSS_SKILLS`); bình gas = `explodeProp` + `explosivePoints` (suy từ tuyến đi map, `layout.explosives` ghi đè, `withMap` xoá khi đổi map); snapshot thêm `frozen, cutscene, killsAll, totalAll, medals, reloadFrac, props, zombies[].boss`.
- **Màn 3** `data/levels/3.json` ← `kichban2()` trong `studio/pipeline/scenarios/build.mjs` (`hud: 'p2'`, LMG, giữ để bắn, 14 zombie + 1 boss BigHand, minigun rơi khi còn ≤ 2, 2 tên lửa). Chọn được ở "Chọn màn chơi" và Thư viện; xuất hàng loạt qua `withMap` (5 map thử bằng `export-cli` trong `zh_p2_test`).
- **HUD** `studio/src/game/hud2.mjs` + `hud.mjs` `zhUiDoc(level)`: màn có `hud: 'p2'` dùng HUD P2 **thay** HUD cũ (thanh tiêu diệt, 5 huy hiệu, máu dọc, ô đạn = nút nạp, thanh nạp nhanh, bảng hướng dẫn + nhân vật, làm tối + tiêu điểm, dải đen cutscene, nút tên lửa bên phải); màn khác nhận tài liệu UI **y như cũ**. Sửa lõi nhỏ ghi `core-deviations.json`: `resolveUiDoc(adapter, settings, level)` (`doc.mjs`, `game-hooks.js`, `host.js`) + UI Editor dùng `editor.level` (`UiStudio.jsx`, file của studio).
- **Renderer** (`render/view.js`, `engine/provider.js`, `render/assets.js`): bình gas (mô hình PLA `Oxygen_tanks_02`), vòng đỏ quay (ảnh `Detector` của PLA) trên zombie hướng dẫn và trên điểm yếu boss, camera cutscene + rung, rung khi bị đánh / boss đánh, hoạt ảnh boss chậm 0,2× + rung khi choáng. **Director** (`index.js`): `dir.target` (zombie gần nhất cho 3 kill đầu, `tutorial.ringKills`). **Âm thanh** (`engine/audio.js`): `medal`, `bossStinger`, `bossStun`, `reloadFast`, nổ bình = M320; chỉ mục âm thanh xuất ra rút gọn (`slimAudio` trong `index.js`).
- **Asset** (phiên con, `studio/pipeline/unity/convert-playable2-{ui,audio,models,hand}.mjs`; báo cáo chi tiết `…/side-session-notes/…/p2-assets-report.md`, map `data/unity/ui/playable2.json`): ảnh huy hiệu / ô đạn / bảng hướng dẫn / vòng đỏ / tay, mô hình bình gas + thùng dầu, 11 clip âm, boss Ogre (chưa dùng). `convert-audio.mjs` / `convert-ui.mjs` **không chạy lại được** trên checkout PLA hiện tại (scene `scene_wwz02_section1` đã đổi chỗ): sau khi dựng lại `audio.json` phải chạy `convert-audio-extra` rồi `convert-playable2-audio`.
- **Test**: `studio/tools/tests/zh_p2_test.mjs` (337 kiểm tra: huy hiệu, đặt bình gas trên cả 17 map, trơ khi tắt, luồng đầy đủ nhiều hạt giống, đóng băng / nạp nhanh, bình gas, boss / choáng / tên lửa, HUD + director, âm thanh + file đóng gói, xuất 5 map). **Test sửa vì yêu cầu (không hạ ngưỡng)**: `zh_playable_test` và `zh_batch_test` đếm "hai màn giao hàng" → ba; `tools/zh_release.mjs` `SHIPPED = 3`.

### Phiên 2026-12-03 (ADR 0012) — commit `0ab7831`

#### 3.0 Việc đã xong theo TODO mục 4 cũ
- **Mục 0 (ghi đè mẫu)**: thẻ mẫu có "Ghi đè mẫu bằng kịch bản đang mở", menu preset của tôi có "Ghi đè lên mẫu…" (override trình duyệt, Khôi phục mẫu gốc). Test `zh_samples_test` (4 nhóm).
- **Mục 1 (bỏ mẫu + xuất hàng loạt)**: `data/levels` chỉ còn 1 (PLA) và 2 (KICHBAN × Map 1) (sau đó phiên playable 2 thêm màn 3); xoá 3–11 (đã `git rm`). **Publish › Xuất file › Xuất hàng loạt** (`studio/src/app/modules/scenario/{batch.js,BatchExport.jsx}`): tích map × mạng, một zip `<map>/<mạng>/<file>` + bảng. `withMap` (`sim/scenario.mjs`) chuyển kịch bản sang map khác, `applyMap` dùng chung. Tab **Tối ưu** có mục "Bản xuất hàng loạt" (đo generic từng map đã tích, báo vượt 5 MB, không tự cắt). Test `zh_batch_test` (4 nhóm), `zh_batch_ui_test` (dev 1 map, máy chủ 2 map: đạt cả hai).
- **Mục 2 (ánh sáng)**: `doc.lighting.lightmap` (0,25–4) nhân cường độ lightmap của map (`render/lighting.js`, thanh trượt "Lightmap của map" ở Kịch bản › Bản đồ › Ánh sáng, đứng đầu). KICHBAN = `{ lightmap: 1.5 }`, bỏ `brightness/ambient`. Test `zh_lighting_test` đo ảnh thật: lightmap ×0,4 55,4 < ×1 60,9 < ×2 65,9 (ngưỡng ±5 % do tôi đặt; vùng đo là dải trời/map xa nên chênh nhỏ).
- **Mục 6 (âm bắn)**: carbine = `SN_SCAR_FIRE` (đã có), LMG/minigun giữ nguyên; carbine và LMG không còn phát tiếng xoay nòng minigun (`NO_BARREL`, `engine/audio.js`).
- **Mục 10 (HUD + 2 thẻ kết)**: thẻ thắng theo ảnh `Playable/Screenshot … 11-45-35.png` (ảnh YOU WIN gốc, súng Laser (256 px), LASER GUN / UNLOCKED, PLAY NOW vàng); thẻ thua = YOU LOSE gốc + TRY AGAIN! + REPLAY; ô đạn dùng biểu tượng súng trắng. Tạm: avatar mục tiêu vẫn là vòng vàng (không tìm thấy ảnh gốc trong WWZ/PLA), biểu tượng súng dùng chung một ảnh (kiểu LMG), thẻ thắng ghi "LASER GUN UNLOCKED" theo ảnh tham chiếu dù game thật mở minigun.
- Không sửa lõi StudioCore (không thêm dòng `core-deviations.json`). Tài liệu: ADR 0012, `docs/SCENARIOS.md`, `README.md`, `docs/HUONG_DAN.md`, `NOTES.md`, `studio/docs/OPTIMIZE.md`.
- Test sửa vì quyết định của người dùng (không phải để xanh): `zh_playable_test` (năm map nay là `withMap` từ màn 2), `zh_lighting_test` (màn 2 `{lightmap:1.5}`), `zh_samples_test` (≥ 2 thẻ), `tools/zh_release.mjs` (`SHIPPED`).

### Phiên 2026-12-02 (ADR 0011)

### 3.1 Tab Tối ưu hoàn chỉnh
- Ghi lựa chọn riêng lẻ (ảnh/âm thanh) thành **một bước hoàn tác ngay khi bấm**, đo số byte tiết kiệm sau đó (`studio/src/app/modules/optimize/store.js` `applyFilePref`): hết đỏ "an audio edit is one undo step". Dock thấp (1366×768) thì cả panel cuộn (`optimize.css`).
- `studio/docs/OPTIMIZE.md` viết đủ (cách dùng, dữ liệu đọc/ghi, hai sửa lõi export, bảng số đo). Đo bằng `studio/tools/optimize_report.mjs` ở **chế độ máy chủ**.
- Số đo bản xuất theo kịch bản (generic, b85): 137–280 file trên 2796 file của kho. Màn 1 = 4.947.255 B; 2 = 4.556.972; 3 = 4.461.154; 4 = 4.616.022; **5 = 5.223.211 (vượt)**; 6 = 4.423.168. Cân bằng: màn 5 → 4.953.941; Nhỏ nhất: 2,2–2,8 MB.
- Lõi export (ghi `core-deviations.json`): `audio.enabled === false` bỏ file âm thanh + `audio.json` (`game-hooks.js`); nhạc tải lên bị bỏ khỏi config khi nhạc tắt (`exporter.js`).
- Test: `optimize_ui_test` 77/77, `optimize_test` 102/102.

### 3.2 Zombie theo kịch bản, Vũ khí/Zombie sang tab Người chơi
- `doc.zombieStats{zombieKey:{health,damage,moveSpeed,timeReload}}`: `zombieType(key, stats)` ở `studio/src/game/sim/scenario.mjs`; giá trị không dương/không phải số bị bỏ, vắng khoá = số PLA.
- UI: `WeaponStats` + `ZombieStats` trong tab Người chơi (`ScenarioPanel.jsx`); tab Nhịp độ chỉ còn các đợt.
- Test: `tools/tests/zh_zombie_stats_test.mjs` (14), `tools/tests/zh_player_stats_test.mjs` (trình duyệt).

### 3.3 Ánh sáng (`doc.lighting`)
- Dữ liệu: `lightingOf` (`scenario.mjs`): `brightness` 0,5–2, `ambient` 0–3, `lights` ≤ 8 `{pos,color,intensity,range}`; vắng khoá = không thêm gì, biên dịch như cũ.
- Renderer `studio/src/game/render/lighting.js` (gọi từ `view.js` `setLevel`): lượt vẽ toàn màn hình cho độ sáng (blend, đúng với mọi material), ánh sáng lên zombie/súng/vật phẩm, đèn điểm động.
- Scene: entry `light` (nhóm "Ánh sáng") kéo/nhân bản/xoá được, `addLight` (`index.js`); inspector `LightAttrs` (`ObjectInspector.jsx`); mục **Kịch bản › Bản đồ › Ánh sáng** (`LightingSection`). Đổi map thì xoá đèn đã đặt.
- Ánh sáng nướng của map **không dời được** (lightmap); đèn thêm chỉ chiếu lên đối tượng động.
- Màn KICHBAN 2–6 mang `lighting {1.2, 1.8}` (`kichban()` trong `pipeline/scenarios/build.mjs`): chỉnh màu của studio, nút "Về mặc định" trả lại như Unity.
- Test: `tools/tests/zh_lighting_test.mjs` (đo độ sáng trên bản xuất thật), `zh_lighting_ui_test.mjs` (8).

### 3.4 Trang Loading và end card trong UI Editor
- Màn `loading` của tài liệu UI vẽ lên `#pl-boot` trước khi giải nén gói (`studio/src/playable/loading.js`, một dòng trong `entry.js`); chỉ màu/chữ/ảnh nằm trong tài liệu, ảnh của gói asset bị bỏ qua và editor cảnh báo. Màn trống = hành vi cũ. Mặc định của game (`hud.mjs`) có tên game + `LOADING...`, không có nền (poster của Publish vẫn thấy).
- Danh sách trang nêu rõ "Màn thắng/thua (end card)", mỗi trang có một dòng giải thích; trang Loading hiện riêng không kèm HUD (`UiStudio.jsx`).
- Test: `tools/tests/zh_loading_test.mjs` (bản xuất thật), `uiedit_pages_test.mjs` (5). `core-deviations.json` ghi `entry.js`, `doc.mjs`.

### 3.5 Màn mẫu (A1)
- Thẻ màn mẫu có ảnh map: Thư viện (`PresetCard`) và hộp thoại Chọn màn chơi (`studio.js` `thumbnail`, ảnh nạp sẵn từ catalog).
- **Lưu thay đổi vào mẫu** / **Khôi phục mẫu gốc**: override lưu trong trình duyệt (`presets.js` `saveSampleOverride`…), `assets.templateJson` được bọc ở `studio.js` nên mọi nơi mở màn nhận bản đã sửa; màn mở từ mẫu có `presetSource.id = "sample:<màn>"`. Không ghi `data/levels`, không sửa lõi.
- Test: `tools/tests/zh_samples_test.mjs` (dev 3 / máy chủ 5: phần ảnh map chỉ chạy khi bank có catalog).

### 3.6 Tài liệu và quản trị phiên này
- Mới: ADR 0011. Sửa: `FeatureProgress.md`, `NOTES.md` (bẫy chế độ máy chủ), `docs/SCENARIOS.md`, `docs/CONTRACTS.md` §3, `studio/docs/{OPTIMIZE,UI_EDITOR,SCENE}.md`.
- `autotest-ui`: kỳ vọng band đã sửa thành `publish,assets,autotest,optimize` (người dùng đồng ý), như `layout-ui`.
- Build đầy đủ đã chạy (`studio-pack` → `build` → `build:server` → `build:fast`); `test_all --fast --jobs 3` = 74/80 (xem mục 9).

### Phiên trước

### 3.7 Đường đi zombie (ADR 0007)
- `layout.routePoints{"botType:src":[[x,y,z],…]}` thay các điểm **sau** điểm ra. Hàm thuần: `studio/src/game/sim/routes.mjs`; biên dịch: `applyRoutePoints` ở `studio/src/game/sim/scenario.mjs:134`.
- Entry `waypoint` trong seam Scene: `studio/src/game/index.js` (`sceneSeam.entries/transformEntry/remove/duplicate`); nhóm "Điểm đường đi" gập sẵn qua `collapsed` (`studio/src/app/modules/scene/Hierarchy.jsx`).
- Inspector: `RouteAttrs` ở `studio/src/app/modules/scenario/ObjectInspector.jsx:150`.
- Test: `studio/tools/tests/zh_routes_test.mjs` (24), `studio/tools/scene_routes_ui_test.mjs` (10, trình duyệt).

### 3.8 UI Editor
- U3 thiết bị (tai thỏ, vùng an toàn, trường `safe`): `studio/src/app/modules/uiedit/UiStudio.jsx`, runtime `studio/src/shared/ui/runtime.js`; test `uiedit_u3_test.mjs` (7), `ui_safe_test.mjs` (5).
- U4: `AssetChooser` (`UiStudio.jsx:57`), `PreviewValues` (`UiStudio.jsx:423`), nút phát lại hiệu ứng; `HUD_PREVIEW` ở `studio/src/game/hud.mjs:80`; cờ `__applyWhen` trong runtime (chỉ ở chế độ editor); idle mới `blink` (`runtime.js`, `doc.mjs`). Test `playable_ui_test.mjs` (18).
- Thanh công cụ sân khấu giữ chiều cao cố định: các nút căn chỉnh luôn vẽ, disabled khi không chọn gì (`UiStudio.jsx` ~ dòng 553). Lý do: thanh xuống hàng làm sân khấu nhảy khi chọn → test U2 (marquee) hỏng.

### 3.9 Thẻ màn chơi (hộp thoại "Chọn màn chơi")
`studio/src/game/studio.js:20` (`registerStrings`, `thumbnail`): chữ co vừa thẻ, i18n vi/en, có tên kịch bản.

### 3.10 Playable KICHBAN (ADR 0008) — nguồn: `/mnt/DULIEU/GameGoc/WorldWarZ/Assets/_Game/Playable/KICHBAN.md`
- **Màn giao hàng**: 1 = PLA gốc; 2–6 = KICHBAN × Map 1/3/5/6/8 (khu 1); 7–11 = preset S0–S4 cũ. Sinh bằng `studio/pipeline/scenarios/build.mjs` (`KICHBAN_MAPS` dòng 41, `kichban()` dòng 45; `--check` chạy bot). `studio/tools/zh_release.mjs` chỉ xuất màn 1–6 (`SHIPPED = 6`).
- **Luồng**: đợt 1 (5 Nurse + 4 zombie thường + RapidFire giây 4) → rơi minigun, bắn trúng hoặc tự nhặt sau 6 s → đổi súng + nút "CLAIM YOUR GIFT!" (store, 5 s) → đợt 2 (2 Big Hand + 4 Nurse), mở nút tên lửa kèm hướng dẫn, **2 quả**, hết thì nút GET MORE → store. Thắng/thua: tên game + REPLAY/PLAY NOW (store).
- **Sim** (`studio/src/game/sim/sim.mjs`): `takeGift` dòng 234; nhánh `roundGift` khi hết đợt dòng 477; `missilesLeft`/`getMore` dòng 428; sự kiện `missileUnlock` dòng 102; snapshot thêm `reloadDuration, missilesLeft, missileUnlocked, missileMore, giftCta, giftDrop`. Bot có tuỳ chọn `missile`.
- **Dữ liệu/công tắc** (`studio/src/game/sim/scenario.mjs`): `MECHANICS.roundGift` dòng 29; `missileSupport.{count,unlockRound,getMore}`; `PLAYABLE_WEAPONS` dòng 94 (carbine 30 dmg/30 viên/nạp 1 s; LMG 50/100/2 s; minigun = `Weapon50` PLA); `weaponView` dòng 173.
- **Tutorial**: bước có `from` (`studio/src/game/director.mjs`), cờ `quiet` khi hết trận (không hiện hướng dẫn trên màn kết).
- **HUD/màn kết**: `studio/src/game/hud.mjs` (`HUD_ASSETS` dòng 8, `card()` dòng 68, `hudScope` dòng 88; nút bắn đỏ từ `fire_button.png` qua `studio/pipeline/unity/convert-playable-ui.mjs`). Nút/hướng dẫn tắt khi `phase==='end'`.
- **Súng có tay**: chuyển đổi `studio/pipeline/unity/convert-playable-guns.mjs` (+ `lib/play-fbx.mjs`), runtime `studio/src/game/engine/fps-weapon.js:103`, nối vào `studio/src/game/engine/provider.js` (`fpsView` dòng 87, `prefabsFor` dòng 161), pose mặc định `studio/src/game/engine/fps-views.mjs` (**phải bằng** `view` trong `data/unity/models/play_*.json`, test kiểm), sửa pose trong inspector "Camera người chơi" (`ObjectInspector.jsx:174` `GunPose`, lưu `level.weaponView[id]`). Chi tiết mô hình/dung lượng: `docs/PLAYABLE_GUNS.md`.
- **Âm thanh bắn**: `studio/src/game/engine/audio.js` (`shotCarbine/shotLmg/shotMinigun` vol 0,85; `SHOT_SOUND` dòng 33); clip thêm bằng `studio/pipeline/unity/convert-audio-extra.mjs` (chạy SAU `convert-audio.mjs` vì script đó dựng lại `audio.json`).
- **Panel Kịch bản**: danh sách súng mới, trường cho `roundGift`/`count`/`unlockRound`/`getMore` (`studio/src/app/modules/scenario/ScenarioPanel.jsx`, `strings.js`).
- **Test**: `studio/tools/tests/zh_playable_test.mjs` (47 sau khi phiên khác thêm), `zh_fps_weapon_test.mjs` (274), `studio/tools/playable_ui_test.mjs` (18).
- **Bản xuất màn 2** (generic, b85): 4.556.964 B (carbine + minigun, tier `ad`) — dưới 5 MB nhưng sát giới hạn 4.882,8 KB của profile generic.

### 3.11 Tài liệu và quản trị
- Đã sửa: `README.md`, `Input/README.md`, `docs/SCENARIOS.md`, `docs/GAMEPLAY.md` (mục 2), `docs/CONTRACTS.md` §3, `studio/docs/UI_EDITOR.md`, `studio/docs/SCENE.md`, `docs/UI_EDITOR_PLAN.md`; thêm ADR 0007, 0008, `docs/PLAYABLE_GUNS.md`.
- `studio/core-deviations.json`: đã ghi các sửa lõi (font +2 px của người dùng; `runtime.js`/`doc.mjs`: `blink`, `__applyWhen`; `build.mjs`: module `optimize`). Test `core_drift` đang xanh.
- Build đầy đủ đã chạy cuối phiên: `node pipeline/pack/studio-pack.mjs && npm run build && npm run build:server` (+ `build:fast` cho test).

## 4. Việc còn lại (ưu tiên)
1. **Playable 2** — **xong** (ADR 0013, mục 3.12). Còn lại: (a) **BUDGET**: Map 6 xuất 5,30 MB (mọi kịch bản vượt trên Map 6, KICHBAN 1 là 5,25–5,29 MB) — người dùng chọn preset Cân bằng / quyết định, không cắt logic. Màn 1 PLA gốc **4.999.259 B, chỉ còn 741 B dưới 5 MB** (trước 4.977.555: script runtime nhúng thô, mã playable 2 thêm ~36 KB; đã bù bằng cách đưa HUD P2 vào dữ liệu `hudDoc` của màn 3, rút chỉ mục âm thanh); Map 5 của playable 2 còn ~43 KB. Mọi thêm mã vào runtime từ nay phải tính đến điều này. (b) **Đồ thế chỗ cần đường dẫn đúng**: ảnh nhân vật hướng dẫn (đang dùng `Deco_tutorial_Lady` của WWZ), boss SWAT (+ clip choáng, tiếng boss, nhạc đánh boss; đang BigHand + idle rung + `Tanker_Pain1`), tiếng nạp nhanh (chuông UI WWZ); boss Ogre của PLA đã chuyển đổi (có điểm yếu thật) nhưng +0,6–0,9 MB. (c) Chưa làm: sửa bình gas bằng chuột trong Scene (mục `prop` của seam), ô chọn "Kiểu HUD" trong panel Kịch bản, rocket dạng đạn bay như ref. (d) Số liệu boss (20 000 máu, 60 sát thương, vào ở 80 % tuyến, choáng 3,5 s) và độ khó mới kiểm bằng bot (thắng 36–48 s): cần người chơi thử. USER CALL: minigun rơi khi còn ≤ 2 zombie (ref: sau hướng dẫn nạp) theo KICHBAN.
2. **Cỡ chữ + kéo co giãn panel** (mục 13 cũ): đã có +2 px (commit `aee11b7`); chưa làm phần "kéo co giãn tab/panel": dock đã kéo được, còn cột nhãn `.field > .lbl` (104 px cố định, cắt bằng dấu …) và cỡ chữ toàn cục (CSS `zoom` có rủi ro với toạ độ viewport/Scene). Cần người dùng chọn hướng.
3. **Màn 5 / map vượt 5 MB**: số đo theo map ở Tối ưu › Bản xuất hàng loạt (server mode: wwz02 5,62 MB, wwz01_s1 4,56 MB ở cài đặt mặc định). Preset Cân bằng/Nhẹ nhất do người dùng áp; không cắt logic để lách.
4. **Xác nhận gu ánh sáng**: `lightmap 1.5` là ước lượng; chưa có ảnh Unity để so. Nếu vẫn tối, người dùng tự thêm đèn trong Scene (đèn động chỉ chiếu lên zombie/súng/vật phẩm).
5. **Dung lượng**: tiếp tục tối ưu asset (ảnh, texture, model); mesh tay chưa đơn giản hoá (~0,4–0,5 MB gzip/súng); `facebook_html` (2 MB) vẫn vượt — báo BUDGET.
6. **Pose súng**: người dùng tự thử trên studio rồi gửi thông số; khi sửa pose phải sửa luôn vị trí phát tia lửa đầu nòng.
7. **HUD/thẻ kết còn tạm**: avatar thật, biểu tượng riêng cho carbine/minigun; ảnh Laser/YOU WIN lấy từ atlas PLA.
8. **Suite đỏ từ trước**: `scene-ui`, `shell-dev`, `autotest-ui`.
## 5. File và dòng cần chú ý

| Việc | File |
|---|---|
| Luật chơi, công tắc | `studio/src/game/sim/sim.mjs`, `studio/src/game/sim/scenario.mjs` |
| Tutorial/banner | `studio/src/game/director.mjs` |
| HUD, màn kết | `studio/src/game/hud.mjs` (người dùng/phiên khác cũng sửa: `pointingHand`, `Hand Pointing.png`) |
| Adapter, seam Scene, validate | `studio/src/game/index.js` |
| Renderer | `studio/src/game/render/view.js`, `assets.js`; engine `studio/src/game/engine/{provider,fps-weapon,audio,particles}.js` |
| Chuyển đổi Unity → data | `studio/pipeline/unity/*.mjs` (guns, ui, audio-extra mới); gói studio `studio/pipeline/pack/studio-pack.mjs` |
| Kịch bản giao hàng | `studio/data/levels/{1..11}.json` (sinh từ `pipeline/scenarios/build.mjs`, **không sửa tay**) |
| Panel Kịch bản | `studio/src/app/modules/scenario/{ScenarioPanel,ObjectInspector,presets,strings}.jsx/js` |
| UI Editor | `studio/src/app/modules/uiedit/UiStudio.jsx`, `strings.js`, `uiedit.css`; trang Loading ở `studio/src/playable/loading.js` |
| Scene | `studio/src/app/modules/scene/*` |
| Tối ưu | `studio/src/app/modules/optimize/*`, `studio/src/export/{exporter,game-hooks}.js`, `studio/docs/OPTIMIZE.md`, `studio/tools/optimize_report.mjs` |
| Ánh sáng, Loading, màn mẫu, zombie | `studio/src/game/render/lighting.js` (+ `view.js`, `index.js` seam `light`), `studio/src/playable/loading.js`, `studio/src/app/modules/scenario/{presets.js,ScenarioPanel.jsx}` (`LightingSection`, `ZombieStats`, sample override), `studio/src/game/studio.js` (bọc `assets.templateJson`, ảnh map) |
| Playable 2 | `studio/src/game/sim/{sim,p2,scenario}.mjs` (công tắc, boss, bình gas), `studio/src/game/{hud,hud2}.mjs`, `studio/pipeline/scenarios/build.mjs` `kichban2()`, `studio/data/levels/3.json`, `studio/pipeline/unity/convert-playable2-*.mjs`, `docs/analysis/PLAYABLE2_REF.md` |
| Test | `studio/tools/test_all.mjs` (tự tìm `tools/tests/*_test.mjs`; test trình duyệt đăng ký tay) |
| Lệch lõi | `studio/core-deviations.json` (mỗi sửa lõi phải có dòng; test `core_drift`) |
| ADR | `docs/adr/0001…0011` |

Điểm AGENTS.md còn lệch thực tế (chưa sửa, chờ người dùng): mục 0/1 ghi `_Docs/GameDocs/` (nay `docs/_Docs/GameDocs/`); `Input/` đã được khôi phục ở gốc.

## 6. Quyết định đã chốt (đừng hỏi lại)

- **Sửa lõi StudioCore được phép tại repo này**, mỗi sửa ghi `core-deviations.json` (+ ADR nếu quan trọng) — ADR 0001 D1.
- **PLA là chuẩn cho SFX/VFX**; không tự đặt hiệu ứng (tracer, loé phẳng, rung/zoom mặc định đã bỏ). Khi KICHBAN và PLA xung đột, ưu tiên playable/KICHBAN và **báo người dùng** thứ gì là tạm/tự dựng — ADR 0005, 0008.
- **KICHBAN = một kịch bản chung × 5 map**; S0–S4 giữ làm preset (màn 7–11) — ADR 0008.
- **Số liệu súng**: carbine/LMG là giá trị studio theo loại súng (ghi nguồn từng dòng), minigun = `Weapon50.asset` — ADR 0008 D1.
- **Không tự chuyển hướng sang store khi nhận súng** (nhiều mạng cấm): dùng nút bấm; game không chờ → quay lại từ store là chơi tiếp.
- Nhấp nháy: chữ/tay = `blink` (mờ), nút kết = `pulse` (phóng to).
- `Input/` giữ ở gốc, GDD ở `docs/_Docs/GameDocs/`; **cập nhật README, không động AGENTS.md** khi chưa được phép.
- Rebuild đầy đủ sau mỗi tác vụ trước khi commit (`studio-pack` → `npm run build` → `build:server`); `build:fast` chỉ để test.
- Mọi công tắc mới phải **trơ khi tắt** (test chứng minh); tài liệu và nhãn UI có cả `vi` và `en`, không lộ khoá thô.
- **Ánh sáng map nướng sẵn không dời được**; "đèn" là đèn động chỉ chiếu lên zombie/súng/vật phẩm (ADR 0011). Màn mẫu sửa được và lưu bằng override trong trình duyệt, không bao giờ ghi `data/levels`.
- `layout-ui` và `autotest-ui` đã được người dùng đồng ý sửa kỳ vọng band dưới thành `publish,assets,autotest,optimize`.

- **Playable 2 (ADR 0013)**: một tài liệu `zh-scenario`, màn 3, `hud: 'p2'` chọn HUD thay thế; playable 1 không được gánh ảnh / byte của playable 2 (ảnh P2 chỉ nằm trong tài liệu UI của màn P2). Boss = BigHand **thế chỗ** SWAT; minigun rơi khi còn ≤ 2 (KICHBAN, ref khác); slowmo boss là hoạt ảnh (ref), không phải `timeScale`.

## 7. Điều cần tránh lặp lại

- **Không sửa test/assertion hay hạ ngưỡng để xanh** (AGENTS.md §2.2). Khi một test đỏ vì tính năng người dùng yêu cầu (vd `layout-ui` + tab Tối ưu), báo cáo.
- **Không chạy build/test song song với phiên khác** trong cùng `dist/`: gây đỏ giả. Dùng `--out dist/<tên riêng>.html` nếu bắt buộc. Cây làm việc đang có ≥ 3 phiên cùng sửa (phiên "Cỡ chữ Studio", `zombiehunter-studio-65`, phiên này) — đọc `git status` trước khi sửa tệp panel/HUD, và đừng ghi đè (ví dụ `hud.mjs`, `UiStudio.jsx`, `ObjectInspector.jsx` đã bị phiên khác sửa chồng).
- Ghi `core-deviations.json` bằng cách đọc–sửa–ghi ngay một lần với `indent=2` (đừng dùng `indent=1`: đổi cả file, nhiễu diff).
- Bố cục HUD mặc định ảnh hưởng test UI Editor (U2 dùng toạ độ phần tử `reloading`, `hpBg`, `objBg`, `ammoBg`): phần tử mới ở giữa màn (nút quà, bàn tay) từng chồng lên `reloading` làm test chọn nhầm — giữ chúng xa vùng giữa-dưới.
- Pose súng: đừng chỉnh JSON `data/unity/models/play_*.json` bằng tay — `zh_fps_weapon_test` kiểm sha256; sửa ở `convert-playable-guns.mjs` rồi chạy lại, và cập nhật `fps-views.mjs`.
- `convert-audio.mjs` dựng lại `audio.json` từ scene PLA và làm mất clip thêm; luôn chạy `convert-audio-extra.mjs` sau.
- `data/levels/*.json` là đầu ra của `pipeline/scenarios/build.mjs`; chạy lại script thay vì sửa tay.
- Đừng gán `network-verified`/`accepted`; đừng giấu kết quả vượt 5 MB (BUDGET) bằng cách xoá logic.
- Nguồn Unity chỉ đọc (`git --no-optional-locks`); không sửa prefab trong `WorldWarZ`/`PLA_ZombieHunter`.
- Máy này không có trình duyệt của Playwright: chạy test với `CHROME_PATH=/usr/bin/google-chrome`.
- Bản một-file (`build`/`build:fast`) **không có catalog map**: đo kích thước màn 2–6 và kiểm ảnh map phải ở chế độ máy chủ (`npm run build:server`, `PORT=5192 node tools/studio-server.mjs`, `node tools/optimize_report.mjs http://127.0.0.1:5192/`).
- Đừng `pkill -f`/`pgrep -f` theo tên lệnh ngay trong lệnh Bash (tự giết shell, exit 144): tắt máy chủ theo cổng (`ss -ltnp | grep :5192`).
- Cây `git worktree` mới không có `node_modules`, `studio/data/unity/original/`, `studio/pipeline/unity/vendor/yaml/dist` (bị gitignore): liên kết tượng trưng từ cây chính; **loại `vendor/yaml/dist` khỏi git** (`.git/info/exclude`), từng bị commit nhầm. Trong phiên Bash của công cụ, thư mục làm việc quay về gốc sau mỗi lệnh: luôn `cd …/studio &&` trước `node`.
- `data/levels/2..6.json` đổi mỗi khi sửa `kichban()`: chạy lại `node pipeline/scenarios/build.mjs` (và `--check`) rồi rebuild.

## 8. Kết quả kiểm tra cuối phiên (để so sánh lần sau)

**Sau khi merge nhánh playable 2 vào main (2026-12-03)**
- Build đầy đủ lại; `test_all --fast --jobs 3` **79/83**: đỏ `scene-ui` 91/94, `shell-dev` 20/22, `autotest-ui` 31/34 (cả ba đỏ từ trước) và `assets-ui` chỉ khi chạy song song (chạy riêng 33/33). `zh_p2` 338/338, `zh_playable` 50/50, `autotest` 46/46 (fixture mock giữ nguyên).

**Phiên playable 2 (ADR 0013)**
- Build đầy đủ: `node pipeline/pack/studio-pack.mjs && npm run build && npm run build:server` (+ `build:fast`) EXIT 0.
- `CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --fast --jobs 3`: **79/83**. Đỏ: `scene-ui` 91/94, `shell-dev` 20/22, `autotest-ui` 32/34 (cả ba đỏ từ trước, `autotest-ui` khá hơn 30/34) và `publish-ui` 62/63 chỉ khi chạy song song (một lỗi console; chạy riêng **63/63**).
- Mới / sửa, đạt: `zh_p2` **338/338**, `zh_playable` 50/50, `zh_batch` 4 nhóm, `zh_maps` 179/179, `zh_sim` 26/26, `zh_routes` 24/24, `zh_zombie_stats` 14/14, `strings` 1056, `core_drift` 3/3, `optimize_test` 102/102, `release` 75/75, `zh_lighting` 3 nhóm (xuất màn 1 phải < 5 MB: 4.999.259 B), `tour-ui` 31/31.
- Dung lượng bản xuất `generic` (ADR 0013): màn 1 4.999.259, màn 2 4.865.556, màn 3 (Map 1) 4.894.530; playable 2 Map 3 4.792.406, Map 5 4.957.502, **Map 6 5.302.929 (BUDGET)**, Map 8 4.751.766.

**Phiên 2026-12-03 (ADR 0012)**
- `test_all --fast --jobs 3` 70/82 lúc chạy đầu; sau khi sửa: `zh_maps` 179/179 (ban đầu 178/179: ảnh HUD mới làm wwz02_s3 vượt 5 MB → thu nhỏ ảnh bằng `convert-playable-ui.mjs`, nay màn 1 = 4.977.555 B, wwz02_s3 = 4.967.466 B: **sát giới hạn, còn ~22 KB**), `zh_lighting` 3, `zh_lighting_ui` 8, `publish-ui` và `optimize-ui` đạt khi chạy riêng (đỏ giả khi chạy song song). Mới đạt: `zh_batch` 4, `zh_batch_ui` (dev 1 map, máy chủ 2 map), `zh_samples` 4, `zh_playable` 50/50.
- Đỏ do bỏ màn 3–11 đã **sửa bằng fixture** (người dùng chọn): ba màn mock đóng băng ở `studio/tools/fixtures/mock-levels/{1,2,3}.json` (bản trước khi bỏ); `autotest_test` đọc từ đó (46/46), `regress_render game` phục vụ chúng qua route `/data/levels/<n>.json`, `regress_render editor` chạy mọi màn studio đang có (2 màn). Đạt cả ba.
- Đỏ cũ như trước: `scene-ui` 91/94, `autotest-ui` 30/34, `shell-dev`; `layout-ui` 53/54 khi chạy song song.


**Phiên 2026-12-02 (ADR 0011)**
- `test_all --fast --jobs 3`: 74/80 (chạy trước khi sửa `zh_lighting_test`, nay đạt riêng 3/3; chưa chạy lại toàn bộ sau đó). Đỏ: `scene-ui` 91/94, `autotest-ui` (29/34 lúc chạy, sau khi sửa kỳ vọng band **30/34**), `shell-dev` 20/22 (ba suite đỏ từ trước); `layout-ui` 53/54 và `assets-ui` đỏ khi chạy song song nhưng **đạt riêng** (54/54, 33/33).
- Mới, đạt: `zh_zombie_stats` 14/14, `zh_player_stats` 6 nhóm, `zh_lighting` 3, `zh_lighting_ui` 8, `zh_loading` 3, `uiedit_pages` 5, `zh_samples` 3 (dev) / 5 (máy chủ), `optimize_ui` 77/77, `optimize_test` 102/102, `strings` 1030, `core_drift` 3/3, `zh_playable` 47/47, `zh_sim` 26/26.

**Phiên trước** (để so sánh)
- Node: `zh_playable_test` 47/47, `zh_routes_test` 24/24, `zh_sim_test` 26/26, `zh_layout_ops_test` 23/23, `zh_fps_weapon_test` 274/274, `optimize_test` 102/102, `core_drift` 3/3.
- Trình duyệt (chạy riêng, đạt): `uiedit_u2` 8/8, `uiedit_u3` 7/7, `uiedit_ui` 34/34, `playable_ui` 18/18, `scene_routes_ui` 10/10, `assets_ui` 33/33, `playtest_ui` 56/56, `publish_ui` 63/63.
- `test_all --fast --jobs 3`: 65/73; `optimize_ui_test` 76/77 (đã sửa).
