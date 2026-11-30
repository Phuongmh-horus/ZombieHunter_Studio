# Nền Studio Core và ngoại lệ "thiếu submodule" (ghi ngày 2026-11-30)

## 1. Vấn đề

Template yêu cầu hai submodule: `OtherProject/StudioCore_source` (`github.com/QuangVuHR/StudioCore_source`) và `OtherProject/SKILLs` (`github.com/vquang31/SKILLs`). Ngày 2026-11-30, `git ls-remote` cả hai đều trả **"Repository not found"** (kho riêng tư hoặc đã gỡ). Người dùng đã duyệt việc kéo submodule nếu truy cập được; không truy cập được nên ta **không có** upstream.

Hệ quả đã đo (chạy `node --test template-project/tests/*.test.mjs`):

| | Kết quả |
|---|---|
| Template nguyên bản (bản sao sạch trong `/tmp`, cùng `node_modules`) | 45/52 pass, **7 fail** |
| Dự án của ta sau `init:studio` | 45/52 pass, **cùng 7 test fail** |

Bảy test fail đều do thiếu thư mục `OtherProject/*` (ENOENT hoặc `DELIVERY_INVENTORY_MISMATCH`), không do thay đổi của ta:
`inventory matches the pinned hashes`, `validates, builds, and exports through real Pipeline v1 handlers`, `invalid opaque payload fails closed`, `asset preflight missing asset fails closed`, `project persistence is inherited unchanged`, `generic validator and schema retain canonical Core rules`, `derived product keeps StudioCore implementation files byte-identical`.

Ba test trong số đó chạy cả Pipeline v1 (Stage 0–11) nên **lệnh `npm run pipeline` của template không chạy trọn được** ở checkout này (dừng ở Stage 7). Quy trình build/xuất thật của ta dùng trực tiếp `template-project/studio/build/*` (đã chạy được, xem mục 3), và các cổng Human Gate vẫn tuân thủ bằng tay.

Ta **không sửa, không bỏ, không hạ ngưỡng** bất kỳ test nào của template (quy tắc chống gian lận của `AGENTS.md`). Bảy test đó vẫn đỏ cho đến khi có upstream.

## 2. Bằng chứng thay thế đã có

Tệp `template-project/template-project.inventory.json` ghim sha256 của 7 tệp lõi upstream. Đối chiếu với `template-project/studio/` của ta:

| Tệp | Kết quả |
|---|---|
| `src/shared/game-adapter.mjs` | khớp sha256 đã ghim |
| `src/app/core/editor.js` | khớp |
| `src/app/viewport/core.js` | khớp |
| `src/playable/entry.js` | khớp |
| `src/export/exporter.js` | khớp |
| `build/export-cli.mjs` | khớp |
| `build/runtime.mjs` | khớp |

Tức là 7 tệp lõi này giống từng byte với bản upstream mà template đã ghim (bằng chứng băm, không phải so trực tiếp với upstream). Zip `StudioCore_source.zip` trong Downloads và thư mục `References/StudioCore-sources` là bản **cũ hơn** (6/7 tệp khác), không dùng làm nền.

Skill: bộ skill thật đang cài tại `~/.claude/skills/` (không phải submodule); nội dung có thể khác bản pinned trong inventory (chưa so sánh hash).

## 3. Công cụ chống lệch lõi của dự án (thay cho test kế thừa không chạy được)

- `template-project/studio/core-baseline.json`: sha256 của **89 tệp lõi** (`build/`, `src/app/{core,shell,ui,viewport}`, `src/export`, `src/playable`, `src/engine`, `src/shared`), ghi **sau** `init:studio`.
- `template-project/studio/core-deviations.json`: mỗi tệp lõi bị sửa phải có lý do (≥10 ký tự). Hiện có **2 mục** (ngày 2026-11-30), cả hai chỉ để tên studio hiện đúng là "Zombie Hunter":
  - `build/build.mjs`: `<title>` và `<noscript>` lấy tên hiển thị từ `studio.config.json` (trước đó cứng `Template Project`).
  - `src/export/matrix.js`: dòng đầu `README.txt` của gói xuất-tất-cả ghi "Zombie Hunter" thay cho chữ cứng "Template Project".
  Cả hai nằm **ngoài** 7 tệp mà template ghim hash (mục 2), nên 7 tệp đó vẫn giống từng byte (đã chạy lại sau khi sửa). Hai tệp này thì khác upstream; vì không có upstream nên không thể báo cáo upstream, chỉ ghi ở đây.
- `tools/core-baseline.mjs` (`--write` để ghi lại, không tham số để so) và `tools/tests/core_drift_test.mjs` (tự được `test_all` nhận). Đã thử âm tính: thêm một dòng vào `game-adapter.mjs` thì test **fail** và liệt kê tệp; khôi phục thì xanh.
- `init:studio` đã sửa các tệp **ngoài** lõi để đổi tiền tố lưu trữ `templateproject.*` → `zombie_hunter.*` (22 tệp: `core/role.js`, `core/uimode.js`, module `autotest/playtest/publish/scene/tour/videoeditor`, `shell/layout/store.js` và một số test UI). Đây là thao tác chính thức của initializer, không phải sửa tay. Lưu ý `src/app/core/*` và `src/app/shell/layout/store.js` nằm trong phạm vi baseline, và baseline được ghi sau bước này.

Quy tắc sửa: chỉ sửa trong `src/game/*`, adapter, module mới trong `src/app/modules/*`, dữ liệu và cấu hình. Muốn sửa tệp lõi phải (a) ghi lý do vào `core-deviations.json`, (b) nêu trong báo cáo task. Cần sửa viewport để bỏ giả định lưới (xem quyết định số 4) thì sẽ làm theo cách này.

## 4. Thay đổi cấu hình đã làm khi bootstrap

- Tên studio là **"Zombie Hunter"** (id `zombie-hunter`, `flat` `zombie_hunter` giữ nguyên, `pascal` `ZombieHunter`). File build: `dist/ZombieHunter.html`.
- `template-project/studio/package.json`: `build` và `test:shell` dùng `dist/ZombieHunter.html` (mặc định cứng `TemplateProject.html` trong `build/build.mjs` giữ nguyên, truyền qua `--out`); sửa `description`.
- `template-project/studio/tools/release.mjs`: thêm `core-baseline.json`, `core-deviations.json` vào `SHIP_FILES` (danh sách cho phép ở gốc studio). `REQUIRED` của release gate vẫn ghi tên `TemplateProject.html`: sẽ đổi ở T13 khi đóng gói.
- Không `git submodule add` (không có upstream để trỏ). `OtherProject/` được tạo bằng **bản sao** từ thư mục người dùng chỉ định (mục 6).

## 5. Hai suite lỗi của bộ `test_all --fast` là lỗi kế thừa từ template (đã chạy cùng lệnh trên bản template sạch trong `/tmp`)

| Suite | Trên template sạch | Trên dự án này | Nguyên nhân |
|---|---|---|---|
| `tour-ui` | 30/31 (`a second visit: no tour` FAIL) | 30/31 | lỗi sẵn có của module Tour, chưa điều tra |
| `release` | FAIL (thiếu `README.md`, `NOTES.md` ở gốc studio) | FAIL cùng lý do | release gate đòi tài liệu ở gốc studio; sẽ có khi viết `README.md` tiếng Việt ở T13 |

Ta chưa sửa hai suite này để tránh làm xanh giả; chúng được ghi lại để không bị nhầm là hồi quy do ta.

Ghi chú chạy lại (cùng ngày, cùng máy): `autotest-ui` cũng từng đỏ 33/34 trong một lần `test_all --fast` (và 33/34 trên template sạch), rồi **34/34** khi chạy lại riêng, nên là suite chập chờn; suite nào đỏ cần chạy lại riêng trước khi kết luận. Kết quả một lần `test_all --fast --jobs 3`: 54/56 suite pass trong 245 s (hai suite đỏ: `release` và `autotest-ui` chập chờn).

## 6. Thư mục `References/` của template (người dùng chỉ ra sau khi T0 chạy; mục 1–2 viết trước khi biết)

Người dùng báo `StudioCore_source` và skill nằm ở `/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main/References/{StudioCore_source,skills}`. Lần bootstrap đầu có chép thư mục này nhưng tôi đã xóa vì tưởng là bản thừa; đã chép lại vào `OtherProject/` (bản sao thường, xem `OtherProject/README.md`).

Đối chiếu với hash đã ghim trong `template-project.inventory.json`:

| Hạng mục | Kết quả |
|---|---|
| `StudioCore_source`: 7 tệp lõi | **chỉ `src/app/core/editor.js` khớp**; 6 tệp khác (`game-adapter.mjs`, `viewport/core.js`, `playable/entry.js`, `export/exporter.js`, `export-cli.mjs`, `runtime.mjs`) khác hash đã ghim |
| 4 skill ghim hash | khớp 1/4 (`threejs-procedural-character-anim`); `unity-to-playable-studio`, `playable-studio-test-suite`, `playable-ad-network-export` khác hash |
| Skill có trong thư mục | **16 skill**, trong đó có mấy skill chưa dùng ở giai đoạn 1 (`unity-asset-extract`, `web-asset-normalize`, `playable-studio-pipeline`, `studio-ui-editor`, `studio-scene-game-windows`, `playable-studio-fx-lab`, `playable-studio-audio-lab`, `playable-studio-optimize-lab`); đang được phân tích ở `docs/analysis/06_SKILLS_REFERENCES.md` |

Nghĩa là thư mục này là một **phiên bản khác** của Core/skill so với bản mà template ghim (và so với `template-project/studio`, vốn khớp bản ghim). Kết quả chạy lại `node --test template-project/tests/*.test.mjs` sau khi chép vào `OtherProject/`: **44/52 pass, 8 fail** (trước đó 45/52, 7 fail):

- Test kế thừa nay đọc được upstream nhưng fail ở nội dung: `src/app/viewport/core.js` khác byte với bản trong `template-project/studio`.
- Test hash của inventory vẫn fail (3/4 skill + 6/7 lõi khác hash).
- Test pipeline Stage 7 vẫn dừng vì kiểm kê giao hàng không khớp.
- Test mới đỏ: `outer TemplateProject builds the inherited StudioCore editor` mong `<title>` có "Template Project", trong khi studio nay dùng tên hiển thị "Zombie Hunter" (đổi tên theo yêu cầu người dùng, ghi ở `core-deviations.json`). Test này không được sửa; cần người dùng biết đây là hệ quả của việc đổi tên.

Câu hỏi còn mở cho người dùng: có bản `StudioCore_source` mới hơn (khớp hash đã ghim) không, hay chấp nhận rằng `template-project/studio` là nền và `OtherProject/StudioCore_source` chỉ là tham chiếu cũ? Cho đến khi có câu trả lời, nền là `template-project/studio` (khớp hash ghim) và công cụ chống lệch ở mục 3 là cơ chế kiểm soát.
