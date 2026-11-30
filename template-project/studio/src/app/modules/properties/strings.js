// Properties module texts (vi + en): panel.properties, pr.*
import { registerStrings } from '../../core/i18n.js';

registerStrings('vi', {
  'panel.properties': 'Thuộc tính', 'pr.empty': 'Chưa có mục nào để chỉnh trong vai trò này.',
  'pr.stage.title': 'Màn chơi',
  'pr.bg.title': 'Nền', 'pr.bg.mode': 'Kiểu nền', 'pr.bg.m.default': 'Mặc định', 'pr.bg.m.image': 'Ảnh', 'pr.bg.m.color': 'Màu',
  'pr.bg.default.hint': 'Nền riêng của game, không ghi đè.', 'pr.bg.image': 'Ảnh nền', 'pr.bg.none': '— không có —', 'pr.bg.upload': 'Tải lên', 'pr.bg.replace': 'Đổi ảnh', 'pr.bg.custom': 'Ảnh tải lên · {kb} KB',
  'pr.bg.color': 'Màu nền', 'pr.bg.color.tip': 'Hiện khi không có ảnh hoặc qua phần trong suốt của ảnh', 'pr.bg.reset': 'Về nền mặc định',
  'pr.au.title': 'Âm thanh', 'pr.au.bgm': 'Nhạc nền', 'pr.au.bgm.tip': 'Tắt nhạc nền thì file nhạc bị bỏ khỏi bản xuất (nhẹ hơn).',
  'pr.au.import': 'Nhạc nền riêng', 'pr.au.import.tip': 'Tải lên một file âm thanh (tối đa 3 MB) thay cho nhạc nền của game; nằm trong settings.audio.bgmData.', 'pr.au.import.btn': 'Tải lên',
  'pr.au.import.big': '{name} lớn hơn 3 MB: chọn file nhỏ hơn.', 'pr.au.import.ok': 'Đã nạp {name} ({kb} KB)',
  'pr.au.master': 'Âm lượng chung', 'pr.au.bgmVol': 'Âm lượng nhạc nền', 'pr.au.sfxVol': 'Âm lượng hiệu ứng',
  'pr.au.sfx.title': 'Âm lượng từng hiệu ứng', 'pr.au.sfx.hint': 'Nhân với âm lượng riêng của hiệu ứng trong game.', 'pr.au.sfx.reset': 'Về mặc định',
  'pr.cam.title': 'Camera', 'pr.cam.proj': 'Phép chiếu', 'pr.cam.persp': 'Phối cảnh', 'pr.cam.ortho': 'Trực giao',
  'pr.cam.pos': 'Vị trí', 'pr.cam.pos.tip': 'Mét, theo trục Unity (Y hướng lên).', 'pr.cam.rot': 'Góc quay', 'pr.cam.rot.tip': 'Độ, góc Euler của Unity (quay Z, rồi X, rồi Y).',
  'pr.cam.fov': 'Góc nhìn (FOV)', 'pr.cam.size': 'Cỡ trực giao', 'pr.cam.size.tip': 'Nửa chiều cao khung nhìn, đơn vị mét.', 'pr.cam.clip': 'Gần / Xa', 'pr.cam.clip.tip': 'Mặt phẳng cắt gần và xa, mét.',
  'pr.cam.reset': 'Về camera mặc định của game', 'pr.cam.hint': 'Đổi phép chiếu thì khung nhìn dựng lại renderer của game.',
});
registerStrings('en', {
  'panel.properties': 'Properties', 'pr.empty': 'Nothing to edit for this role.',
  'pr.stage.title': 'Stage',
  'pr.bg.title': 'Background', 'pr.bg.mode': 'Background type', 'pr.bg.m.default': 'Default', 'pr.bg.m.image': 'Image', 'pr.bg.m.color': 'Colour',
  'pr.bg.default.hint': 'The game\'s own background, nothing overridden.', 'pr.bg.image': 'Background image', 'pr.bg.none': '— none —', 'pr.bg.upload': 'Upload', 'pr.bg.replace': 'Replace', 'pr.bg.custom': 'Uploaded image · {kb} KB',
  'pr.bg.color': 'Background colour', 'pr.bg.color.tip': 'Shows without an image or through its transparent parts', 'pr.bg.reset': 'Back to the default background',
  'pr.au.title': 'Audio', 'pr.au.bgm': 'Background music', 'pr.au.bgm.tip': 'With music off the music file is left out of the export (smaller).',
  'pr.au.import': 'Own music', 'pr.au.import.tip': 'Upload an audio file (3 MB at most) instead of the game\'s music; stored in settings.audio.bgmData.', 'pr.au.import.btn': 'Upload',
  'pr.au.import.big': '{name} is larger than 3 MB: pick a smaller file.', 'pr.au.import.ok': 'Loaded {name} ({kb} KB)',
  'pr.au.master': 'Master volume', 'pr.au.bgmVol': 'Music volume', 'pr.au.sfxVol': 'Effects volume',
  'pr.au.sfx.title': 'Volume per effect', 'pr.au.sfx.hint': 'Multiplied into the effect\'s own volume in the game.', 'pr.au.sfx.reset': 'Reset',
  'pr.cam.title': 'Camera', 'pr.cam.proj': 'Projection', 'pr.cam.persp': 'Perspective', 'pr.cam.ortho': 'Orthographic',
  'pr.cam.pos': 'Position', 'pr.cam.pos.tip': 'Metres, Unity axes (Y up).', 'pr.cam.rot': 'Rotation', 'pr.cam.rot.tip': 'Degrees, Unity Euler angles (Z, then X, then Y).',
  'pr.cam.fov': 'Field of view', 'pr.cam.size': 'Ortho size', 'pr.cam.size.tip': 'Half the height of the view, in metres.', 'pr.cam.clip': 'Near / Far', 'pr.cam.clip.tip': 'Near and far clipping planes, metres.',
  'pr.cam.reset': 'Back to the game\'s own camera', 'pr.cam.hint': 'Changing the projection makes the viewport build the game renderer again.',
});
