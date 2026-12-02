# ADR 0006 — Thư mục studio chuyển lên gốc repo, 2026-12-02

Trạng thái: **Đã áp dụng** (người dùng chuyển thư mục và xác nhận "Intentional: adapt to studio/").

## Bối cảnh

Studio Three.js (`template-project/studio/`) được chuyển nguyên vẹn lên `studio/` ở gốc repo (3020 tệp đã theo dõi + dữ liệu không commit: `data/unity/original`, `node_modules`, `dist`). Mã của template (`template-project/src`, `template-project/tests`, Pipeline v1) vẫn tìm studio ở `template-project/studio` (`studioRoot = resolve(templateProjectRoot, 'studio')`, `import '../studio/...'`).

## Quyết định

1. `studio/` là nơi thật của studio. Commit là đổi tên thuần (nội dung giữ nguyên; thay đổi chưa commit của người dùng không bị gộp vào).
2. `template-project/studio` là **symlink** `→ ../studio`: mã và test của template không phải sửa (quy tắc không sửa test của AGENTS.md §2.2), số test template giữ như trước (43 đạt / 9 đỏ đã biết).
3. Sửa đường dẫn: `tools/zh_release.mjs`, `tools/zh_network_check.mjs` (`../release`), launcher `ZombieHunterStudio.{sh,cmd}`, `.gitignore`, tài liệu (trừ `docs/analysis/` và các dòng nói về repo tham chiếu `References/…`).
4. CLI `convert-webp.mjs`, `benchmark-3d-assets.mjs`: so đường dẫn thật (`realpathSync`) để vẫn chạy khi gọi qua symlink (Node giải symlink cho module chính).

## Hệ quả

- Windows: symlink trong git cần `core.symlinks=true` (hoặc quyền Developer Mode); nếu không, `template-project/studio` thành tệp văn bản và chỉ các lệnh của template hỏng — studio và launcher `.cmd` vẫn chạy vì trỏ thẳng `studio/`.
- Lệnh trong tài liệu đổi từ `cd template-project/studio` thành `cd studio`.
