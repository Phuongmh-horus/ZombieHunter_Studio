// Auto Test texts (vi + en): at.*, panel.autotest
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'panel.autotest': 'Kiểm thử tự động', 'at.cmd.open': 'Mở Auto Test (bot chơi thử, chấm độ khó)',
  'at.run': 'Chạy thử tự động', 'at.stop': 'Dừng', 'at.trials': 'Số lượt / kiểu', 'at.trials.tip': 'Mỗi kiểu người chơi chơi từng đó lượt (seed cố định, kết quả lặp lại được)',
  'at.scope': 'Phạm vi', 'at.scope.all': 'Mọi màn', 'at.scope.open': 'Màn đang mở', 'at.scope.tip': 'Mọi màn = màn đang mở (bản đang sửa) và các màn có sẵn trong gói dữ liệu',
  'at.running': 'Đang chơi màn {k} / {n}…', 'at.hint': 'Bot mô phỏng nhiều kiểu người chơi chơi từng màn rồi chấm độ khó từ 0 (dễ) tới 100 (rất khó).',
  'at.level': 'Màn', 'at.diff': 'Độ khó', 'at.cell': 'Tỉ lệ thắng · {time} s mỗi lượt', 'at.cell.shots': 'Tỉ lệ thắng · thắng trung bình {s}/{n} thao tác · {time} s mỗi lượt',
  'at.p.random': 'Ngẫu nhiên', 'at.p.newbie': 'Mới chơi', 'at.p.average': 'Trung bình', 'at.p.master': 'Thành thạo', 'at.p.perfect': 'Hoàn hảo',
  'at.r.easy': 'Dễ', 'at.r.medium': 'Vừa', 'at.r.hard': 'Khó', 'at.r.extreme': 'Rất khó',
});
registerStrings('en', {
  'panel.autotest': 'Auto Test', 'at.cmd.open': 'Open Auto Test (bots play, rate the difficulty)',
  'at.run': 'Run auto test', 'at.stop': 'Stop', 'at.trials': 'Runs per type', 'at.trials.tip': 'Every player type plays this many runs (fixed seeds, repeatable)',
  'at.scope': 'Scope', 'at.scope.all': 'All levels', 'at.scope.open': 'Open level', 'at.scope.tip': 'All levels = the open level (the copy being edited) and the stages shipped in the data pack',
  'at.running': 'Playing level {k} / {n}…', 'at.hint': 'Bots imitating different player types play each level, then rate the difficulty from 0 (easy) to 100 (very hard).',
  'at.level': 'Level', 'at.diff': 'Difficulty', 'at.cell': 'Win rate · {time} s per run', 'at.cell.shots': 'Win rate · wins use {s}/{n} actions on average · {time} s per run',
  'at.p.random': 'Random', 'at.p.newbie': 'Newbie', 'at.p.average': 'Average', 'at.p.master': 'Master', 'at.p.perfect': 'Perfect',
  'at.r.easy': 'Easy', 'at.r.medium': 'Medium', 'at.r.hard': 'Hard', 'at.r.extreme': 'Very hard',
});
