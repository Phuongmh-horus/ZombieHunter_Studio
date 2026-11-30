// Assets module texts (vi + en): panel.assets, al.*
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'panel.assets': 'Asset (ảnh, âm thanh)', 'al.cmd.open': 'Mở chất lượng asset (ảnh, âm thanh)',
  'al.title': 'Chất lượng asset', 'al.images': 'Ảnh', 'al.audio': 'Âm thanh', 'al.filter': 'Lọc theo tên…', 'al.loading': 'Đang tải…',
  'al.pick': 'Chọn một file ở danh sách bên trái để chỉnh chất lượng.',
  'al.hint': '{n} file đã chỉnh (chấm sáng). Chỉnh xong áp dụng ngay cho khung nhìn, Chơi thử và file xuất từ editor (lệnh export-cli vẫn xuất bản gốc).',
  'al.orig': 'Gốc', 'al.edited': 'Đã chỉnh', 'al.quality': 'Chất lượng WebP', 'al.scale': 'Kích thước', 'al.size': 'Kích thước ảnh', 'al.bytes': 'Dung lượng', 'al.reset': 'Về bản gốc',
  'al.datamap': 'Ảnh dữ liệu (normal / mask / matcap): nén mạnh có thể làm hỏng hiệu ứng, hãy xem kỹ ở Chơi thử.',
  'al.trim': 'Cắt (kéo 2 vạch vàng)', 'al.volume': 'Âm lượng', 'al.mono': 'Mono', 'al.stop': 'Dừng',
  'al.rate': 'Bitrate Ogg', 'al.rate.tip': 'Luôn xuất .ogg (Opus). Nếu vẫn lớn hơn bản gốc, bitrate tự hạ thấp hơn',
  'al.bigger': 'Bản gốc đã rất nhỏ: không nén được nhỏ hơn nữa nên giữ nguyên bản gốc.',
  'al.noopus': 'Trình duyệt này không có bộ mã hóa Opus (WebCodecs AudioEncoder): chỉ nghe được bản gốc. Dùng Chrome hoặc Edge để chỉnh âm thanh.',
  'al.decodeFail': 'Không giải mã được file âm thanh này.',
});
registerStrings('en', {
  'panel.assets': 'Assets (image, audio)', 'al.cmd.open': 'Open asset quality (image, audio)',
  'al.title': 'Asset quality', 'al.images': 'Images', 'al.audio': 'Audio', 'al.filter': 'Filter by name…', 'al.loading': 'Loading…',
  'al.pick': 'Pick a file on the left to edit its quality.',
  'al.hint': '{n} edited file(s) (lit dot). Edits apply at once to the viewport, the playtest and exports made in the editor (the export-cli command still ships the originals).',
  'al.orig': 'Original', 'al.edited': 'Edited', 'al.quality': 'WebP quality', 'al.scale': 'Size', 'al.size': 'Image size', 'al.bytes': 'Size on disk', 'al.reset': 'Back to the original',
  'al.datamap': 'Data image (normal / mask / matcap): strong compression can break the effect, check it in the playtest.',
  'al.trim': 'Trim (drag the 2 yellow bars)', 'al.volume': 'Volume', 'al.mono': 'Mono', 'al.stop': 'Stop',
  'al.rate': 'Ogg bitrate', 'al.rate.tip': 'Always written as .ogg (Opus). If it is still bigger than the original the bitrate steps down',
  'al.bigger': 'The original is already tiny: it cannot be compressed smaller, so the original is kept.',
  'al.noopus': 'This browser has no Opus encoder (WebCodecs AudioEncoder): you can only listen to the original. Use Chrome or Edge to edit audio.',
  'al.decodeFail': 'This audio file cannot be decoded.',
});
