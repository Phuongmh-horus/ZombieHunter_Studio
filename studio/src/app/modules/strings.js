// Strings of the module skeletons (vi primary, en fallback). Each real module keeps its own strings file and registers it from its index.js.
import { registerStrings } from '../core/i18n.js';

registerStrings('vi', {
  'stub.feature': 'Chờ tính năng {id}', 'stub.cell': 'ô',
  'stub.viewport.title': 'Khung nhìn', 'stub.viewport.what': 'Công cụ chọn / cọ dải / đặt máy, lớp phủ (lưới, tầm máy, cổng, ống) sẽ có ở đây.',
  'stub.inspector.title': 'Thuộc tính màn', 'stub.inspector.what': 'Thuộc tính màn, đối tượng đang chọn, máy và cấu hình quảng cáo.',
  'stub.analysis.title': 'Phân tích', 'stub.analysis.what': 'Bot chơi thử, lưu lượng xu, tiền/phút, vùng kẹt, bảng kiểm tra.',
  'stub.publish.title': 'Xuất bản', 'stub.publish.what': 'Chọn mạng quảng cáo, kiểm tra trước khi xuất, ước lượng dung lượng, chơi thử, xuất zip.', 'panel.publish': 'Xuất bản',
  'tool.select': 'Chọn', 'tool.hand': 'Kéo khung nhìn', 'cmd.openPublish': 'Mở tab Xuất bản',
  'cmd.generate': 'Tạo màn mới (chưa có)', 'top.export': 'Xuất', 'gen.todo': 'Bộ sinh màn chưa được làm (tính năng 010).',
  'layer.grid': 'Lưới & thước', 'layer.frame': 'Khung camera game', 'layer.minimap': 'Bản đồ nhỏ',
  'lv.stageN': 'Màn {n}', 'lv.count': '{n} màn gốc', 'lv.search': 'Tìm theo số màn…', 'lv.emptyList': 'Không có màn nào trong gói dữ liệu',
});
registerStrings('en', {
  'stub.feature': 'Waiting for feature {id}', 'stub.cell': 'cell',
  'stub.viewport.title': 'Viewport', 'stub.viewport.what': 'The game\'s select / brush tools and overlays will live here.',
  'stub.inspector.title': 'Stage properties', 'stub.inspector.what': 'Stage properties, the selected object and the ad configuration.',
  'stub.analysis.title': 'Analysis', 'stub.analysis.what': 'Bot playtests, chip throughput, cash per minute, stuck zones, validation table.',
  'stub.publish.title': 'Publish', 'stub.publish.what': 'Network picker, preflight findings, size estimate, playtest, export zip.', 'panel.publish': 'Publish',
  'tool.select': 'Select', 'tool.hand': 'Pan view', 'cmd.openPublish': 'Open Publish tab',
  'cmd.generate': 'New stage (not available yet)', 'top.export': 'Export', 'gen.todo': 'The stage generator is not built yet (feature 010).',
  'layer.grid': 'Grid & ruler', 'layer.frame': 'Game camera frame', 'layer.minimap': 'Minimap',
  'lv.stageN': 'Stage {n}', 'lv.count': '{n} shipped stages', 'lv.search': 'Search by stage number...', 'lv.emptyList': 'No stage in the data pack',
});
