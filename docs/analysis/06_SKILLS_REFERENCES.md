# 06 — Bộ skill và StudioCore trong `References/` của template

> Fork `skills-digest`, 2026-11-30. Nguồn: `/mnt/DULIEU/Threejs/References/HTML_ToolPLA_TemplateProject_v1-main/References/{skills,StudioCore_source}` (chỉ đọc; thử nghiệm chạy trên bản sao `/tmp/zh_scratch/skills-digest/skills_copy`).
> Nhãn: **[ĐÃ CHẠY]** = lệnh tôi chạy hôm nay · **[ĐÃ ĐỌC]** = đọc SKILL.md/mã, chưa chạy · **[GIẢ ĐỊNH]** = suy luận.

## 0. Tóm tắt

1. Có **16 skill** (phase 1 chỉ dùng bản cũ ở `~/.claude/skills`, 18 mục, chỉ trùng 8 skill). **8 skill hoàn toàn mới với ta**: `playable-studio-pipeline` (bản đồ tổng + checklist AAA), `playable-studio-fx-lab`, `playable-studio-audio-lab`, `playable-studio-optimize-lab`, `studio-ui-editor`, `studio-scene-game-windows`, `unity-asset-extract`, `web-asset-normalize`.
2. "Idle Farm" trong các skill này chỉ là **tên khác của Studio Core** (đổi chữ hàng loạt) — sau khi chuẩn hóa tên, `unity-to-playable-studio` và `playable-studio-test-suite` giống bản local, chỉ thêm 3 bẫy UI. Nhưng `pipeline`, `fx-lab`, `audio-lab`, `optimize-lab` mô tả **studio Idle Farm thật**, tức thư mục `/mnt/DULIEU/Threejs/HarvestRing - PLA Tool` (NOTES.md của nó tự nhận là "Idle Farm PLA Studio"). Thư mục đó có sẵn các module `brand fx inspector library matrix optimize outline publish qa review stage storyboard tutorial ui` + `tools/modules/*.mjs` + `docs/modules/*.md`: **kho mã để port**, chưa nằm trong kế hoạch phase 1.
3. `References/StudioCore_source` là **Core cũ** (chỉ module `publish`; trùng zip Downloads; 6/7 tệp lõi khác bản template ghim). Các skill UI/scene **giả định Core mới** (`template-project/studio`): tệp tham chiếu của `studio-ui-editor` giống từng byte `src/app/modules/uiedit/*` và `src/shared/ui/*` của template (mục 5). Vậy nền đã chọn ở T0 là đúng; thư mục `References/StudioCore_source` không nên dùng làm "upstream".
4. Công cụ chạy được ngay: `unity-asset-extract` và `web-asset-normalize` (self-test 10/10 và 7/7). Nhưng extractor **dừng với exit 1 trên scene** của PLA vì `LightingData.asset` là nhị phân; trên prefab zombie chạy được (14 asset, exit 2) và **không** sao chép controller/clip/material/shader (mục 3).
5. Hai xung đột với brief cần bạn biết: "Fit under limit" của Optimize Lab **tự hạ chất lượng**; checklist AAA của `pipeline` **quá rộng** so với "chỉ giữ phần thiết yếu" (mục 6).

## 1. Kiểm kê 16 skill và khác biệt với bản local (`~/.claude/skills`)

| Skill (reference) | Bản local | Khác biệt đã đo [ĐÃ CHẠY: `diff` sau khi bỏ CR] | Ngày |
|---|---|---|---|
| `unity-to-playable-studio` | có | Giống, trừ đổi tên Studio Core→Idle Farm và **+3 bẫy UI** ở mục 12 (9-slice sọc lưới, thang z-index popup/tutorial, thẻ giá theo hệ tọa độ plot) | 10-23 |
| `playable-studio-test-suite` | có | Chỉ đổi tên (Studio Core→Idle Farm, `studio-core-new-game`→`idlefarm-new-game`) | 10-20 |
| `playable-ad-network-export` | có | Chỉ khác chữ trong `description` và xuống dòng cuối | 11-26 |
| `playable-studio-ui-ux-setup` | `playable-studio-uiux-setup` | **Không khác** (diff rỗng; chỉ tên thư mục khác) | 11-18 |
| `threejs-procedural-character-anim`, `unity-project-agent-guidelines` | có | Giống từng byte | 10-20 |
| `playable-studio-audio-optimization`, `playable-studio-model-optimization` | có | Bản reference **thiếu** mục "OPT2 2026-11-03" của local (meshopt + quantize, trần sai số POSITION 2^-12 m, `prune` phải `keepLeaves/keepAttributes`, kiểm drift qua GLTFLoader). **Local mới hơn** → giữ local cho model/audio | 10-20 |
| `playable-studio-asset-size-and-build-time` | có | **Chỉ có ở local**, reference không có | — |
| `playable-studio-pipeline` | không | Mới (282 dòng): 5 nguyên tắc, kiến trúc, document dự án, checklist tính năng theo team, quy trình làm kịch bản | 10-23 |
| `playable-studio-fx-lab`, `-audio-lab`, `-optimize-lab` | không | Mới (92/89/99 dòng) | 10-22 |
| `studio-ui-editor` | không | Mới (134 dòng + 19 tệp: `scripts/{doc,ops,stage}.mjs, runtime.js`, `reference/preact/*`, `reference/tests/*`, 4 ảnh chuẩn) | 11-04 |
| `studio-scene-game-windows` | không | Mới (123 dòng + `scripts/{scene-view,unity-camera}.mjs`, 5 test) | 11-04 |
| `unity-asset-extract` | không | Mới (151 dòng + `scripts/extract-unity-assets.mjs`, 10 test) | 11-04 |
| `web-asset-normalize` | không | Mới (172 dòng + `scripts/convert-webp.mjs`, 7 test; sharp 0.35.5 khóa lockfile) | 11-04 |

Skill được nhắc nhưng **không có ở đâu**: `spec-driven-feature-loop`, `idlefarm-new-game` / `studio-core-new-game`, `playable-studio-optimize` (`docs/modules/audio.md` của Idle Farm). Chuỗi trong `SKILL.md` còn đường dẫn Windows (`D:\Projects\GoldGrinder\Tools\IdleFarm\`), không dùng được ở đây.

## 2. Nghĩa vụ mỗi skill đặt lên dự án của ta

| Skill | Nghĩa vụ (tệp/test/UI/bằng chứng) |
|---|---|
| `unity-to-playable-studio` (hiện hành) | Spec trước code `specs/NNN/{spec,plan,tasks,converge}.md` mỗi tệp ≥200 B (release gate); `docs/CONTRACTS.md` + `EDITOR_CONTRACT.md` trước khi giao việc; mọi chuyển đổi có **oracle** (Unity đã lưu, so bit); build 2 lần cùng sha256; `NOTES.md` cập nhật mỗi mốc; tọa độ giữ giá trị Unity, `three.z = -unity.z` trong renderer; sim bước cố định 0.02 s, RNG seed, không DOM/THREE; chạy test theo tầng; bàn giao: README tiếng người dùng + `MANIFEST.json` + `samples/` + `source/*.zip` + bảng dung lượng; báo cáo cuối nêu mạng mock/low-confidence. Phần "AAA" mục 11: autosave IndexedDB, viewport vẽ bằng renderer thật, mỗi kéo = 1 undo, Playtest khung thiết bị, Publish đủ, Ctrl+K |
| `playable-studio-pipeline` | (1) một runtime + một document cho sân khấu/chạy thử/xuất; (2) sim tất định phát **hàng đợi sự kiện**; (3) mọi sửa = 1 bước undo (`editor.patch/group`); (4) dữ liệu của team (`review`, `storyboard`) bị xóa khỏi gói xuất; (5) "xong = đã kiểm": ảnh được **mở xem**, 0 console error, undo/reload giữ sửa, `strings_test`, có `tools/modules/<m>.mjs` in `PASS n/n`. Thêm một tính năng runtime = 7 bước schema→sim→scene/UI→playable→tutorial→studio→test; mặc định **tắt** và **trơ** (digest cũ không đổi). Quy trình kịch bản: chọn hook (5 giây đầu) → spec `docs/SCENARIOS_*.md` → builder thuần `pipeline/scenarios/*.mjs` → cân bằng bằng sim headless → xuất + chụp → mở studio → test |
| `studio-ui-editor` | HUD/màn thắng-thua/CTA là **dữ liệu** `studio-ui/1` lưu trong settings (không phải code); một runtime DOM cho stage, playtest và export; override theo aspect (dọc là gốc, ngang/vuông ghi vào `responsive[aspect]`); kéo = 1 undo ghi khi nhả; nút phải bắt `click` (không `pointerdown`, để store popup không bị chặn); ảnh nhập → WebP (cảnh báo >300 KB, từ chối >3 MB); 9-slice vẽ bằng canvas; hook game `ui = {defaultDoc, hud(snapshot), sample}`; vi+en prefix `ue.*`; test: `tests/ui.test.mjs` + browser test theo `reference/tests/`; so ảnh với `reference/screenshots/editor_ui.png`. **Tutorial không thuộc skill này** |
| `studio-scene-game-windows` | Scene window (2D/3D, orbit/pan/zoom/WASD, F) + Game window chạy runtime thật; **camera game là dữ liệu dự án** (`projection,pos,rot,size,fov` theo tọa độ Unity) qua một resolver (`resolveGameCamera`) dùng chung studio/Game window/export; panel Camera có 3 nút (Căn theo Scene view, Nhìn qua camera game, Mặc định); renderer có `mode:'scene'`; một thao tác = 1 undo; `dispose()` sạch WebGL; test round-trip Unity→three→Unity |
| `unity-asset-extract` | Phải chỉ rõ `--scene` hoặc `--prefab`; output mới/rỗng ngoài Unity project; dry-run trước; đọc `missingAssets`, `nonCopiedReferences`, `dynamicReferencesSummary`; exit 2 = cần review; bàn giao: đường dẫn, số asset, byte, hash, findings. Chỉ copy ảnh/model/audio; **không** copy controller, anim, material, shader, font, video |
| `web-asset-normalize` | `npm ci --include=optional` trong gói; PNG/JPG→WebP, resize không upscale; **không tự hạ quality/resolution để qua ngân sách** — đề xuất kèm số đo và ảnh; không lossy WebP đại trà cho normal/mask/data texture nếu chưa đo sai số; TGA/PSD phải xuất sang PNG trước; đo GPU/RAM riêng, không suy từ byte WebP; 3D/audio **không** do script này làm |
| `playable-studio-fx-lab` | `doc.fx` (luật `on → cond → do[]`, `builtin.<event>.intensity` 0..2, palette, ambient, meter, endcard); một hook `FxRules.run(e, this)` sau `events.push(e)`; 0 byte asset (sprite thủ tục), `FX_MAX=1800`, RNG seed; xem trước không làm bẩn game; test `fx_test`, `fx.mjs` (browser), **`fx_regress`: pixel mặc định không đổi** |
| `playable-studio-audio-lab` | `isSynth(doc,name)` là nguồn định tuyến duy nhất (play + assetManifest); mặc định `audio.mode='clips'`; chỉnh clip luôn render từ **bản gốc**; Apply bị khóa nếu kết quả không nhỏ hơn; cắt MP3 theo frame không re-encode; test `audio_test`, `mp3_test` |
| `playable-studio-optimize-lab` | **Số đo = export thật** (`exportOne`), không tự cộng byte; `assetManifest` là nguồn duy nhất; encoder đăng ký (browser/CLI cùng `pixels.js` → cùng byte); giữ bản gốc nếu re-encode không nhỏ hơn; lever nằm trong document; Fit under limit = 1 undo, chỉ giữ bước làm nhỏ hơn; WYSIWYG; CLI phải ra cùng kích thước với Budget |
| `playable-ad-network-export`, `test-suite`, `model/audio-optimization`, `char-anim`, `unity-project-agent-guidelines` | Phase 1 đã tóm; không đổi (xem mục 1) |

## 3. Công cụ có thể chạy/tái dùng ngay (đã thử trên bản sao scratch)

Self-test trên bản sao (liên kết `node_modules` tới sharp/three của studio): `unity-asset-extract` 10/10, `web-asset-normalize` 7/7, `studio-ui-editor` 5/5, `studio-scene-game-windows` 5/5 **[ĐÃ CHẠY]**. Mọi tệp trong `References/` không bị sửa.

### 3.1 `unity-asset-extract/scripts/extract-unity-assets.mjs`
- Dùng: `node extract-unity-assets.mjs --project <Unity root> (--scene <Assets/x.unity> | --prefab <Assets/x.prefab>) --out <thư mục mới ngoài project> [--dry-run]`. Vào: `.meta` + YAML. Ra: `assets/{sprites,models,audio}/Assets/...` giữ đường dẫn nguồn, `asset-manifest.json`, `extraction-report.json` (GUID, sha256, `referencedBy`). Node ≥20.9, chỉ thư viện chuẩn **[ĐÃ ĐỌC + ĐÃ CHẠY]**.
- **Kết quả thật trên `PLA_ZombieHunter`:**
  - `--scene Assets/GameplayScenes/scene_wwz02_section1.unity --dry-run` → **exit 1** sau 0,13 s: `Unity asset requires text YAML serialization (binary/unrecognized input): .../Map WWZombie2/Scene/Scene_WWZ02-Section1/LightingData.asset`. Một asset nhị phân trong bao đóng làm cả lần chạy dừng. Skill cấm sửa source; cách đi vòng hợp lệ là bao quanh bằng script của ta (chạy theo từng prefab, hoặc staging bản sao trong `/tmp` không có `LightingData`), không sửa skill.
  - `--prefab Assets/ManhGV/Bot/bot_zombie_nor_nurse_mix.prefab --dry-run` → **exit 2** (cần review), 14 asset: `bot_zom_Nurse_Mix.fbx`, 2 TGA (`T_bot_zom_Nurse_mix`, `_emis`), 5 PNG (mắt, bụi, sét, thanh máu, noise), 3 mp3 (`zom_attack`, `zom_dead_woman1/2`), `lightning.fbx`; có `missingAssets` (GUID không có trong registry `.meta`, ví dụ `0cd44c10…`) và `nonCopiedReferences` (controller `AC_ZomNorNurse_mix.controller`, material `M_TP_HealthBar.mat`…). `dynamicReferencesSummary` rỗng.
- **Hệ quả cho ta:** extractor chỉ trả khung nhìn "media nào được tham chiếu". Controller, clip, material, shader, prefab/scene, importer settings (nhóm cần để "giống Unity") **ta vẫn phải tự đọc** (các script của fork `wwz-assets` trong `/tmp/zh_scratch/wwz-assets/` làm một phần việc này). TGA được trả về nhưng `web-asset-normalize` không đọc TGA.

### 3.2 `web-asset-normalize/scripts/convert-webp.mjs`
- Dùng: `node convert-webp.mjs --in <thư mục> --out <thư mục mới> [--max-size 1024] [--quality 82] [--budget-kb 512] [--dry-run]`. Ra: cây `.webp` + `webp-conversion-report.json` (px/byte trước-sau, sha256 nguồn/đích, finding `NORMALIZE_ASSET_OVER_BUDGET` exit 2, `WEBP_COMPRESSION_INEFFICIENT`). `sharp` 0.35.5 **trùng đúng phiên bản** `template-project/studio/package.json` **[ĐÃ ĐỌC]**.
- Giới hạn: PNG/JPG/JPEG thôi; ảnh động/giả đuôi bị từ chối; không xử lý TGA/PSD/EXR; mặc định `max-size 1024` và `budget 512 KB` chỉ là mặc định, không phải giới hạn mạng.

### 3.3 `studio-ui-editor` và `studio-scene-game-windows`
- `scripts/{doc,ops,stage}.mjs` của `studio-ui-editor` **giống từng byte** `template-project/studio/src/shared/ui/*`; `reference/preact/{index,webp,strings}.js` + `uiedit.css` giống `src/app/modules/uiedit/*` (chỉ `UiStudio.jsx` và `shared/ui/runtime.js` khác) **[ĐÃ CHẠY: so sha256 sau khi bỏ CR]** → ta **đã có** module này trong nền, chỉ cần khai báo hook `GameAdapter.ui` (skill mục 0). Ảnh chuẩn `reference/screenshots/editor_*.png` dùng để đối chiếu nghiệm thu.
- `unity-camera.mjs` khác `scene_math.mjs` của Core; Core đã có module `scene` (`Hierarchy`, `SceneView`, `camlink`, `playback`, `scene_math.mjs`) và `docs/SCENE.md`, skill mục 6 nói rõ **dùng bản của Core, không cài lại**. Hook cần khai báo: `GameAdapter.scene = {entries, transformEntry, sceneRenderer?, gizmos?, hierarchy?, groundY?, dropMime?, drop?}` + renderer `mode:'scene'` + `adapter.camera`.

### 3.4 Kho mã Idle Farm (`/mnt/DULIEU/Threejs/HarvestRing - PLA Tool`) — [ĐÃ ĐỌC danh mục]
Mô-đun `src/app/modules/{fx,optimize,brand,library,matrix,qa,review,storyboard,tutorial,stage,ui,inspector,outline,publish,locales}`, runtime `src/game/{fx,audio,synth,tutorial,ui,variant,...}.js`, test `tools/modules/*.mjs`, tài liệu `docs/modules/*`. NOTES.md của nó ghi "thư mục HarvestRing - PLA Tool must NOT be read" cho **chính dự án đó** (quyết định riêng của lần dựng ấy), không phải cấm đối với ta; tuy vậy đây là dự án khác của bạn nên đề nghị bạn xác nhận trước khi ta chép mã từ đó. Dung lượng 1,3 GB (có `node_modules`).

## 4. Ánh xạ lên kế hoạch T0–T13 và thay đổi đề xuất

Cơ sở: `docs/PHASE1_TONG_HOP.md` mục 7 và brief của bạn. "Mượn" = chép/port có chọn lọc, ghi nguồn; mã trong `OtherProject/*` và `References/*` vẫn chỉ đọc.

| Task | Thay đổi đề xuất (từ skill) | Công cụ dùng thay vì tự viết |
|---|---|---|
| T0 (xong) | Giữ. Ghi thêm vào `NOTES.md`: Core nào là chuẩn (mục 5) | — |
| **T1** | Thêm **spike** trước mọi việc khác: chứng minh game không lưới chạy trên Core **không sửa lõi** bằng cách để `compileLevel` trả khung giả `{id, cols:1, rows:1, cell:1, bounds}` và dùng hook `GameAdapter.scene` + `adapter.camera` + `adapter.ui` của template (module `scene`, `uiedit` đã có). `unity-to-playable-studio` §4.4 nói game không lưới phải sửa `viewport` + `editor.js` trước — đó là ngoại lệ Zero Core Drift; chỉ chấp nhận nếu spike thất bại **[GIẢ ĐỊNH, chưa chạy]**. Viết `docs/CONTRACTS.md` (tọa độ Unity giữ nguyên, `three.z=-unity.z`, màu 0..1, độ, giây, ID) và `specs/NNN-*/{spec,plan,tasks,converge}.md` (mỗi tệp ≥200 B) | `docs/EDITOR_CONTRACT.md` có sẵn trong template |
| **T2 → tách 2a/2b** | **2a — đồ thị asset:** bọc `unity-asset-extract` theo **từng prefab** (scene sẽ exit 1 vì `LightingData.asset` nhị phân, mục 3.1), cộng bộ đọc riêng cho `.controller`, `.anim`, `.mat`, `.meta` importer, shader (các script của fork `wwz-assets` làm sẵn một phần); manifest có GUID, sha256, **ghi rõ bản PLA hay WWZ**, `missingAssets` được xử lý từng dòng. **2b — dữ liệu gameplay:** giải mã protobuf WWZ + YAML PLA → JSON, có oracle | `extract-unity-assets.mjs`, script `/tmp/zh_scratch/wwz-assets/`, converter `MobAttack_Studio/pipeline/unity/*` |
| **T3** | Ba tầng `original / production / lite` + manifest sha nguồn→đích (skill asset-size local). **PNG/JPG** → `web-asset-normalize` (profile ghi lại, không tự hạ quality). **TGA/EXR/PSD** (nurse zombie dùng TGA; lightmap EXR 281 MB) cần bộ giải mã riêng vì `sharp` không đọc TGA **[GIẢ ĐỊNH: chưa thử]**; texture mask/emission (`Horus/Emission Mask Only`) **không lossy đại trà** — đo sai số trước. Model theo skill **local** `playable-studio-model-optimization` (bản OPT2, mới hơn bản reference) + oracle: đỉnh/bone/độ dài clip đối chiếu FBX, contact sheet | `convert-webp.mjs` (PNG), `playable-studio-asset-size-and-build-time` |
| T4 | Môi trường + lightmap: quy ước z-mirror của scene skill; ghi rõ lightmap bake có/không dùng | — |
| **T5** | Sim phát **hàng đợi sự kiện** (pipeline §1.2) để FX Lab, tutorial, bot, storyboard dùng chung luật. **Mọi cơ chế là công tắc** `mechanics.*` (pipeline §4 "Bật/tắt cơ chế": tắt thì vật thể + UI biến mất ở sân khấu **và** file xuất) — đúng yêu cầu bật/tắt booster/support/pre-lose; mặc định **TẮT và trơ** (digest các kịch bản cũ không đổi, có test). Bước cố định 0.02 s, RNG seed | mẫu `tools/modules/r6.mjs` trong Idle Farm |
| T6 | HUD = tài liệu `studio-ui/1` (khung tham chiếu 412×915) qua module `uiedit` **đã có**, không viết HUD cứng; nút bắt `click`; CTA gọi mạng với source `button`/`endcard`; `ui.sample` đủ khóa để stage hiện đúng | `src/shared/ui/*`, `modules/uiedit` |
| T7 | Dùng role `ve/ua/dev` của template; **không** port bộ Workspace/Brand/Review/Library/16 ngôn ngữ (mục 6, xung đột 3) | — |
| **T8** | Preset kịch bản = **biến thể kế thừa** của một document gốc `{ $base, $patch }` (pipeline §3: sửa gốc thì mọi biến thể nhận theo, chấm ● ở trường khác gốc, ↺ về gốc, xem khác biệt) → đúng "nhiều kịch bản từ cùng game, lưu thành preset". Camera/góc nhìn = panel Camera của module `scene` (`projection,pos,rot,size,fov`, một resolver cho studio/Game window/export). Bố cục = `uiedit`. Chuỗi sự kiện/bất ngờ/hiệu ứng vui/near-lose = **luật `on → cond → do[]`** của FX Lab (sự kiện zombie ta tự khai: `waveStart, kill, headshot, multiKill, hpLow, boosterPick, bomberBlast, lastZombie, win, lose, ctaShown`). Tutorial **tự viết** (skill UI nói rõ nằm ngoài). Màn kết = `endcard {timing, triggers, elements[], showWhen: won\|lost}` | module `scene`, `uiedit`, mã `fx`/`variant.js` của Idle Farm |
| **T9** | Mượn `optimize` (Budget đo bằng **export thật**, Texture Lab so gốc/xuất, Audio Lab) từ Idle Farm thay vì MobAttack; "Fit under limit" **chỉ chạy khi người dùng bấm** và liệt kê giá phải trả (mục 6, xung đột 1) | `HarvestRing…/modules/optimize` (cần bạn xác nhận) |
| T10 | Thêm test: **CLI export ra đúng cùng byte** với số Budget trong studio (optimize-lab §8); bảng 15 mạng như phase 1 | `build/export-cli.mjs --all` |
| **T11** | Quy trình kịch bản pipeline §6: spec `docs/SCENARIOS_*.md` → builder thuần `pipeline/scenarios/*.mjs` → cân bằng bằng sim headless và bot mô phỏng **tốc độ người** (bot "hoàn hảo" không đại diện) → xuất + chụp, **mở xem từng ảnh** (chữ chồng, nút nhạt, HUD che zombie). Chụp lại sau khi animation pop-in xong | `tools/shot.mjs` (Idle Farm) |
| T12 | Giữ | pack-studio của MobAttack/AgeEvolution |
| **T13** | Mỗi module có `tools/modules/<m>.mjs` in `PASS n/n`, `strings_test`, `fx_regress` (pixel mặc định không đổi), `docs/modules/<m>.md`; ảnh minh chứng trong `scratch/<mốc>/`; `NOTES.md` cập nhật từng mốc | `release.mjs` |
| **MỚI: N1 (skill)** | Brief yêu cầu tạo/cập nhật skill khi thiếu. Đề xuất (chưa làm): (a) `unity-fps-scenario-presets` (biến thể + công tắc cơ chế + luật sự kiện cho shooter góc nhìn thứ nhất); (b) cập nhật cách dùng `unity-asset-extract` (binary `LightingData`, controller/clip/material không được copy); (c) `unity-3d-fidelity-evidence` (oracle số + contact sheet + video đối chiếu); (d) bộ giải mã TGA. Ghi vào `~/.claude/skills` cần bạn đồng ý | — |

**Thứ tự lại:** T1 (spike không lưới) → T2a → T3 (cần manifest) → T2b/T5 song song → T6 → T8. Không bắt đầu T8 trước khi spike T1 xanh.

## 5. Core cũ (`References/StudioCore_source`) so với `template-project/studio`

| Mục | `References/StudioCore_source` | `template-project/studio` |
|---|---|---|
| Module `src/app/modules` | chỉ `publish` (+ `index.js`, `strings.js`, `stub.jsx`) **[ĐÃ CHẠY: `ls`]** | `assets autotest modellab playtest profiler properties publish scene tour uiedit videoeditor` |
| `src/shared` | `game-adapter.mjs`, `rng.mjs` | + `analytics`, `background.mjs`, `modelopt`, `ui`, `GameAdapterTemplate.mjs` |
| Tài liệu | `EDITOR_CONTRACT NETWORKS NEW_GAME PUBLISH README RELEASE` | + `UI_EDITOR SCENE PLAYTEST PROFILER VIDEOEDITOR AUTOTEST ASSETS PROPERTIES LAYOUT TOUR PROJECT_STORAGE STUDIO_IDENTITY SCHEMA_PANEL` |
| 7 tệp lõi ghim trong `template-project.inventory.json` | 1/7 khớp (`editor.js`) | **7/7 khớp** (đã kiểm ở T0) |

Skill giả định Core nào **[ĐÃ ĐỌC + đối chiếu byte ở mục 3.3]**:
- `studio-ui-editor`: Core mới. Nói "bản generic có sẵn trong StudioCore dưới dạng module `uiedit`", yêu cầu `docs/UI_EDITOR.md`, `reference/` là "bản sao từng byte của StudioCore nhánh `feature/g2-integration`"; nếu Core thiếu `uiedit` thì "cập nhật submodule/bản copy StudioCore lên bản có `uiedit`, không copy tay từng file". Old Core không có `src/shared/ui/` nên **không** thể là Core đó.
- `studio-scene-game-windows`: Core mới (module `scene`, `docs/SCENE.md`, seam `GameAdapter.scene`, cũng nhánh `feature/g2-integration`).
- `unity-to-playable-studio`, `playable-studio-test-suite`: Core "generic" (cần `game-adapter.mjs` và `build.mjs` có `MODULE_NAMES`, 18 suite chung). Đúng với cả hai Core, tả bản zip 134 tệp (cũ).
- `pipeline`, `fx-lab`, `audio-lab`, `optimize-lab`: **studio Idle Farm** (dựng từ Core cũ ngày 2026-10-20, thêm nhiều module), không phải Core nào.
- **Không SKILL.md nào nêu một phiên bản Core bắt buộc cho dự án phái sinh.** Quy tắc duy nhất là của `AGENTS.md` template: tệp lõi phải **byte-identical với `OtherProject/StudioCore_source`** (Zero Core Drift) và bản ghim trong inventory.
- **Kết luận:** nền T0 đúng. Nếu đặt `References/StudioCore_source` làm `OtherProject/StudioCore_source`, 6/7 tệp ghim vẫn lệch (test kế thừa/inventory vẫn đỏ) và Core đó thiếu `uiedit`/`scene`, tức sẽ mâu thuẫn với chính `studio-ui-editor` và `studio-scene-game-windows`. Đây là quyết định của bạn: bản nào là "chuẩn" khi hai bản khác nhau.

## 6. Xung đột (skill ↔ brief, skill ↔ skill)

1. **Optimize Lab "Fit under limit" tự hạ chất lượng** (thứ tự bước: quality WebP → loop nhạc → texture 75% → synth music → tắt voices → … → texture 50%) ↔ brief "không giảm chất lượng để tối ưu, tạo bản tối ưu riêng, có bằng chứng". `web-asset-normalize` lại **cấm** tự hạ quality. Đề xuất: giữ Budget + lever + đo bằng export thật, nhưng Fit chỉ chạy khi bấm, hiển thị chi phí chất lượng, không bao giờ là mặc định; tầng production giữ gốc.
2. **Mặc định của công cụ** (`max-size 1024`, `q82`, `budget 512 KB`, ảnh upload cảnh báo >300 KB) ↔ ngân sách thật chỉ là 5 MB mỗi gói: coi là gợi ý, đo theo gói cuối (template cũng đã bỏ ngưỡng từng asset ở 2026-10-28).
3. **Checklist AAA của `pipeline`** (Brand kit, Review pins, Library, Matrix 64 tổ hợp, QA 19 kiểm tra, 16 ngôn ngữ, Workspace 6 vai trò) ↔ brief "chỉ giữ phần thiết yếu, trực quan cho người không code". Đề xuất tập con: biến thể (T8), FX luật, Camera, HUD, Storyboard chụp khung (hữu ích cho nghiệm thu), vi+en; bỏ Brand/Review/Library/16 ngôn ngữ.
4. **Giả định lưới** ↔ FPS đứng yên: `unity-to-playable-studio` bảo sửa `viewport`/`editor.js`, template cấm sửa lõi. Spike T1 (mục 4) giải quyết bằng khung giả + `scene` hook; nếu thất bại phải ghi vào `core-deviations.json`.
5. **Trùng chức năng**: `uiedit` (skill `studio-ui-editor`) ↔ `HudLab` của MobAttack (báo cáo 05). Skill chọn `uiedit`; đề xuất bỏ HudLab.
6. **`pipeline` nguyên tắc 4** ("review/storyboard bị xóa trong `src/export/exporter.js` trước khi đóng gói") ↔ `exporter.js` là một trong 7 tệp ghim bất biến. Trường chỉ-studio của ta (chú thích storyboard, ghi chú) phải nằm **ngoài** document xuất hoặc bị loại ở adapter; nếu buộc sửa exporter thì thêm deviation có lý do.
7. **`unity-asset-extract`** (dừng khi gặp asset nhị phân, không copy controller/clip/material) ↔ yêu cầu giống Unity về rig/skin/clip/material: không đủ một mình, cần bộ đọc riêng (T2a).
8. **Bản reference cũ hơn local** cho `model/audio-optimization` (thiếu số đo OPT2) ↔ tên skill local `uiux-setup`/reference `ui-ux-setup`: dùng bản **local** cho model/audio; hai tên uiux là cùng nội dung.
9. **Skill nhắc skill không tồn tại** (`spec-driven-feature-loop`, `idlefarm-new-game`) và đường dẫn Windows: dùng cấu trúc `specs/NNN/{spec,plan,tasks,converge}.md` mô tả trong chính `unity-to-playable-studio`; không có skill thay thế cho "brief agent".
10. **Giả định 2 nhân CPU** trong skill (`--jobs 2`) ↔ máy này 12 nhân: dùng `--jobs 3` như T0 (đã chạy được), nhưng không vượt 2 agent chạy trình duyệt/export cùng lúc.

## 7. Chưa kiểm chứng / giới hạn

- Chưa chạy extractor trên scene WWZ gốc, chưa thử chạy theo nhiều prefab rồi hợp nhất; chưa đo `missingAssets` có phải GUID thật bị thiếu hay GUID built-in của Unity (ví dụ `0000000000000000e000000000000000`).
- Chưa thử `sharp` với TGA/EXR (nhận định "không đọc" là kiến thức về libvips, chưa chạy); chưa thử decoder TGA nào.
- Chưa mở/chạy mã Idle Farm (`HarvestRing - PLA Tool`) ngoài đọc danh mục; chưa biết module `fx`/`optimize` có phụ thuộc runtime game nào; chưa kiểm giấy phép/ý định chia sẻ.
- Spike không lưới (khung giả + hook `scene`) là **giả định**, chưa có test.
- Không so `UiStudio.jsx` và `runtime.js` (hai tệp khác giữa skill và template) để biết bản nào mới hơn.
- Chưa đọc kỹ `playable-ad-network-export` (119 dòng) — chỉ diff với bản local (khác không đáng kể); phase 1 đã tóm.
- Tôi không tạo/sửa skill nào và không ghi vào `OtherProject/`, `References/`, `~/.claude/skills`; thử nghiệm nằm ở `/tmp/zh_scratch/skills-digest/`.
