# FeatureProgress — Zombie Hunter Playable Ads Studio

Cập nhật 2026-12-03 (đã thu gọn). Đọc file này rồi `NOTES.md`, `docs/adr/0001…0013` trước khi làm tiếp. Commit gần nhất: `b9bb33e` (merge Playable 2 vào main), trước đó `0ab7831` (ADR 0012), `aee11b7` (ADR 0011). Cây làm việc **đang có thay đổi chưa commit của một phiên khác** (xem mục 4, task 2): đọc `git status` trước khi sửa.

## 1. Mục tiêu

Studio Three.js một file HTML (`studio/`, Preact + Three.js) để người không viết code **dựng kịch bản, chơi thử, tối ưu và xuất playable ads** cho 15 mạng (< 5 MB, không CDN) từ game Unity "Zombie War" (WWZ, `/mnt/DULIEU/GameGoc/WorldWarZ`). Luật chơi = playable PLA (`/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter`). Nguồn Unity **chỉ đọc**. Yêu cầu gốc: **A** giao diện studio (A1 menu kịch bản/dự án, A2 sửa đối tượng, A3 bố cục, A4 camera preview + thiết bị, A5 UI Editor); **B** game (B1 Properties theo lựa chọn, B2 map đúng, B3 SFX/VFX đúng nguồn, B4 đường đi zombie, B5 chuỗi playable `Playable/KICHBAN.md`); tab **Tối ưu** + bản xuất chỉ chứa asset của kịch bản đang mở.

## 2. Trạng thái

| Mục | Trạng thái |
|---|---|
| A1 menu kịch bản/dự án, màn mẫu | **Xong** (ADR 0003, 0009, 0011, 0012): thẻ mẫu có ảnh map; Lưu thay đổi vào mẫu / Khôi phục mẫu gốc / Ghi đè mẫu bằng kịch bản đang mở. Ảnh map chỉ có ở chế độ máy chủ |
| A2–A5, B1, B4 | **Xong** (ADR 0002–0004, 0007, 0009). Chưa: trình chọn `when` theo danh sách khoá đầy đủ (UI Editor) |
| B2 map đúng | Công thức fog/near/thứ tự vẽ đúng Unity (ADR 0005); **chưa có ảnh Unity để so từng map** |
| B3 SFX/VFX | PLA là chuẩn (ADR 0005, 0010); tracer, viền đỏ zombie chưa tìm ra nguồn; âm bắn carbine/LMG là chọn tạm |
| B5 KICHBAN (màn 2) | **Xong** (ADR 0008): carbine → minigun rơi → boss + 2 tên lửa → store |
| Playable 2 / KICHBAN 2 (màn 3) | **Chọn và xuất được**. Mẫu lưu có 17 zombie + Ogre, HUD P2, hướng dẫn đóng băng, 2 thùng dầu và cutscene 3 s. Huy hiệu tắt, tiếng multikill vẫn bật. [Setup hiện hành](docs/SCENARIOS.md#ba-mẫu-đang-mở-trong-studio) |
| Tab Tối ưu | Mặc định WebP 80 ở 50%, model 75% và tầng lite. Mức chung áp dụng khi đổi mẫu. [Chi tiết preset](studio/docs/OPTIMIZE.md) |
| Xuất hàng loạt map × mạng | **Xong** (ADR 0012): Publish › Xuất file, một zip `<map>/<mạng>/<file>` |
| Zombie stats, ánh sáng, Loading, thẻ kết | **Xong** (ADR 0011, 0012); ánh sáng nướng của map không dời được |
| Giá trị zombie/vũ khí mặc định, pose súng FPP, cỡ chữ + cột nhãn panel | **Xong** (2026-12-03, mục 3): số của `Playable/Zombie_Weapon_Value.md` áp dụng cho mọi kịch bản |
| 5 map được chọn (2026-12-09, ADR 0016) | Map 1 Khu 1, Map 3 Khu 3, Map 7 Khu 1, Map 5 Khu 3, Map 4 Khu 1 cho cả Order 1 và Order 2. Số đo Generic ngày 10/12 trên Studio v7 là 3,15–3,43 MB. [Bảng dung lượng theo map](docs/SCENARIOS.md#5-map-được-chọn-cho-order-1-và-order-2-2026-12-09-adr-0016) |
| **Còn mở** | Asset thay thế, playtest boss (mục 4). Map 6 không còn trong danh sách được chọn |

## 3. Đã làm (tóm tắt, theo phiên)

**Giá trị mặc định + pose + cỡ chữ (2026-12-03, chưa commit, chạy chung cây với phiên khác)**
- **Số mặc định chung cho mọi kịch bản** (`Playable/Zombie_Weapon_Value.md`; chi tiết bảng ở `docs/SCENARIOS.md`): `STUDIO_ZOMBIES` (nurse/patient và mọi `bot_zombie_nor_*` 200/15/2 m/s/3 s; chó cảm tử 150/40/4; bomber 1500/100/2; Big Hand 1000/50/3/3 s; Ogre 10000/55/3/3 s), `PLAYER_HP` 1000, `PLAYABLE_WEAPONS` (Assault Rifle 30/30/0,15/2,5 s/180; LMG 20/50/0,11/3 s/300; Minigun 30/100/0,08/2,5 s/vô hạn), tên lửa `MECHANICS.missileSupport` 1000 sát thương, 8 m, tìm 50 m, hồi 6 s — tất cả trong `studio/src/game/sim/scenario.mjs`. `build.mjs` bỏ các số riêng của KICHBAN/KICHBAN 2 (tên lửa 220, LMG 20/0,1/2 s, Ogre 20000/60/1,35, dự trữ 480). Kịch bản vẫn sửa riêng được (`doc.weapons`, `doc.zombieStats`).
- **Đạn dự trữ theo từng súng**: `weapons[id].reserve` (`null` = vô hạn), sim `equip()` nạp lại dự trữ của súng mới; `player.reserve` (số) chỉ còn đặt cho súng khởi đầu. Panel Người chơi › Vũ khí có ô dự trữ riêng cho từng súng; nhãn "Về số mặc định", "Mặc định: …", ô đạn hiện `băng/∞` khi vô hạn; tóm tắt "số phát hạ nurse" dùng máu nurse thật.
- **Pose súng FPP** theo `Playable/AssaultRifle-FPP.png`, `Minigun-FPP.png`: Assault Rifle pos (0,02/-0,12/0,15) xoay (-3,5°/-2,5°) cỡ 0,45; LMG ngang 0,035, nghiêng -5°, còn lại như rifle; Minigun pos (0,035/-0,15/0,40) xoay (-7°/-2°) cỡ 0,45. Sửa ở `convert-playable-guns.mjs` (đã chạy lại converter) + `fps-views.mjs`. Tia lửa đầu nòng gắn vào thân súng nên tự đi theo tư thế.
- **Cỡ chữ + cột nhãn**: nút thanh trượt trên thanh trên (`studio/src/app/modules/scenario/UiScale.jsx`, không sửa lõi): cỡ chữ panel 90–150 % bằng CSS `zoom` trên `.panel-host` (khung nhìn, thanh trên giữ nguyên), cột nhãn `.field > .lbl` 80–220 px và tự xuống dòng, tab trong panel cuộn ngang; lưu `zombie_hunter.uiScale.v1`. Panel kéo rộng bằng thanh chia như cũ. Test `tools/tests/zh_uiscale_test.mjs`.
- Test sửa vì số mới của người dùng (không hạ ngưỡng): `zh_sim` (Big Hand đánh 50), `zh_playable` (số carbine/LMG/minigun), `zh_zombie_stats` (nurse 200/15/3/3, Big Hand 1000; ca "zombie khoẻ hơn" chỉ tăng máu, không tăng sát thương).

**Playable 2 (ADR 0013, `docs/analysis/PLAYABLE2_REF.md`)** — màn 3 `data/levels/3.json` ← `kichban2()` (`studio/pipeline/scenarios/build.mjs`): LMG, giữ để bắn, 14 zombie + 1 boss, minigun rơi khi còn ≤ 2, 2 tên lửa. *[Bản 03/12. Từ 2026-12-10: 17 zombie + 1 boss = 18, minigun rơi khi còn ≤ 14, huy hiệu multikill + hàng thành tựu tắt, ô vũ khí/đạn nâng sát thanh máu; xem `docs/SCENARIOS.md` “Cập nhật 2026-12-10”.]* Công tắc ở `scenario.mjs` `MECHANICS` (`medals`, `gasProps`, `activeReload`, `reloadTutorial`, `bossFight`, `hitShake`, `roundGift.atLeast`, `missileSupport.tutorial`), logic `sim/sim.mjs` + `sim/p2.mjs`; HUD `hud2.mjs` (màn có `hud: 'p2'` dùng HUD P2 thay HUD cũ); renderer bình gas, vòng đỏ, cutscene, rung (`render/view.js`); âm thanh mới ở `engine/audio.js`; asset do `pipeline/unity/convert-playable2-*.mjs`. Test `tools/tests/zh_p2_test.mjs` 338/338. Sửa lõi nhỏ ghi `core-deviations.json` (`resolveUiDoc`).

**ADR 0012 (commit `0ab7831`)**
- **Xuất hàng loạt**: `studio/src/app/modules/scenario/{batch.js,BatchExport.jsx}` chuyển kịch bản sang từng map bằng `withMap` (`sim/scenario.mjs`: đổi map + FOV, bỏ điểm/đường/đèn đặt trên map cũ). Tab Tối ưu đo bản generic của từng map đã tích, báo vượt 5 MB, không tự cắt.
- **Ghi đè mẫu**: thẻ mẫu và menu preset có "Ghi đè mẫu bằng kịch bản đang mở" / "Ghi đè lên mẫu…" (override lưu riêng, không ghi `data/levels`).
- **Ánh sáng**: `doc.lighting.lightmap` (0,25–4) nhân lightmap của map (`render/lighting.js`); KICHBAN = `{ lightmap: 1.5 }` (ước lượng, chưa so ảnh Unity).
- **Âm bắn**: carbine = `SN_SCAR_FIRE`; carbine/LMG không phát tiếng xoay nòng minigun (`NO_BARREL`).
- **HUD/thẻ kết** (ref `Playable/Screenshot … 11-45-35.png`): ảnh YOU WIN/YOU LOSE gốc, súng Laser 256 px, LASER GUN UNLOCKED, PLAY NOW; ô đạn dùng biểu tượng súng trắng. Ảnh nén nhỏ bằng `convert-playable-ui.mjs` vì **mọi ảnh trong tài liệu HUD đi vào mọi bản build**. Tạm: avatar mục tiêu là vòng vàng, biểu tượng súng dùng chung.
- Fixture cho suite lõi: `studio/tools/fixtures/mock-levels/{1,2,3}.json` (đóng băng; `autotest_test`, `regress_render` đọc từ đó).

**ADR 0011 (commit `aee11b7`)**: tab Tối ưu (ghi lựa chọn từng ảnh/âm thanh = một bước hoàn tác; hai sửa lõi export: tắt âm thanh bỏ file + nhạc tải lên), `doc.zombieStats` + Vũ khí/Zombie ở tab Người chơi, `doc.lighting` (độ sáng khung hình, ambient, đèn điểm động ≤ 8), trang Loading + end card trong UI Editor, màn mẫu có ảnh map.

**Trước đó**: đường đi zombie/waypoint (ADR 0007), UI Editor U1–U5, thẻ màn chơi, KICHBAN + súng có tay (ADR 0008, `docs/PLAYABLE_GUNS.md`), camera/thiết bị (ADR 0004), bố cục (ADR 0003).

## 4. Task theo số đã giao (trạng thái của phiên khác, giữ nguyên ý)

**Đã triển khai (chưa commit, trong cây làm việc)**
- **0 Gameplay chung**: đầu zombie thường ×2 sát thương; rocket bay tới điểm khoá trên tâm ngắm (model mới, lửa đuôi, âm khởi động/bay, VFX nổ PLA); thanh máu zombie hiện sau khi trúng đòn.
- **1 Order 2**: Ogre thay BigHand (model, clip, âm); minigun rơi khi còn ≤ 2 zombie; bình gas kéo được trong Scene; bộ chọn **Kịch bản → Người chơi → Kiểu HUD**; camera đưa tâm ngắm về Ogre trước hướng dẫn rocket.
- **2 Menu mẫu + ghi đè**: ba màn gốc (PLA, KICHBAN = Order 1, KICHBAN 2 = Order 2; S0–S4 đã bỏ từ 03/12); menu Dự án → "Ghi đè mẫu bằng kịch bản đang mở"; máy chủ ghi `studio/data/sample-overrides/<id>.json`, HTML độc lập lưu theo trình duyệt.
- **3 Game Camera Preview**: ô Scene dùng khung 9:16 của PlayTest; kéo/pan/đổi cỡ, phím ↑/↓, Home đặt lại, bấm để mở chế độ thiết bị.
- **7 HUD + end card** hai order theo tài liệu kịch bản; **8 HUD/âm vũ khí**: tâm ngắm dấu cộng, nút rocket có số quả/hồi chiêu/GET MORE, âm nạp carbine SN_SCAR, vật phẩm đổi súng dùng Powerup_MachineGun.

**Còn lại**
- **Order 2**: cần playtest trực tiếp để duyệt nhịp boss, cân âm lượng; nhân vật hướng dẫn và âm nạp nhanh dùng asset WWZ thay thế (báo người dùng tìm đường dẫn đúng).
- **5 Dung lượng (BUDGET)**: *(cập nhật 09/12: Map 6 nằm ngoài danh sách giao. Xem dung lượng hiện tại tại `docs/SCENARIOS.md`. Cập nhật 10/12: Studio v7 trên GameStorage xuất 5 map × 2 Order × 15 profile (150 bản): Generic 3,15–3,43 MB, tất cả dưới 5 MB; chỉ `facebook_html` vượt 2 MB.)* Số cũ: Map 6 xuất ~5,30–5,33 MB (mọi kịch bản vượt trên Map 6); màn 1 PLA gốc 4.903.866 B và màn 2 4.961.377 B sau lần build cuối (số cũ 4.999.259 B / còn 741 B đã lỗi thời; Map 6 chưa đo lại); `facebook_html` (2 MB) vẫn vượt. Người dùng chọn preset Cân bằng hoặc giảm nội dung; không cắt logic để lách.
- **BUDGET mới**: `zh_maps` báo màn 2 trên `wwz02_s3` 5.082.807 B (xem mục 8); phải điều tra phần thêm của phiên khác trước khi commit.
- **Số mặc định mới ảnh hưởng cân bằng**: bot kiểm tra `build.mjs --check` vẫn thắng cả hai màn KICHBAN nhưng KICHBAN 2 khó hơn (máu thấp nhất 16–82 %); cần playtest và chỉnh nếu thấy quá khó. Chó thường (20 dmg, 5 m/s, 2 s) chưa có zombie trong dữ liệu nên chưa dùng.
- **Gu ánh sáng**: `lightmap 1.5` chưa so ảnh Unity; nếu vẫn tối người dùng tự thêm đèn trong Scene.

## 5. File cần chú ý

| Việc | File |
|---|---|
| Luật chơi, công tắc | `studio/src/game/sim/{sim,p2,scenario}.mjs` |
| Tutorial/banner | `studio/src/game/director.mjs` |
| HUD, màn kết | `studio/src/game/{hud,hud2}.mjs`, `studio/pipeline/unity/convert-playable*-*.mjs` |
| Adapter, seam Scene | `studio/src/game/index.js` |
| Renderer, engine | `studio/src/game/render/{view,assets,lighting}.js`, `studio/src/game/engine/{provider,fps-weapon,audio,particles}.js` |
| Unity → data, gói | `studio/pipeline/unity/*.mjs`, `studio/pipeline/pack/studio-pack.mjs` |
| Kịch bản giao hàng | `studio/data/levels/*.json` (sinh từ `pipeline/scenarios/build.mjs`, **không sửa tay**) |
| Panel Kịch bản, xuất hàng loạt | `studio/src/app/modules/scenario/{ScenarioPanel,ObjectInspector,presets,batch,BatchExport}` |
| UI Editor | `studio/src/app/modules/uiedit/`, `studio/src/playable/loading.js` |
| Tối ưu | `studio/src/app/modules/optimize/*`, `studio/src/export/{exporter,game-hooks}.js`, `studio/docs/OPTIMIZE.md` |
| Test | `studio/tools/test_all.mjs` (tự tìm `tools/tests/*_test.mjs`; test trình duyệt đăng ký tay) |
| Lệch lõi | `studio/core-deviations.json` (mỗi sửa lõi phải có dòng; test `core_drift`) |
| ADR | `docs/adr/0001…0013` |

AGENTS.md còn lệch thực tế (chưa sửa, chờ người dùng): mục 0/1 ghi `_Docs/GameDocs/` (nay `docs/_Docs/GameDocs/`).

## 6. Quyết định đã chốt (đừng hỏi lại)

- **Sửa lõi StudioCore được phép tại repo này**, mỗi sửa ghi `core-deviations.json` (+ ADR nếu quan trọng) — ADR 0001 D1.
- **PLA là chuẩn cho SFX/VFX**; không tự đặt hiệu ứng. KICHBAN/PLA xung đột → ưu tiên playable/KICHBAN và **báo người dùng** thứ gì tạm.
- **Một kịch bản × nhiều map** bằng xuất hàng loạt (ADR 0012). **Số zombie/vũ khí/tên lửa/máu người chơi là mặc định chung của studio** (`Playable/Zombie_Weapon_Value.md`), kịch bản chỉ ghi đè khi cần; không đặt số riêng trong `build.mjs`.
- **Không tự chuyển hướng sang store khi nhận súng** (nhiều mạng cấm): dùng nút bấm. Nhấp nháy: chữ/tay = `blink`, nút kết = `pulse`.
- **Ánh sáng map nướng sẵn không dời được**; "đèn" là đèn động chỉ chiếu lên zombie/súng/vật phẩm. Chỉnh sáng: lightmap trước, đèn trong Scene sau.
- Playable 2: một tài liệu `zh-scenario`, `hud: 'p2'` chọn HUD thay thế; playable 1 không gánh ảnh/byte của playable 2; boss = BigHand thế chỗ SWAT; slow-mo boss là hoạt ảnh, không phải `timeScale`.
- **Mọi công tắc mới phải trơ khi tắt** (có test), nhãn UI có cả `vi` và `en`. Rebuild đầy đủ trước khi commit (`studio-pack` → `npm run build` → `build:server`; `build:fast` chỉ để test). **Cập nhật README, không động AGENTS.md** khi chưa được phép. `Input/` giữ ở gốc.
- `layout-ui`, `autotest-ui` đã được đồng ý sửa kỳ vọng band dưới thành `publish,assets,autotest,optimize`.

## 7. Điều cần tránh lặp lại

- **Không sửa test/assertion hay hạ ngưỡng để xanh** (AGENTS.md §2.2); test đỏ vì tính năng người dùng yêu cầu thì báo cáo. Đừng gán `network-verified`/`accepted`; đừng giấu kết quả vượt 5 MB bằng cách xoá logic.
- **Không chạy build/test song song** trong cùng `dist/` (đỏ giả); nhiều phiên cùng sửa cây này: đọc `git status` trước khi sửa `hud.mjs`, `UiStudio.jsx`, `ObjectInspector.jsx`, `FeatureProgress.md`.
- **Dung lượng**: mọi ảnh trong tài liệu HUD vào mọi bản build, màn 1 chỉ dư 741 B: nén nhỏ bằng converter, không thêm ảnh lớn.
- `core-deviations.json`: đọc–sửa–ghi một lần với `indent=2`.
- Bố cục HUD mặc định ảnh hưởng test UI Editor (U2 dùng toạ độ `reloading`, `hpBg`, `objBg`, `ammoBg`): giữ phần tử mới xa vùng giữa-dưới.
- Pose súng: đừng sửa `data/unity/models/play_*.json` bằng tay (`zh_fps_weapon_test` kiểm sha256); sửa ở `convert-playable-guns.mjs` (`VIEW`), chạy lại converter, cập nhật `fps-views.mjs`.
- `convert-audio.mjs` dựng lại `audio.json` và làm mất clip thêm: chạy sau đó `convert-audio-extra.mjs` rồi `convert-playable2-audio.mjs`. `convert-audio.mjs`/`convert-ui.mjs` hiện không chạy lại được trên checkout PLA (scene đã đổi chỗ).
- `data/levels/*.json` là đầu ra của `build.mjs`: chạy lại script (và `--check`) rồi rebuild, đừng sửa tay.
- Nguồn Unity chỉ đọc (`git --no-optional-locks`). Máy này không có trình duyệt Playwright: chạy test với `CHROME_PATH=/usr/bin/google-chrome`.
- Bản một-file (`build`/`build:fast`) **không có catalog map**: đo kích thước theo map và ảnh map phải ở chế độ máy chủ (`npm run build:server`, `PORT=5192 node tools/studio-server.mjs`, `node tools/optimize_report.mjs http://127.0.0.1:5192/`). Tắt máy chủ theo cổng (`ss -ltnp | grep :5192`), đừng `pkill -f` theo tên lệnh trong cùng lệnh Bash.
- `git worktree` mới thiếu `node_modules`, `studio/data/unity/original/`, `studio/pipeline/unity/vendor/yaml/dist` (gitignore): liên kết từ cây chính, **loại `vendor/yaml/dist` khỏi git**. Trong phiên Bash, thư mục làm việc quay về gốc sau mỗi lệnh: `cd …/studio &&` trước `node`.
- Suite lõi mock (`autotest`, `regress-*`) đọc fixture ở `tools/fixtures/mock-levels`, không phải `data/levels`.

## 7b. Chỉnh sửa chung 2026-12-04 (ADR 0015, chưa commit theo yêu cầu, chỉ rebuild để thử)
- Chung: nút tên lửa giống playable (đĩa + tên lửa nghiêng + số quả, quét hồi chiêu + giây, GET MORE vàng); end card trễ 1,5 s sau khi đủ điều kiện (pha `ending`).
- Kịch bản 1: bỏ nút "Claim your gift"; nhận súng mới = mở store, game tạm dừng, quay lại thì chơi tiếp.
- Kịch bản 2: zombie hướng dẫn đứng sẵn trên map, đóng băng, có vòng đỏ; chết mới spawn tiếp. Sửa anim nạp LMG (clip theo tiến độ nạp của sim, không lặp, khớp tiếng).
- Test mới: `zh_endflow` (36), 3 nhóm kiểm tra trong `zh_fps_weapon` (nạp chậm). Xuất: màn 1 4.993.389 B, màn 2 4.965.319 B, màn 3 4.950.770 B (< 5 MB).

## 8. Kết quả kiểm tra gần nhất (để so sánh)

### Rà soát Task 2 / Task 1 · 2026-12-08

- Bản Studio offline đã chia PLA, UA, VE và có tour theo vai trò. PLA vẫn dùng ID lưu trữ `dev`. Xem [ma trận vai trò](docs/STUDIO_ROLES.md).
- Sáu mục feedback UA, các bước tái hiện và mức xử lý nằm trong [bảng rà soát](docs/STUDIO_REVIEW_TASK_2_1.md). Dùng mẫu sau ghi đè khi đối chiếu nhịp chơi.
- Ngân sách mới ghi trong [ma trận dung lượng](docs/evidence/task-2-1/export-sizes.md). Order 2 trên `wwz07_s1` vượt 5 MB với Base85 và runtime thô, còn 4.555.450 byte khi nén runtime cho bản kiểm Generic.

**Sau giá trị mặc định + pose + cỡ chữ (2026-12-03, cây chung với phiên khác, chưa commit)**
- Build đầy đủ lại; `test_all --fast --jobs 3` 74/84. Của tôi, đã xử lý: `zh_player_stats` (regex nhãn "Về số mặc định", nay 6 nhóm đạt), `optimize-ui` (hết thời gian 300 s khi chạy song song, riêng **77/77**). Mới đạt: `zh_uiscale` 3 nhóm (chạy 8/8 lần), `zh_sim` 26/26, `zh_zombie_stats` 14/14, `zh_fps_weapon` 274.
- **Đỏ do thay đổi chưa commit của phiên khác (không phải của tôi, chưa sửa)**: `zh_batch` và `zh_playable` ("ba màn giao hàng": cây có `data/levels/1..8`, kể cả S0–S4), `zh_playable` thêm "pickup effects" và "gift collection sound" (Powerup_MachineGun), `zh_p2` sập vì `zombies[BOSS_ZOMBIE]` (boss đổi sang Ogre). **`zh_maps` 178/179: màn 2 trên `wwz02_s3` xuất 5.082.807 B > 5 MB (BUDGET)**, trước đó 4.967.466 B; nghi do model `Powerup_MachineGun`/`SupportRocket`, clip SN_SCAR mới của phiên đó, chưa xác định. Cần báo người dùng, không cắt logic.
- Đỏ từ trước: `scene-ui` 91/94, `shell-dev` 20/22, `autotest-ui` 30/34; `publish-ui` 62/63 chỉ khi chạy song song.

**Sau merge Playable 2 vào main (2026-12-03, số cũ hơn)**
Sau merge Playable 2 vào main (2026-12-03), `test_all --fast --jobs 3`: **79/83**. Đỏ từ trước: `scene-ui` 91/94, `shell-dev` 20/22, `autotest-ui` 31/34; `assets-ui` chỉ đỏ khi chạy song song (riêng 33/33); `publish-ui`, `optimize-ui`, `layout-ui` cũng có thể đỏ giả khi chạy song song. Đạt: `zh_p2` 338/338, `zh_playable` 50/50, `zh_batch` 4 nhóm, `zh_maps` 179/179, `zh_sim` 26/26, `zh_lighting` 3, `zh_lighting_ui` 8, `zh_samples` 4, `autotest` 46/46, `optimize_test` 102/102, `strings` 1056, `core_drift` 3/3. Dung lượng bản xuất generic: màn 1 4.999.259, màn 2 4.865.556, màn 3 4.894.530; playable 2 Map 3 4.792.406, Map 5 4.957.502, **Map 6 5.302.929 (BUDGET)**, Map 8 4.751.766.

**Cập nhật 2026-12-10**
- KICHBAN 2 (màn 3): đổi số mặc định (17+1 zombie, `atLeft` 14, tắt `medals` + hàng huy hiệu, nâng `AMMO_Y`); các mô tả "14 zombie / huy hiệu / ≤ 2" ở trên là bản cũ.
- Âm thanh súng: tiếng bắn 3 súng bắt đầu ngay khi đọc sự kiện và cắt phát trước (như bản chuẩn); trong Studio, clip có setup riêng trong `data/shared-audio.json` được trang mã hóa **một lần** đúng bitrate đã đặt (server không tối ưu trước, trang không hạ bitrate để vừa kích thước nguồn). Xem `tasks/lessons.md`.
