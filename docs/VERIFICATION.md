# VERIFICATION — đã kiểm gì, chưa kiểm gì

Ngày 2026-12-12 (cập nhật mục 0; các mục còn lại giữ số ngày 2026-12-01). Chỉ ghi con số từ lệnh đã chạy. "mock" = SDK giả lập của Studio Core, **không** phải mạng quảng cáo duyệt.

## 0. Lượt kiểm 12/12/2026 — hai Order của Studio v11 (GPA-799)

Bản kiểm: Studio **ZombieHunter v11** trên GameStorage (`/play/143`, sha256 `fbb7df8e18…`). Màn và settings của hai Order trích từ `__studio.level` / `__studio.settings` của v11, xuất bằng `build/export-cli.mjs` ở HEAD `52fedd3` (`--encoding b85`). Order 1 = Map 5 Khu 3 (`stage_2`), Order 2 = Map 1 Khu 1 (`stage_3`). Các số ở mục 1 là mốc lịch sử, không thay thế bảng này.

| Hạng mục | Order 1 | Order 2 |
|---|---|---|
| Bot (skill 1, giữ bắn), Chrome headless `file://`, UA Android và iPhone | thắng, 51,9 s mô phỏng, kill 10/10, HP 1000 | thắng, 43,1 s mô phỏng, Ogre hạ, HP 1000 |
| Console / request ngoài / request thất bại (4 lượt) | 0 / 0 / 0 | 0 / 0 / 0 |
| CTA (chặn `window.open` để đếm) | mở store khi nhận quà minigun (sim 24,2 s) và ở end card | mở store ở end card |
| Dung lượng generic (giới hạn 5.000.000 B) | 2.946.507 B | 2.948.801 B |
| `facebook` (zip) | 1.900.175 B | 1.901.715 B |
| 15 mạng × SDK mock | 15/15, CTA đúng API store, 0 lỗi | 15/15, CTA đúng API store, 0 lỗi |

`facebook_html` vượt giới hạn 2.000.000 B (2,95 MB, CLI thoát mã 1), giao Meta bằng `facebook` (zip). Studio v11 tự đo xuất Order 2 là 3,34 MB. Chưa có người chơi tay, chưa nghe âm thanh, chưa mạng nào duyệt thật. Giá trị trong `Playable/*.md` đã được đối chiếu với `__studio.level` của v11 và sửa cho khớp (bán kính tên lửa Order 2 = 5 m, thùng dầu Order 2 = 4 m / 1000, cờ huy hiệu Order 2 bật, HUD không hiện hàng huy hiệu). Biến thể Order 1 "chơi đủ 2 đợt mới mở store" (yêu cầu 11/12) chưa áp dụng.

## 1. Đã kiểm (có lệnh, có số)

| Hạng mục | Kết quả | Lệnh / bằng chứng |
|---|---|---|
| Dữ liệu gameplay trích từ Unity PLA | 87/87 giá trị trùng bản trích độc lập của giai đoạn 1 | `node pipeline/gameplay/extract-pla.mjs` |
| Sim tất định, nhịp súng, nạp đạn, booster, công tắc trơ, BigHand (nhịp tấn công, điểm yếu vỡ ở 600) | 26/26 | `node tools/tests/zh_sim_test.mjs` |
| Hợp đồng GameAdapter (6 kịch bản) | 129/129 | `node tools/tests/adapter_test.mjs` |
| Mesh .zmesh: round-trip codec Model Lab | 52/52 mesh, sai khác tối đa 0; giảm 50 %: 4795 → 2357 tam giác (105/105) | `node tools/tests/zmesh_modelopt_test.mjs` |
| Mesh khớp Unity | 19 mesh có bản import Unity (`Library/Artifacts`): sai lệch bao hộp lớn nhất 4,8e-5 m (bản production) | `data/unity/oracle.json`, `docs/ASSETS_UNITY.md` |
| Animation | 43 clip generic, thời lượng khớp file `.anim` | `data/unity/oracle.json` |
| Bộ test của Studio Core + game | 2026-12-01 (sau ADR 0002/0003): 59/62, đỏ đúng 3 suite ở mục 3 (`autotest-ui` 30/34); `zh_layout_ops` 23/23 mới. Trước đó: 56/60 trong lần chạy đủ; `window-ui` đỏ do tải máy, chạy riêng 13/13 → 57/60 (xem mục 3 về 3 suite đỏ) | `CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --jobs 3` |
| Quy trình trong studio | sửa → hoàn tác → làm lại → bật cơ chế → tự lưu → tải lại trang còn nguyên → PlayTest chạy → Model Lab → Xuất từ Publish (4,85 MB); 0 lỗi console | script e2e (Chrome headless), ảnh `docs/img/studio_*.png` |
| Xuất 6 kịch bản × 15 mạng | 84/90 đạt giới hạn; 6 bản `facebook_html` vượt 2 MB. HTML 4,13–4,70 MB, zip 2,97–3,43 MB (gói base85, chỉ asset kịch bản dùng, bỏ vật thể MainCamera không vẽ) | `node tools/zh_release.mjs` → `release/exports/SIZES.md` |
| Chạy bản xuất từ `file://` | 0 lỗi console, 0 request ra ngoài; bot thắng; ảnh đã xem | `node tools/zh_play_shot.mjs`, ảnh `docs/img/ad_*.png` |
| 15 mạng × SDK mock (S0, S1, S4) | 15/15: sẵn sàng < 1,3 s, 0 lỗi, không request ngoài SDK của mạng, CTA gọi đúng API store của mạng đúng 1 lần với link `com.horus.zombie.war` | `node tools/zh_network_check.mjs ../../release/exports --stage 2` / `3` / `6`; `release/exports/NETWORK_MOCK_CHECK_stage*.json` |
| Dung lượng studio | 8,64 MB một file HTML (trước khi lọc tier: 25,6 MB) | `release/ZombieHunter.html` |
| VFX Unity (Shuriken) | 4 hiệu ứng chạy đúng tham số trích (máu xanh và vũng axit lớn là màu/cỡ gốc trong Unity) | `node tools/assets/vfx-sheet.mjs`, `docs/img/assets_vfx_runtime.png` |
| Tường chặn đạn | 95 collider tĩnh (layer 9 + 8) của scene; tia bắn dừng ở tường, hiệu ứng ConcreteImpact/MetalImpact | `node pipeline/gameplay/scene-colliders.mjs` |
| Chất lượng texture so với ad PLA thật | PNG bảng màu q65 kiểu Luna: 39,8 dB PSNR; WebP q85 của ta: 35,1 dB → không hạ thêm chất lượng texture | `scratch/psnr.mjs` (25 texture) |
| Auto Test trong studio | PLA gốc 16 "dễ", S0 23 "dễ", S1 khó hơn (bot random thua, newbie thắng 2/3) | service `autotest` trong `dist/dev.html` |
| Build tất định | studio build hai lần cùng sha256 (a04e8fe4…); xuất S1/applovin hai lần cùng sha256 (9ba28eb5…) | `node build/build.mjs` ×2, `export-cli` ×2 |

## 2. Chưa kiểm / chưa làm

- **Chưa mạng nào duyệt thật.** Phải tải từng file lên công cụ preview của mạng (AppLovin, Unity, ironSource, Mintegral, Vungle/Liftoff, Meta, Google, TikTok, Moloco, InMobi) trước khi chạy chiến dịch.
- **facebook_html (2 MB)**: không đạt với mọi kịch bản (4,85 MB). Lựa chọn cần người quyết: dùng profile `facebook` (zip, 3,57 MB), hoặc làm bản riêng bỏ bớt cảnh (không còn là scene Unity nguyên bản).
- Mức dư file HTML: 0,30–0,87 MB tùy kịch bản. Studio đo và báo trước khi xuất.
- Không có ảnh chụp Unity để so cạnh nhau; đối chiếu bằng số liệu import + ảnh dựng từ đúng transform camera của scene.
- VFX: trình phát gần đúng (không Noise, Collision, SubEmitter, Mesh particle thiếu mesh); hiệu ứng `Electric` (shader riêng) không vẽ; Weapon87 dùng chớp đầu nòng của Weapon50.
- Hitbox ở tư thế nghỉ (không theo xương khi chạy anim) (`docs/GAMEPLAY.md` mục 4).
- Ogre / Chainsaw / nắp cống: chưa port hành vi; không chọn được trong trình sửa (BigHand đã có).
- Shader gần đúng: Decoration, GodRay fade, thanh máu (`docs/ASSETS_UNITY.md` mục 6). PLA dùng Gamma; runtime xuất không mã hoá sRGB để khớp.
- Tầng Lite đổi hình học (giảm mesh nhân vật ~50 %): chỉ là lựa chọn, không phải mặc định.
- Trình duyệt: chỉ kiểm Chrome (Linux, headless và WebGL phần mềm). Chưa thử máy thật iOS/Android.

## 3. Ba suite đỏ của Studio Core (không sửa test)

| Suite | Kiểm tra đỏ | Lý do |
|---|---|---|
| `scene-ui` 91/94 | "adapter without `scene`" (3 kiểm tra) | Test giả định game khởi đầu của template KHÔNG có seam Scene; game này có (cảnh 3D, kéo điểm vật phẩm) |
| `autotest-ui` 29/34 | tên dòng "Sample stage 1", "Playing level k / 3" (nay 6 màn), game mock thắng 100 % | Gắn với dữ liệu của game khởi đầu (tên màn, đúng 3 màn) |
| `shell-dev` 20/22 | lăn chuột zoom và kéo chuột giữa ở khung Flat | Studio cố ý mở ở khung 3D (game không có lưới); khung Flat không còn là mặc định |

Thay đổi test: `tools/tests/zh_sim_test.mjs` (của game) có tham số `patch` chỉ dùng trong test BigHand để mọi phát trúng điểm yếu. Test của Core: `tools/tests/adapter_test.mjs` thêm thư mục `unity` vào danh sách thư mục dữ liệu được phép (không bỏ kiểm tra nào).
