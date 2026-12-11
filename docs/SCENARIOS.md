# SCENARIOS — các màn đi kèm studio

**Mẫu trong bản build ngày 11/12/2026** gồm màn 1 PLA, màn 2 Order 1 và màn 3 Order 2. Hai mẫu Order gốc ở Map 1 Khu 1. Bản lưu cục bộ mở Order 1 trên Map 5 Khu 3 và Order 2 trên Map 1 Khu 1. Xem chỉ số riêng trong [giá trị zombie và vũ khí](../Playable/Zombie_Weapon_Value.md).

**Lịch sử 2026-12-02 (ADR 0008, `Playable/KICHBAN.md`).** Màn giao hàng khi đó (`data/levels`): **1** = bản gốc PLA (`BotConfigGameZombie 1`, 18 zombie); **2–6** = kịch bản KICHBAN trên năm map; **7–11** = preset S0–S4 cũ (bảng bên dưới, nay là thư viện, không giao hàng). Sinh bằng `node pipeline/scenarios/build.mjs` (hàm thuần trên bản gốc PLA; `--check` chạy bot).

## Ba mẫu đang mở trong Studio

Đối chiếu ngày 11/12/2026 với Studio tại `127.0.0.1:5159`. Máy chủ đọc mẫu gốc từ `studio/data/levels/` và nội dung đã lưu từ `studio/data/sample-overrides/`. Bản offline đóng gói cả hai. Bảng này ghi giá trị Studio nạp khi mở mẫu đã lưu.

| Thiết lập | Màn 1 · PLA | Màn 2 · Order 1 | Màn 3 · Order 2 |
|---|---|---|---|
| Map | `wwz02` | `wwz05_s3` · Map 5 Khu 3 | `wwz01_s1` · Map 1 Khu 1 |
| Súng đầu và thao tác | Weapon50, giữ để bắn | Assault Rifle, nút FIRE | LMG, giữ để bắn |
| FOV | Theo camera map | 60° | 60° |
| Lightmap / độ sáng / ambient | 1 / 1 / 1 | 1,5 / 1,5 / 1,5 | 1,5 / 1,2 / 1,2 |
| Nhịp đợt | 1 đợt, 18 con | 2 đợt, 10 + 10 con | 2 đợt, 17 + 1 con; một con trong đợt 1 đứng yên cho hướng dẫn |
| Quà có thời điểm cố định | RapidFire ở 6 s, quà súng ở 10 s | RapidFire ở 6 s đợt 1 | Không đặt quà theo thời gian |
| Quà đổi sang Minigun | Theo nhịp gốc PLA | Khi dọn đợt 1, tự nhận sau 5 s và mở store khi nhận | Khi đợt 1 còn 14 con, tự nhận sau 5 s; tiếp tục chơi |
| Cảnh báo máu thấp | Tắt | Bật ở 30% | Tắt |
| Tên lửa | Tắt | 2 quả ở đợt 2, bán kính 5 m, hướng dẫn nút tắt | 2 quả ở đợt 2, bán kính 7 m, đóng băng để hướng dẫn nút |
| Vật gây nổ đặt tay | — | 2 thùng dầu, bán kính 5 m, 1000 sát thương lên boss | 2 thùng dầu, bán kính 5 m, 500 sát thương lên boss |
| HUD và cảnh báo | HUD PLA | HUD gọn, banner theo sự kiện và viền zombie đỏ | HUD P2, tắt hàng huy hiệu và cảnh báo boss, giữ tiếng multikill |
| Kết thúc | Theo mẫu PLA | Thắng/thua, chạm end card mở store | Thắng/thua, chạm end card mở store |

Cả ba mẫu đặt máu người chơi 1000, độ nhạy 1, slerp 20, yaw từ −37° đến 37°, pitch từ −30° đến 30°, góc ngắm đầu `[0, 0]`. Hai Order đặt `endcard.afterSeconds = 0` và dùng độ trễ kết quả 1,5 s của sim. Cả hai mở GET MORE sau khi hết tên lửa. Chỉ số vũ khí, zombie và âm thanh nằm trong [bảng giá trị](../Playable/Zombie_Weapon_Value.md).

### Nhịp từng nhóm trong hai mẫu đã lưu

Mốc giây tính từ đầu đợt. Cột nhịp là khoảng cách giữa hai lần spawn trong nhóm.

| Mẫu · đợt | Nhóm theo thứ tự trong kịch bản | Số con | Bắt đầu (s) | Nhịp (s) |
|---|---|---:|---:|---:|
| Order 1 · 1 | Suit | 2 | 0,5 | 4 |
| Order 1 · 1 | Woman Mix | 2 | 2 | 5 |
| Order 1 · 1 | Suit | 3 | 10 | 3 |
| Order 1 · 1 | Chó tự nổ | 2 | 12 | 4 |
| Order 1 · 1 | Chó tự nổ, tuyến nhảy | 1 | 12 | 0,5 |
| Order 1 · 2 | Big Hand | 3 | 0,5 | 7 |
| Order 1 · 2 | Suit | 7 | 1 | 2,5 |
| Order 2 · 1 | Suit, tuyến trái | 4 | 1 | 2 |
| Order 2 · 1 | Woman Mix | 4 | 2 | 1,5 |
| Order 2 · 1 | Chó tự nổ | 3 | 5 | 3 |
| Order 2 · 1 | Woman Mix | 4 | 6 | 2 |
| Order 2 · 1 | Suit | 2 | 9 | 2 |
| Order 2 · 2 | Ogre | 1 | 0,3 | — |

Order 2 đưa một walker của đợt 1 ra đứng yên cho hướng dẫn; đồng hồ spawn của đợt chạy sau khi hạ nó. Tham số đặt zombie hướng dẫn là khoảng cách 25 m và góc lệch mặc định 4°. Hướng dẫn nạp kích hoạt khi còn 5 viên. Nạp nhanh chạy ở 0,5×, cộng 40 hoặc 80 viên, vùng hoàn hảo chiếm 25% thanh. Ogre dùng cutscene 3 s, giới thiệu 2,5 s, điểm yếu 800 máu tồn tại 5 s, choáng 3,5 s. Rung khi trúng đòn có thời lượng 0,15 s và biên độ 0,03. VFX `BomberExplotion_1` dùng tỉ lệ 0,7.

Order 1 có 1 điểm spawn chỉnh tay, 2 tuyến có waypoint chỉnh và 1 tuyến thêm. Order 2 có 3 điểm spawn chỉnh tay, 7 tuyến có waypoint chỉnh, 3 điểm bắt đầu tuyến riêng và 1 tuyến thêm. Tọa độ nằm trong `layout` của mẫu lưu. Khi xuất sang map khác, Studio lấy layout của map đích và đặt lại vật gây nổ theo tuyến.

## 5 map được chọn cho Order 1 và Order 2 (2026-12-09, ADR 0016)

| Map | ID Studio | Tuyến vào màn | Order 1 / Order 2 (byte): Studio v7 GameStorage, Xuất file ngay, Generic (đo 10/12/2026) | Số đo cũ (export CLI, trước khi tối ưu asset) |
|---|---|---|---:|---:|
| Map 1 · Khu 1 | `wwz01_s1` | Lối phố bên hông và mái gần hơn | 3.224.337 / 3.344.755 | 4.369.958 / 4.632.176 |
| Map 3 · Khu 3 | `wwz03_s3` | Lối hầm bên phải cho walker, chó chạy và bomber | 3.252.173 / 3.372.005 | 4.575.024 / 4.837.146 |
| Map 7 · Khu 1 | `wwz07_s1` | Lối hai bên phố và cú rơi từ mép mái | 3.154.074 / 3.273.563 | 4.713.180 / 4.975.192 |
| Map 5 · Khu 3 | `wwz05_s3` | Chó từ rail trên cao đáp xuống đường rồi chạy tới người chơi | 3.264.102 / 3.383.816 | 4.745.587 / **5.007.689** |
| Map 4 · Khu 1 | `wwz04_s1` | Tuyến có sẵn dọc đường ray và qua dốc thoải | 3.307.786 / 3.427.785 | 4.981.148 / **5.243.431** |

**Cập nhật 2026-12-10:** cột byte chính là số đo trên Studio v7 (GameStorage, upload 136, dựng từ commit `4826298`) bằng nút **Xuất file ngay**, profile Generic: cả 10 bản dưới 5.000.000 byte (còn trống 1,57–1,85 MB). Đủ 15 profile × 5 map × 2 Order (150 bản) đã đo: chỉ `facebook_html` vượt giới hạn 2.000.000 byte (vượt 1.154.086–1.427.785 byte); các profile HTML còn lại 3,15–3,43 MB, các profile zip 2,09–2,31 MB. Lưu ý: nút Xuất file ngay của v7 cần ngữ cảnh bảo mật (HTTPS hoặc localhost) vì bộ mã hóa Opus (WebCodecs) không có trên trang HTTP thường như `http://192.168.10.29:59411`. Cột "Số đo cũ" giữ làm lịch sử: đo trên mẫu gốc (màn 2 và 3) bằng export CLI, profile Generic, Base85 và runtime thô, khi đó Order 2 trên Map 4 Khu 1 và Map 5 Khu 3 vượt 5.000.000 byte. Bật nén runtime (`--compress --no-fit`) cho hai bản Generic này cho kết quả lần lượt **4.708.061** và **4.472.319** byte. Tọa độ preset được lưu trong `studio/src/game/sim/route-presets.json`. Các route từ dữ liệu map vẫn có thể được giữ khi kịch bản chứa chỉnh sửa riêng cho route đó.

Dữ liệu `data/levels` vẫn chỉ có màn 1 (PLA), 2 (Order 1 trên Map 1 Khu 1) và 3 (Order 2 trên Map 1 Khu 1). Map còn lại tạo bằng Publish › Xuất hàng loạt. Hai mẫu Order mặc định chọn năm map ở bảng trên. Lựa chọn đã lưu trong trình duyệt được ưu tiên. Bản đồ khu 3 của Map 3 và Map 5 chưa có flow riêng trong `docs/maps/05_MAP_FLOWS.md` mục 3.10 ("ghi chú chung cho khu 3"). Bình gas và thùng dầu của Order 2 tự đặt theo tuyến đi của từng map.

## Giá trị mặc định chung của zombie và vũ khí (cập nhật 2026-12-07 theo `Playable/Zombie_Weapon_Value.md` và `STUDIO_ZOMBIES` trong `scenario.mjs`)

Áp dụng cho **mọi kịch bản** (kể cả màn gốc PLA); kịch bản vẫn sửa riêng được ở Kịch bản › Người chơi (nhãn "●" = khác số mặc định, nút "Về số mặc định"). Mã: `STUDIO_ZOMBIES`, `PLAYABLE_WEAPONS`, `PLAYER_HP`, `MECHANICS.missileSupport` trong `studio/src/game/sim/scenario.mjs`.

| Đối tượng | Máu | Sát thương | Tốc độ | Nghỉ giữa 2 đòn |
|---|---:|---:|---:|---:|
| Zombie thường (nurse, patient, bikini… mọi `bot_zombie_nor_*`) | 200 | 15 | 2 m/s | 3,0 s |
| Chó cảm tử (`bot_zom_dog_suicide`; bản đồ chưa có chó thường) | 150 | 40 (nổ) | 4 m/s | 2,0 s |
| Bomber | 1500 | 100 | 2 m/s | — |
| Big Hand | 1000 | 50 | 3 m/s | 3,0 s |
| Boss Ogre | 10000 | 55 | 3 m/s | 3,0 s (sau đòn hoặc sau choáng) |

Người chơi: máu tối đa **1000**. Súng: Assault Rifle 30 dmg / 30 viên / 0,15 s / nạp 2,5 s / dự trữ 180; LMG 20 / 50 / 0,11 s / 3 s / 300; Minigun 30 / 100 / 0,08 s / 2,5 s / dự trữ vô hạn (thân súng PLA Weapon50). **Đạn dự trữ theo từng súng** (`weapons[id].reserve`, `null` = vô hạn); đổi súng thì nạp lại dự trữ của súng mới; số trong `player.reserve` chỉ còn đặt cho súng khởi đầu. Tên lửa: 1000 sát thương, bán kính nổ 8 m, tầm tìm mục tiêu 50 m, hồi 6 s. Ô đạn hiện `băng/∞` khi dự trữ vô hạn. Tư thế súng cầm tay (`fps-views.mjs`, `convert-playable-guns.mjs`): Assault Rifle pos (0,02 / -0,12 / 0,15), xoay (-3,5° / -2,5°), cỡ 0,45; LMG như rifle nhưng ngang 0,035, nghiêng -5°; Minigun pos (0,035 / -0,15 / 0,40), xoay (-7° / -2°), cỡ 0,45. Tia lửa đầu nòng gắn vào thân súng nên đi theo tư thế.

## Xuất hàng loạt: một kịch bản × nhiều map × nhiều mạng (2026-12-03)

**Publish › Xuất file › Xuất hàng loạt** (`src/app/modules/scenario/batch.js`): chọn kịch bản đang mở (đã sửa gì cũng tính), tích các map (17 map của catalog) và các mạng (mặc định cả 15), bấm một nút → một file zip `<map>/<mạng>/<file>` + `<map>/sizes.md` + `sizes.md` tổng (map × mạng, MB, "!" = lỗi/vượt giới hạn). Với mỗi map, kịch bản được chuyển bằng `withMap` (`sim/scenario.mjs`): đổi `map`, lấy FOV của map, **bỏ** những gì đặt trên map cũ (điểm ra/điểm vật phẩm đã kéo, đường đi thêm/bớt/sửa, đèn động) — phần còn lại giữ nguyên. Tab **Tối ưu** có mục **Bản xuất hàng loạt** dùng chung lựa chọn map, đo bản generic của từng map đã tích với đúng cài đặt tối ưu hiện tại và báo map nào vượt 5.000.000 byte (không tự cắt gì). Cài đặt tối ưu (mức chất lượng, asset riêng, nhạc) áp dụng cho mọi map.

## Order 1 — mẫu lưu ngày 11/12/2026

Map mặc định của mẫu lưu là Map 5 Khu 3. Đợt 1 có 10 zombie gồm cả chó tự nổ, quà tăng tốc bắn xuất hiện sau 6 s. Dọn đợt 1 thì minigun rơi. Bắn trúng quà hoặc đợi 5 s để nhận và mở store. Đợt 2 có 3 Big Hand và 7 zombie thường, mở 2 tên lửa. Mẫu lưu tắt hướng dẫn tên lửa và giữ nút GET MORE sau khi dùng hết tên lửa. Biến thể nhận súng sớm và mở store ở cuối được ghi trong [yêu cầu Order 1](../Playable/KICHBAN.md).

## KICHBAN — một kịch bản chung, năm map (màn 2–6, LỊCH SỬ đợt 02/12; danh sách hiện hành ở mục "5 map được chọn" phía trên)

| Màn | Map | Ghi chú |
|---|---|---|
| 2 | `wwz01_s1` (Map 1) | |
| 3 | `wwz03_s1` (Map 3) | |
| 4 | `wwz05_s1` (Map 5) | |
| 5 | `wwz06_s1` (Map 6) | |
| 6 | `wwz08_s1` (Map 8) | trong nhà |

Cùng một kịch bản, chỉ khác map và tên (test `tools/tests/zh_playable_test.mjs` kiểm hai màn khác nhau đúng ở `map`, `id`, `name`):

1. **Đầu**: HUD như ảnh tham chiếu (thanh máu, "KILL THEM ALL" to có viền đỏ vài giây đầu, đạn `30/480`), súng **assault rifle (carbine) có tay**, nút **FIRE đỏ** bottom-right, chữ **"SWIPE TO KILL ZOMBIES" nhấp nháy** + **bàn tay nhấp nháy** hướng dẫn vuốt, nhạc nền, tiếng đạn to (0,85).
2. **Đợt 1**: 5 Nurse + 4 zombie thường (HP 100 khi dựng; nay theo số mặc định chung 200), rơi **vật phẩm bắn nhanh** (RapidFire) ở giây 4.
3. **Hết đợt 1**: rơi **súng mới (minigun)**; bắn trúng (hoặc tự nhặt sau 6 s) → đổi súng, hiện nút **"CLAIM YOUR GIFT!"** (mở store, 5 s); đợt 2 bắt đầu 2,5 s sau đó. Quay lại từ store thì chơi tiếp (host tạm dừng khi trang ẩn).
4. **Đợt 2**: 2 **Big Hand** (boss to, chậm; số mặc định nay 1000 máu / 50 sát thương / 3 m/s) + 4 Nurse; mở **nút tên lửa** kèm hướng dẫn nhấp nháy (chữ + bàn tay): **2 quả**, sát thương 1000, bán kính 8 m, hồi 6 s (số mặc định chung; lúc dựng là 220 / 6 m); hết quả thì nút thành **GET MORE** (mở store).
5. **Kết**: thua → tên game + "YOU DIED" + nút **REPLAY** (nhịp nhẹ) mở store; thắng → tên game + "YOU WIN" + nút **PLAY NOW** mở store.

Điều khoản trung thực: tự mở store khi nhận súng **không** làm vì nhiều mạng cấm chuyển hướng không do chạm (`cta.autoAfterSec` bị khoá theo profile); thay bằng nút bấm. "Nhấp nháy" của hai nút kết là nhịp phóng to (`pulse`), chữ và bàn tay là nhấp nháy mờ (`blink`, idle mới của UI runtime). Chỉ số súng carbine / LMG là **giá trị studio** (xem `docs/GAMEPLAY.md`), minigun = `Weapon50` của PLA; kích thước sát thương tên lửa là giá trị studio. Bot kiểm tra (số đo cũ của đợt 02/12, trước khi đổi số mặc định, chưa đo lại): thắng 24–38 s, không mất máu; người đứng yên thua sau ~51–63 s.

## KICHBAN 2 — bản thiết kế ban đầu (2026-12-03, ADR 0013)

Dựng lại playable tham chiếu `html_ZH14_op4_Playable_Tutorial_Manh.html` với map / súng / zombie của mình (`Playable/KICHBAN.md` "Order playable 2"). Sinh bằng `kichban2()` (`pipeline/scenarios/build.mjs`), Map 1; map khác = Publish › Xuất hàng loạt (`withMap`; bình gas tự đặt theo tuyến đi của map).

1. **Điều khiển**: giữ để ngắm + bắn (không có nút bắn), súng **LMG có tay** (20 sát thương, 0,11 s, **50 viên**, nạp 3 s, dự trữ 300 viên). HUD kiểu ref: thanh tiêu diệt + hàng 5 huy hiệu trên, thanh máu dọc và ô đạn (nút nạp) bên trái. *[Bản 03/12; từ 10/12 không còn hàng huy hiệu, ô đạn nâng lên sát thanh máu, xem “Cập nhật 2026-12-10” bên dưới.]*
2. **Hướng dẫn**: "HOLD TO SHOOT" (nhân vật, vòng đỏ quay trên zombie, vùng giữ, tay); còn 3 viên → đóng băng + làm tối + "TAP THIS BUTTON TO RELOAD"; nạp đạn chậm, chạm để nạp nhanh +30 (vùng vàng) / +50 (vùng xanh) viên.
3. **Đợt 1**: 14 nurse theo nhịp của ref; bình gas nổ giết cả nhóm (multikill → huy hiệu GOOD JOB … PERFECT); còn ≤ 2 con thì **minigun rơi**, *[số của bản 03/12: 14 nurse, huy hiệu bật, rơi khi còn ≤ 2; từ 10/12: 17 nurse, huy hiệu tắt, rơi khi còn ≤ 14]* bắn / tự nhặt sau 6 s → đổi súng + nút "CLAIM YOUR GIFT!".
4. **Đợt 2**: **một boss** (cập nhật 07/12: **Ogre** thay BigHand, 10000 máu / 55 sát thương / 3 m/s theo số mặc định chung; lúc dựng ban đầu là BigHand 20 000 / 60 / 1,35 m/s) vào bằng cutscene 3,5 s + rung nhẹ; khi nó tấn công: hoạt ảnh chậm 0,2× + điểm yếu hiện (đỏ, 800 máu, 5 s; số lúc dựng, chưa đối chiếu lại sau khi chuyển sang Ogre), đủ sát thương → **choáng** (ngắt đòn, tiếng + rung), rocket nổ trúng cũng làm choáng; bị đánh → rung màn hình. Mở nút tên lửa kèm hướng dẫn đóng băng, 2 quả, hồi 6 s, hết thì GET MORE → store.
5. **Kết**: như KICHBAN 1 (thẻ thắng / thua của ADR 0012: tên game, YOU WIN / YOU LOSE, PLAY NOW / REPLAY nhấp nháy → store).

Bot kiểm tra ngày 03/12, trước khi đổi số mặc định và boss, thắng 36–48 s. Người đứng yên thua khoảng 43 s. Mục “5 map được chọn” lưu số đo dung lượng ngày 10/12.

## Ánh sáng và số liệu (2026-12-02, ADR 0011)

- Màn KICHBAN (2) mang `lighting: { lightmap: 1.5 }` (2026-12-03, theo yêu cầu "tăng độ sáng, chỉnh lightmap trước"): **chỉnh của studio**, không phải số Unity. `lightmap` nhân cường độ lightmap nướng của map (chỉ map, không đổi bầu trời/súng/hiệu ứng; 0,25–4); độ sáng khung hình và đèn động là bước sau, người dùng tự thêm trong Scene. Muốn đúng Unity: **Kịch bản › Bản đồ › Ánh sáng › Về mặc định**. Màn 1 không có khoá này. (Trước đó 2026-12-02 là `brightness 1.2 / ambient 1.8` trên màn 2–6.)
- **Kịch bản › Người chơi** có thêm hai phần **Vũ khí** và **Zombie** (trước đây Vũ khí nằm ở Nhịp độ). Số zombie (`zombieStats`): máu, sát thương mỗi lần đánh, tốc độ chạy, nghỉ giữa hai đòn; chung cho mọi zombie cùng loại.
- **Thư viện**: thẻ màn mẫu có ảnh map; mở một màn mẫu rồi sửa thì có thể **Lưu thay đổi vào mẫu** (lưu vào `data/sample-overrides/` khi chạy máy chủ hoặc trong trình duyệt khi mở offline, `Khôi phục mẫu gốc` bỏ bản ghi đè). Tệp `data/levels/*.json` không bao giờ bị ghi.

## Preset cũ S0–S4 (đã bỏ khỏi studio 2026-12-03; giữ lại để tham khảo ý tưởng)

Cập nhật 2026-12-01 (ADR 0005: luật chỉ còn banner; rung/loé/zoom tự đặt đã bỏ, hiệu ứng màn hình là của PLA). Mọi kịch bản chỉ dùng cơ chế có thật (xem `docs/GAMEPLAY.md`), một link store chung. Trong studio: panel **Kịch bản › Thư viện › Áp dụng**.

| # | Tên | Ý tưởng | Cơ chế dùng | Trình bày (không đổi luật) |
|---|---|---|---|---|
| S0 | Ga ngầm — Vũ khí quà | Nhịp của playable mẫu trên game thật: 5 đợt ngắn, đợt cuối dồn | điều khiển kiểu mẫu (vuốt + nút bắn), đạn dự trữ 480, thua mềm → quà Weapon87, cảnh báo máu thấp, RapidFire ở đợt 3 | hướng dẫn vuốt → bắn, banner WAVE n, "NEW WEAPON!" khi nhận súng quà, multi-kill |
| S1 | Giữ vững — Suýt thua | Bắt đầu ở 35 % máu, chó + bomber + 20 nurse dồn tới | máu khởi đầu 35 %, cảnh báo máu thấp, nút hồi máu, Undying, chậm dần kill cuối | banner "LOW HP — TAP + TO HEAL!", "SECOND WIND!", "YOU SURVIVED!" |
| S2 | Phục kích — Bất ngờ | Mở đầu yên tĩnh; kill thứ 4 kích hoạt bomber + chó (BotConfig `BotkillSpawn`) | onKill spawn, nút tên lửa, Respawn, báo còn ít zombie, RapidFire ở kill 3, đổi súng đợt 2 | "AMBUSH! BOMBERS INCOMING"; tên lửa nổ rung camera như PLA (RocketController) |
| S3 | Mưa đạn — Sảng khoái | Ngắn, đã tay: booster ngay từ đầu, bầy 24 nurse | RapidFire 0,5 s, đổi súng 4 s, giật điện lan (cờ PLA), chậm dần kill cuối | FOV 40, multi-kill, "CLEARED!" |
| S4 | Trùm Big Hand | Khởi động 6 nurse, rồi trùm Big Hand (cấu hình Map 6 của PLA) bước vào | BigHand: điểm yếu ×1,5, vỡ ở 600 sát thương thì chết ngay; RapidFire giữa trận; cảnh báo máu thấp | "BOSS: BIG HAND!", "WEAK POINT!" mỗi 2 phát trúng điểm yếu, "WEAK POINT DESTROYED!", "BOSS DOWN!" |

## Kết quả bot (sim tất định, 3 seed mỗi dòng; `docs/analysis/data/scenario_check.txt`)

Bot = ngắm có tốc độ quay (90 + 270 × skill °/s), thời gian phản xạ (0,12 + 0,5 × (1 − skill) s), ngắm lại mỗi 0,6 s, chỉ bắn mục tiêu nhìn thấy (tường chặn đạn), giữ cò khi đã vào mục tiêu; "bot weak" nhắm điểm yếu. Đây là **ước lượng**, không phải người chơi thật.

| Kịch bản | bot 1.0 | bot 0.3 | đứng yên |
|---|---|---|---|
| Bản gốc PLA | thắng | thắng | thua |
| S0 | thắng 32–38 s, HP 99–100 % | thắng | thua ~92,6 s (thua mềm nếu bật) |
| S1 | thắng 19–25 s, HP thấp nhất 35 % | **thua 1/3**, 2 lần thắng với 33 % HP | thua ~16,5 s |
| S2 | thắng 23–28 s | thắng | không kết thúc trong 120 s (chưa kill thì không có phục kích) |
| S3 | thắng ~15,8 s | thắng | thua ~23,5 s |
| S4 | thắng 11,5–18 s, HP 97–100 % | thắng | thua ~64 s |

Nhận xét trung thực:
- Game gốc PLA dễ (minigun 100 dmg hạ nurse 100 HP một phát). Từ khi tường chặn đạn (đúng Unity), S1 thật sự suýt thua: bot yếu thua 1/3 lần. Không đổi số liệu luật để làm khó.
- Muốn khó hơn mà vẫn đúng luật: tăng số chó/bomber, giảm giãn cách, cho chúng đi đường ngắn (`ZombieSuicide` có 4 đường), hạ máu khởi đầu.
- S2 với người chơi đứng yên không kết thúc: nên đặt "Hiện màn kết thúc sau … giây" (tab Kết thúc) khi xuất cho mạng cần thời lượng cố định.

## Tự tạo kịch bản mới

1. Thư viện › Áp dụng một kịch bản gần giống → sửa ở các tab Nhịp độ / Người chơi / Cơ chế / Sự kiện / Kết thúc.
2. Nhịp độ › **Chạy bot kiểm tra** sau mỗi thay đổi lớn.
3. Thư viện › **Lưu thành preset** (lưu trong trình duyệt) và **Tải file .json** để chia sẻ.
4. Chơi thử (nút Chơi thử / PlayTest), rồi Xuất bản.

### Thay đổi mẫu gốc Order 2 từ ngày 10/12/2026

Mẫu gốc được sinh bởi `kichban2()`. Giá trị của mẫu đã chỉnh nằm ở bảng đầu tài liệu.

- **Tắt cơ chế huy hiệu multikill và hàng thành tựu trên HUD.** `mechanics.medals.enabled = false`; `p2Elements()` (`src/game/hud2.mjs`) không sinh `medalDim/On/Cnt0-4` nữa (có tham số `p2Elements({ medals: true })` để dựng lại hàng đó) và `hudDoc.assets` không mang 5 sprite huy hiệu. Tiếng multikill / megakill cổ điển (`SOUNDS.multiKill`, 3 kill trong 1 s: multikill, megakill, Monsters_kill) **vẫn bật**, không dính tới cơ chế huy hiệu (cập nhật cùng ngày). Code `medals` / `MEDAL_TIERS` / sự kiện `medal` giữ nguyên, chỉ không bật.
- **Zombie đợt 1: 14 → 17 con thường** (3 + 5 + 3 + 2 + 1 + 3), cộng boss = **18** trên thanh tiêu diệt (trước đó 15).
- **Quà súng rơi sớm hơn**: `roundGift.atLeft` **→ 14** (số cũ trong mặc định là 2; bản Studio đã lưu đè là 10). Với 17 con thì minigun rơi sau khi giết con thứ 3 thay vì cuối đợt. Trường này là "Rơi khi còn ≤ zombie" trong Kịch bản › Cơ chế.
- **Khối "Vũ khí và đạn" và bản sao "Nút nạp đạn hướng dẫn"** nâng lên 16 đơn vị thiết kế (`AMMO_Y = -123`, trước -107; `src/game/hud.mjs`) để ô lục giác chạm chân thanh máu. Hai nhóm vẫn là hai nhóm: bản sao hướng dẫn phải nằm *trên* lớp làm tối nên không thể gộp vào cùng một nhóm liền kề; chúng đã được liên kết (`linkAmmoHex`: sửa bản sao thì ô thật theo) và dùng chung hằng số vị trí.
- Mẫu gốc hướng dẫn nạp khi còn 3 viên, cộng 30/50 viên khi nạp nhanh, tự nhặt súng sau 6 s và dùng cutscene Ogre 3,5 s.
- Bản ngày 11/12 mang viền zombie `#fd171e`, nét 1, độ đục 1. Âm chết nữ, nam và chó dùng chung giới hạn 2 lần/s. Tiếng vỡ đầu giới hạn 2 lần/s, multikill 0,8 lần/s. Chạm nền hoặc nút CTA trên end card thắng/thua đều mở store.
- Bình gas tự đặt dùng khoảng cách 7–32 m theo tọa độ đã làm tròn và lưu. Các điểm đặt tay của mẫu lưu vẫn đi theo dữ liệu bố cục.
- Bot kiểm tra (`build.mjs --check`, màn 3): thắng 57–62 s ở mọi mức kỹ năng, máu thấp nhất ≥ 95 %; người đứng yên thua (timeout 120 s).
