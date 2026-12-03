# NOTES — đọc trước tiên sau mỗi lần mất ngữ cảnh

Mục tiêu: Zombie Hunter Playable Ads Studio (Three.js + Preact, một file HTML mở bằng Chrome `file://`) để người không viết code tạo kịch bản, chơi thử, tối ưu và xuất playable cho 15 mạng quảng cáo (< 5 MB, không CDN, không editor/server trong gói xuất), từ game Unity gốc.

## Nguồn (CHỈ ĐỌC, chỉ `git --no-optional-locks`)
- `/mnt/DULIEU/GameGoc/WorldWarZ` — "Zombie War" (Horus, `com.horus.zombie.war`).
- `/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter` — playable Luna, scene `scene_wwz02_section1` = **luật chơi** của studio.
- `/home/phuongmh/Downloads/Zombie Fire 3D_ Offline Game-2026-11-27-0.html` — playable mẫu của game khác: HUD, nhịp, thua mềm.
- Nền: template `/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main`; port converter từ `AgeEvolution_Studio/pipeline/unity`.

## Quyết định (Human Gate 1, người dùng xác nhận 2026-11-30)
1. Gameplay = FPS đứng yên, vuốt ngắm (PLA + mẫu); cơ chế WWZ là công tắc với số liệu thật. 2. Asset = WWZ/PLA. 3. Một link store `com.horus.zombie.war`. 4. Không commit bản sao `OtherProject/`.

## Trạng thái (2026-12-01): giao được, xem `docs/VERIFICATION.md`
- 2026-12-01: trình phát VFX Unity, tường chặn đạn (95 collider), BigHand + kịch bản S4, tier âm thanh `ad` (64 kbps mono theo luna.json), bản xuất theo kịch bản + base85 (4,13–4,70 MB), sửa đổi súng (0,25 s, Weapon87 nâng lên).
- Studio: `release/ZombieHunter.html` (8,64 MB), trang xem trước `release/index.html`, bản xuất `release/exports/<mạng>/stage_<n>/` (S1 = bản gốc PLA, S2..S6 = kịch bản S0..S4), `SIZES.md`, kiểm mock mạng `NETWORK_MOCK_CHECK_stage{2,3,6}.json`. `release/` không commit: `node tools/zh_release.mjs` dựng lại (~2 phút).
- Test: 57/60 suite (3 suite đỏ gắn với game khởi đầu / lựa chọn mở khung 3D, giải thích ở VERIFICATION mục 3).
- Chưa: facebook_html 2 MB (vượt), mạng thật chưa duyệt, hành vi Ogre/Chainsaw, hitbox theo xương.
- Thay đổi ngoài ý tôi trong cây làm việc (không phải tôi làm, chưa commit): `Input/` → `input/`, `_Docs/` bị xoá. Hỏi người dùng trước khi commit các thay đổi đó.

## 2026-12-01 (phiên 2): map gốc, inspector, vũ khí, asset chung, máy chủ
- Map: 16 khu WWZ (map 1–8 × khu 1, 3) + wwz02, catalog `data/gameplay/maps/catalog.json`, thẻ Kịch bản › **Bản đồ**. Kịch bản: `map`, `weapons{id:{damage,mag,fireRate,reloadTime,infinite}}`, `rewardStats{key:{maxHealth,value,spin}}`, `layout.spawns{"botType:i":[x,y,z]}`.
- Inspector đối tượng: `src/app/modules/scenario/ObjectInspector.jsx` (slot `properties.section`); điểm ra zombie là entry `spawn` của seam scene.
- Asset: `settings.assetGlobal` (fx.js `effectivePref`: chỉnh riêng > chung; chỉ file `assetManifest` của kịch bản đang mở).
- Lệch lõi mới ghi trong `core-deviations.json` (bank index, layout.css tab, ui runtime align/fit...).

## 2026-12-03 (phiên playable 2, ADR 0013)
- Màn 3 = KICHBAN 2 (dựng lại playable `html_ZH14_op4_Playable_Tutorial_Manh.html`): `hud: 'p2'`, công tắc `medals / gasProps / activeReload / reloadTutorial / bossFight / hitShake`; phân tích `docs/analysis/PLAYABLE2_REF.md`. HUD P2 thay HUD cũ theo màn (`zhUiDoc(level)`), nên màn 1–2 không gánh ảnh P2. Boss BigHand là đồ thế chỗ. Map 6 vượt 5 MB (BUDGET); màn 1 còn 741 B dưới giới hạn (script runtime nhúng thô: mỗi byte mã tính; HUD P2 là dữ liệu `hudDoc` của màn 3, xem FeatureProgress mục 4).

## Bố cục
- `docs/`: `HUONG_DAN.md` (hướng dẫn), `GAMEPLAY.md` (luật + nguồn C#), `SCENARIOS.md`, `ASSETS_UNITY.md` (agent trích xuất), `VERIFICATION.md`, `CONTRACTS.md`, `PHASE1_TONG_HOP.md`, `analysis/`, `img/`.
- `studio/`: game `src/game/` (sim, render, engine Unity, HUD, director), module `src/app/modules/scenario/`, `pipeline/{gameplay,unity,scenarios,pack}`, `data/{levels,gameplay,unity}`, `tools/zh_*.mjs`.
- Lệch lõi Studio Core có lý do: `studio/core-deviations.json`. Test duy nhất bị sửa: `adapter_test` thêm thư mục `unity` vào danh sách cho phép.
- `data/unity/original/` (139 MB, lossless) không commit; `pipeline/unity` sinh lại từ Unity.

## Lệnh (trong `studio`)
- **Chế độ máy chủ (mặc định từ 2026-12-01)**: `npm run build:server` (→ `dist/ZombieHunter.server.html`, ~4 MB, không nhúng data) rồi `npm run studio` (`tools/studio-server.mjs`, 127.0.0.1:5191, phục vụ `data/` trừ `unity/original/` + `/data/bank-index.json`). Launcher: `ZombieHunterStudio.{cmd,sh}` ở gốc repo. Bản một-file cũ vẫn build được nhưng chỉ có map wwz02.
- Build studio: `node pipeline/pack/studio-pack.mjs && node build/build.mjs` (tất định: 2 lần cùng sha256).
- Test: `CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --jobs 3` (máy này không có trình duyệt của Playwright).
- Sim/kịch bản: `node tools/tests/zh_sim_test.mjs`, `node pipeline/scenarios/build.mjs --check`.
- Giao hàng: `node tools/zh_release.mjs`; kiểm mock mạng: `node tools/zh_network_check.mjs ../../release/exports --stage 2`.

## Bẫy đã gặp
- `src/game/studio.js` và module `scenario` chạy cả trong build test của game mock → chỉ hoạt động khi adapter là `zombie-hunter`.
- Level phải giữ `StageId`, `DraftName`, `Grid` và tên số `1..N.json` (lõi + suite mock đọc).
- `export-cli --all` ghi đè kịch bản ở các mạng tên file cố định (`index.html`) → release xuất từng kịch bản một thư mục.
- Bản một-file (`build`/`build:fast`) **không có catalog map**: số đo kích thước các map KICHBAN (Tối ưu › Bản xuất hàng loạt) và ảnh map trên thẻ chỉ đúng ở chế độ máy chủ (`build:server` + `PORT=5192 node tools/studio-server.mjs`, rồi `node tools/optimize_report.mjs http://127.0.0.1:5192/`). Đừng `pkill -f` theo tên lệnh trong cùng lệnh Bash (tự giết shell): tắt theo cổng.
- Scene Unity: áp culling mask của MainCamera (vật thể layer vũ khí), dự án Gamma.

## Thời gian thực
- Giai đoạn 1: nhiều lần fork lỗi 401; không đo chính xác. Phiên 2026-11-30 (T0 → giao hàng): một phiên dài, agent trích xuất asset chạy song song ~51 phút; không đo từng task.
