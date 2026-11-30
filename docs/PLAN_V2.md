# Kế hoạch v2 (sau khi đọc bộ skill trong `References/skills`, 2026-11-30)

Thay thế mục 7 của `docs/PHASE1_TONG_HOP.md` ở những chỗ khác nhau. Căn cứ: `docs/analysis/06_SKILLS_REFERENCES.md`.

## Thứ tự

T0 (xong) → **T1** spike không lưới + hợp đồng + spec → **T2a** đồ thị asset → **T3** chuyển đổi asset + ba tầng + bằng chứng → **T2b** dữ liệu gameplay ∥ **T5** mô phỏng → T4 môi trường → **T6** runtime + HUD → T7 vỏ studio tiếng Việt → **T8** kịch bản (biến thể) → T9 các Lab → T10 xuất 15 mạng → T11 dựng 4 kịch bản → T12 một file HTML → T13 phát hành + tài liệu.

Không bắt đầu T8 trước khi spike T1 xanh. Mỗi task kết thúc bằng commit, có số đo thật.

## Thay đổi so với kế hoạch cũ

| Task | Nội dung v2 |
|---|---|
| T1 | Spike: game FPS đứng yên chạy trên Core **không sửa lõi** (`compileLevel` trả khung giả `{id, cols:1, rows:1, cell:1, bounds}`, dùng hook `scene`, `adapter.camera`, `adapter.ui`). Nếu thất bại mới sửa lõi và ghi `core-deviations.json`. Viết `docs/CONTRACTS.md` và `specs/NNN-*/{spec,plan,tasks,converge}.md` (mỗi tệp ≥200 B) |
| T2a | Đồ thị asset: bọc `unity-asset-extract` theo **từng prefab** (scene dừng exit 1 vì `LightingData.asset` nhị phân) + bộ đọc riêng cho controller, clip, material, importer `.meta`, shader. Manifest có GUID, sha256, **ghi rõ bản PLA hay WWZ** |
| T2b | Dữ liệu gameplay: giải mã protobuf WWZ + YAML PLA → JSON, có oracle |
| T3 | Ba tầng `original / production / lite` + manifest sha nguồn→đích. PNG/JPG qua `web-asset-normalize` (không tự hạ chất lượng). TGA/EXR cần bộ giải mã riêng (chưa thử). Mask/emission không lossy đại trà. Model theo skill local `playable-studio-model-optimization` (bản OPT2) + oracle số + contact sheet |
| T5 | Mô phỏng phát **hàng đợi sự kiện**. Mọi cơ chế là công tắc `mechanics.*`, mặc định **tắt và trơ** (digest cũ không đổi). Bước cố định 0.02 s, RNG seed |
| T6 | HUD là tài liệu `studio-ui-editor` (`studio-ui/1`, khung 412×915) qua module `uiedit` **đã có**; nút bắt `click` |
| T7 | Dùng role `ve/ua/dev` của template; không port Workspace/Brand/Review/Library/16 ngôn ngữ |
| T8 | Kịch bản = **biến thể kế thừa** `{ $base, $patch }` của một document gốc (sửa gốc thì biến thể nhận theo, đánh dấu trường khác gốc, quay về gốc). Camera = panel Camera của module `scene`. Bố cục = `uiedit`. Chuỗi sự kiện/bất ngờ/hiệu ứng vui/sắp thua = luật `on → cond → do[]` (sự kiện: `waveStart, kill, headshot, multiKill, hpLow, boosterPick, bomberBlast, lastZombie, win, lose, ctaShown`). Tutorial tự viết. Màn kết `endcard {timing, triggers, elements[], showWhen}` |
| T9 | Budget đo bằng **export thật**; Texture/Audio/Model Lab. **"Fit under limit" chỉ chạy khi người dùng bấm**, liệt kê giá phải trả, không phải mặc định (xung đột skill ↔ brief) |
| T10 | Thêm test: CLI xuất ra **cùng byte** với số Budget của studio |
| T11 | Quy trình kịch bản: spec `docs/SCENARIOS_*.md` → builder thuần `pipeline/scenarios/*.mjs` → cân bằng bằng sim headless + bot tốc độ người → xuất + chụp, **mở xem từng ảnh** |
| T13 | Mỗi module có `tools/modules/<m>.mjs` in `PASS n/n`, `strings_test`, `fx_regress` (pixel mặc định không đổi), `docs/modules/<m>.md`; `README.md` + `NOTES.md` ở gốc studio để qua `release` gate; ba skill mới/đã cập nhật (xem dưới) |

## Skill cần tạo/cập nhật (brief cho phép; ghi vào `~/.claude/skills` chỉ sau khi người dùng đồng ý)

(a) `unity-fps-scenario-presets` (biến thể + công tắc cơ chế + luật sự kiện cho shooter góc nhìn thứ nhất); (b) cập nhật `unity-asset-extract` (LightingData nhị phân; controller/clip/material không được copy); (c) `unity-3d-fidelity-evidence` (oracle số + contact sheet + video đối chiếu); (d) bộ giải mã TGA.

## Việc chờ người dùng

1. Chép mã từ `/mnt/DULIEU/Threejs/HarvestRing - PLA Tool` (studio Idle Farm: module `fx`, `optimize`, `storyboard`, `variant`)? NOTES của dự án đó ghi "must NOT be read" cho chính nó. Đến T8/T9 mới cần; chưa động vào.
2. Ghi/cập nhật skill ở `~/.claude/skills`.
3. Core chuẩn: `template-project/studio` (khớp 7/7 hash ghim, có `uiedit` + `scene` mà skill yêu cầu) thay vì `References/StudioCore_source` (cũ).
