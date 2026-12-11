# Zombie Hunter Playable Ads Studio (source)

Studio Three.js + Preact, một file HTML chạy offline, để tạo kịch bản playable từ game Zombie War / playable PLA_ZombieHunter (Unity) và xuất cho 15 mạng quảng cáo.

## 1. Tài liệu

- Hướng dẫn sử dụng: `../../docs/HUONG_DAN.md` · Luật chơi và nguồn C#: `../../docs/GAMEPLAY.md` · Kịch bản: `../../docs/SCENARIOS.md`
- Asset Unity (chuyển đổi, tầng, bằng chứng): `../../docs/ASSETS_UNITY.md` · Đã kiểm / chưa kiểm: `../../docs/VERIFICATION.md`
- Đọc trước khi sửa mã: `../../NOTES.md`, `../../docs/CONTRACTS.md`, `docs/EDITOR_CONTRACT.md`

## 2. Lệnh

| Việc | Lệnh (trong thư mục này) |
|---|---|
| Cài | `npm ci` |
| Trích luật từ Unity | `node pipeline/gameplay/extract-pla.mjs` (`ZH_PLA_ROOT`) rồi `node pipeline/gameplay/map-geometry.mjs` |
| Chuyển asset Unity | `../../docs/ASSETS_UNITY.md` mục 1 (`pipeline/unity/convert-*.mjs`) |
| Kịch bản đi kèm | `node pipeline/scenarios/build.mjs` (`--check` = bảng bot) |
| Build studio offline | `npm run build` → `dist/ZombieHunter.html`, kèm các mẫu lưu và giá trị tối ưu hiện hành |
| Giao hàng | `node tools/zh_release.mjs` → `../../release/` (studio + 5 kịch bản × 15 mạng + trang xem trước) |
| Test | `CHROME_PATH=/usr/bin/google-chrome node tools/test_all.mjs --jobs 3` |

## 3. Cấu trúc

`src/game/` (sim `sim/`, render `render/`, Unity runtime `engine/`, HUD `hud.mjs`, director `director.mjs`), module studio `src/app/modules/scenario/`, `pipeline/` (gameplay, unity, scenarios, pack), `data/` (levels = kịch bản, gameplay, unity). Mọi sửa vào lõi Studio Core ghi ở `core-deviations.json`.

## 4. Giới hạn đã biết

`facebook_html` (2 MB) không đạt với cảnh 3D + nhân vật; mạng quảng cáo mới kiểm bằng mock; hitbox ở tư thế nghỉ; xem `../../docs/VERIFICATION.md`.

## 5. English summary

Offline single-file studio (Three.js + Preact on StudioCore) for building playable-ad scenarios of the Zombie War / PLA_ZombieHunter Unity game: a deterministic sim that follows the PLA C# (switchable mechanics from the original game and the sample ad), Unity models, animation, scene and audio converted with evidence, a scenario editor (presets, pacing, mechanics, events, ending), and export to 15 ad-network profiles (verified against mocks only).
