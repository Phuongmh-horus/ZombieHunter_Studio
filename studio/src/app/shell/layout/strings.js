// Strings of the docking system (vi primary, en fallback): the Window menu, drag and drop, tour steps for them.
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'layout.dragTab': 'Kéo để chuyển bảng', 'layout.dropRight': 'Thả vào thanh bên phải', 'layout.dropBottom': 'Thả vào thanh dưới',
  'layout.window': 'Cửa sổ', 'layout.reset': 'Đặt lại bố cục', 'layout.restore': 'Thu nhỏ',
  'layout.float': 'Tách thành cửa sổ nổi', 'layout.detach': 'Mở trong cửa sổ riêng (kéo được ra ngoài trình duyệt)', 'layout.maximise': 'Phóng to (Esc để thu nhỏ)', 'layout.hide': 'Ẩn bảng', 'layout.dockBack': 'Gắn lại vào khung',
  'layout.z.left': 'Cột trái', 'layout.z.right': 'Cột phải', 'layout.z.top': 'Dải trên', 'layout.z.bottom': 'Dải dưới', 'layout.z.float': 'Cửa sổ nổi',
  'layout.g.design': 'Thiết kế', 'layout.g.tools': 'Công cụ', 'layout.g.publish': 'Xuất bản', 'layout.g.other': 'Khác',
  'role.title': 'Vai trò', 'role.tip': 'Vai trò: VE quay video, UA làm quảng cáo, Dev chỉnh sâu', 'role.ve': 'VE', 'role.ua': 'UA', 'role.dev': 'Dev', 'role.pick': 'Chọn vai trò của bạn',
  'role.ask': 'Bạn dùng Studio để làm gì? Có thể đổi bất cứ lúc nào ở góc trên bên phải.', 'role.ve.name': 'VE · Video Editor', 'role.ve.desc': 'Quay creative: tập trung vào khung cảnh và video.',
  'role.ua.name': 'UA · User Acquisition', 'role.ua.desc': 'Dựng quảng cáo, chỉnh nền và âm thanh, xuất bản.', 'role.dev.name': 'Dev · Developer', 'role.dev.desc': 'Mọi thứ, gồm các bảng và tuỳ chọn kỹ thuật.',
  'layout.cmd.reset': 'Đặt lại bố cục', 'layout.cmd.max': 'Phóng to / thu nhỏ bảng đang chọn',
  'group.layout': 'Bảng',
});

registerStrings('en', {
  'layout.dragTab': 'Drag to move panel', 'layout.dropRight': 'Drop in right sidebar', 'layout.dropBottom': 'Drop in bottom bar',
  'layout.window': 'Window', 'layout.reset': 'Reset layout', 'layout.restore': 'Restore',
  'layout.float': 'Pop out as a floating window', 'layout.detach': 'Open in its own window (can leave the browser)', 'layout.maximise': 'Maximise (Esc to restore)', 'layout.hide': 'Hide panel', 'layout.dockBack': 'Dock back into the layout',
  'layout.z.left': 'Left column', 'layout.z.right': 'Right column', 'layout.z.top': 'Top band', 'layout.z.bottom': 'Bottom band', 'layout.z.float': 'Floating window',
  'layout.g.design': 'Design', 'layout.g.tools': 'Tools', 'layout.g.publish': 'Publish', 'layout.g.other': 'Other',
  'role.title': 'Role', 'role.tip': 'Role: VE records video, UA builds the ad, Dev tunes everything', 'role.ve': 'VE', 'role.ua': 'UA', 'role.dev': 'Dev', 'role.pick': 'Pick your role',
  'role.ask': 'What do you use the Studio for? You can change it any time at the top right.', 'role.ve.name': 'VE · Video Editor', 'role.ve.desc': 'Record creatives: focus on the scene and the video.',
  'role.ua.name': 'UA · User Acquisition', 'role.ua.desc': 'Build the ad, set the background and sound, publish.', 'role.dev.name': 'Dev · Developer', 'role.dev.desc': 'Everything, the technical panels and options too.',
  'layout.cmd.reset': 'Reset the layout', 'layout.cmd.max': 'Maximise / restore the focused panel',
  'group.layout': 'Panels',
});
