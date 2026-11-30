---
name: unity-asset-extract
description: Trích xuất asset Unity theo dependency Scene/Prefab và GUID, lưu provenance cùng hash, phát hiện tham chiếu thiếu hoặc dynamic load. Dùng khi chọn asset cho web game, playable hoặc sản phẩm phái sinh.
---

# Unity Asset Extract

## Phạm vi và cách mang sang dự án khác

Copy toàn bộ thư mục skill này đến vị trí bất kỳ. Script nằm tại
`scripts/extract-unity-assets.mjs`, chỉ dùng thư viện chuẩn Node.js; không cần
Unity Editor, StudioCore, GameAdapter, workflow, pipeline hoặc schema bên ngoài.
Đọc đường dẫn script tương đối với thư mục chứa SKILL.md, không theo working directory.

Gói cần mang theo: `SKILL.md`, `package.json`, cả thư mục `scripts/` và `tests/`.
`scripts/portable-io.mjs` là helper đi cùng; không copy riêng một script ra ngoài gói.
Để dùng từ AI khác, yêu cầu AI đọc SKILL.md bằng đường dẫn thật. Để tự động được
Codex phát hiện, đặt cả thư mục vào thư mục skills mà agent đó cấu hình; việc chỉ
đặt dưới một project không tự cài skill vào mọi agent.

Kiểm tra cài đặt, từ working directory bất kỳ (không cần `npm install`):

```powershell
$extractSkill = 'E:\PortableSkills\unity-asset-extract'
node --version
if ($LASTEXITCODE -ne 0) { throw 'Cần cài Node.js và mở lại terminal.' }
node "$extractSkill\scripts\extract-unity-assets.mjs" --help
if ($LASTEXITCODE -ne 0) { throw 'Thiếu hoặc lỗi file trong gói Extract.' }
node --test "$extractSkill\tests\portable.test.mjs"
if ($LASTEXITCODE -ne 0) { throw 'Extract self-test chưa đạt.' }
```

Self-test dùng fixture tạm, không đọc Unity project của người dùng. Bộ test có
kiểm tra symlink/junction; môi trường cấm tạo link có thể cần cấp quyền hệ điều
hành hoặc chạy test trong môi trường hỗ trợ, không bỏ assertion để báo pass.

Công cụ chỉ trích xuất file media/model được tham chiếu. Không chuyển C# thành JavaScript,
không tái tạo Scene/Prefab/Material hoặc Unity import settings, không chuyển FBX sang GLB.
Material/controller/animation là nút để duyệt dependency, không phải asset được copy.
Nếu cần tái nhập vào Unity với nguyên GUID và importer, dùng một quy trình export Unity riêng.

## 1. Chọn và kiểm tra cấu hình

Xác định các giá trị sau từ yêu cầu và source hiện có:

| Tham số | Cấu hình |
| --- | --- |
| Runtime | Node.js 20.9 trở lên; kiểm tra bằng `node --version` |
| `--project` | Unity project root, phải có thư mục Assets và file .meta gốc |
| `--scene` | Entry .unity, tương đối với project root hoặc đường dẫn tuyệt đối |
| `--prefab` | Entry .prefab; dùng thay scene hoặc kết hợp scene |
| `--out` | Thư mục output mới, nằm ngoài Unity project; không mang tên cố định |
| `--dry-run` | Tính kết quả và in JSON; không tạo output/report trên đĩa |

Phải chỉ định scene hoặc prefab rõ ràng. Không tự chọn scene đầu tiên.
Giá trị CLI trùng lặp, flag lạ hoặc thiếu giá trị đều là lỗi. Entry phải nằm
trong Assets, đúng đuôi .unity/.prefab. GUID trùng hoặc .meta không hợp lệ sẽ dừng.
Kiểm tra entry tồn tại, đúng scope, là Unity text serialization có GUID.
Nếu asset đang serialize dạng binary, dùng bản sao được Unity serialize thành text rồi chạy lại.
Không sửa serialization/source gốc chỉ để chạy tool.

## 2. Chạy khảo sát

PowerShell, thay các đường dẫn ví dụ bằng đường dẫn thật:

```powershell
$extractSkill = 'E:\PortableSkills\unity-asset-extract'
$unitySource = 'E:\SourceGames\ExampleGame'
$extractOutput = 'E:\AssetWork\ExampleGame-extract-001'
node "$extractSkill\scripts\extract-unity-assets.mjs" --project "$unitySource" --scene 'Assets/Scenes/Main.unity' --out "$extractOutput" --dry-run
$LASTEXITCODE
```

Muốn lấy thêm prefab: thêm `--prefab 'Assets/Prefabs/Player.prefab'`.
Script nhận một scene và một prefab mỗi lần. Với nhiều entry hơn, chạy từng entry
vào output riêng rồi hợp nhất bằng sourcePath/GUID/hash, không bằng basename.

## 3. Đọc kết quả trước khi copy

Script quét .meta trong Assets thành registry GUID → file, rồi duyệt các GUID từ entry
qua .unity/.prefab/.mat/.asset/.controller/.overridecontroller/.anim và các importer
remap trong .meta (ví dụ FBX tham chiếu external material).
File được chọn:

- Ảnh: PNG, JPG/JPEG, TGA, PSD.
- Model: FBX, OBJ, GLTF/GLB, DAE, BLEND.
- Audio: MP3, WAV, OGG, AIF/AIFF.

File có đuôi khác không được copy dù được tham chiếu. Kiểm tra font, shader,
video và dependency đặc biệt bằng công cụ phù hợp nếu sản phẩm cần chúng.
GLTF/OBJ cùng sidecar, texture nhúng trong model và dependency trong binary không
được phân giải đầy đủ bằng GUID; phải kiểm kê riêng.
Packages/Library và dependency do package cung cấp không nằm trong registry Assets.

Kiểm tra `missingAssets`, `nonCopiedReferences`, `dynamicReferencesSummary`, `referencedBy`.
Quét C# toàn Assets chỉ tìm dấu hiệu Resources.Load/LoadAsync, Addressables.LoadAsset,
AssetBundle.Load; có thể bắt comment hoặc code không chạy và không phát hiện mọi loader tùy biến.
Nếu có dấu hiệu dynamic, đối chiếu code/runtime rồi bổ sung danh sách nguồn rõ ràng.
Không kết luận dependency đầy đủ chỉ vì không có warning.

## 4. Copy và kiểm chứng

Bỏ `--dry-run`, giữ nguyên cấu hình đã khảo sát:

```powershell
node "$extractSkill\scripts\extract-unity-assets.mjs" --project "$unitySource" --scene 'Assets/Scenes/Main.unity' --out "$extractOutput"
$LASTEXITCODE
```

Output:
```text
<out>/
  assets/sprites/Assets/...       ảnh, giữ đường dẫn nguồn
  assets/models/Assets/...        model
  assets/audio/Assets/...         audio
  asset-manifest.json
  extraction-report.json
```

Giữ source path để hai file cùng tên ở hai thư mục không ghi đè nhau.
Output phải chưa tồn tại hoặc là thư mục rỗng, kể cả ở dry-run. Script phân giải
đường dẫn thực qua symlink/junction để chặn overlap với source; symlink nằm trong
cây Assets phải được đưa vào staging thực trước khi chạy. Lỗi đọc/thống kê file
không bị bỏ qua âm thầm. Không chạy nhiều writer cùng một output hoặc thay source
khi đang extract. Asset được copy độc quyền và kiểm tra lại hash sau copy.
Source chỉ được đọc. Khi thực thi gặp lỗi giữa chừng, output có thể chưa hoàn chỉnh;
không dùng output đó làm bản giao hàng, chạy lại vào thư mục mới.

Report chứa đường dẫn nguồn/đích, GUID, dung lượng, hash SHA-256 và nguồn tham chiếu.
Manifest dùng cấu trúc version 0.1.0 tự chứa; không cần tải schema hay contract freeze.
Dùng SHA-256 so sánh file nguồn với file đã copy; mở thử model/ảnh/audio cần thiết
bằng consumer của sản phẩm đích. Mỗi finding phải có kết quả xử lý hoặc giới hạn được ghi nhận.

## 5. Diễn giải trạng thái và bàn giao

Exit 0: thao tác tĩnh hoàn tất, không có finding cần review.
Exit 2: khảo sát/copy hoàn tất nhưng có missing dependency, dynamic load, tham
chiếu có kiểu không được hỗ trợ, hoặc không lấy được media nào. Kiểm tra finding.
Exit 1: lỗi cấu hình/I/O; output không được coi là hoàn chỉnh.
Code 0 không chứng minh gameplay, runtime dependency completeness hay network acceptance.

JSON đầy đủ được in ra stdout ở cả dry-run và copy; stderr dành cho lỗi.
Không nhầm `reportVersion` 1.1.0 với `asset-manifest.schemaVersion` 0.1.0.
Nếu source cần TGA/PSD, lưu ý Normalize ảnh kèm theo chỉ tự xử lý PNG/JPG/JPEG:
cần export chúng sang định dạng được hỗ trợ bằng công cụ phù hợp trước.

Bàn giao đường dẫn output, entry đã dùng, số asset, tổng byte, hash, findings,
dependency chưa giải quyết và bước xác minh ở runtime đích.
Đưa assets đã xác minh sang bước normalize bằng đường dẫn cấu hình; không tự
đổi project của người dùng hoặc yêu cầu họ có pipeline 12 stage.

