# Input — nơi người dùng giao việc cho agent

```text
Input/
├── TASK_TEMPLATE.md      # Mẫu giao việc: copy ra Task/<n>/task.md rồi điền
├── Task/<n>/task.md      # Mỗi lần giao việc một thư mục
└── Images/<tên>/         # Ảnh/video ref, ảnh game gốc
```

Cách dùng: copy `TASK_TEMPLATE.md` → `Task/<n>/task.md`, điền đường dẫn + yêu cầu, thả ref vào `Images/`, rồi dán lệnh ở mục 6 của template cho agent.

Tài liệu game (GDD) đặt ở `docs/_Docs/GameDocs/` (trước đây `_Docs/GameDocs/` ở gốc repo; khi đường dẫn trong task.md hoặc AGENTS.md còn ghi `_Docs/GameDocs/` thì đọc là thư mục này).

Kịch bản playable hiện hành nằm trong dự án Unity: `/mnt/DULIEU/GameGoc/WorldWarZ/Assets/_Game/Playable/KICHBAN.md` (kèm ảnh tham chiếu HUD, gói súng có tay).
