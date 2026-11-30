---
name: studio-scene-game-windows
description: "Thêm 2 window kiểu Unity vào studio/level editor web (Three.js): Scene view camera tự do (orbit, pan, zoom, bay WASD, F frame, chuyển 2D top-down / 3D) và Game view chạy runtime thật qua camera game; camera game chỉnh được (projection, vị trí, góc, FOV, ortho size), lưu trong settings và dùng chung cho export. Dùng khi: cần camera scene như Unity, nhiều góc camera cho game, cửa sổ preview game, căn camera theo scene view, chuyển toạ độ camera Unity sang three.js."
---

# Scene window + Game window kiểu Unity cho studio Three.js

Tách ra từ tính năng đã ship trong studio Jelly Cat Sort (playable ad port từ Unity). Mọi thứ game-specific đã được bỏ.
Phần dùng lại được nằm trong `scripts/`. Phần gắn vào UI (panel, HUD, undo) phụ thuộc framework của từng studio,
nên SKILL này chỉ mô tả cách gắn, không kèm code.

## Bộ file

| File | Vai trò |
| :-- | :-- |
| `scripts/unity-camera.mjs` | `applyUnityCamera`, `unityCameraOf` (Unity ↔ three), `resolveGameCamera` (override ← camera level ← default, có kiểm tra giá trị), `fitGameCamera` (aspect, ortho/persp) |
| `scripts/scene-view.mjs` | `createSceneView(...)`: canvas WebGL riêng đè lên viewport, camera orbit/pan/zoom/fly, gizmo frustum của camera game, `frame()`, `lookThroughGame()`, `dispose()` |
| `tests/unity-camera.test.mjs` | 5 test: resolver, hướng nhìn mặc định, round-trip Unity→three→Unity, ortho theo aspect |

Yêu cầu Node ≥ 20.9 và `three` (peer dependency, lấy theo dự án đích). Chạy test: copy thư mục vào dự án có `three`, rồi chạy `node --test tests/`.
Nếu thư mục skill đứng riêng, tạo junction `node_modules` trỏ tới `node_modules` của dự án, hoặc chạy `npm i three`.

## 1. Kiến trúc (giữ đúng 4 ý này)

1. **Scene window = viewport của editor.** Có nút chuyển `2D | 3D`:
   - `2D`: giữ nguyên view edit top-down sẵn có cùng các công cụ chọn/kéo. Không viết lại.
   - `3D`: `createSceneView` đè một canvas lên host viewport (`position:absolute; inset:0; z-index:2`).
   Canvas này có scene riêng. Renderer game dựng nội dung level trong scene đó ở **mode `'scene'`**.
   Tắt 3D thì `dispose()`, editor 2D bên dưới chạy tiếp.
2. **Game window = runtime thật, không phải render giả.** Panel nổi chạy đúng class runtime mà bản export dùng (ví dụ `PlayableGame`).
   Runtime chạy trên **bản copy** của level + settings (`JSON.parse(JSON.stringify(...))`) và nhận tap thật.
   Khi level/settings đổi thì build lại sau debounce khoảng 400 ms. Có nút chọn aspect (9:16, 3:4, 16:9), phóng to/thu nhỏ, restart và đóng.
3. **Camera game là dữ liệu dự án**, ví dụ `settings.<game>.camera = { projection, pos, rot, size, fov }`, theo toạ độ Unity.
   Studio, Game window và file export đều đọc qua **một** resolver (`resolveGameCamera`), nên thấy gì xuất nấy (WYSIWYG).
   Override là partial: field nào không có hoặc sai thì lấy camera gốc của level. Nhờ vậy "Reset" chỉ là ghi `{}`.
4. **Panel Camera trong inspector** chỉnh override và có 3 nút:
   - *Căn theo Scene view*: `unityCameraOf(sceneView.camera)` → ghi `pos`, `rot`, `fov`, đồng thời đặt `projection: 'perspective'`.
   - *Nhìn qua camera game*: bật 3D, rồi gọi `sceneView.lookThroughGame()`.
   - *Mặc định*: ghi `{}`.

## 2. Các bước triển khai

1. **Renderer game có mode world-space không nền.** Thêm `mode: 'scene'` cho hàm tạo renderer. Ở mode này dựng board trong toạ độ thế giới
   (giống mode playable): bỏ xoay top-down của editor, **không** thêm background mesh bám camera. Renderer vẫn tạo camera game riêng
   (ortho hoặc perspective theo resolver) và expose nó ra (`view.camera`) để Scene view vẽ gizmo.
   Renderer cũng cần `setLevel`, `setSettings(s)` (gọi lại fitCamera), `resize(w, h)`, `update(dt)` và `dispose()`.
2. **Camera trong runtime/export** gọi `resolveGameCamera(settings.<game>.camera, levelCamera)`, rồi `applyUnityCamera`.
   Nếu cần aspect và kiểu chiếu thì dùng `fitGameCamera`. Giữ nguyên các hiệu ứng riêng (intro zoom, background cover)
   sau bước này, giống `fitCamera` của renderer gốc.
3. **Gắn Scene view** khi người dùng bật 3D:
   ```js
   const view = createGameRenderer({ THREE, scene, camera: null, bank, settings, mode: 'scene' });
   view.resize(1080 * aspect, 1080); await view.setLevel(compiled);   // camera game theo aspect màn hình game, không theo viewport
   sv = createSceneView({ THREE, host: viewportEl, scene, update: (dt) => view.update(dt), gameCamera: () => view.camera,
     clearColor: () => settings.background ?? 0x9cc8f2, skipInBounds: (o) => o.name === 'background' });
   sv.frame(true);   // lần đầu: khung level, nhìn theo hướng camera game
   ```
   - Level đổi: debounce khoảng 120 ms rồi `view.setLevel(...)`.
   - Settings đổi: nếu **projection đổi** (ortho ↔ perspective là hai class camera khác nhau) thì dispose view và dựng lại.
     Ngược lại chỉ cần `view.setSettings(s)`. `createSceneView` tự thay gizmo khi object camera game đổi.
4. **Game window**: mở panel → `new Runtime({ container, level: copy, settings: copy })`, gọi `await init()`, rồi `start()`.
   Dùng **bộ đếm `seq`**: mỗi lần build tăng `seq`. Sau `await` nếu `my !== seq.current` thì dispose và bỏ kết quả,
   vì sửa level nhanh sẽ gây race nhiều build chồng nhau. Dùng `ResizeObserver` để gọi `game.resize()`.
   Khi đóng panel: tăng `seq`, dispose game, gỡ listener.
5. **Panel Camera** (đặt trong inspector):
   - `Projection` dạng segmented (Ortho | Perspective).
   - `Position XYZ` và `Rotation XYZ` là number field. Nhãn X/Y/Z kéo được kiểu Unity: Shift ×10, Alt/Ctrl ×0.1.
   - Slider cho Tilt (rot X, 0..90), Yaw (rot Y, −180..180), `Ortho size` hoặc `FOV` tuỳ projection.
   - Ba nút ở mục 1.4 và một dòng gợi ý "toạ độ Unity, y lên, Euler độ".
6. **Một thao tác = một bước undo.** Kéo slider hoặc scrub sinh hàng chục patch. Bắt `pointerdown` ở capture phase trên panel và ghi lại độ dài
   undo stack. Khi `pointerup`: nếu mọi entry mới đều patch cùng target và cùng path thì gộp thành một (`first.after = last.after`, cắt stack).
   Đánh dấu entry trước đó là không coalesce, để thao tác mới không dính vào thao tác cũ.
7. **Command và phím tắt**: toggle Scene 3D, toggle Game window (ví dụ `Shift+G`). Hiện thanh `Scene: 2D|3D · [F] · [camera] | Game`
   ở góc viewport, và một dòng hint điều khiển khi đang ở 3D.
8. **Strings i18n** cho mọi nhãn/tooltip (vi + en).

## 3. Điều khiển Scene view (đã cài trong `scene-view.mjs`)

| Thao tác | Hành vi |
| :-- | :-- |
| Chuột phải kéo / Alt + chuột trái kéo | Orbit quanh target (pitch kẹp ±1.55 rad) |
| Chuột trái / giữa kéo | Pan. Một pixel bằng kích thước một pixel ở khoảng cách target, nên board dính theo con trỏ |
| Lăn chuột / Alt + chuột phải kéo | Zoom theo hàm mũ (`dist *= exp(k·delta)`, tối thiểu 1) |
| Giữ chuột phải + W A S D Q E | Bay. Tốc độ tỉ lệ `dist`, Shift ×3 |
| F | Frame level: `dist = bán kính bbox / tan(fov/2) × 1.05` |

## 4. Bẫy đã gặp (đừng lặp lại)

- **Đổi hệ toạ độ Unity → three:** mirror trục Z (`[x, y, -z]`). Quaternion đổi thành `(-x, -y, z, w)`, Euler Unity ứng với three order `'YXZ'`.
  Không cần xoay thêm 180°, vì Unity nhìn +z và sau mirror thành −z, đúng hướng nhìn của three. Nếu dự án đích map Unity theo cách khác
  (ví dụ mirror X), sửa `toThree` và công thức quaternion **cùng lúc**, rồi chạy lại test round-trip.
- **Test hồi quy "mặc định không đổi":** khi đưa camera vào settings, camera mặc định phải cho đúng transform cũ. Test 3 kiểm tra điều đó.
- **Gizmo frustum:** dùng `far` thật (1000 m) thì frustum khổng lồ che cả board. Clone camera game, kẹp `far` bằng khoảng cách tới target × 1.05.
- **Bounding box cho F:** loại background mesh (mesh cực lớn bám camera), nếu không F sẽ zoom ra vô cực.
- **Phím:** listener đặt ở **capture phase** trên `window`. Khi đang giữ chuột phải, WASDQE thuộc về scene: `preventDefault()` + `stopPropagation()`,
  để các phím tắt của editor (ví dụ C = carrier tool, D = duplicate) không chạy. Bỏ qua khi focus đang ở `INPUT/TEXTAREA/SELECT`.
  `pointerup` thì xoá tập phím đang giữ.
- **Canvas:** chặn `contextmenu`, wheel listener dùng `{ passive: false }`, gọi `setPointerCapture` trong `try` (event giả trong test sẽ ném lỗi), `touch-action:none`.
- **Camera game theo aspect của Game window, không theo viewport:** gọi `view.resize(1080 * gameAspect, 1080)`. Nếu không, gizmo trong Scene sẽ khác khung Game.
- **Dọn dẹp:** `dispose()` phải huỷ RAF, ResizeObserver, key listener, `WebGLRenderer`, helper/grid khỏi scene và DOM node.
  Bật/tắt 3D nhiều lần mà còn sót context WebGL thì trình duyệt sẽ mất context sau khoảng 16 lần.
- **Không sửa core engine:** đặt toàn bộ phần này trong module của game hoặc studio (HUD, panel, command qua registry của editor),
  không patch file core dùng chung.

## 5. Kiểm chứng trước khi bàn giao

1. `node --test tests/` của skill (đã copy vào dự án): 5/5 pass. Thêm test resolver và round-trip vào bộ test của dự án đích.
2. Mở studio:
   - 3D → F frame đúng level. Orbit, pan, zoom, bay mượt. Gizmo nằm đúng chỗ camera game.
   - Kéo Tilt hoặc FOV → Game window cập nhật sau khoảng 0,4 s.
   - "Căn theo Scene view" → Game window nhìn đúng góc của Scene view.
   - Ctrl+Z hoàn tác cả một lần kéo slider trong một bước.
3. Export rồi mở file: camera trùng với Game window. Bỏ override (Mặc định) → camera trở về camera của level.

## 6. Bản đã có sẵn trong StudioCore (nhánh `feature/g2-integration`)

Nếu dự án đích dùng StudioCore thì không cài lại bằng skill này: lấy module `scene` của Core (`src/app/modules/scene/`, tài liệu `docs/SCENE.md`, mục 4 là hợp đồng). Skill này vẫn đúng cho dự án không dùng StudioCore; các file trong `scripts/` **không** phải bản sao của Core.

- Khác skill: "2D" là ba mặt phẳng nhìn Front / Top / Side của cảnh 3D (không phải editor sprite); có Hierarchy, chọn bằng raycast và kéo khung, TransformControls (Q/W/E/R) có snap, mỗi lần kéo là một bước undo, thả vật từ thư viện qua `dropMime`.
- Game chỉ khai báo seam tùy chọn `GameAdapter.scene = { entries, transformEntry, sceneRenderer?, gizmos?, hierarchy?, settingsAffectsScene?, groundY?, dropMime?, drop? }` và renderer `mode: 'scene'`; không có seam thì module ẩn. Toán thuần (Unity ↔ three, điều hướng, frame, snap) nằm trong `scene_math.mjs`, test bằng node (`tools/tests/scene_math_test.mjs`); UI test là `tools/scene_ui_test.mjs`.
- Camera game là `Cam` của module Properties (`adapter.camera`); nút "Look through" / "Set camera from view" và công tắc Link nằm trong toolbar Scene.
- Phím Q/W/E/R/F xung đột với lệnh của Core (`w`, `f`): lệnh scene có `order: 1` và `when: sceneOn`, nên chỉ thắng khi Scene đang hiện; test `scene_ui_test` kiểm tra ai giữ phím nào.
- Mới chỉ chạy với game mock của Core, chưa với game thật.
