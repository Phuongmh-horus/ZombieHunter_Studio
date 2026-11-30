Dòng ⭐ bắt buộc. Thiếu hoặc sai đường dẫn → agent phải hỏi, không đoán.

# TASK 

## 1. Source và chú thích đường dẫn

| Khóa                       | Đường dẫn                                                                                         | Vai trò                                                                         |
| :------------------------- | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------ |
| `project`                  | `.` (thư mục này)                                                                                 | Dự án hiện tại: chứa studio playable ads dùng three.js                          |
| ⭐ `original_source`       | `D:\QuangVu\Project\pirate-wars`                                                                  | Source game gốc, **reference chính** về core gameplay và nguồn trích xuất model |
| ⭐ `ref_images`            | `Input/Images/OriginalGame/`                                                                      | Ảnh game gốc, ảnh mẫu, ảnh liên quan                                            |
| `gdd_docs`                 | `_Docs/GameDocs/`                                                                                 | GDD / tài liệu game. Trống = agent tự nghiên cứu từ source                      |
| `core`                     | `OtherProject/StudioCore_source`                                                                  | Submodule Source of Truth, **chỉ đọc** (Zero Core Drift)                        |
| `skills`                   | `OtherProject/SKILLs/SKILL_ToolPLA`                                                               | Submodule chứa các skill cần thiết                                              |
| `similar_projects`         | `D:\Horus\_HTML_ToolPLA\DieLoopShootingGame` , `D:\Horus\_HTML_ToolPLA\PirateRumble_HTML_ToolPLA` | Dự án HTML_ToolPLA tương tự, để tham khảo                                       |
| ⭐ `same similar_projects` | `D:\Horus\_HTML_ToolPLA\DieLoopShootingGame `                                                     | là dự án HTML_ToolPLA có core nâng cấp tương tự                                 |

## 2. Thông tin game

- Tên: 
- Engine game gốc: `Unity`
- Mạng quảng cáo cần xuất: `<google, applovin, unity, mintegral>`
- Ngân sách dung lượng: `5MB`, (chỉ cần dưới 5MB, tất cả các yêu cầu đều được chấp nhận), chính sách dung lượng của các phần có thể được bỏ qua để đảm bảo 1 trải nghiệm tốt nhất.

## 3. Việc cần làm

Dựa vào `skills` và base trong `core`, tạo studio game playable ads cho ``:

- [ ] Nghiên cứu và hiểu core gameplay (chưa có GDD thì tự nghiên cứu từ `original_source`)
- [ ] Ưu tiên sáng tạo, hiệu ứng đẹp mắt và vui nhộn
- [ ] Studio dễ dùng với người không phải dev, có phần tối ưu để chỉnh
- [ ] Chạy bản HTML đã export, chụp screenshot và kiểm tra trước khi bàn giao

Hãy làm một sản phẩm studio phải khiến người xem wow, vượt các studio đã làm trước đó

<!-- Mong muốn thêm: `<ví dụ: studio phải khiến người xem wow, vượt các studio đã làm trước đó>` -->

## 4. Yêu cầu đầu ra


- Bạn có thể sử dụng các module đã phát triển ở templateProject và SourceOfTrue này
### UI trong game

- Ở Menu game thì chỉ cần 3 Menu: Menu Harbor, Equipment, và Upgrade.


### Visual

- [ ] Giống sản phẩm gốc ≥ 99%, hình ảnh sát game gốc nhất có thể
- [ ] Trích xuất đủ model từ `original_source` và áp vào dự án

### Cơ chế game

- [ ] Giữ nguyên cơ chế game và cấu trúc code hiện có
- [ ] CTA cơ bản: `<khi nào hiện, nút gì, link store>` (CTA nâng cao sẽ yêu cầu sau), [AndroidLink](https://play.google.com/store/apps/details?id=com.horus.pirate.goldrush)
- ⭐Core-Gameplay: (nếu viết thiếu thì agent phải hỏi, không đoán)
  - Bám sát vào game gốc.
  - HIện tại chưa có yêu cầu về kịch bản Gameplay nên sẽ phải tập trung làm giống game gốc 99%
  - Bỏ các 
### Tool (studio)

- Đầy đủ các Module trong sheet sau: https://docs.google.com/spreadsheets/d/1Y2CE1WJQ4jDskRL4pMkrL-8WGl01hGJjtBLZIXzfVaQ/edit?gid=0#gid=0
- Đầy đủ các tính năng như trong: ⭐`FEATURE_PROGRESS.md`
  - [ ] Chỉnh toàn bộ UI: progress bar, logo/icon/ảnh, text, font, size, position, rotation, scale, layer, responsive
  - [ ] Custom Tutorial Editor: thêm/xóa/sắp xếp bước, text, hand pointer, highlight, target, trigger, điều kiện hoàn thành theo hành động thật; chỉnh màn hình kết thúc và CTA
  - [ ] Kéo thả, inspector, undo/redo, lưu/mở project, playtest
  - [ ] Preview và export dùng chung runtime; Export ra **1 file HTML** chạy độc lập, không có giao diện editor
  - [ ] Tool config CTA
  - [ ] Preview model 3D
  - [ ] Tracking nhà mạng
  - ...

## 5. Điều kiện hoàn thành

- [ ] Export HTML chạy độc lập, đã có screenshot đối chiếu với `ref_images`
- [ ] Test ở `AGENTS.md` mục 5 PASS, `OtherProject/StudioCore_source` không dirty
- [ ] Dừng chờ người duyệt tại Human Gate 1 (sau Stage 1) và Human Gate 2 (Stage 6)

## 6. Có thể tận dụng

- Dự án phái sinh từ Template (`similar_projects`) và `core` làm nền cho studio
- Các skill trong `skills`, MCPUnity của dự án, Pipeline + workflow hiện tại
- Bạn có thể dựa vào `similar_projects` để tiếp tục phát triển một bản hoàn toàn mới và tốt hơn tất cả các bản Studio trước.
- UnityMCP : http://127.0.0.1:8082
## 7. Source

- D:\QuangVu\Project\pirate-wars\CONTEXT.md

## 8. Thông tin bổ sung

Thông tin bổ sung để bạn có thể nhanh chóng trong việc trích xuất và làm game:

- Tài liệu của game có thể có ích: D:\QuangVu\Project\pirate-wars\CONTEXT.md
-
