# Studio Core

Bộ khung dùng chung để dựng **một tool Three.js offline xếp màn chơi + xuất playable ad cho 15 network** cho một game mới. Studio Core là phần của Gold Grinder Studio không biết gì về game; game mới chỉ viết phần riêng của nó và cắm vào `GameAdapter`.

## 1. Studio Core có gì

- Shell của editor (Preact): registry, i18n vi/en, lưu tự động IndexedDB, undo/redo, command palette, UI kit, level browser, viewport cơ bản (pan/zoom/fit, playtest qua `GameAdapter.createRenderer`).
- Exporter + 15 network profile + adapter + mock + validator; module Publish (chọn network, preflight, đo dung lượng, xuất zip).
- Build ra **một file HTML** (`dist/<Name>.html`) và runtime playable một IIFE (three.js tree-shake).
- Harness test (Playwright + SwiftShader), các suite chung, release gate (`tools/release.mjs`).
- `src/game/`: game khởi đầu chạy được (đồng hồ thắng sau 6 giây, 3 màn mẫu) để thấy toàn bộ pipeline chạy trước khi viết game thật.

## 2. Cấu trúc thư mục

`build/` build + export CLI · `src/app/` editor (core, shell, ui, viewport, modules/publish) · `src/export/` exporter · `src/playable/` runtime trong quảng cáo · `src/engine/bank*.js` AssetBank · `src/shared/game-adapter.mjs` hợp đồng với game · `src/game/` **game của bạn** · `src/game-mock/` game giả cho test · `data/` dữ liệu game · `pipeline/` test export/networks · `tools/` harness, test, release · `specs/` spec từng tính năng · `docs/`.

## 3. Bắt đầu nhanh

```
npm ci
node build/build.mjs            # dist/StudioCore.html
node tools/test_all.mjs --fast --jobs 2  # các suite chung (--jobs 2: chạy song song 2 suite, bản đầy đủ 466 s -> 286 s)
node build/export-cli.mjs --all --out dist/matrix
```

## 4. Tạo game mới

```
node tools/new_game.mjs my-game "My Game" --out ../my-game
```

Lệnh này copy cây mã, đổi tên (file `MyGame.html`, khóa lưu trữ, đuôi `.mygameproj`, tiêu đề) và ghi `studio.config.json`. Sau đó thay `src/game/*` và `data/` bằng game của bạn. Từng bước: `docs/NEW_GAME.md`.

## 5. GameAdapter

Năm thành viên bắt buộc: `compileLevel`, `createSim` (bước cố định 0.02 s, RNG có seed), `createRenderer`, `assetManifest`, và tối thiểu `levelName`/`levelId`. Tùy chọn: `validateLevel`, `parseLevel`, `serializeLevel`, `defaultSettings`, `settingsSchema`, `adPreset`, `createPlayable`, `thumbnail`, `hudStrings`, `docPaths`. Chi tiết: header của `src/shared/game-adapter.mjs` và `docs/EDITOR_CONTRACT.md` mục 7.

## 6. Dữ liệu

`data/levels/<id>.json` là màn chơi (Core coi là JSON mờ, game tự định nghĩa; starter dùng `{StageId, DraftName, Grid, Items, Lanes}`). Mọi file khác trong `data/` được đóng vào tool; `assetManifest` quyết định file nào vào từng playable (phần còn lại bị cắt).

## 7. Xuất playable

15 profile: generic, mraid, applovin, unity, ironsource, mintegral (+zip), vungle, liftoff, facebook (+html), google, tiktok, moloco, inmobi. Chỉ kiểm bằng mock viết từ tài liệu mạng; muốn chắc chắn phải thử bằng công cụ preview của từng network (xem `docs/NETWORKS.md`). Link store trong `src/export/presets.js` là placeholder: đổi theo game.

## 8. Test và release

`tools/test_all.mjs` (tự tìm `tools/tests/*_test.mjs`), làn `tools/heavy.sh` cho job nặng, `tools/release.mjs all` ra thư mục `release/`. Quy trình theo tầng: skill `playable-studio-test-suite`.

## 9. Giới hạn

Editor của Core chưa có công cụ sắp xếp riêng của game (chọn/kéo/vẽ đối tượng, inspector, phân tích độ khó, generator): đó là các module game tự thêm vào `src/app/modules/` (bản tham chiếu: Gold Grinder Studio). Chỉ chạy thử trên Chromium + SwiftShader.

## 10. English summary

Studio Core is the game-agnostic part of Gold Grinder Studio: an offline Three.js stage studio shell plus a playable-ad exporter for 15 networks, behind one seam (`GameAdapter`). `src/game/` holds a runnable starter game; run `node tools/new_game.mjs <id> "<Name>"` to start a project and replace `src/game/` and `data/`. See `docs/NEW_GAME.md`. Network profiles are verified against mocks only.
