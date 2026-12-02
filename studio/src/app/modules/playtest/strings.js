// Playtest texts (vi + en): pt.*
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'pt.top': 'Chơi thử', 'pt.title': 'Chơi thử', 'pt.sub': 'Đúng bản chạy trong file quảng cáo', 'pt.tab.title': 'PlayTest',
  'pt.cmd.toggle': 'Chơi thử (cửa sổ)', 'pt.cmd.tab': 'Bật / tắt tab PlayTest',
  'pt.restart': 'Chơi lại', 'pt.mute': 'Tắt tiếng', 'pt.unmute': 'Bật tiếng', 'pt.slow': 'Chậm 0.25×', 'pt.bot': 'Bot tự chơi', 'pt.close': 'Đóng',
  'pt.time': 'Thời gian', 'pt.won': 'Thắng!', 'pt.lost': 'Thua', 'pt.cta': 'CTA đã bấm (nguồn: {src})', 'pt.loading': 'Đang tải…',
  'pt.hint': 'R chơi lại · M tắt tiếng · S chậm · P / Esc đóng',
  'pt.frame.phone': 'Điện thoại 9:16', 'pt.frame.tall': 'Máy dài 9:19.5', 'pt.frame.tablet': 'Máy tính bảng 3:4', 'pt.frame.land': 'Nằm ngang 16:9',
  'pt.frame.tabletLand': 'Máy tính bảng ngang 4:3', 'pt.frame.free': 'Tự do', 'pt.frame.freeShort': 'Tự do', 'pt.frame': 'Độ phân giải', 'pt.speed': 'Tốc độ game',
  'pt.dev.group': 'Thiết bị', 'pt.dev.rotate': 'Xoay ngang / dọc', 'pt.dev.scale': 'Tỉ lệ hiển thị (100% = đúng cỡ CSS của máy)', 'pt.dev.fit': 'Vừa khung',
  'pt.dev.cut': 'Tai thỏ', 'pt.dev.cut.tip': 'Vẽ tai thỏ / Dynamic Island / lỗ camera của máy đè lên game để xem HUD có bị che không', 'pt.dev.safe': 'Vùng an toàn', 'pt.dev.safe.tip': 'Viền xanh = vùng an toàn của máy (safe area); phần tô đỏ có thể bị tai thỏ, thanh trạng thái hoặc thanh Home che',
  'pt.hud': 'HUD', 'pt.hud.tip': 'Hiện HUD của ván chơi trong tab này (Ẩn UI ở tab Video vẫn ẩn tất cả).', 'pt.viewer.wait': 'Mở tab PlayTest gốc: tab này chỉ xem ván chơi của tab gốc bằng camera riêng.', 'pt.viewer.unsupported': 'Game này chưa hỗ trợ xem cùng một ván từ camera khác.',
  'pt.dup': 'Nhân bản tab PlayTest', 'pt.dup.max': 'Tối đa 4 tab PlayTest (mỗi tab là một khung vẽ 3D).',
  'pt.log': 'Nhật ký', 'pt.log.empty': 'Chưa có sự kiện.', 'pt.log.all': 'Tất cả', 'pt.log.cta': 'CTA', 'pt.log.result': 'Thắng/thua',
});
registerStrings('en', {
  'pt.top': 'Play test', 'pt.title': 'Play test', 'pt.sub': 'Exactly the runtime of the exported ad', 'pt.tab.title': 'PlayTest',
  'pt.cmd.toggle': 'Play test (window)', 'pt.cmd.tab': 'Show / hide the PlayTest tab',
  'pt.restart': 'Restart', 'pt.mute': 'Mute', 'pt.unmute': 'Unmute', 'pt.slow': 'Slow 0.25×', 'pt.bot': 'Bot plays', 'pt.close': 'Close',
  'pt.time': 'Time', 'pt.won': 'Won!', 'pt.lost': 'Lost', 'pt.cta': 'CTA clicked (source: {src})', 'pt.loading': 'Loading…',
  'pt.hint': 'R restart · M mute · S slow · P / Esc close',
  'pt.frame.phone': 'Phone 9:16', 'pt.frame.tall': 'Tall phone 9:19.5', 'pt.frame.tablet': 'Tablet 3:4', 'pt.frame.land': 'Landscape 16:9',
  'pt.frame.tabletLand': 'Landscape tablet 4:3', 'pt.frame.free': 'Free', 'pt.frame.freeShort': 'Free', 'pt.frame': 'Resolution', 'pt.speed': 'Game speed',
  'pt.dev.group': 'Devices', 'pt.dev.rotate': 'Rotate landscape / portrait', 'pt.dev.scale': 'Display scale (100% = the device CSS size)', 'pt.dev.fit': 'Fit',
  'pt.dev.cut': 'Cutout', 'pt.dev.cut.tip': 'Draw the notch / Dynamic Island / punch hole over the game to see whether the HUD is covered', 'pt.dev.safe': 'Safe area', 'pt.dev.safe.tip': 'Green outline = the device safe area; the red band can be covered by the cutout, status bar or home indicator',
  'pt.hud': 'HUD', 'pt.hud.tip': 'Show the HUD of the run in this tab (Hide UI in the Video tab still hides everything).', 'pt.viewer.wait': 'Open the first PlayTest tab: this tab only shows its run from another camera.', 'pt.viewer.unsupported': 'This game cannot show the same run from another camera yet.',
  'pt.dup': 'Duplicate the PlayTest tab', 'pt.dup.max': 'At most 4 PlayTest tabs (each one is a 3D scene).',
  'pt.log': 'Log', 'pt.log.empty': 'No event yet.', 'pt.log.all': 'All', 'pt.log.cta': 'CTA', 'pt.log.result': 'Win/lose',
});
