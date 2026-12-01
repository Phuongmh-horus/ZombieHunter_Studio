# ADR 0005 — Độ trung thực map, SFX và VFX theo PLA, 2026-12-01

Trạng thái: **Đã áp dụng** (bước 3 của ADR 0001: B2, B3; quyết định D2 "PLA là chuẩn, bỏ hiệu ứng tự đặt").

## B2 — Map và thứ tự vẽ

| Vấn đề | Trước | Sau | Nguồn |
|---|---|---|---|
| Sương mù | luôn `THREE.Fog` (smoothstep); Exponential (map 6) vẽ thành tuyến tính −54…464 m | đúng ba công thức Unity: Linear `clamp((d−start)/(end−start))`, Exponential `1−exp(−density·d)`, ExponentialSquared `1−exp(−(density·d)²)` | RenderSettings của từng scene; vá một chunk `fog_fragment` (`unity-model.js` `unityFog`) |
| Near của camera | 0,28 cho mọi map | 0,1 trên map WWZ (FPCamera của LocalPlayer), 0,28 trên wwz02 (PLA); bản xuất mang `mapGeo.near` | `data/gameplay/maps/*.json` `camera.near` |
| Thứ tự vẽ | thẻ cỏ/cây/hàng rào (Cutout smoothly) trộn lẫn với kính, hạt theo khoảng cách | queue 2550 vẽ trước queue Transparent 3000 (`renderOrder` −0,45) | `CutoutSmooth-Diffuse.shader` "Queue"="AlphaTest+100" |
| Bầu trời | — | không đổi: map 1–7 có mesh vòm trời riêng; map 8 là trong nhà | scene |

## B3 — Âm thanh (đối chiếu C# + giá trị scene `scene_wwz02_section1`)

| Sự kiện | Trước | Sau (PLA) |
|---|---|---|
| Vật phẩm xuất hiện / nhặt | AirDrop / KilledOccultBoss (đảo ngược) | KilledOccultBoss (`PowerUpDisplay.Start`) / AirDrop 1 (`audioClips[1]`) |
| Multi kill | multikill, megakill, unstoppable, Godlike | multikill, megakill, Monsters kill (3 clip của MedalsUI); huy chương 3/4 lỗi chỉ số trong Unity → im lặng |
| Thua | Game Over | Glass break ngay, Game Over sau 0,85 s, nhạc đổi sang 1_3.End_Loss (lặp, 0,75) |
| Thắng | Victory + End_Win một lần | Victory + nhạc đổi sang 1_2.End_Win (lặp, 0,75) |
| Big Hand vỡ điểm yếu rồi chết | im | zom_dead_man1, âm lượng 0,1 (`BotBigHandDeadExplosion`) |
| Bắn / quay nòng | mỗi phát một nguồn mới, chồng lên nhau | một kênh như `WeaponController._audioSource` (phát mới cắt phát cũ) |
| Tên lửa nổ | At4 | At4 (prefab nổ) + M320 (`RocketController.explosionAudio`) |
| Chơi lại | âm thanh/hiệu ứng câm một lúc (số thứ tự sự kiện không về 0) | đặt lại khi chơi lại; nhạc nền quay lại |

## B3 — Hình ảnh

Bỏ (tự đặt): tia đạn (tracer), cầu va chạm dự phòng, ô loé màu phẳng, rung/loé/zoom/hitstop trong luật sự kiện (mặc định và S0–S4), xoay hiệu ứng va chạm về phía người bắn.

Thêm (đúng PLA):
- Rung camera mỗi phát bắn `ShakeCamera(0.1, 0.05)` với khoảng `shakeCam` của súng (W50 ±0,3, W87 ±1); tên lửa nổ 0,2 s, ±30 × 0,05 (`RocketController`, Map6_Zombie).
- `EffectUI` khi người chơi bị đánh: Saw/claw tô đỏ 500×500 đơn vị canvas, vị trí ngẫu nhiên trong dải của hướng màn hình, xoay ±45°, mờ dần 0,5 s + viền đỏ `UI_BattleAtlas1_Portrait_33`.
- `ScreenImpactEffect` khi thua: Broken_glass tô đen phủ màn hình +400 đơn vị, rung ±20 trong 5×0,02 s, giữ nguyên.
- VFX đã chuyển nhưng chưa dùng: `Electric` (giật điện lan), `BloodExplotionHead` (vỡ điểm yếu Big Hand).
- Ảnh: `pipeline/unity/convert-fx-ui.mjs` → `data/unity/fxui/*.webp` + `fxui.json` (nguồn, guid, sha256, vùng cắt); ~134 KB trong bản xuất.

Luật sự kiện chỉ còn **banner** (chữ). Tài liệu cũ còn hành động khác thì bị bỏ qua.

## Còn mở (không tự làm vì không xác định được nguồn)

1. **Vệt đạn**: `WeaponController._bullet` rỗng trong cả hai prefab súng; tham chiếu trong scene trỏ tới một đối tượng UI. Cần mở Unity xem có vệt đạn trong bản PLA chạy thật không.
2. **Hạt khi nhặt vật phẩm** (`PowerUpDisplay.CollectedEffect`): hệ hạt lồng trong prefab chưa được bộ chuyển VFX chuyển.
3. Chưa có ảnh chụp Unity để so từng map; công thức đã đúng Unity, độ giống chưa đo bằng ảnh.
