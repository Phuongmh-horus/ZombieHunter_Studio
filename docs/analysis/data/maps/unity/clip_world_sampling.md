# Lấy mẫu clip trên prefab thật (Unity MCP, 2026-12-04)

Cách làm: `InstantiatePrefab` tại (0,0,0), tắt Animator, `AnimationClip.SampleAnimation(animatorGO, t)` rồi đọc toạ độ thế giới của bone `root/hip` (độ cao hông). Mỗi clip lấy mẫu **riêng lẻ** (không blend), nên khi nối hai clip trong controller có thể có bước nhảy. Kết quả này **giải quyết** mục "[?] offset 2,617 m" trong `normal_zombies_terrain_code.md` mục 10.

| Prefab | Clip | t (s) | Hông y (m) | Offset GameObject Animator y |
|---|---|---:|---:|---:|
| `bot_zombie_nor_bikini_Fall` | `Nhay` (1,35 s) | 0 | **6,47** | 1,30 |
| | | 0,20 | 4,97 | 0,83 |
| | | 0,41 | 2,28 | 0,12 |
| | | 0,68 | 0,48 | 0 |
| | | 1,35 | 0,17 (nằm) | 0 |
| | `Zombie_StandUp` | 0 → 2,73 | 0,16 → 0,94 *(từ `crawl_bikini`; trên Fall còn +2,62 vì offset của clip trước)* | — |
| `bot_zombie_nor_woman_mixTestClim` (Clim) | `zom_nhayxuong` (1,87 s) | 0 | **5,13** | 2,62 (hằng số) |
| | | 0,28 | 4,04 | 2,62 |
| | | 1,87 | 3,89 | 2,62 |
| | `Nhay` (nối sau, nhưng Start 2,3 s cắt ở ≈0,5 s) | 0 → 0,41 | 6,47 → 2,28 | 1,30 → 0,12 |
| `bot_zombie_nor_crawl_bikini` (cống) | `ClimbUp` (5,07 s) | 0 | **−0,98** (gốc `root` −2,09) | 0 |
| | | 0,76 | −0,21 | 0 |
| | | 1,52 | 0,18 (trồi hẳn lên mặt đất, đang bò) | 0 |
| | | 2,53 | 0,21 | 0 |
| | | 5,07 | 0,95 (đứng) | 0 |

## Kết luận dùng cho Studio

1. **Fall (`bikini_Fall`)**: xuất hiện ở độ cao **≈ 6,3 m** trên điểm spawn (hông 6,47 m), rơi tự do ≈ 0,7 s, nằm sấp tiếp đất (hông 0,17 m) rồi `Zombie_StandUp` 2,73 s; bất tử 4,0 s; tiếng `zom_body_drop` ở 0,6 s (≈ lúc chạm đất).
2. **Clim (`woman_mixTestClim`)**: xuất hiện **trên cao ≈ 4–5 m** (hông 5,13 → 3,89 m trong 1,87 s: tư thế bám/tụt dọc một mặt tường/mái), sau đó `Nhay` bị cắt ở ≈ 0,5 s (đang rơi, hông ≈ 2,3 m) rồi chuyển thẳng sang `Move` ở mặt đất (blend 0,25 s) → khi nhìn là "tụt xuống từ mái, chạm đất, chạy". Bất tử 2,3 s. Đây đúng là hành vi "tụt xuống từ mái nhà" người dùng nhắc; waypoint của nó vẫn phẳng (y mặt đất).
3. **Crawl (`crawl_bikini`, cống)**: xuất hiện **dưới mặt đất ≈ 2,1 m** (gốc `root` −2,09), trồi lên mặt đất trong ≈ 1,1–1,5 s (hông −0,98 → 0,18), bò/ngồi tới ≈ 3 s rồi đứng dậy (hông 0,95 ở 5,07 s). Bất tử 4,0 s. `SpawnPoint` nằm ngay dưới nắp cống (y −0,346).
4. Bộ nhớ đệm bounds của `SkinnedMeshRenderer` không được cập nhật khi lấy mẫu thủ công, nên không dùng cột bounds; chỉ dùng toạ độ hông.
