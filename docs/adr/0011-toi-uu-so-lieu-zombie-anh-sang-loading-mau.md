# ADR 0011 — Tab Tối ưu hoàn chỉnh, số liệu zombie, ánh sáng, trang Loading, màn mẫu

Ngày 2026-12-02. Tiếp nối ADR 0001, 0005, 0008, 0009 và `FeatureProgress.md` mục 4.

## Quyết định

1. **Tab Tối ưu** (`studio/docs/OPTIMIZE.md`). Ghi một lựa chọn riêng lẻ (ảnh/âm thanh) là một bước hoàn tác **ngay khi bấm**, số byte tiết kiệm đo sau đó (trước đây đo xong mới ghi, nên test "một bước hoàn tác" đỏ khi máy chậm). Khi dock thấp (1366×768) cả panel cuộn, không ép nội dung giữa header và tab. Số đo trước/sau ghi trong OPTIMIZE.md, lấy bằng `tools/optimize_report.mjs` ở **chế độ máy chủ** (bản một-file chỉ có map `wwz02`, nên số đo màn 2–6 trong bản đó thiếu map). **Màn 5 vượt 5 MB** (5.223.211 B) ở cài đặt mặc định; studio chỉ báo, không tự áp preset (AGENTS.md 2.2). Hai sửa lõi export được ghi ở `core-deviations.json`: `audio.enabled === false` bỏ file âm thanh; nhạc tải lên bị bỏ khỏi config khi nhạc tắt.
2. **Zombie** (`doc.zombieStats`) theo mẫu `doc.weapons`: máu, sát thương, tốc độ, nghỉ giữa hai đòn; vắng khoá = số PLA. **Vũ khí và Zombie nằm ở Kịch bản › Người chơi**, Nhịp độ chỉ còn các đợt. Chọn các trường này vì sim thật sự đọc chúng (không thêm trường chỉ có trong editor).
3. **Ánh sáng** (`doc.lighting`, `src/game/render/lighting.js`). Ánh sáng map WWZ đã nướng trong lightmap nên **không thể "dời"**; làm ba thứ thật: độ sáng khung hình (một lượt vẽ toàn màn hình nhân/cộng ảnh bằng blend, đúng với mọi material kể cả shader terrain), ánh sáng lên đối tượng động (zombie, súng, vật phẩm), và **đèn điểm động di chuyển được** trong Scene (entry `light`). Năm màn KICHBAN được **chỉnh màu 1,2 / 1,8** theo yêu cầu "map tối"; đây là chỉnh của studio, không phải số của Unity, và có nút **Về mặc định**. Chưa có ảnh Unity để so.
4. **Trang Loading** trong UI Editor: màn `loading` của tài liệu UI, vẽ lên `#pl-boot` trước khi giải nén gói asset (`src/playable/loading.js`, một dòng trong `entry.js`, ghi ở core-deviations). Chỉ dùng màu, chữ và ảnh nằm trong tài liệu; ảnh của gói asset chưa đọc được nên bị bỏ qua và editor cảnh báo. Màn trống = hành vi cũ. Mặc định của game có tên game + "LOADING..." và **không có nền** để màu boot / poster của Publish vẫn thấy được. Win / lose (end card) đã có từ U5; nay tên trang nêu rõ "end card" và mỗi trang có một dòng giải thích.
5. **Màn mẫu** (A1). Thẻ màn mẫu trong Thư viện và hộp thoại "Chọn màn chơi" có ảnh map (thumbnail của catalog). Mở một màn mẫu rồi sửa → **Lưu thay đổi vào mẫu**: nội dung được giữ trong trình duyệt (`sampleOverrides.v1`) và `assets.templateJson` được bọc ở `src/game/studio.js` để mọi nơi mở màn đều nhận bản đã sửa; **Khôi phục mẫu gốc** xoá. Tệp `data/levels` không bao giờ bị ghi. Không sửa tệp lõi.

## Hệ quả / cần người dùng quyết

- Màn 5 (map 6) vượt 5 MB mặc định: chọn preset **Cân bằng** ở tab Tối ưu (4,95 MB, sát giới hạn) hoặc giảm nội dung; chưa tự áp.
- Brightness 1,2 / ambient 1,8 là gu của studio. Muốn đúng Unity, xoá `lighting` trong `pipeline/scenarios/build.mjs` (hàm `kichban`) hoặc đặt 1 / 1.
- Trang Loading không chạy trong PlayTest của studio (không đi qua `entry.js`); xem trong UI Editor hoặc bản xuất.

## Kiểm tra

`tools/tests/zh_zombie_stats_test.mjs`, `zh_player_stats_test.mjs`, `zh_lighting_test.mjs`, `zh_lighting_ui_test.mjs`, `zh_loading_test.mjs`, `uiedit_pages_test.mjs`, `zh_samples_test.mjs` (kiểm ảnh map ở chế độ máy chủ), `tools/optimize_ui_test.mjs`.
