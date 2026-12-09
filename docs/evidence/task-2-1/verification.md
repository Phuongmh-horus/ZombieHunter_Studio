# Ghi chú kiểm thử · Task 2 / Task 1

## Kết quả chức năng

| Kiểm tra ngày 08/12/2026 | Kết quả |
| --- | --- |
| Build Studio snapshot | `npm --prefix studio run build` thành công. Bản bàn giao **33.613.320 byte**, mở trực tiếp bằng Chrome. |
| Vai trò và onboarding | `zh_roles_ui_test.mjs` đạt cho PLA, UA, VE trong ba hồ sơ mới trên cả snapshot và build fast. Kiểm panel, nút, bảng lệnh và phím tắt, tour đầu tiên, đổi vai trò và tải lại. |
| Panel tách riêng | Mở panel Kịch bản ở cửa sổ riêng trong PLA, đổi sang UA để xác nhận cửa sổ đóng, đổi lại PLA để xác nhận panel hiện tại vị trí nổi. |
| Kịch bản và map | `zh_authoring_test.mjs dist/ZombieHunter.html` đạt. Đổi map, lưu và áp dụng preset, undo, kéo ảnh, đổi điều kiện UI, chỉnh kích thước Hierarchy và preview thiết bị. `zh_maps_test.mjs` **179/179**. |
| Tuyến và hiệu ứng | `zh_route_presets_test.mjs` đối chiếu 34 tổ hợp map/order. `zh_task4_test.mjs` **30/30**. `zh_boss_timing_test.mjs` đạt các mốc đòn Big Hand, Ogre, điểm yếu, slow-mo và sát thương. |
| UA preview và CTA | Mở, khởi động lại và đóng PlayTest cho cả hai order. Publish hiển thị 15 profile. Mở panel CTA & Tracking và đọc cấu hình tại chỗ. |
| UA xuất đơn | Order 1 Generic trên `wwz05_s3` tải được **4.796.882 byte**. Mở lại file bằng Chrome, kiểm đúng map và cảnh Unity có draw. |
| UA xuất hàng loạt | Chọn Map 1 Khu 1 và Map 5 Khu 3, chỉ chọn Generic rồi tải ZIP. ZIP chứa hai HTML **4.725.414** và **4.796.897 byte**, cùng summary `sizes.md`. [Ảnh kết quả batch](ua-xuat-hang-loat.png) |
| VE Recorder | Mở Video Editor, kiểm camera quay, ghi và dừng một lượt. `ffprobe` đọc được WebM VP8 **480 × 854**, **0,533 giây**, **63.783 byte**. Nút đổi vai trò khóa lúc quay và mở lại khi đã lưu. |
| Order 2 Generic nén runtime | HTML thử **4.555.450 byte** mở bằng Chrome, kiểm đúng map `wwz07_s1` và cảnh Unity có draw. |
| Workflow và baseline StudioCore | Workflow **12/12**. Test role thuần **19/19**. Kiểm baseline local **3/3**, các thay đổi đều có mục giải thích. |

## Những điểm đỏ được đo lại

| Lệnh hoặc đối chiếu | Quan sát |
| --- | --- |
| `node tools/studio_shell_test.mjs dist/ZombieHunter.html` | **20/22**. Zoom bằng cuộn và pan bằng nút giữa không cập nhật số mà test đọc. Bản trước đợt sửa cũng **20/22** với đúng hai lỗi. |
| `zh_batch_test.mjs`, `zh_lighting_test.mjs` | Assertion kỳ vọng lightmap trên JSON gốc. Studio mở mẫu sử dụng cả bản ghi đè. |
| `zh_playable_test.mjs` | **49/51**, tập VFX pickup và tiếng phát khi nhận súng. |
| `zh_p2_test.mjs`, `zh_layout_ops_test.mjs` | Các lỗi bình gas/kỳ vọng cơ chế cũ/boss, và lỗi dữ liệu route thiếu `points`. |
| `zh_batch_ui_test.mjs` | Một lần bộ đếm chỉ hiện 1 map sau reload trong harness cũ. Chọn trực tiếp hai map trên Studio mới và thực hiện batch cho kết quả hai HTML hợp lệ. |
| Profile `facebook_html` | Order 1 mẫu hiệu lực, Base85 và `--no-fit`, **4.796.886 B** so với giới hạn **2.000.000 B**. |
| Test template bên ngoài Studio | **6/19**, runner pipeline **34/35**. Có lỗi import vì checkout thiếu `template-project/studio`. |

Các lần chạy dùng Chrome local với software WebGL. Chưa có lượt người dùng thật để duyệt pacing/boss, đối chiếu hình ảnh và âm lượng cùng điều kiện Unity, hay bằng chứng chấp nhận từ mạng quảng cáo.

## File đầu ra của lần kiểm

- [Studio offline](../../../studio/dist/ZombieHunter.html)
- [Order 1 Generic](../../../studio/dist/task-2-1/Order-1-generic.html)
- [ZIP xuất hàng loạt hai map](../../../studio/dist/task-2-1/Order-1-batch.zip)
- [Order 2 Generic với runtime nén](../../../studio/dist/task-2-1/Order-2-wwz07_s1-compressed.html)
- [Lượt quay VE](../../../studio/dist/task-2-1/Role_VE_QA.webm)
