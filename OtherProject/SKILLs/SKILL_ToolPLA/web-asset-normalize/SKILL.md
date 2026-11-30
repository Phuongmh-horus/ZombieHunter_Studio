---
name: web-asset-normalize
description: Chuẩn hóa PNG/JPG/JPEG sang WebP, resize giữ tỷ lệ và alpha, kiểm tra ngân sách asset với báo cáo đo từ file thật. Dùng cho web game, playable và sản phẩm có yêu cầu dung lượng.
---

# Web Asset Normalize

## Phạm vi và cách mang sang dự án khác

Copy toàn bộ thư mục skill, gồm SKILL.md, package.json, package-lock.json, scripts và tests.
`scripts/portable-io.mjs` là helper bắt buộc đi cùng script chính.
Không cần workflow, pipeline, Unity, StudioCore hoặc một component của game.
Script xử lý ảnh thật bằng sharp; input có thể từ extractor, designer hoặc asset library.
Chỉ có SKILL.md thì cần mang thêm các file được liệt kê trước khi thực thi.
Muốn dùng qua AI khác, cung cấp đường dẫn SKILL.md và yêu cầu đọc nó. Muốn agent
tự phát hiện, cài cả thư mục vào vị trí skills mà agent đó cấu hình; gói không tự
đăng ký globally khi chỉ copy vào một project.

Phần chạy tự động hỗ trợ PNG/JPG/JPEG → WebP. Model 3D/audio có quy trình khảo sát
ở cuối skill; không tự tuyên bố đã chuyển đổi chúng khi chỉ chạy script ảnh.

## 1. Cài runtime và dependency

Yêu cầu Node.js 20.9 trở lên và npm; dùng runtime mới hơn nếu package yêu cầu.
Tại thư mục skill:

```powershell
$normalizeSkill = 'E:\PortableSkills\web-asset-normalize'
node --version
if ($LASTEXITCODE -ne 0) { throw 'Cần cài Node.js và mở lại terminal.' }
npm --version
if ($LASTEXITCODE -ne 0) { throw 'Cần npm trong PATH.' }
npm --prefix "$normalizeSkill" ci --include=optional
if ($LASTEXITCODE -ne 0) { throw 'Không cài được sharp; chưa được chạy normalize.' }
node --check "$normalizeSkill\scripts\convert-webp.mjs"
if ($LASTEXITCODE -ne 0) { throw 'Script không hợp lệ hoặc thiếu file.' }
node "$normalizeSkill\scripts\convert-webp.mjs" --help
node --test "$normalizeSkill\tests\portable.test.mjs"
if ($LASTEXITCODE -ne 0) { throw 'Normalize self-test chưa đạt.' }
```

package.json pin sharp 0.35.5 và lockfile khóa dependency graph. npm ci cài dependency
vào chính skill; lệnh sẽ thay node_modules hiện có bên trong skill để khớp lockfile.
Máy đích cần truy cập npm khi cài lần đầu; native sharp phải tương thích OS/CPU.
Nếu thiếu dependency hoặc native binary, báo lỗi cài đặt, không tạo report thành công.
Khi chuyển giữa OS/CPU, cài lại dependency thay vì copy node_modules từ máy cũ.
Không dùng `--omit=optional`: sharp cần native package theo OS/CPU. Với máy offline,
cần chuẩn bị npm cache đủ các package của nền tảng đó, rồi thử `npm ci --offline
--include=optional`; nếu cache thiếu, báo rõ dependency chưa sẵn sàng. Không tự
cài build toolchain hoặc nâng version dependency ngoài yêu cầu.
Self-test dùng ảnh tạo trong thư mục tạm và có kiểm tra junction/symlink; không
đọc asset của dự án. Bộ test cần môi trường cho phép tạo link.

## 2. Xác định profile chuẩn hóa

| Tham số | Ý nghĩa / mặc định |
| --- | --- |
| `--in` | Thư mục ảnh nguồn, quét đệ quy |
| `--out` | Output riêng, không nằm trong hoặc chứa input |
| `--max-size` | Giới hạn cạnh lớn nhất; số nguyên dương; mặc định 1024 px |
| `--quality` | Chất lượng WebP 1–100; mặc định 82 |
| `--budget-kb` | Ngân sách mỗi file, số dương; mặc định 512 × 1024 byte |
| `--dry-run` | Encode trong bộ nhớ để đo thật nhưng không ghi file/report |
| `--keep-original` | Giữ file nguồn, cũng là hành vi mặc định |

Flag lạ, option trùng, thiếu giá trị, số kèm ký tự (ví dụ 80abc) đều bị từ chối.
Quality/max-size phải nguyên; budget có thể là số thập phân dương. Source scan
không đi theo symlink; lỗi đọc/encode được báo rõ, không bỏ qua để tính pass.

Chọn size/quality/budget theo asset và consumer đích; 512 KB chỉ là mặc định,
không phải giới hạn chính thức cho mọi mạng quảng cáo hoặc toàn bundle.
Kiểm tra runtime đích thực sự đọc WebP và source có texture atlas, sprite sheet,
normal map, mask, font hoặc UI chữ nhỏ cần cách xử lý riêng.
Không dùng lossy WebP đại trà cho texture dữ liệu/normal/mask nếu chưa xác minh sai số.

## 3. Khảo sát không ghi file

```powershell
$normalizeInput = 'E:\AssetWork\ExampleGame-extract-001\assets\sprites'
$normalizeOutput = 'E:\AssetWork\ExampleGame-webp-001'
node "$normalizeSkill\scripts\convert-webp.mjs" --in "$normalizeInput" --out "$normalizeOutput" --max-size 1024 --quality 82 --budget-kb 512 --dry-run
$LASTEXITCODE
```

Resize giữ aspect ratio, không upscale ảnh nhỏ. PNG có transparency được encode
với alphaQuality 100; RGB vẫn có thể lossy, và resize có thể thay đổi pixel alpha.
Không xem cờ alpha là bằng chứng hình ảnh không có halo.
JPEG có EXIF orientation được xoay đúng trước resize; report ghi orientation gốc
và dimensions thật của output. Ảnh nhiều frame/animated PNG hay nội dung khác
PNG/JPEG giả phần mở rộng bị từ chối để tránh làm mất frame âm thầm.

Output phải chưa tồn tại hoặc rỗng, cả ở dry-run; source/output không được overlap
sau khi phân giải symlink/junction. Script từ chối trùng tên đích, ví dụ cùng thư mục có
`icon.png` và `icon.jpg` cùng tạo `icon.webp`. Đổi tên trong staging hoặc chia batch
rõ ràng trước khi tiếp tục. Nguồn gốc phải được giữ trong mapping/report.

## 4. Encode và đọc báo cáo

Bỏ `--dry-run` sau khi chốt profile:

```powershell
node "$normalizeSkill\scripts\convert-webp.mjs" --in "$normalizeInput" --out "$normalizeOutput" --max-size 1024 --quality 82 --budget-kb 512 --keep-original
$LASTEXITCODE
```

Output giữ cây thư mục con, đổi phần mở rộng thành .webp và tạo
`webp-conversion-report.json`. Không cần schema hay manifest bên ngoài.
Report có kích thước pixel trước/sau, byte trước/sau, đường dẫn mapping,
tỷ lệ output/input, tổng byte, SHA-256 source/output, encoder version, profile và
finding của từng batch. File không hỗ trợ được liệt kê trong skippedFiles;
đối chiếu chúng với danh sách asset bắt buộc, không coi chúng là đã normalize.
JSON đầy đủ được in stdout ở cả hai mode; lỗi đi stderr. Nhờ đó dry-run có thể
đọc mapping, kích thước và từng finding mà không cần ghi file.

- `NORMALIZE_ASSET_OVER_BUDGET`: file WebP vẫn vượt ngân sách, exit 2.
- `WEBP_COMPRESSION_INEFFICIENT`: WebP lớn hơn source, warning; cân nhắc giữ source.
- Exit 0: encode hoàn tất và không vượt ngân sách đã cấu hình.
- Exit 1: lỗi cấu hình, đọc/encode/ghi; batch có thể mới hoàn tất một phần.

Không tự hạ quality, giảm resolution hoặc bỏ asset bắt buộc để che budget finding.
Đề xuất thay đổi có số đo và ảnh so sánh, áp dụng khi nằm trong yêu cầu đã được giao.
Script giữ nguyên source; `--delete-original` bị vô hiệu hóa.
Khi chạy lại, dùng output mới để không ghi đè kết quả đã review.
Các file được ghi với chế độ exclusive. Không chạy nhiều writer cùng output
hoặc sửa source giữa batch. Nếu lỗi giữa chừng, output có thể chưa hoàn chỉnh;
chỉ report hoàn tất mới là kết quả batch, chạy lại vào output mới.

## Chuyển từ Extract sang Normalize (tùy chọn)

Đặt `--in` tới `<extract-output>/assets/sprites`, chọn `--out` là một thư mục
khác hoàn toàn. TGA/PSD cần được export sang PNG/JPEG riêng trước; WebP đã có
không được encode lại bởi tool. Không cần gọi workflow/pipeline hay có asset manifest.
Trên Bash/macOS/Linux dùng đường dẫn `/...` tương ứng và giữ quote quanh các path;
script vẫn là Node CLI. Chỉ môi trường Windows đã được kiểm chứng trực tiếp trong
lần review này; chạy self-test trên nền tảng đích trước khi dùng cho sản phẩm.

## 5. Tích hợp và xác minh consumer

1. Đọc WebP đầu ra bằng decoder thật; so alpha và hình dạng với source.
2. Kiểm tra UI/logo trên nền sáng/tối và scale hiển thị thực tế.
3. Với atlas/sprite sheet, đối chiếu frame UV/rect và pixel dimensions; resize toàn
   atlas có thể cần cập nhật metadata.
4. Cập nhật asset reference/config trong sản phẩm đích theo mapping sourcePath →
   outputPath; script không tự sửa đường dẫn, material hoặc runtime loader.
5. Build/playtest bằng consumer hiện có của sản phẩm; kiểm tra missing assets,
   độ nét, transparency và tổng kích thước artifact.
6. Đo riêng compressed bundle và GPU/runtime memory nếu có yêu cầu. Byte file WebP
   nhỏ không chứng minh texture giải nén ít RAM hoặc FPS tăng.

Bàn giao profile, report, file đã chuyển, asset giữ nguyên, findings và kết quả
visual/runtime. Không gắn network acceptance hoặc production-ready từ report ảnh.

## 6. Model 3D, texture đặc biệt và audio

Chỉ thực hiện khi yêu cầu bao gồm các asset này và có công cụ thực tế phù hợp:

- 3D: kiểm kê mesh/material/skeleton/clip/texture; cấu hình units, axes, origin,
  bone mapping và animation requirements. Chọn exporter hỗ trợ định dạng nguồn;
  convert sang GLB/GLTF nếu consumer hỗ trợ, rồi kiểm tra appearance/animation.
- Chỉ bật Draco, mesh simplification hoặc WebP texture khi loader/decoder đích đã
  cấu hình và build được. Giữ source và so sánh model thật trước/sau.
- Baked animation → procedural animation là thay đổi hành vi riêng: cần implement
  và playtest; không tự xóa clip để đạt chỉ tiêu dung lượng.
- Audio: cấu hình codec, channel, sample rate, loudness/loop theo runtime;
  đo file thật và nghe lại trước khi thay reference.
- Nếu đo FPS, load time, memory hoặc foot sliding, ghi công cụ, input hash,
  thiết bị/browser, kịch bản, số lần đo và raw results. Không dùng số liệu mẫu cố
  định hoặc nhãn VERIFIED trong report generator làm bằng chứng đo thực nghiệm.

Script kèm skill không tự convert FBX, Draco hay audio. Nếu thiếu tool/runtime,
bàn giao giới hạn cụ thể và kết quả ảnh đã đo; không tạo số liệu thay thế.

