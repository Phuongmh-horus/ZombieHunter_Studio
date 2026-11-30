// Model Lab texts (vi + en): ml.*
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'ml.top': 'Model', 'ml.cmd.open': 'Mở Model Lab (giảm lưới model)', 'ml.title': 'Model Lab', 'ml.empty': 'Game này chưa có model nào trong asset bank.',
  'ml.unsupported': 'Trình duyệt không chạy được meshoptimizer (WebAssembly): model giữ nguyên chất lượng.', 'ml.loading': 'Đang tải model…',
  'ml.col.model': 'Model', 'ml.col.tris': 'Tam giác', 'ml.col.bytes': 'Dung lượng', 'ml.col.detail': 'Chi tiết', 'ml.budget': 'Ngân sách',
  'ml.detail': 'Giữ lại', 'ml.reset': 'Về 100%', 'ml.note': 'Áp dụng khi xuất (mọi mạng, cả CLI) và khi Play trong editor. Ctrl+Z để hoàn tác.',
  'ml.reason.none': 'Không bỏ được tam giác nào trong giới hạn sai số.',
  'ml.orig': 'Gốc', 'ml.reduced': 'Đã giảm', 'ml.tris': 'tam giác',
});
registerStrings('en', {
  'ml.top': 'Models', 'ml.cmd.open': 'Open Model Lab (reduce model meshes)', 'ml.title': 'Model Lab', 'ml.empty': 'This game has no model in the asset bank.',
  'ml.unsupported': 'meshoptimizer (WebAssembly) does not run in this browser: the models keep their full detail.', 'ml.loading': 'Loading models…',
  'ml.col.model': 'Model', 'ml.col.tris': 'Triangles', 'ml.col.bytes': 'Size', 'ml.col.detail': 'Detail', 'ml.budget': 'Budget',
  'ml.detail': 'Keep', 'ml.reset': 'Back to 100%', 'ml.note': 'Applied to every export (all networks, the CLI too) and to Play in the editor. Ctrl+Z undoes.',
  'ml.reason.none': 'No triangle could be removed within the error bound.',
  'ml.orig': 'Original', 'ml.reduced': 'Reduced', 'ml.tris': 'triangles',
});
