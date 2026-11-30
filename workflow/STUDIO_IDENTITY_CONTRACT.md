# Contract danh tính Studio v1

Contract chuẩn và schema nằm tại
[`template-project/studio/docs/STUDIO_IDENTITY.md`](../template-project/studio/docs/STUDIO_IDENTITY.md).
Validator được kế thừa nguyên bản từ Core; không thay token branding trong
`tools/studio-identity.mjs` hoặc schema của contract.

`template-project/studio/studio.config.json` là nguồn danh tính chính. Metadata
pipeline `project.config.json.projectId` và tên package Studio là projection được
kiểm tra, không phải các ID tự chỉnh độc lập. Với sản phẩm phái sinh:

- `identityVersion: 1`, `kind: product`; mỗi sản phẩm có `id` và `flat` riêng.
- `project.config.json.projectKind: product`, `projectId` bằng `studio.config.id`.
- Không dùng `studio-core` / `template-project` hoặc `studiocore` / `templateproject`.
- Không tự đổi ID/prefix khi đổi tên hiển thị, tên thư mục hoặc version game.

Template gốc giữ `kind: template`, ID `template-project`, prefix
`templateproject`, pipeline `projectId: template-project-v1`. Đó là ngoại lệ cho
Template mẫu, không phải cấu hình dành cho game mới.

## Bước bắt buộc khi tạo bản phái sinh

Chỉ chạy trong **bản clone phái sinh đã được phép triển khai**, trước authoring/lưu
project và trước build đầu tiên:

```powershell
cd template-project
npm run init:studio -- --id fair-shot --name "Fair Shot"
```

Lệnh đồng bộ cấu hình và các prefix UI còn ghi literal; không đọc/xóa/chuyển dữ
liệu IndexedDB, không thay gameplay hay assets. Default prefix dùng `_` thay `-`
để tránh hai ID khác nhau bị gộp prefix. `--flat` chỉ dành cho việc giữ prefix
riêng có sẵn khi nhận contract lần đầu. Đã là product thì initializer từ chối
đổi ID/prefix; cần kế hoạch migration riêng nếu thực sự muốn thay danh tính.

Một bản sao giữ nguyên mọi metadata vẫn tự khai báo là Template. Validator không
thể đoán ý định tạo game chỉ từ các byte giống hệt Template: bước khởi tạo phải
được thực hiện trong workflow/agent instructions. Build chặn sản phẩm khai báo
`product` còn dùng ID mẫu, metadata không khớp hoặc contract chưa được khai báo.
Tính duy nhất giữa các repository cũng là trách nhiệm khi chọn ID; validator
cục bộ không phải một registry toàn cục.

## Kiểm tra

`validate`, `build`, `export` và pipeline ở wrapper đọc contract trước payload.
Studio builder cũng kiểm tra trực tiếp để không bỏ qua guard khi build bằng
`node build/build.mjs`. Sai cấu hình phải dừng trước khi viết bản editor mới.

```powershell
node --test template-project/tests/studio-identity.test.mjs
node template-project/studio/tools/tests/studio_identity_test.mjs
```

Các repository đã tồn tại không tự đổi cấu hình khi contract này được cập nhật.
Cần nhận phiên bản mới, cấu hình riêng, xử lý dữ liệu cũ nếu có và rebuild từng
game trong task migration riêng. Các gameplay/asset/network contracts đã freeze
không thay đổi bởi contract danh tính này.
