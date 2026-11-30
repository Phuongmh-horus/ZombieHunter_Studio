# Danh sách chức năng và tiến độ TemplateProject_v1

Cập nhật gần nhất: **13/11/2026** (GenericFeature 4 và contract danh tính Studio). Kiểm kê gốc ngày 09/11/2026 dùng baseline `6559086`; các kết quả cũ bên dưới được giữ làm lịch sử. Đây là theo dõi tiến độ, không phải tuyên bố sẵn sàng phát hành.

## Quy ước cập nhật

- **Có mã**: đã tìm thấy mã hoặc điểm đăng ký; chưa khẳng định hoạt động đầy đủ.
- **Đã kiểm tra**: chỉ áp dụng cho phạm vi test được nêu, không đồng nghĩa đã smoke giao diện hoặc kiểm duyệt mạng.
- **Một phần / phụ thuộc**: có nền tảng nhưng cần adapter, dữ liệu hoặc bước tích hợp khác.
- **Chặn / chưa xác nhận**: thiếu bằng chứng, có lỗi hoặc đang chờ kiểm duyệt.

Khi cập nhật, ghi lại trạng thái từng dòng, ngày, lệnh hoặc bằng chứng, giới hạn và việc còn lại. Không tự gán phần trăm hoàn thành. Các đường dẫn bên dưới tính từ gốc repository. Các tài liệu handoff cũ là bằng chứng lịch sử, cần đối chiếu mã và test hiện hành.

## Studio và runtime

Các module trong bảng có mã đăng ký trong `template-project/studio/src/app/modules/`. Có mã không đảm bảo module hiển thị với mọi role, level hoặc adapter.

| ID | Chức năng | Tiến độ và giới hạn | Nguồn / bằng chứng | Việc còn lại |
|---|---|---|---|---|
| ST-01 | Editor shell, registry, layout, role, i18n, lưu và undo/redo | Có mã; test registry đã pass. | `studio/src/app/core/`, `studio/src/app/shell/`, `studio/docs/LAYOUT.md` | Smoke tương tác, lưu/khôi phục và role. |
| ST-02 | Viewport, render level và playtest | Có mã; phụ thuộc GameAdapter; chưa xác nhận browser kỳ này. | `studio/src/app/viewport/`, `studio/docs/EDITOR_CONTRACT.md` | Kiểm tra tương tác với game thật. |
| ST-03 | Properties: stage, background, audio, camera | Có mã; một số phần phụ thuộc hook của adapter. | `studio/src/app/modules/properties/`, `studio/docs/PROPERTIES.md` | Smoke UI và kiểm tra hook với game thật. |
| ST-04 | Playtest: panel, popup, event log và settings | Có mã; cần level và adapter tương thích. | `studio/src/app/modules/playtest/`, `studio/docs/PLAYTEST.md` | Smoke panel, popup và đồng bộ với game thật. |
| ST-05 | UI Editor và tài liệu UI | Có mã; test UI document pass; browser/runtime chưa xác nhận kỳ này. | `studio/src/app/modules/uiedit/`, `studio/src/shared/ui/`, `studio/docs/UI_EDITOR.md` | Thử tạo, lưu, xuất và hiển thị UI trong playable. |
| ST-06 | Scene Editor 2D/3D, hierarchy, gizmo | Có mã; test toán scene pass. Module ẩn nếu adapter thiếu hook `scene`; starter không khai báo hook này. | `studio/src/app/modules/scene/`, `studio/docs/SCENE.md` | Tích hợp adapter có scene; smoke selection, transform và camera. |
| ST-07 | Assets: chất lượng ảnh và âm thanh | Có mã; phụ thuộc asset và khả năng browser. | `studio/src/app/modules/assets/`, `studio/docs/ASSETS.md` | Kiểm tra UI và đầu ra asset thực tế. |
| ST-08 | Model Lab: giảm độ chi tiết model | Có mã; nút ẩn nếu adapter không khai báo `modelOptimize`; starter không khai báo. | `studio/src/app/modules/modellab/index.js` | Tích hợp game có model, kiểm tra hình ảnh và export. |
| ST-09 | Profiler | Có mã; test logic profiler pass; đo thiết bị chưa xác nhận. | `studio/src/app/modules/profiler/`, `studio/docs/PROFILER.md` | Kiểm tra opt-in và báo cáo trên thiết bị. |
| ST-10 | Publish và export playable | Có mã; test publish pass, generic export local pass ở lượt trước; chưa có acceptance mạng. | `studio/src/app/modules/publish/`, `studio/build/export-cli.mjs`, `studio/docs/PUBLISH.md` | Kiểm tra từng profile và preview chính thức của mạng. |
| ST-11 | Tour / hướng dẫn | Có mã. | `studio/src/app/modules/tour/`, `studio/docs/TOUR.md` | Smoke các bước, role và điều kiện lần đầu mở. |
| ST-12 | Video Editor / Recorder: camera, con trỏ, MP4/WebM và thư mục xuất | Đã tích hợp GenericFeature 4 từ Core `10d45cd`, kèm sửa UI prefs `c2043fe`: quay từ popup, thư mục xuất ghi nhớ riêng theo Studio ID, HUD theo frame, đồng bộ CSS/font, sửa focus khi nhập tên. Smoke bản Output thật PASS: frame chỉ ở popup, video MP4 240x426 đọc được, không lỗi console. | `studio/src/app/modules/videoeditor/`, `studio/docs/VIDEOEDITOR.md`; cập nhật 13/11 bên dưới. | Chọn thư mục thật/quyền truy cập trên browser của người dùng; human playtest. |
| ST-13 | Auto Test / chấm độ khó | Có mã; test engine pass; phụ thuộc bot của game. Starter chỉ lưu bot và thắng theo đồng hồ, không chứng minh độ khó game thật. | `studio/src/app/modules/autotest/`, `studio/docs/AUTOTEST.md` | Tích hợp bot game thật; kiểm tra UI và tính hữu ích của điểm. |
| ST-14 | Các tên module `viewport`, `inspector`, `analysis`, `generator`, `workspace` trong builder | Không có `index.js` tương ứng dưới modules; builder thay bằng stub rỗng. Viewport/core hoặc chức năng tương tự vẫn có thể tồn tại nơi khác. | `studio/build/build.mjs` | Xác định module game-specific cần triển khai cho dự án cụ thể. |
| ST-15 | GameAdapter và starter game | Có mã; test adapter pass. Starter là mô phỏng mẫu. | `studio/src/shared/game-adapter.mjs`, `studio/src/game/index.js` | Tích hợp game, dữ liệu thực và các hook tùy chọn. |
| ST-16 | Build Studio HTML | Build thành công lượt trước, ra `Output/TemplateProject.html`, 2.085.660 byte; chưa chứng minh UI hoạt động. | `template-project/project.config.json`, `template-project/src/scripts/build.mjs` | Chạy browser smoke trên bản build hiện hành. Build trực tiếp trong `studio/` có mặc định riêng `studio/dist/`. |
| ST-17 | Network profiles | Có mã và tài liệu; chưa có bằng chứng acceptance chính thức. | `studio/docs/NETWORKS.md`, `studio/src/export/`, `studio/pipeline/networks/` | Kiểm tra bằng công cụ preview chính thức theo từng mạng. |

Trong bảng Studio, tiền tố `studio/` là viết tắt của `template-project/studio/`.

## Pipeline, công cụ và hợp đồng

| ID | Chức năng | Tiến độ và giới hạn | Nguồn / bằng chứng | Việc còn lại |
|---|---|---|---|---|
| PL-01 | Workflow manifest 12 stage và validator | Có schema/validator; test manifest 12/12 pass. Đây là mô hình workflow, chưa chứng minh toàn bộ stage chạy production. | `workflow/turn-gated-conduit.stage-manifest.json`, `workflow/validate-stage-manifest.mjs` | Xác nhận handler, evidence và human gate theo từng dự án. |
| PL-02 | Runner: dependency, retry, resume, state và evidence | Có mã và test; pipeline suite 34/35 pass, CLI tích hợp bị chặn bởi PL-08. | `pipeline/src/runner.mjs`, `state-manager.mjs`, `manifest-loader.mjs` | Giải quyết PL-08 và chạy lại suite. |
| PL-03 | Stage 7–9 TemplateProject: validate, build, export | Có handler và manifest riêng; integration hiện dừng tại Stage 7 bởi PL-08. Không đồng nhất với pipeline production 12 stage. | `template-project/src/pipeline/template-project-manifest.mjs`, `run-template-project.mjs` | Sau PL-08, chạy lại integration và xác nhận artifact, hash, đường dẫn Output. |
| PL-04 | Unity asset extraction | Có mã và test trong pipeline suite; chưa chứng minh bao phủ mọi Unity project. | `pipeline/src/asset-extractor.mjs`, `cli-asset-extractor.mjs`, `pipeline/tests/asset-extractor.test.mjs` | Thử dự án thực, kiểm tra dependency động và thủ công. |
| PL-05 | Nén WebP, metadata, asset preflight | Có mã; các test liên quan pass trong suite TemplateProject. | `template-project/studio/tools/convert-webp.mjs`, `template-project/src/asset-pipeline.mjs`, `preflight.mjs` | Đánh giá asset thực, chất lượng và ngân sách playable cuối. |
| PL-06 | Gameplay verification headless | Có mã và test các kịch bản; test liên quan pass. | `template-project/studio/tools/verify-gameplay.mjs`, `template-project/tests/gameplay-verification.test.mjs` | Cung cấp adapter/kịch bản thật; headless không thay Human Gate 2. |
| PL-07 | Self-correction, diff boundary và KPI | Có mã; test tương ứng pass trong pipeline suite. | `pipeline/src/self-correction.mjs`, `measure-kpi.mjs`, `pipeline/tests/` | Kiểm tra trên tác vụ thực trong ranh giới cho phép. |
| PL-08 | Toàn vẹn inventory / skill | **Đang chặn**: hash `playable-studio-test-suite` thực tế khác hash đã pin; Stage 7 dừng. | `template-project/src/project-context.mjs`, `template-project/template-project.inventory.json` | Đối chiếu phiên bản skill và quyết định đồng bộ hợp lệ; không sửa hash/test chỉ để có kết quả xanh. |
| PL-09 | CLI pipeline | Có mã; test CLI end-to-end fail do PL-08. | `pipeline/src/cli.mjs`, `pipeline/tests/cli.test.mjs` | Xử lý PL-08 rồi chạy lại và đối chiếu các tùy chọn CLI. |
| PL-10 | Production / network proof | Chưa xác nhận; local build, mock và candidate không phải official network acceptance. | `AGENTS.md`, `workflow/Workflow_v1.md`, `template-project/TEMPLATE_PROJECT_HANDOFF.md` | Hoàn thành các human gate, proof với game khác, review và bằng chứng mạng chính thức theo scope. |

## Bằng chứng kiểm tra ngày 09/11/2026

- `node --test template-project/tests/*.test.mjs`: **42/46 pass**. Inventory và ba integration test fail do `DELIVERY_INVENTORY_MISMATCH` của `playable-studio-test-suite`: expected `61aa487bbfd5601bf9b4686eaf5fb44fc4a289bb4d8ffab0b166c91403fd5ecd`, actual `c67cb8f14c0aadcab53a131fd83850aaf7dcd98c0e01bef64ab5a8ad78c81e2a`.
- `npm --prefix pipeline test`: **34/35 pass**; test CLI tích hợp dừng vì cùng mismatch. Các bước sau Stage 7 chưa được xác nhận bởi lần chạy này.
- Từ `template-project/studio`: `node --test tools/tests/adapter_test.mjs tools/tests/autotest_test.mjs tools/tests/scene_math_test.mjs tools/tests/ui_doc_test.mjs tools/tests/publish_test.mjs tools/tests/ve_test.mjs tools/tests/profiler_test.mjs tools/tests/registry_test.mjs`: **8/8 file test pass**. Đây là kiểm tra chọn lọc, không phải toàn bộ test Studio hay UI smoke.
- `node workflow/validate-stage-manifest.mjs` hợp lệ; `node workflow/tests/run-tests.mjs`: **12/12 pass**.
- Lượt trước cùng ngày: build Studio thành công, inheritance và build/export tests chọn lọc **6/6**. `npm run smoke:browser` không chạy được do thiếu Playwright Chromium. Không có bằng chứng smoke tương tác hoặc network acceptance mới.

## Ưu tiên theo dõi

1. **PL-08:** kiểm tra lineage/hash skill, xác định phiên bản đúng và đồng bộ theo quy trình; chạy lại hai suite.
2. Cấu hình browser test và chạy smoke bản Output; kiểm tra các module theo role và adapter thật.
3. Với game mục tiêu, tích hợp adapter, asset, scene/model hooks và bot nếu cần; chạy gameplay verification và Human Gate 2.
4. Kiểm tra export, kích thước playable và preview chính thức từng mạng; ghi evidence và trạng thái riêng cho từng mạng.

## Cập nhật 13/11/2026 — GenericFeature 4

- Core `10d45cd`: tích hợp Recorder từ popup, Output File > Path, HUD theo frame, chia sẻ CSS/font giữa cửa sổ và TextField giữ focus. Bổ sung namespace thư mục theo `studio.config.json.id`, cùng thông báo đúng khi ghi thư mục thất bại và tải xuống dự phòng.
- Core `c2043fe`: sửa hồi quy khóa UI prefs do lần đồng bộ persistence trước. Dùng `studio.config.json.flat + '.ui.v1'`, giữ đúng khóa branding của Core/Template. Test mới tái hiện lỗi trước sửa và PASS sau sửa.
- Template: kế thừa 4/4, toàn bộ tests cấp Template 47/47, pipeline 35/35, workflow 12/12 PASS; không đổi inventory hash vì các file lineage đã pin không thay đổi.
- Browser Template: Recorder 86/86, PlayTest 54/54, cửa sổ riêng 13/13; sau sửa UI prefs, Properties 52/52, Assets 33/33, UI Editor 34/34, Scene 94/94 PASS. Assertions được giữ nguyên.
- Bộ Studio Template có 54 suites: lượt tổng đầu đạt 50/54, bốn lỗi đều do khóa ngôn ngữ UI nêu trên. Sau sửa, chạy lại `properties-ui,assets-ui,uiedit-ui` đạt 3/3 và `scene-ui` đạt 1/1; các suite còn lại của lượt tổng PASS. Không ghi nhận đây là một lần chạy tổng 54/54 duy nhất.
- Core `test_all --fast`: 52/53 suites PASS; `release` FAIL vì thư mục `.claude` có sẵn nằm ngoài layout. Test namespace thư mục mới chạy riêng PASS. Release check trên Template PASS 73/73.
- Output được rebuild; smoke chính file `Output/TemplateProject.html` PASS: UI prefs tiếng Anh đúng, PlayTest chỉ có trong popup vẫn quay được, hủy picker chuyển sang download, MP4 240x426 đọc được. Evidence cục bộ: `D:/Horus/Projects/StudioCore_source/scratch/generic4-output-smoke.json` và ảnh cùng prefix.
- Picker/handle trong test được giả lập; chưa xác nhận thao tác chọn thư mục thật, quyền truy cập OS, human playtest hay network acceptance. Output có thay đổi từ trước task nên được backup tại `template-project/studio/scratch/generic4-before/` và giữ ngoài commit source.

## Contract danh tính Studio v1 — 13/11/2026

- Core `4694845`: schema/validator, phân biệt `core` / `template` / `product`, bắt buộc ID và prefix riêng cho sản phẩm; guard chạy trước khi builder ghi output. Nguồn danh tính chính là `studio.config.json`; pipeline `projectId` và package name là projection được kiểm tra.
- Template có lệnh `npm run init:studio -- --id <id> --name "<display name>"` trong `template-project/` của bản clone. Lệnh đồng bộ config/prefix UI, giữ gameplay/assets; từ chối đổi ID/flat của product đã thiết lập. AGENTS.md yêu cầu khởi tạo trước authoring khi đã được phép triển khai.
- Contract chi tiết: [workflow/STUDIO_IDENTITY_CONTRACT.md](workflow/STUDIO_IDENTITY_CONTRACT.md). Cấu hình cũ thiếu version/kind cần tiếp nhận contract rõ ràng; bản clone tự giữ `kind: template` vẫn khai báo mình là Template, không thể suy ra ý định tạo sản phẩm từ cấu hình giống hệt. Không có registry kiểm tra mọi repository toàn cục.
- Kiểm tra: contract Core 7/7, build support 9/9; Template 52/52, pipeline 35/35, workflow 12/12 PASS. Studio focused suites `studio_identity,build,persist,recorder_outdir,strings` 5/5 PASS; validator và schema giữ nguyên byte của submodule.
- Proof bằng Studio sinh thật: build product hợp lệ PASS; ID mẫu, lệch pipeline ID và lệch package name đều bị từ chối, không thay HTML đang có. Evidence cục bộ `D:/Horus/Projects/StudioCore_source/scratch/identity-build-proof.json`.
- Output đã rebuild; browser boot và lưu project vào đúng namespace Template PASS, không lỗi console. Backup trước task: `template-project/studio/scratch/identity-contract-before/`. Không chạy lại toàn bộ browser suites vì thay đổi ở contract/Node build/setup; các kiểm tra liên quan được nêu riêng.
- Chưa sửa ID hoặc di chuyển dữ liệu của các game phái sinh hiện có. Nhận contract/rebuild và migration dữ liệu cũ là task riêng; initializer không tự nhận/xóa dữ liệu trình duyệt. Các contract gameplay/asset đã freeze và ngưỡng budget không thay đổi.
