# 05 — Nền tảng Studio: Studio Core, template, hai studio anh em, skill

> Fork `studio-foundation`, ngày 2026-11-30. Chỉ đọc các thư mục tham chiếu; thử nghiệm chạy trong `/tmp/zh_scratch/studio-foundation`.
> Mỗi khẳng định gắn nhãn: **[ĐÃ CHẠY]** (lệnh tôi chạy hôm nay), **[ĐÃ ĐỌC]** (đọc từ tài liệu/mã, chưa chạy), **[GIẢ ĐỊNH]**.

## 0. Tóm tắt một trang

1. **Nên xuất phát từ `template-project/studio`** của repo template (Studio Core bản mới hơn zip trong Downloads; đã có role ve/ua/dev, UI Editor, Scene Editor, Video Editor/Recorder, Auto Test, Model Lab, Profiler, Tour, CTA tracking, Publish 15 mạng). Giữ cả khung `workflow/` + `pipeline/` + `Input/` của template để tuân thủ 12 stage và 2 Human Gate.
2. **Phần "kịch bản/preset sáng tạo" mà brief đòi KHÔNG có trong template**: nó nằm ở MobAttack_Studio và AgeEvolution_Studio (schema project có `events[]`, `effects`, `tutorial`, `hud`, `cta`, `endCard`, storyboard, variants, mẫu, wizard, role handoff, bản single-HTML). Đó là nguồn để **port**, không phải nền để copy nguyên.
3. **Điểm lệch kiến trúc quan trọng nhất**: template/Core giả định màn chơi là lưới (`Grid {Columns, Rows, CellSize}`) và studio chạy thuần `file://` (IndexedDB); hai studio anh em dùng **máy chủ cục bộ** + một bản `Single.html` 25–33 MB. Zombie shooter góc nhìn thứ nhất không phải lưới → phải quyết định ở Human Gate 1 (mục 6).
4. Môi trường đủ: node v26.13.1, npm 11.20.0, `/usr/bin/google-chrome`, 12 nhân/31 GB, mạng tới registry.npmjs.org có (HTTP 200), cache npm 821 MB. `npm ci` + build + shell test của template studio chạy được tại đây **[ĐÃ CHẠY]**.

## 1. Các nền đã tìm thấy

| Nền | Vị trí | Nội dung đã xác nhận |
|---|---|---|
| Studio Core (nguồn) | `References/StudioCore-sources` | `package.json` (deps: esbuild ^0.28.2, fflate, playwright-core ^1.63, preact, sharp ^0.35.5, three ^0.186.1), `src/app` (core, shell, ui, viewport, **chỉ module `publish`**), `src/export`, `src/playable`, 6 suite test (`adapter, build, publish, release, rng, strings`) |
| Studio Core (zip) | `/home/phuongmh/Downloads/StudioCore_source.zip` | 134 tệp, 1 194 632 B giải nén; cùng cấu trúc với thư mục trên; có `NOTES.md`, `specs/001-core-extract` |
| **Template studio** | `References/HTML_ToolPLA_TemplateProject_v1-main/template-project/studio` | **Core mới hơn** (FEATURE_PROGRESS ghi "Core 10d45cd"): thêm `src/app/modules/{assets,autotest,modellab,playtest,profiler,properties,publish,scene,tour,uiedit,videoeditor}`, `core/{role,roles.mjs,preview,uimode}`, `shared/{analytics,ui,modelopt,background}`, 29 tệp test, docs `ASSETS AUTOTEST LAYOUT PLAYTEST PROFILER PROJECT_STORAGE PROPERTIES SCENE SCHEMA_PANEL STUDIO_IDENTITY TOUR UI_EDITOR VIDEOEDITOR` |
| Template (khung) | `…/HTML_ToolPLA_TemplateProject_v1-main` | `AGENTS.md`, `WORKFLOW_SPECIFICATION_AND_ROLES.md`, `workflow/` (manifest 12 stage, schema), `pipeline/` (runner, self-correction, KPI), `template-project/` (init:studio, build/export scripts, tests 46), `Input/`, `_Docs/` |
| Submodule | `OtherProject/StudioCore_source`, `OtherProject/SKILLs`, `skills/` | **KHÔNG tồn tại trên đĩa** (`.gitmodules` trỏ `github.com/QuangVuHR/StudioCore_source` và `github.com/vquang31/SKILLs`). Hệ quả: `template-project/tests/studiocore-inheritance.test.mjs` (kiểm byte-identical với Core) không chạy được tại đây **[ĐÃ ĐỌC]** |
| MobAttack_Studio | `/mnt/DULIEU/Threejs/MobAttack_Studio` | studio hoàn chỉnh (2026-10-28), server `127.0.0.1:5190` **và** `dist/MobAttackStudio_Single.html` 32,6 MB |
| AgeEvolution_Studio | `/mnt/DULIEU/Threejs/AgeEvolution_Studio` | studio hoàn chỉnh, cùng khung, thêm vai trò Dev/UA/VE + bàn giao, `AgeEvolutionStudio.html` 25,1 MB |
| VFX converter | `References/convert_Vfx_ToThreejsTool` | "VFX Forge 3D": đọc prefab Unity ParticleSystem (+ `.mat`, `.meta`, texture) → layer chạy trên Three.js, xuất JSON/HTML/ZIP; giới hạn: không chạy shader tùy biến, không Custom Data, trail Ribbon |
| Ví dụ giao việc | `template/Input/Task/1/task0.md` | **Là task của game khác (FairShot)**, không phải Zombie Hunter; nhưng cho biết kỳ vọng của chủ template: giống game gốc 99%, Tutorial Editor, UI editor (font/size/rotation/scale/layer), CTA config, Preview Model 3D, tracking nhà mạng, export độc lập không editor/server, chụp ảnh kiểm tra trước bàn giao |

Hai studio anh em dùng chung bộ dependency: three ^0.186.1, preact ^10.29.8, esbuild ^0.25, sharp ^0.34, fflate ^0.8.3, **meshoptimizer ^1.3.0, mediabunny ^1.65.2, ffmpeg-static ^5.3.0, yaml, playwright-core ^1.56**. Template studio lệch: esbuild ^0.28.2, sharp ^0.35.5, meshoptimizer ^0.25.0 (khác major với anh em) → khi port mã phải chốt một bộ phiên bản.

## 2. Khuyến nghị nền xuất phát và lệnh bootstrap

**Khuyến nghị**: lấy toàn bộ khung template (`template-project/`, `workflow/`, `pipeline/`, `Input/`, `_Docs/`, `AGENTS.md`, các `.md` gốc) vào `ZombieHunter_Studio`, chạy `init:studio` để tách danh tính, rồi **port có chọn lọc** từ MobAttack/AgeEvolution vào `template-project/studio/src/game` + module mới. Không dùng zip Core trong Downloads (cũ hơn template: 4 tệp lõi khác nhau `persist.js`, `registry.js`, `main.jsx`, `exporter.js`, và thiếu `role.js/roles.mjs/preview.js/uimode.js` + 11 module).

Lệnh (chưa chạy trong repo đích vì `init:studio` chỉ chạy khi người dùng cho phép triển khai game phái sinh; **đã** chạy phần `npm ci` + build + test trong scratch):

```bash
T=/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main
cd /mnt/DULIEU/Threejs/ZombieHunter_Studio
cp -r $T/{template-project,workflow,pipeline,Input,_Docs,AGENTS.md,README.md,USER_GUIDE.md,WORKFLOW_SPECIFICATION_AND_ROLES.md,contract-freeze.json,.gitignore} .
git init
npm --prefix template-project run init:studio -- --id zombie-hunter --name "Zombie Hunter Studio"
cd template-project/studio && npm ci && node build/build.mjs --quiet
node tools/test_all.mjs --fast --jobs 2
```

Ghi chú: `studio.config.json` hiện `kind: "template"`, `id: "template-project"`, `projectExtension: "templateprojectproj"`; contract danh tính (`workflow/STUDIO_IDENTITY_CONTRACT.md`) cấm giữ id mẫu, vì namespace IndexedDB/localStorage (`templateproject.*`) sẽ dùng chung với template.

### Kiểm tra khả thi offline/tại chỗ **[ĐÃ CHẠY]**
| Kiểm tra | Kết quả |
|---|---|
| `curl -sI https://registry.npmjs.org/three` | HTTP/2 200 (có mạng) |
| Cache npm | `~/.npm/_cacache` 821 MB |
| `npm ci` zip Studio Core (scratch) | `added 14 packages in 1s`; cảnh báo `esbuild@0.28.2 postinstall` chưa được `allowScripts` (npm 11) nhưng esbuild vẫn chạy |
| `npm ci` template studio (scratch) | OK |
| `node build/build.mjs --quiet` template studio | OK, 0,8 s (có `.cache`), `dist/TemplateProject.html` **2 146 247 B**; FEATURE_PROGRESS ghi 2 085 660 B ở `Output/` (chưa đối chiếu nguyên nhân chênh 60 587 B) |
| `CHROME_PATH=/usr/bin/google-chrome node tools/studio_shell_test.mjs dist/TemplateProject.html` | **PASS 22/22, errors 0**: EN/VI UI render, zoom/pan, load stage 2–3, panel lõi đăng ký (`playtest, properties, publish, videoeditor, recorder, assets, ctatrack, autotest`), 60 mục command palette, 0 nhãn thiếu vi/en |
| Node | v26.13.1 (engines `>=20`) |
| Chưa chạy | `test_all.mjs` đầy đủ, xuất 15 mạng, e2e UI từng module |

## 3. Kiểm kê module hiện có ↔ yêu cầu của brief

Ký hiệu: **G** = generic (dùng nguyên), **A** = cần adapter/hook của game, **S** = riêng game.

### 3.1 Template studio (`template-project/studio`) — chỉ ĐÃ ĐỌC trừ ghi chú
| Yêu cầu brief | Có sẵn | G/A/S | Ghi chú |
|---|---|---|---|
| Viewport, playtest chung runtime với export | `app/viewport`, `modules/playtest`, `playable/host.js` (GenericPlayable) | A | Dùng `adapter.createRenderer` (chế độ `edit/playtest/playable`); giả định lưới (xem mục 5) |
| Inspector/Properties | `modules/properties` (stage, background, audio, camera, schema panel) | G+A | `SCHEMA_PANEL.md`: sinh form từ schema |
| Undo/redo, autosave, lưu/mở dự án | `core/editor.js`, `core/persist.js`, IndexedDB; `PROJECT_STORAGE.md` | G | Namespace theo `studio.config.json.id` |
| UI Editor (HUD: logo/icon/ảnh/chữ/font/size/rotation/scale/layer/responsive) | `modules/uiedit`, `shared/ui` | G | Tài liệu `UI_EDITOR.md`; "chưa xác nhận trong browser kỳ này" (FEATURE_PROGRESS ST-05) |
| Tutorial/Tour cho **người dùng studio** | `modules/tour` | G | Không phải Tutorial Editor của playable |
| Scene Editor 3D, hierarchy, gizmo, camera | `modules/scene` | A | Ẩn nếu adapter thiếu hook `scene` |
| Video Editor + Recorder (WebCodecs, MP4/WebM, 4K, âm thanh, nhiều camera VE) | `modules/videoeditor` (+ `recorder`) | A | Smoke bản Output PASS theo FEATURE_PROGRESS; cần `game.renderSize`, `audio.tap`, `adapter.camera` |
| Model Lab | `modules/modellab`, `shared/modelopt` | A | Ẩn nếu adapter thiếu `modelOptimize`; test `modelopt_test` |
| Audio/Texture | `modules/assets` (chất lượng ảnh + âm thanh) | A | Không có Audio Lab đầy đủ như skill `playable-studio-audio-optimization` |
| Profiler | `modules/profiler` + test | G | Đo thiết bị thật chưa xác nhận |
| Auto Test (bot 5 kiểu người chơi, điểm độ khó) | `modules/autotest` | A | Dùng `sim.setBot` hoặc `adapter.autoTest.play`; **starter không có bot thật** |
| Publish 15 mạng + preflight + đo dung lượng + preview + export-all zip | `modules/publish`, `export/*`, `build/export-cli.mjs` | G | Xem mục 4 |
| CTA tracking nhà mạng | panel `ctatrack`, `shared/analytics` | G | Có trong danh sách panel đăng ký khi chạy shell test |
| Role ve/ua/dev | `core/role.js`, `roles.mjs`; mỗi mục registry có `roles:[...]` | G | `ua` = chế độ basic; `ve`/`dev` = expert. **Không có** bàn giao/duyệt/khóa dữ liệu theo lớp như AgeEvolution |
| Preset kịch bản, sự kiện, storyboard, near-lose, surprise, end card flow | **KHÔNG CÓ** | S | Phải port/viết (mục 3.2, 5) |
| Test | 29 tệp `tools/tests/*_test.mjs` + e2e `tools/*_ui_test.mjs`, `test_all.mjs`, `heavy.sh`, `release.mjs` | G | Theo `playable-studio-test-suite` |

### 3.2 Phần MobAttack/AgeEvolution giải quyết sẵn và có thể port (ĐÃ ĐỌC danh mục/tài liệu; chưa chạy)

| Nhu cầu | Tệp nguồn (MobAttack_Studio trừ khi nói khác) | Cỡ | Ghi chú port |
|---|---|---:|---|
| Schema dự án kịch bản (v1): `stages`, `events[]`, `effects`, `tutorial`, `hud`, `cta`, `endCard`, `quality`, `locale`, validate/migrate/hash | `src/shared/project.mjs`, `resolve.mjs` (`resolveScenario`: playtest và export gọi cùng hàm), `check.mjs`, `generate.mjs` (wizard/concept) | 719 / 109 / 98 / 277 dòng | `EVENT_KINDS = text, camera, slowmo, vfx, audio, tutorial, cta, endcard, pause`; `EVENT_TRIGGERS = time, distance, stageStart, itemHit, skillGate, towerZone, towerDown, gate, end` **[ĐÃ CHẠY: import module in ra]**. Phải thay trigger theo Zombie (wave, kill count, hp thấp, hết đạn…) |
| Preset hiệu ứng + chọn "như game gốc" | `src/shared/effects.mjs`, `panels/Effects.jsx` | 59 / 233 | |
| Timeline sự kiện, storyboard, luồng kịch bản | `panels/EventTimeline.jsx`, `Storyboard.jsx`, `ScenarioFlow.jsx`, `ScenarioSettings.jsx` | 490 / 263 / 388 | |
| HUD & CTA lab, preset HUD, end card | `panels/HudLab.jsx`, `HudOptions`, `HudPresets`, `HudStage`, `EndCard.jsx`; `core/hud-defaults.js` | 1060 / – / – / – / 155 | Trùng một phần với `modules/uiedit` của template: chọn một |
| Mẫu kịch bản + thumbnail + tune bằng bot | `templates/*.json`, `build/templates.mjs`, `build/tune-templates.mjs`; AgeEvolution: `build/squad-presets.mjs` (239), `squad-templates.mjs` (41) | – | Cơ chế "preset dùng lại" đã có |
| Biến thể A/B + ID ổn định + manifest | `build/variants.mjs`, `panels/Variants.jsx` | 143 | |
| Quay video bằng Chrome ẩn + ffmpeg, replay tất định | `build/record.mjs`, `build/video.mjs`, `shared/video.mjs`, `panels/Record.jsx` + `record-*.jsx`; bản trong trình duyệt `src/studio/single/video-web.js` | 624 / 178 | Trùng chức năng với Recorder của template (WebCodecs); template chạy được trong file:// không cần ffmpeg |
| Model Lab / Texture Lab / Audio Lab / Optimize | `panels/ModelLab.jsx`, `TextureLab.jsx`, `AudioLab.jsx`, `Optimize.jsx`; `shared/model-opt*.mjs`; `build/audio-proc.mjs` | 367 / 419 / 408 / 482; 256+224+59 | `MODELOPT.md` ghi rõ lý do strict + `MAX_ERROR 0.02`, khóa biên vùng bone cho skin |
| Kiểm tra (check) minh bạch khác biệt với màn gốc | `panels/Check.jsx`, `shared/check.mjs` | 298 / 98 | |
| Vai trò Dev/UA/VE có bàn giao, khóa theo lớp dữ liệu, "thông số mở" | AgeEvolution: `src/shared/workflow.mjs` (291), `ua-layer.mjs` (69), `video-plan.mjs` (124), `core/roles.jsx`, `views/{RoleUi,Handoff,Workspace,Shell,Tour}.jsx`, `docs/ROLES.md` | ~800 | Skill `playable-studio-uiux-setup` §6 mô tả đúng mẫu này |
| Wizard / thư viện dự án / chọn level / nhập-xuất `.json` | `views/{Wizard,Library,LevelPicker,NewAd}.jsx` | – | |
| VFX Studio | AgeEvolution `views/VfxStudio.jsx`; MobAttack NOTES "VFX Studio" + `src/shared/vfx-lab.mjs` | – | + công cụ `References/convert_Vfx_ToThreejsTool` cho prefab ParticleSystem |
| **Single HTML**: một file mở bằng `file://`, dự án lưu IndexedDB/localStorage, export/đo/batch chạy trong trình duyệt | `tools/pack-studio.mjs`, `src/studio/single/{entry,virtual,export-web,jobs-web,assets-web,library-file}.js` | – | Tách mã studio vào gói nén, base85 + `DecompressionStream('deflate-raw')` → blob URL → `import()`; deterministic (sắp `entries` theo tên); AgeEvolution `OPT_SINGLE.md`: 19,56 → 14,50 MB (−25,9 %), mở 738 → 398 ms |
| Test | MobAttack `tools/tests/` ~35 suite (e2e: `single_html_e2e`, `single_persistence_e2e`, `publish_flow_e2e`, `samples_e2e`, `determinism_e2e`…); bảng nghiệm thu `docs/VERIFICATION.md` | – | Mẫu để viết `docs/VERIFICATION.md` của ta |

Điều anh em đã làm đúng và nên giữ làm chuẩn: bảng nghiệm thu có cột "Cách kiểm (lệnh)", "Kết quả PASS/PARTIAL/CHƯA KIỂM", môi trường; kiểm bản export bằng `file://` với mock mạng, 0 request ra ngoài; `rebuild_check.mjs` giải nén source zip → `npm ci` → so sha256.

## 4. 15 profile mạng quảng cáo (cả template lẫn Core: ids khớp, `networks.js` đều 765 dòng)

Nguồn: `docs/NETWORKS.md` (spec đọc 2026-10-02, tức đã cũ ~2 tháng — **phải xác minh lại trước khi cam kết**). Mọi profile **chỉ kiểm bằng mock**; chưa mạng nào chấp nhận thật. `tin cậy` là mức tin của riêng profile.

| id | Dạng tệp | Giới hạn (cơ sở) | CTA / SDK | Auto-redirect | Tin cậy | Công cụ preview chính thức |
|---|---|---|---|---|---|---|
| generic | 1 HTML | 5 MB (file) | `window.open(url)` | cho phép | high | – (QA/host) |
| mraid | 1 HTML | 5 MB | `mraid.open`, đợi `ready` | cấm | high | Kayzen Ad Viewer |
| applovin | 1 HTML | 5 MB | `mraid.open` + `ALPlayableAnalytics` (LOADING→…→ENDCARD_SHOWN), không CTA ở chạm đầu | cấm | high | AppLovin Playable Preview |
| unity | 1 HTML | 5 MB | `mraid.open`, đợi `viewableChange` | cấm | high | Unity Ad Testing app |
| ironsource | 1 HTML | 5 MB (khuyên 4 MB) | `dapi.openStoreUrl()` / `mraid.open` | cấm | **low** | Test Tool không đọc được (robots) |
| mintegral | 1 HTML | 5 MB | `window.install()`, `gameReady/gameStart/gameEnd/gameClose` | không khuyến khích | medium | Mindworks/Playturbo preview |
| mintegral_zip | zip `name/name.html` | 5 MB (zip) | như trên | không khuyến khích | **low** | như trên |
| vungle | zip (index.html ở gốc, phẳng) | 5 MB (giải nén) | `parent.postMessage('download'/'complete','*')`; cấm `vw/vh`, `location.reload` | cấm | medium | Liftoff Creative Verifier |
| liftoff | 1 HTML | 5 MB (khuyên **1 MB**) | `Liftoff.open()` / `mraid.open` | cấm | medium | – |
| facebook | zip | 5 MB (giải nén) | `FbPlayableAd.onCTAClick()` | không khuyến khích | **low** | Meta Ads Manager Playable Preview |
| facebook_html | 1 HTML | **2 MB** | như trên | không khuyến khích | **low** | như trên |
| google | zip (≤512 tệp) | 5 MB (zip) | `ExitApi.exit()` + `exitapi.js` literal trong `<head>` + meta `ad.orientation` | không khuyến khích | high | upload dialog Google Ads |
| tiktok | zip + `config.json` | 5 MB (zip) | `window.openAppStore()` + SDK ngoài bắt buộc (`playable-sdk.js`) | cấm | medium | preview Ads Manager (không nhảy store) |
| moloco | 1 HTML (không zip) | 5 MB | `FbPlayableAd.onCTAClick()`; cấm `XMLHttpRequest`, `mraid.js` | cấm | high | dashboard preview |
| inmobi | 1 HTML | 5 MB | `mraid.open`, đợi `viewableChange` | cấm | medium | – |

Hệ quả:
- Runtime Core cần **WebGL2**, Web Audio, `createImageBitmap`, `Blob/URL.createObjectURL`; build ES2019. Việc web-view từng mạng (đặc biệt Mintegral/Pangle bị đồn "ES5 only") chạy được hay không: **[GIẢ ĐỊNH]**.
- `facebook_html` (2 MB) và khuyến nghị `liftoff` (1 MB) khó đạt với 3D; MobAttack đạt AppLovin 2,46–2,99 MB và Meta "-light" 1,59–1,98 MB nhờ biến thể giảm chất lượng. Với brief "không hạ chất lượng, tối đa 5 MB": phải **ghi rõ** các profile vượt khuyến nghị thay vì âm thầm giảm.
- Ngoại lệ "không tải ngoài": chỉ `mraid.js` (host cung cấp), Google `exitapi.js`, TikTok `playable-sdk.js`. Validator của exporter đã có cờ cho `XMLHttpRequest`, `mraid.js` (Moloco/Facebook/TikTok), iframe (Google), `window.location`…
- Nhiều mạng cấm auto-redirect → tùy chọn "tự mở store" của kịch bản phải bị khóa theo profile (Publish tab đã chặn kiểu này).
- Link store: Core mặc định placeholder `play.google.com/store/apps/details?id=com.example.studiocore`, link iOS placeholder (cờ đỏ). Link thật cần quyết định (xem 04_SAMPLE_AD: sample dùng `com.cover.zombie.fire.shooter`).

## 5. Khoảng trống so với brief

| Brief | Hiện trạng nền | Việc phải làm |
|---|---|---|
| Màn chơi/kịch bản không phải lưới (FPS rail shooter) | Core giả định `Grid`; `docs/NEW_GAME.md §3`: "a game that is not grid based must change `src/app/viewport` and `src/app/core/editor.js` first". Template có `modules/scene` (hook `scene`) | Hoặc đi theo mô hình "scenario project" của anh em (không cần lưới: stage = đoạn gameplay + `events[]`), hoặc dùng hook `scene` của template. **Cần quyết định Human Gate 1.** Chưa xác minh viewport có chạy được khi bỏ lưới |
| Zero Core Drift (template AGENTS.md) vs nhu cầu sửa lõi | Submodule vắng; template studio đã khác zip Core; test inheritance không chạy | Chỉ sửa trong `src/game/*`, adapter, module mới, `project.config.json`; sửa lõi → báo upstream. Cần lấy lại submodule (có mạng) hoặc ghi rõ ngoại lệ |
| Preset kịch bản: góc camera, bố cục, nhịp, chuỗi sự kiện, tutorial, căng thẳng/near-lose, bất ngờ, hiệu ứng vui, chuyển end card/CTA; lưu thành preset dùng lại; ≥3 kịch bản | Không có trong template. Anh em có `events[]` + effects + storyboard + templates | Port schema/timeline, định nghĩa trigger/kind riêng cho Zombie (wave, kill, hp thấp, hết đạn, boss…); mọi biến đổi **chỉ qua tham số của cơ chế có thật**, không đổi luật |
| Studio mở thẳng bằng Chrome (`file://`) | Template: single HTML 2,1 MB, build OK. Anh em: server + Single 25–33 MB | Dùng pack-studio của anh em cho phần asset nặng; bản Single mất khả năng ghi đĩa trực tiếp (chỉ tải xuống / File System Access) |
| Playable xuất ra: không editor/server, không CDN | Exporter + runtime IIFE tree-shaken; `export_*` test file:// 0 request ngoài (MobAttack VERIFICATION #5) | Giữ; viết lại test cho game ta |
| Tối đa 5 MB mọi mạng | Runtime ~0,8–1,0 MB; pack asset base64/base85 (+25–33 %) | Phân tầng original/production/lite (skill `asset-size-and-build-time`); đo từng loại trước khi nén |
| Asset tương đương Unity (geometry, scale, pivot, material, skin, clip) có chứng cứ | Có công cụ: `pipeline/unity` của anh em (importer Unity→data, GUID map), `glbdrift`-kiểu diff, `MODELOPT` (strict, `MAX_ERROR`), contact sheet | Phải dựng oracle riêng cho zombie/vũ khí; xem 02_WWZ_ASSETS cho nguồn FBX và bộ đọc |
| Animation giống Unity | Skill `threejs-procedural-character-anim` chỉ cho IK/ragdoll/không phải clip FBX; clip converter DLC1/DLM1 của DieLoop có thể tái dùng (theo skill unity-to-playable-studio) | Dự kiến dùng clip chuyển đổi, không dùng IK trừ khi clip không tái tạo được |
| UI/UX chuyên nghiệp, người không code dùng được, chỉ giữ phần thiết yếu | Skill `playable-studio-uiux-setup`: 3 role, Less is More, quy tắc 80/20, cấm lộ key i18n, không `ResizeObserver` cho dock, undo chỉ commit khi thả chuột | Dùng làm checklist; mẫu cụ thể ở AgeEvolution `docs/ROLES.md`, `UX_REVIEW.md`, `UX_ADOPTION.md` |
| Tài liệu tiếng Việt | Anh em có `HUONG_DAN.md` có ảnh chụp thật; Core docs tiếng Anh | Viết `docs/HUONG_DAN.md` (ảnh chụp từ studio thật) |
| Đồng bộ asset | `Audio`: Audio Lab (skill + anh em `AudioLab.jsx`); `Texture`: `TextureLab.jsx` | Port; template chỉ có `modules/assets` |

## 6. Ràng buộc quy trình từ template và hệ quả cho dự án

- **Stage 0–1 rồi dừng ở Human Gate 1**: phải có `workflow/game-analysis-pack.json` (schema `workflow/game-analysis-pack.schema.json`, mẫu `…sample.json`): mỗi mục `provenance` ∈ {observed, inferred, assumption} + `confidence`; `confidence < 0.8` hoặc còn giả định → bắt buộc chờ duyệt (`humanReviewRequired`). Mẫu chứa `coreLoop`, `winCondition`, `loseCondition`, `ctaTrigger`, `interactionModel`, `assetInventorySummary.firstImpressionAssets`.
- **Human Gate 2 (Stage 6)**: người chơi thử ≥30 s trên trình duyệt (`npm run smoke:serve`), AI không tự đóng gói release.
- **Stage 9 tối đa `mock-pass`**; `network-verified`/`accepted` chỉ sau Stage 10. Trùng với yêu cầu của bạn: "SDK giả lập không có nghĩa là mạng duyệt".
- **Dung lượng**: chỉ ràng buộc "bản playable cuối < 5 000 000 B (thập phân)"; ngưỡng riêng của mạng vẫn có hiệu lực. `BUDGET`/`POLICY` vượt → báo người dùng, không tự cắt logic.
- **Cấm gian lận test**: không sửa test/ngưỡng để xanh; chỉ sửa trong `src/game/*`, `GameAdapterTemplate.mjs`, `project.config.json`, asset.
- Danh tính: chạy `init:studio` trước authoring; ID ổn định về sau.
- Lưu ý: `AGENTS.md` yêu cầu đọc `Input/Task/<n>/task.md` và hỏi lại nếu thiếu đường dẫn ⭐. Task của ta đang nằm trong hội thoại → nên chép thành `Input/Task/1/task.md` (thay task FairShot mẫu) và đặt ảnh tham chiếu vào `Input/Images/OriginalGame`.

## 7. Skill: những điều cần nhớ (chỉ điểm quan trọng)

- **unity-to-playable-studio**: Studio Core path mặc định; không sửa Unity; mọi chuyển đổi cần oracle; giữ `NOTES.md` ở gốc "đọc trước sau mỗi lần mất ngữ cảnh"; spec trước code (`specs/NNN-name/{spec,plan,tasks,converge}.md`, mỗi tệp ≥200 B, nếu dùng `release.mjs`); tối đa 2 agent chạy trình duyệt/export cùng lúc; đóng băng sim trước khi sinh dữ liệu dẫn xuất.
- **playable-ad-network-export**: runtime một + profile là dữ liệu + adapter là mã; 4 tầng kiểm chứng (nói rõ đạt tầng nào); báo cáo trung thực; ngày spec phải ghi.
- **playable-studio-model-optimization / asset-size**: 3 tầng original/production/lite, dẫn xuất sinh bằng script lặp lại + manifest sha nguồn→đích, bản stale bị bỏ qua; gltf-transform `quantize` đổi transform node, `prune` xóa UV/node rỗng (cần `keepLeaves/keepAttributes`); làm tròn POSITION về lưới 2^-12 m có giới hạn sai số (vị trí ≤1e-3 m, normal ≤2°, uv ≤2e-4); kiểm bằng diff số liệu (`glbdrift`) + render MeshNormalMaterial + PSNR; ảnh game thật theo thời gian thực **không tất định** → dùng `restart()+stepManual`; luôn chạy một lần "control" để biết sàn nhiễu; build hai lần cùng sha256.
- **playable-studio-audio-optimization**: trim/resample/mono/gain, BGM loop, Audio Lab lưu theo variant, nghe thử = export.
- **playable-studio-test-suite**: tầng test (hẹp khi sửa; `--fast --jobs 2` mỗi tính năng; đầy đủ một lần khi release); FIFO lane `tools/heavy.sh`; không `sleep` polling; Chromium SwiftShader chỉ cho đúng/tương đối.
- **playable-studio-uiux-setup**: xem mục 5.
- **threejs-procedural-character-anim**: chỉ dùng nếu clip chuyển đổi không tái tạo được chuyển động gốc.

## 8. Rủi ro và công sức tương đối (S ≈ 0,5 ngày, M ≈ 1–2, L ≈ 3–5, XL > 5 ngày làm việc; **[GIẢ ĐỊNH]**, chưa đo)

| # | Hạng mục | Rủi ro chính | Công sức |
|---|---|---|---|
| 1 | Bootstrap từ template + init:studio + test lành | Submodule vắng; lệch phiên bản deps với anh em; `allowScripts` esbuild | S |
| 2 | Quyết định mô hình màn chơi (lưới vs scenario/scene) | Viewport Core giả định lưới; chưa xác minh `modules/scene` đủ cho FPS | M (quyết định) – L (nếu phải sửa lõi) |
| 3 | Trích xuất Unity → data (zombie, vũ khí, tay, map, âm thanh) + oracle | Khối lượng; GUID map; FBX/skinning; 9,9 GB asset gốc | XL |
| 4 | Runtime/sim Zombie Hunter (bắn, đạn, reload, wave, sát thương, booster, near-lose) tất định | Phải khớp luật gốc; chưa có bot | XL |
| 5 | Animation (clip FBX → web, skin) giống Unity | Cần clip converter; kiểm bằng ảnh/video | L–XL |
| 6 | Schema kịch bản + timeline sự kiện + preset + wizard (port từ MobAttack/AgeEvolution) | Trigger/kind phải viết lại cho Zombie; không đổi luật | L |
| 7 | HUD & CTA / UI editor / end card / tutorial editor | Hai nguồn trùng nhau (uiedit vs HudLab) | M–L |
| 8 | Model/Texture/Audio Lab + 3 tầng asset + chứng cứ so Unity | Quantize/skin drift; PSNR/ảnh; deterministic | L |
| 9 | Single-HTML pack (file://) + lưu dự án | Asset gốc lớn → file studio hàng chục MB (cho phép: 5 MB chỉ áp playable) | M |
| 10 | Export 15 mạng thật + validator + đo dung lượng | `facebook_html` 2 MB / liftoff 1 MB; profile `low`; SDK chỉ mock | M |
| 11 | Quay video/Recorder (VE) | WebCodecs chỉ Chromium; số đo SwiftShader chỉ tương đối | S–M (template đã có) |
| 12 | Roles Dev/UA/VE + bàn giao | Port từ AgeEvolution phụ thuộc store/server | M |
| 13 | Test suite + docs tiếng Việt + nghiệm thu (ảnh/video) | Máy 12 nhân (khác chuẩn 2 nhân của skill) → có thể `--jobs` cao hơn | L |

Rủi ro xuyên suốt: (a) spec mạng đọc 2026-10-02 có thể đã đổi; (b) "100 % giống Unity" cần số liệu — không tuyên bố nếu chưa có; (c) cùng ví dụ trong skill cho thấy bước animation thường cần vòng sửa sau bàn giao: nên đưa contact sheet/video vào sớm.

## 9. Những gì CHƯA làm / chưa xác minh

- Không chạy `init:studio`, `test_all`, e2e UI từng module, xuất 15 mạng, hay thử bản Single của anh em (chỉ đọc tài liệu và mã).
- Không clone upstream `QuangVuHR/StudioCore_source` (không rõ quyền truy cập) → chưa biết commit chính xác của template studio so với upstream.
- Không đọc nội dung từng profile `NETWORKS.md` của template (chỉ so id và số dòng `networks.js` = 765 ở cả hai bản); bảng mạng ở mục 4 lấy từ `docs/NETWORKS.md` của Core zip.
- Chưa kiểm viewport có hoạt động khi game không dùng lưới.
