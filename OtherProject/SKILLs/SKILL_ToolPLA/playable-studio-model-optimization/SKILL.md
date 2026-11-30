---
name: playable-studio-model-optimization
description: >-
  Tối ưu model 3D Unity cho Three.js playable ads và xây dựng Model Lab trong studio,
  gồm giảm mesh có bảo toàn skinning, kiểm animation, lưu độ chi tiết theo model,
  đồng bộ preview với export và đo ngân sách thực tế. Dùng khi nhập model, giảm
  dung lượng hoặc bổ sung chức năng tối ưu model cho playable ads studio.
---

# Tối ưu model cho Playable Ads Studio

## Mục tiêu và phạm vi

Chuyển kinh nghiệm của Model Lab trong Infinite Defense ThreeAI thành quy trình tái sử dụng cho studio khác. Kết quả cần giữ được silhouette, màu và chuyển động ở kích thước hiển thị thật; giảm cả dữ liệu đóng gói lẫn chi phí runtime; thiết lập trong studio phải đi vào file quảng cáo xuất ra.

Khi người dùng chỉ yêu cầu tối ưu asset, thực hiện phần pipeline và kiểm chứng liên quan. Chỉ xây dựng hoặc mở rộng giao diện Model Lab khi yêu cầu có phạm vi đó. Tận dụng định dạng, engine và công cụ của dự án đích; PAM1 là một cách triển khai, không bắt buộc thay GLB/glTF đang hoạt động.

## 1. Khảo sát dự án đích trước khi sửa

- Đọc AGENTS.md, cấu hình build, asset collector, importer/converter, model loader, preview, exporter và project store hiện có.
- Xác định model nào xuất hiện trong từng variant; phân loại hero, enemy, elite, boss, pet và prop theo dữ liệu thực tế.
- Ghi baseline cho từng model: triangles, vertices, bytes model, texture phụ thuộc, meshes/material groups, bones, clips, duration, sampling FPS và số instance tối đa dự kiến.
- Đo riêng bản Unity nguồn, bản đã convert/đóng gói và bản giảm chi tiết. Không gọi bản đóng gói là FBX nguyên bản nếu nó đã được giản lược ở bước import.
- Chụp hoặc render baseline tại camera, ánh sáng, scale và animation của game để so sánh sau tối ưu.
- Kiểm tra công cụ và npm scripts thật sự tồn tại trước khi gọi; không giả định có fbx_probe hay verify:models.

## 2. Ngân sách có thể cấu hình

Các số sau là mặc định tham khảo của studio nguồn, không phải quy định cố định của ad network hay bảo đảm đạt FPS:

| Loại | Trần triangles/model | Bytes model | Bones tham khảo | Draw calls mục tiêu |
| --- | ---: | ---: | ---: | ---: |
| Hero | 4.000 | 300 KiB | 50 | 1–2 |
| Enemy / elite | 1.800 | 300 KiB | 50 | 1–2 mỗi batch cùng loại |
| Boss / pet | 4.000 | 300 KiB | 50 | 1–2 nếu pipeline hỗ trợ |

Boss và pet dùng trần hero là lựa chọn của studio nguồn; điều chỉnh theo kích thước trên màn hình và số lượng đồng thời. Prop cần ngân sách riêng theo scene. Mức cảnh báo nguồn: trong trần = đạt, vượt đến 1,5 lần = cảnh báo, lớn hơn = quá ngân sách; không coi cảnh báo là đạt.

Tổng ngân sách scene phải tính số instance, outline và các pass khác. Đo draw calls từ renderer; không sao chép số 2 hard-code từ báo cáo nguồn sang dự án mới. Bones là chỉ số chẩn đoán, không phải giới hạn WebGL phổ quát; kiểm tra cách truyền bone matrices, giới hạn texture và thiết bị đích.

Đo riêng bytes nhị phân, bytes texture, HTML chứa base64, ZIP cuối và GPU memory. Base64 có kích thước 4 × ceil(binaryBytes / 3), chưa tính tiền tố và mã bao ngoài. Chỉ kết luận phù hợp network khi đã kiểm đúng profile/yêu cầu hiện hành của network đích.

## 3. Pipeline nhập và tối ưu nền

### Transform, rig và clip

- Kiểm tra unit scale, up axis, facing, pivot chân, root hierarchy, bind matrices và inverse bind matrices bằng model thật.
- Chuyển hệ tọa độ nhất quán cho mesh, skeleton và animation. Không áp dụng máy móc công thức đổi dấu quaternion/position của một exporter khác.
- Map clip theo state gameplay thực sự dùng; giữ riêng các đòn attack trái/phải, skill hoặc fire event nếu gameplay cần.
- Lập bảng state → clip → fallback; phát hiện clip hoặc bone path không match. Không âm thầm bỏ animation bị lỗi convert.
- Chỉ bỏ track scale khi chứng minh nó không ảnh hưởng chuyển động, squash/stretch hoặc root transform.
- Có thể bắt đầu resample ở 30 FPS; thử 20 FPS cho clip phù hợp sau khi kiểm độ mượt và timing. Đây là sampling animation, không phải FPS render.
- Nén track thành bind-pose / constant / dynamic theo sai số phù hợp đơn vị của model. Chuẩn hóa quaternion và xử lý dấu để nội suy theo cung ngắn.

### Texture và material

- Ưu tiên palette/atlas dùng chung nếu giữ được màu và cho phép batch. Không ép mọi model dùng chung texture khi UV/material không tương thích.
- Bắt đầu thử texture 256–512 px cho nhân vật nhỏ, tăng theo mức hiển thị thực tế; thử WebP và so sánh màu, alpha, viền silhouette.
- Palette sắc cạnh có thể cần lossless hoặc chất lượng cao hơn texture thường. Giữ color space, alpha và filtering phù hợp; chỉ bỏ alpha khi nguồn thật sự opaque.
- Normal/data maps cần giữ tính chất dữ liệu; không mặc định dùng nén ảnh lossy như albedo.

### Geometry nền

- Giảm từng material group với thuộc tính phụ normals, UV và skinning. Khóa biên vật liệu hoặc vị trí chung để tránh các phần tách ra khi giản lược độc lập.
- Studio nguồn dùng simplifyWithAttributes, trọng số normal [1,1,1], UV [3,3], skin weights [1,1,1,1], error 0,02 và LockBorder ở converter. Đây là điểm khởi đầu để thử, không phải thông số tối ưu cho mọi asset.
- Bốn skin weights theo slot không mô tả được khác biệt bone identity. Khi triển khai pipeline mới, bảo vệ vùng đổi bone influences hoặc dùng thuộc tính nhận biết bone; luôn kiểm chuyển động sau giảm.
- Remap toàn bộ thuộc tính vertex cùng một phép ánh xạ. Giữ bone indices hợp lệ và chuẩn hóa weights; nếu dùng Uint8 normalized thì tổng weights mỗi vertex có ảnh hưởng phải là 255.

## 4. Bộ giảm độ chi tiết dùng chung trong studio

Tách một module độc lập với UI, dùng chung được trong Model Lab, preview, exporter và công cụ offline. API gợi ý: ready, supported, simplifyModel(source, detail), modelStats(result).

- detail là phần triangles muốn giữ so với model đã đóng gói: 1 = giữ nguyên. Khoảng 0,05–1 và preset 100/75/50/25/10% là mặc định giao diện nguồn, có thể cấu hình.
- Mỗi lần giảm bắt đầu từ bytes baseline bất biến. Không tiếp tục giảm trên kết quả lần trước khiến thao tác slider mất chi tiết tích lũy.
- Chạy strict trước; chỉ thử chế độ Permissive khi chưa tới mục tiêu và kiểm hình ảnh cho phép. Nguồn dùng ngưỡng 1,1 lần target và error 1 ở bước tương tác để cố tới target; cách này có thể làm hỏng silhouette hoặc khớp, không phải bảo vệ biến dạng tự động.
- Giữ vị trí biên chung giữa các material groups. Mặc định nguồn giữ ít nhất 12 triangles/group khi group đủ lớn; group nhỏ hơn giữ nguyên, không thêm triangles.
- Sau giảm, loại vertices không còn dùng, remap indices và mọi thuộc tính tương ứng, cập nhật groups và offsets. Hiển thị số triangles thực tế; tỷ lệ yêu cầu không bảo đảm đạt chính xác.
- Không giảm bone count hoặc số frame chỉ vì đã giảm triangles. Báo rõ các phần dung lượng chưa thay đổi.
- detail=1 hoặc không thể giảm phải trả baseline tương đương. Khi WASM chưa sẵn sàng, chờ khởi tạo; nếu không được hỗ trợ, báo rõ và xử lý export theo chính sách dự án, không thông báo tối ưu thành công.
- Dùng debounce, worker hoặc thao tác áp dụng khi model lớn. Bỏ kết quả cũ nếu người dùng đổi model/detail trước khi tác vụ xong.
- Cache có giới hạn theo asset identity/version hoặc hash cùng detail và phiên bản thuật toán. Không chỉ dùng id + chiều dài bytes, vì asset đổi nội dung có thể giữ nguyên độ dài.

### Nếu dùng PAM1 hoặc binary riêng

Giữ reader và writer đồng bộ: magic, header length, offset base, endianness và alignment. PAM1 nguồn có magic PAM1, uint32 little-endian header length, JSON UTF-8 padding đến 4 bytes và blob căn 4 bytes.

Các mảng nguồn: position Int16 theo bounding ranges, normal Int8, UV Uint16 theo ranges, skin indices/weights Uint8 ×4 và index Uint16. Kiểm khả năng biểu diễn của kiểu index thay vì dùng nó cho model vượt giới hạn.

Khi chỉ bỏ vertices/triangles, giữ bytes lượng tử hóa và ranges của vertices sống sót; cập nhật vertex/index counts, groups và toàn bộ offsets, kể cả inverse bind và animation tracks. Đọc lại bằng runtime decoder để phát hiện block sai alignment hoặc offsets. GLB/glTF dùng công cụ và extension tương thích loader thay vì áp layout PAM1 vào GLB.

## 5. Lưu cấu hình và tích hợp export

- Lưu detail và outline theo model ở cấp project khi yêu cầu giống studio nguồn: mọi variant và variant mới đều nhận cùng thiết lập.
- Giữ scale, yaw, tint và clip mapping ở cấp variant nếu đó là hành vi của studio. Thay modelPrefs không được xóa các override này.
- Hỗ trợ autosave, undo/redo, save/load project JSON, reset từng model và áp dụng hàng loạt theo loại hoặc toàn bộ model. Batch cần phản ánh rõ phạm vi ảnh hưởng.
- Reset về detail=1 và outline bật phải thực sự loại bỏ tùy chỉnh tối ưu tương ứng; không làm mất tùy chỉnh ngoại hình khác.
- Khi load project, chuẩn hóa giá trị, xử lý id không tồn tại và đồng bộ prefs với dữ liệu mà preview/export đọc. Có migration khi thay schema.
- Export chụp snapshot cấu hình, chờ simplifier sẵn sàng, rồi lấy bytes tối ưu từ cùng module với preview. Không chỉ ghi detail vào JSON trong khi vẫn nhúng mesh gốc.
- Chỉ collect models và texture dependencies của variant xuất. Không đóng gói toàn bộ thư viện model hoặc công cụ simplifier chỉ dùng cho editor vào quảng cáo.
- Tránh runtime giảm mesh lần thứ hai khi bytes xuất đã giảm. Làm rõ dấu hiệu asset đã xử lý hoặc phân chia trách nhiệm editor/runtime.
- Nếu tối ưu bị bỏ qua, nêu model, lý do và số đo bản thật được xuất; không dùng số đo dự kiến để đánh dấu đạt ngân sách.

## 6. Runtime và Model Lab

Khi được yêu cầu xây dựng công cụ studio, cung cấp danh sách model, bộ lọc loại/đang dùng/quá ngân sách, trước–sau về tris và bytes, slider detail, outline, reset và batch apply.

Viewer cần camera giữ ổn định khi đổi detail; play/pause, chọn clip, scrub và tốc độ; wireframe/bones; ánh sáng và scale như game; clip mapping/fallback; báo lỗi chuyển đổi rõ ràng. So sánh baseline và reduced ở cùng camera, frame, scale và lighting. Gắn nhãn rõ baseline nào đang dùng.

- Kiểm cả đường SkinnedMesh và instanced bone-texture nếu runtime có hai đường render. Pet/hero có thể dùng đường khác mob.
- Đám đông có thể dùng InstancedMesh với animation bake và phase riêng mỗi instance; chỉ triển khai khi phù hợp runtime đích. Merge mesh chỉ khi không phá material, transform và skin binding.
- Outline là thêm một pass/geometry draw; tắt outline phải áp dụng ở preview và game/export, và đo lại tác động thực tế. Normals dùng cho outline có thể cần làm mượt theo vị trí để tránh hở cạnh cứng.
- Với bone texture kiểu nguồn: 3 RGBA float texels/bone slot/frame, 16 bytes/texel; memory = slots × 3 × tổng frames × 16 bytes, chưa tính overhead. Đếm slot theo cách runtime bake thật; bones lặp ở nhiều mesh vẫn có thể chiếm nhiều slots.
- Hiển thị GPU memory bake riêng với bytes model trong file. Kiểm kích thước texture tối đa và tài nguyên GPU được dispose khi thay model/detail.

## 7. Kiểm chứng trước khi bàn giao

Chọn kiểm tra phù hợp phần vừa thay đổi, ưu tiên các bất biến sau:

1. Binary/geometry: decode thành công; index trong bounds; groups hợp lệ; thuộc tính đủ số phần tử; weights hợp lệ; không có NaN/Infinity; bone/clip mapping còn đúng.
2. Detail: baseline giữ nguyên; nhiều mức detail thực sự giảm mesh khi có thể; cùng input/settings tạo kết quả ổn định; thống kê lấy từ output bytes, không lấy baseline nhân tỷ lệ slider.
3. Visual: xem silhouette, palette/UV seams, material boundaries, normals/outline và khớp ở nhiều frame của idle/move/attack/skill/die mà model có. So sánh với baseline ở kích thước trên màn hình thật.
4. Animation: kiểm loop seam, drift, root motion, foot sliding, vũ khí/phụ kiện và thời điểm phóng đạn/hit. Heuristic nguồn cảnh báo seam >5% và drift >15% chiều cao idle; chuyển động có chủ ý cần đánh giá theo clip. Các chỉ số này đo joints, không chứng minh mesh không rách hoặc biến dạng an toàn.
5. Persistence: đổi detail/outline, chuyển variant, tạo variant, undo/redo, reload và save/import JSON; giá trị còn đúng và override khác không bị mất.
6. Export: lấy bytes model thực trong HTML/ZIP, decode và so với output bộ giảm đã dùng cho preview; mở bản xuất, kiểm outline/animation. Kiểm cả export ngay sau sửa hoặc import khi WASM chưa ready.
7. Performance: đo scene có số lượng nhân vật thực tế trên thiết bị mục tiêu; ghi frame time/FPS, draw calls, submitted triangles, GPU memory và kích thước gói. Không kết luận đạt mobile chỉ từ viewer một nhân vật trên desktop.

Nếu artifact xuất không giảm, hoặc mesh bị hỏng, sửa đường dữ liệu hoặc tăng detail/chọn phương án khác rồi kiểm lại. Không che lỗi bằng báo cáo ngân sách lý thuyết.

## Bàn giao

Báo ngắn: model đã xử lý, đường dẫn output, trước/sau về tris và bytes, thiết lập detail/outline, kết quả visual/runtime/export và những giới hạn chưa kiểm được. Chỉ tuyên bố đạt các phép kiểm đã chạy.

Skill này tự chứa hướng dẫn; tên module từ studio nguồn chỉ dùng để nhận diện trách nhiệm khi áp dụng vào dự án mới: converter, model_budget/model_info, pam_lod, Model Lab, project store, runtime loader/bake, asset collector và exporter. Không phụ thuộc đường dẫn máy cũ hay sao chép nguyên game data của Infinite Defense.
