# VERIFICATION — đã kiểm gì, chưa kiểm gì

Ngày 2026-11-30. Chỉ ghi con số từ lệnh đã chạy. "mock" = SDK giả lập của Studio Core, **không** phải mạng quảng cáo duyệt.

## 1. Đã kiểm (có lệnh, có số)

| Hạng mục | Kết quả | Lệnh / bằng chứng |
|---|---|---|
| Dữ liệu gameplay trích từ Unity PLA | 87/87 giá trị trùng bản trích độc lập của giai đoạn 1 | `node pipeline/gameplay/extract-pla.mjs` |
| Sim tất định, nhịp súng, nạp đạn, booster, công tắc trơ | 20/20 | `node tools/tests/zh_sim_test.mjs` |
| Hợp đồng GameAdapter (5 kịch bản) | 115/115 | `node tools/tests/adapter_test.mjs` |
| Mesh .zmesh: round-trip codec Model Lab | 52/52 mesh, sai khác tối đa 0; giảm 50 %: 4795 → 2357 tam giác (105/105) | `node tools/tests/zmesh_modelopt_test.mjs` |
| Mesh khớp Unity | 19 mesh có bản import Unity (`Library/Artifacts`): sai lệch bao hộp lớn nhất 4,8e-5 m (bản production) | `data/unity/oracle.json`, `docs/ASSETS_UNITY.md` |
| Animation | 43 clip generic, thời lượng khớp file `.anim` | `data/unity/oracle.json` |
| Bộ test của Studio Core + game | 57/60 suite xanh (xem mục 3 về 3 suite đỏ) | `CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --jobs 3` |
| Quy trình trong studio | sửa → hoàn tác → làm lại → bật cơ chế → tự lưu → tải lại trang còn nguyên → PlayTest chạy → Model Lab → Xuất từ Publish (4,85 MB); 0 lỗi console | script e2e (Chrome headless), ảnh `docs/img/studio_*.png` |
| Xuất 5 kịch bản × 15 mạng | 70/75 đạt giới hạn; 5 bản `facebook_html` vượt 2 MB | `node tools/zh_release.mjs` → `release/exports/SIZES.md` |
| Chạy bản xuất từ `file://` | 0 lỗi console, 0 request ra ngoài; bot thắng; ảnh đã xem | `node tools/zh_play_shot.mjs`, ảnh `docs/img/ad_*.png` |
| 15 mạng × SDK mock (S0 và S1) | 15/15: sẵn sàng < 1,3 s, 0 lỗi, không request ngoài SDK của mạng, CTA gọi đúng API store của mạng đúng 1 lần với link `com.horus.zombie.war` | `node tools/zh_network_check.mjs ../../release/exports --stage 2` / `3`; `release/exports/NETWORK_MOCK_CHECK_stage*.json` |
| Dung lượng studio | 8,32 MB một file HTML (trước khi lọc tier: 25,6 MB) | `release/ZombieHunter.html` |
| Build tất định | studio build hai lần cùng sha256 (a04e8fe4…); xuất S1/applovin hai lần cùng sha256 (9ba28eb5…) | `node build/build.mjs` ×2, `export-cli` ×2 |

## 2. Chưa kiểm / chưa làm

- **Chưa mạng nào duyệt thật.** Phải tải từng file lên công cụ preview của mạng (AppLovin, Unity, ironSource, Mintegral, Vungle/Liftoff, Meta, Google, TikTok, Moloco, InMobi) trước khi chạy chiến dịch.
- **facebook_html (2 MB)**: không đạt với mọi kịch bản (4,85 MB). Lựa chọn cần người quyết: dùng profile `facebook` (zip, 3,57 MB), hoặc làm bản riêng bỏ bớt cảnh (không còn là scene Unity nguyên bản).
- Mức dư của file HTML: 4,85 / 5,00 MB (~3 %). Thêm asset lớn sẽ vượt; studio đo và báo trước khi xuất.
- Không có ảnh chụp Unity để so cạnh nhau; đối chiếu bằng số liệu import + ảnh dựng từ đúng transform camera của scene.
- VFX (máu, nổ, tia điện) mới có tham số trích từ ParticleSystem, **chưa có trình phát**: runtime dùng tracer + điểm trúng + loé màn hình thay thế.
- Hitbox ở tư thế nghỉ (không theo xương khi chạy anim); không có vật cản tường cho tia bắn (`docs/GAMEPLAY.md` mục 4).
- Bighand / Ogre / Chainsaw / nắp cống: có model hoặc dữ liệu nhưng chưa port hành vi; không chọn được trong trình sửa.
- Shader gần đúng: Decoration, GodRay fade, thanh máu (`docs/ASSETS_UNITY.md` mục 6). PLA dùng Gamma; runtime xuất không mã hoá sRGB để khớp.
- Tầng Lite đổi hình học (giảm mesh nhân vật ~50 %): chỉ là lựa chọn, không phải mặc định.
- Trình duyệt: chỉ kiểm Chrome (Linux, headless và WebGL phần mềm). Chưa thử máy thật iOS/Android.

## 3. Ba suite đỏ của Studio Core (không sửa test)

| Suite | Kiểm tra đỏ | Lý do |
|---|---|---|
| `scene-ui` 91/94 | "adapter without `scene`" (3 kiểm tra) | Test giả định game khởi đầu của template KHÔNG có seam Scene; game này có (cảnh 3D, kéo điểm vật phẩm) |
| `autotest-ui` 30/34 | tên dòng "Sample stage 1", "Playing level k / 3", game mock thắng 100 % | Gắn với dữ liệu của game khởi đầu (tên màn, đúng 3 màn) |
| `shell-dev` 20/22 | lăn chuột zoom và kéo chuột giữa ở khung Flat | Studio cố ý mở ở khung 3D (game không có lưới); khung Flat không còn là mặc định |

Thay đổi test duy nhất: `tools/tests/adapter_test.mjs` thêm thư mục `unity` vào danh sách thư mục dữ liệu được phép (không bỏ kiểm tra nào).
