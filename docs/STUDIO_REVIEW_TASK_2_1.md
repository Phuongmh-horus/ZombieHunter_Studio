# Rà soát Studio · Task 2 / Task 1

Ngày 08/12/2026. Đối chiếu yêu cầu trong [Task 1](../Input/Task/2/Task1.md), sáu mục trong `PLA Zombie_Feedback.md` do người dùng cung cấp, và backlog tại [FeatureProgress](../FeatureProgress.md). File UA là nguồn đối chiếu Mission 2. WorkAI trả HTTP 401, vì vậy phạm vi tổng hợp Mission 2 dựa trên file người dùng cung cấp và repo.

## Phạm vi kiểm tra

Studio HTML độc lập mở bằng Chrome từ `file://`, giao diện tiếng Việt. Catalog có 17 map và ba màn mẫu. Kho lưu của trình duyệt kiểm thử tách khỏi dự án người dùng. Studio áp dụng `data/sample-overrides` khi mở các mẫu đã chỉnh. Các phép đo UA dùng **mẫu sau ghi đè**, với Order 1 hiện mở trên `wwz05_s3`, Order 2 trên `wwz07_s1`. CLI đọc `data/levels` trực tiếp nếu được trỏ vào các JSON đó, nên kết quả từ hai nguồn có thể khác nhau.

| Luồng | Các bước kiểm tra | Minh chứng |
| --- | --- | --- |
| Map và kịch bản | PLA mở Kịch bản, xem catalog, đổi map, áp dụng/lưu preset, kiểm dữ liệu tuyến và undo. Đối chiếu compile và export trên 34 tổ hợp map/order. | [Ảnh PLA](evidence/task-2-1/vai-tro-pla.png), [test authoring](../studio/tools/tests/zh_authoring_test.mjs), [test tuyến](../studio/tools/tests/zh_route_presets_test.mjs) |
| Preview | Mở mẫu 2 và 3 bằng UA, bấm Chơi thử, chờ cảnh Unity, khởi động lại rồi đóng popup. | [Order 1](evidence/task-2-1/preview-order-1.png), [Order 2](evidence/task-2-1/preview-order-2.png) |
| Xuất và đo dung lượng | UA mở Xuất, chọn Generic, tải HTML; chọn hai map trong Xuất hàng loạt. Đối chiếu riêng các file Generic dưới cấu hình Base85 với auto-fit tắt. | [Ảnh Xuất](evidence/task-2-1/ua-export.png), [ma trận byte](evidence/task-2-1/export-sizes.md) |
| Phân vai | Mở mới chọn PLA, UA, VE từng lần; kiểm tour, panel, nút, palette và phím tắt. Đổi vai trò qua lại trên dự án đã sửa, rồi tải lại. | [Ma trận và ảnh theo vai trò](STUDIO_ROLES.md) |

## Danh sách lỗi và feedback duy nhất

| ID | Hiện trạng và cách tái hiện | Mức xử lý và lý do |
| --- | --- | --- |
| UA-01 | **Order 1, viền zombie.** Mở màn 2 trên map tối, quan sát zombie còn sống đã xuất hiện ở xa. `effects.screen.zombieOutline` đã bật trong mẫu. Kiểm thử xác nhận cấu hình và renderer có lớp viền ngoài. | **Theo dõi.** Đã có hiệu ứng. Cần UA duyệt độ nổi trên thiết bị, ở vị trí xa và nền tối. |
| UA-02 | **Order 1, voice khi chết.** Mở màn 2, bật tiếng, hạ zombie nam và nữ rồi tạo multikill. Test xác nhận clip nguồn WWZ, sự kiện chết và giới hạn phát theo nhóm. | **Theo dõi.** Đã có voice. Cân âm lượng và mật độ phát cần đánh giá bằng tai trên thiết bị. |
| UA-03 | **Order 2, viền zombie.** Mở màn 3, hạ zombie hướng dẫn, quan sát nhóm sau trên nền tối. Mẫu có viền chung bên cạnh vòng chỉ mục tiêu. | **Theo dõi.** Đã có cấu hình; duyệt riêng cảnh thường và boss. |
| UA-04 | **Order 2, súng nâng cấp xuất hiện sớm.** Mở mẫu 3 trong Studio, hạ zombie ở đợt đầu. Mẫu ghi đè đặt ngưỡng thả khi còn **5** zombie, so với **2** ở JSON gốc. Bot trên map mẫu ghi nhận `giftDrop` **22,00–22,96 s** với ba seed. | **Theo dõi.** Điều kiện đã nới. UA chưa chốt mốc thời gian mong muốn, nên chưa thể kết luận nhịp hiện tại đã đạt feeling. |
| UA-05 | **Order 2, đoạn đầu thưa.** Mở mẫu 3, giữ bắn để hạ zombie hướng dẫn, rồi quan sát lần xuất hiện tiếp theo. Mẫu hiện giữ các đợt thường cho đến khi zombie hướng dẫn chết. Bot ghi nhận zombie đầu ở **0,02 s**, hai zombie tiếp theo ở **4,82–5,30 s**. | **Sửa trước bàn giao UA.** Khoảng trống đầu còn đo được. UA cần chốt mật độ sau khi hạ mục tiêu đầu và xác nhận thao tác hướng dẫn vẫn đọc được. |
| UA-06 | **Order 2, voice khi chết.** Mở màn 3, bật tiếng, hạ zombie thường và chó. Clip cho nam, nữ và chó đã có cùng nhóm giới hạn tần suất. | **Theo dõi.** Kiểm thử dữ liệu và sự kiện đã đạt. Còn duyệt âm lượng trong trận có rocket, reload và boss. |
| ST-01 | **Vai trò lộ công cụ.** Trên bản trước sửa, chọn UA/VE rồi mở Cửa sổ hoặc tìm Scenario. Chuyển sang PLA và thử tìm Recorder. Các quyền trước đây vừa rộng ở kịch bản, vừa thiếu bộ quay ở Dev. | **Sửa trước bàn giao · đã thực hiện.** Lọc theo ma trận PLA–UA–VE, đồng nhất phím tắt, menu, tour và panel tách riêng. |
| ST-02 | **Cuộn/di chuyển viewport tổng quát.** Chạy `studio_shell_test.mjs` với HTML offline. Assertion cuộn zoom giữ **91,92 → 91,92**, pan bằng chuột giữa giữ **0,00 → 0,00**. Bản trước tối ưu cũng đỏ. | **Xử lý sau.** Phân biệt thao tác camera Scene với chỉ số viewport phẳng trong một kiểm thử riêng trước khi sửa. Bằng chứng là [ghi chú kiểm thử](evidence/task-2-1/verification.md). |
| ST-03 | **Hai điều kiện ánh sáng khó đối chiếu.** Chạy `zh_batch_test.mjs` và `zh_lighting_test.mjs`: mẫu thô thiếu `lighting.lightmap` mà test cũ trông đợi. Mở mẫu thực tế sau ghi đè: Order 1 là **1,75**, Order 2 **1,5**, và cả hai có brightness/ambient **1,2**. | **Xử lý sau.** Cần ảnh Unity và web cùng camera, cùng map, cùng thời điểm trước khi chốt giá trị. Test hiện đọc nguồn mẫu khác với UI thực tế. |
| ST-04 | **Batch nhiều map gây lệch trạng thái trong test cũ.** Chạy `zh_batch_ui_test.mjs` trên bản offline, chọn tất cả, đặt hai map và reload theo harness cũ. Có lần bộ đếm còn **1** dù test mong **2**. | **Theo dõi.** So với luồng chọn hai map trực tiếp bằng nút trong UI. Ghi lại điều kiện reload và nguồn mẫu nếu tái hiện. |
| ST-05 | **Suite gameplay lịch sử.** Chạy `zh_playable_test.mjs`: lỗi kiểm tập VFX pickup và tiếng nhận súng. `zh_p2_test.mjs`: lỗi khoảng cách bình gas, giả định màn 2 không có sự kiện P2 và đọc boss cũ. `zh_layout_ops_test.mjs`: đọc `points` từ route không còn tồn tại. | **Xử lý sau.** Kiểm từng assertion trên mẫu hiệu lực, chọn đúng Ogre và tuyến hiện hành. Giữ fixture và ngưỡng cho đến khi có kết luận nguyên nhân. |
| ST-06 | **Các suite UI đỏ lịch sử.** Trong `scene-ui`, mở adapter thiếu seam Scene nhưng còn UI/lệnh Scene. Trong `autotest-ui`, chạy bot mẫu và so tỷ lệ thắng với fixture. Trong `optimize-ui`, đo rồi kiểm kịch bản có tự đổi không. `assets-ui`, `publish-ui` và `layout-ui` từng lỗi khi chạy song song trong [FeatureProgress, mục 8](../FeatureProgress.md#8-kết-quả-kiểm-tra-gần-nhất-để-so-sánh). | **Theo dõi.** Chạy riêng theo luồng bị ảnh hưởng nếu lỗi tái xuất. Kết quả lịch sử còn lại chưa đo lại trong lượt này. |
| CT-01 | **Asset tạm và ảnh so Unity.** Đối chiếu đầu Order 2, màn nạp nhanh và âm bắn carbine/LMG với Unity. Hồ sơ hiện dùng ảnh nhân vật, âm nạp nhanh WWZ thay thế, và clip bắn tạm ở một số súng. | **Xử lý sau.** Cần nguồn clip/prefab gốc và bộ ảnh đồng bộ camera. [Backlog asset](../FeatureProgress.md#4-task-theo-số-đã-giao-trạng-thái-của-phiên-khác-giữ-nguyên-ý) |
| CT-02 | **Nhịp boss Order 2.** Mở màn 3, vượt đợt đầu, quan sát cutscene, điểm yếu, đòn và kết thúc với/không có rocket. Test timing đạt. Với ba seed trên mẫu, hai lượt kết thúc trước `bossAttack`; lượt còn lại phát đòn ở **49,78 s**. | **Theo dõi.** Ưu tiên lượt người chơi thật để duyệt nhịp và âm lượng. Kết quả bot mô tả kịch bản kiểm thử cụ thể. |
| BD-01 | **Generic, mẫu hiện hành Order 2 × `wwz07_s1`**: **5.090.150 B** ở Base85, runtime thô, auto-fit tắt. Map `wwz02_s3` và `wwz06_s3` cũng còn vượt với cả hai order. | **Sửa trước bàn giao profile bị ảnh hưởng.** Báo BUDGET và chọn biến thể có đủ chất lượng. Nén runtime là tùy chọn cần kiểm lại với mạng đích. |
| BD-02 | **Giới hạn theo mạng.** Chọn profile `facebook_html` trong Xuất để xem ngưỡng **2 MB** riêng, rồi đo mẫu có cảnh Unity. Mẫu hiệu lực Order 1 đo lại với Base85 và auto-fit tắt là **4.796.886 B**. | **Sửa trước khi chọn profile này để giao.** Cần đo riêng với cấu hình UA chốt và tiêu chí chất lượng. |

[Chi tiết ADR viền và voice](adr/0017-vien-zombie-sfx-chet-gioi-han-tan-suat.md) · [Dữ liệu thời điểm spawn, drop và boss](evidence/task-2-1/pacing.json) · [Ghi chú kiểm thử](evidence/task-2-1/verification.md)

## Hạng mục UI/UX chuyển sang task chuẩn hóa

| Hạng mục | Tiêu chí cải thiện | Mức |
| --- | --- | --- |
| Sidebar và dock | Giữ panel theo vai trò ở chỗ có thể dự đoán, ưu tiên Kịch bản cho PLA, Xuất/Tối ưu cho UA và Video Editor/Recorder cho VE. Kiểm thao tác kéo Hierarchy khi có panel mở. | Sửa trước bàn giao |
| Header | Giữ rõ Mở, Chơi thử, Xuất hoặc Ghi hình và vai trò hiện tại. Kiểm tên dự án dài, hai ngôn ngữ và chiều ngang hẹp. | Xử lý sau |
| Tab | Chuẩn hóa active, hover, focus và thứ tự giữa dock, Kịch bản và Publish. Kiểm các tab dài khi docking nhỏ. | Xử lý sau |
| Nút | Một nút chính cho mỗi bước, có mô tả lý do khi không xuất/ghi/đổi vai trò được. Kiểm bàn phím và nút chỉ có icon. | Xử lý sau |
| Form | Canh cột nhãn và trường ở CTA, thuộc tính và Recorder. Hiện đơn vị, giá trị mặc định và lỗi gần trường. | Xử lý sau |
| Popup | Giữ tiêu đề, điểm focus đầu/cuối, đóng bằng Esc ở popup có thể hủy, nút Quay lại/Bỏ qua trong tour và điểm focus sau khi đóng. | Xử lý sau |
| Màu và font | Dùng token hiện có cho lỗi, cảnh báo giới hạn và trạng thái đạt. Kiểm tương phản chữ phụ. Giữ Inter/system UI cho nội dung và mono cho byte, thời gian. | Xử lý sau |
| Spacing | So các khu vực thao tác ở 1280 và 1440 px. Kiểm padding, khoảng cách nhãn–ô nhập, icon focus và vùng kéo splitter. | Xử lý sau |

## Chức năng còn thiếu hoặc còn chờ tiêu chí

- **Theo dõi phản hồi UA theo phiên bản build** · mã feedback, file build, map, mốc trong playtest, người duyệt và kết luận. Bảng này là dữ liệu đầu vào cho task nhận feedback UA.
- **Bộ so ảnh/âm Unity ↔ web theo cùng điều kiện** · cần camera, map, cấu hình ánh sáng, clip và mốc quay tương ứng.
> **Phạm vi và bàn giao hai công cụ thiếu (chốt 12/12/2026, người thực hiện xác nhận).** Hai mục đầu nằm ngoài phạm vi ZR-04 và không chặn nghiệm thu bàn giao UA:
> - *Theo dõi phản hồi UA theo build*: chuyển cho giai đoạn UA nghiệm thu (task sau GPA-790). Trong lúc chờ, phản hồi UA được ghi ở bảng sáu mục của tài liệu này và ở [GPA-783](https://workai.horusjsc.com/issues/GPA-783), mỗi mục kèm build và mốc đã kiểm.
> - *Bộ so ảnh/âm Unity ↔ web*: chuyển cho UA, cần ảnh chụp và clip từ Unity Editor do UA cung cấp (nhiệm vụ này không được chạy Unity). Giá trị ánh sáng hiện hành là ước lượng, chưa so ảnh Unity.

- **Mốc pacing và nâng cấp Order 2 có giá trị nghiệm thu** · cần UA chốt khoảng thời gian từ lúc hạ hướng dẫn đến đợt kế tiếp, mật độ đợt đầu và cửa sổ thả súng.
- **Biến thể vượt ngưỡng của profile đích** · cần cấu hình qua ngưỡng có minh chứng chất lượng và kiểm chính thức theo mạng. Các lần xuất local chỉ chứng minh gói chạy ở môi trường kiểm thử.
