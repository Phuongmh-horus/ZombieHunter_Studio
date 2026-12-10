# ADR 0013 — Playable 2 ("KICHBAN 2"): kịch bản dựng lại từ playable tham chiếu, 2026-12-03

Trạng thái: **đã áp dụng**. Nguồn yêu cầu: `Playable/KICHBAN.md` mục "Order playable 2". Playable tham chiếu: `/home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html` (bản Luna của một dự án Unity cùng họ với PLA). Phân tích chi tiết: `docs/analysis/PLAYABLE2_REF.md`.

## Cách phân tích tham chiếu

Chạy bản tham chiếu bằng Chrome headless và đọc **đối tượng sống** của nó (lớp C# biên dịch sang JS vẫn có `toString`; thể hiện singleton có giá trị đã serialize). Nhờ đó các số `[ref]` dưới đây là **số thật của playable**, không phải đo bằng mắt. Script và kết quả: `docs/analysis/data/playable2/` (`dump3` = mã các lớp, `dump5/6` = giá trị, `instances.json`, `lists.json`, `boss.json`, `play2.mjs` = chơi tự động chụp khung hình).

## Quyết định

| # | Vấn đề | Quyết định |
|---|---|---|
| D1 | Một tài liệu, hai playable | Vẫn **một** tài liệu `zh-scenario`. Playable 2 = màn **3** (`data/levels/3.json`, sinh bởi `kichban2()` trong `pipeline/scenarios/build.mjs`, Map 1); map khác = `withMap` lúc xuất như KICHBAN 1 (Publish › Xuất hàng loạt dùng được ngay). Hai test đếm "đúng hai màn giao hàng" (`zh_playable_test`, `zh_batch_test`) đổi thành ba; `zh_release.mjs` `SHIPPED = 3`. Đây là thay đổi do yêu cầu, không phải hạ ngưỡng. |
| D2 | Công tắc mới (đều **trơ khi tắt**, test chứng minh bằng so `digest` với tài liệu cũ) | `mechanics.medals` (huy hiệu multikill, số [ref] của `AchievementEvaluator`), `gasProps` (bình gas nổ), `activeReload` (nạp đạn nhanh), `reloadTutorial` (đóng băng khi còn ≤ 3 viên), `bossFight` (cutscene, điểm yếu, choáng), `hitShake`; tham số thêm: `roundGift.atLeft`, `missileSupport.tutorial`. Hàm thuần: `src/game/sim/p2.mjs`. Panel Kịch bản › Cơ chế hiện chúng tự động (nhãn vi + en, nguồn "Playable mẫu"). |
| D3 | HUD | `scenario.hud = 'p2'` + `hudDoc` chọn HUD playable 2 (bộ sinh `src/game/hud2.mjs`, khoá đọc `hud2scope.mjs`): thanh tiêu diệt + hàng 5 huy hiệu, thanh máu dọc bên trái, **ô đạn lục giác = nút nạp đạn**, thanh nạp nhanh, bảng hướng dẫn có nhân vật, làm tối + tiêu điểm. HUD này **thay** HUD cổ điển (không chồng lên) và là **dữ liệu của tài liệu kịch bản** (`hudDoc`: phần tử + ảnh + nine-slice, do `kichban2()` sinh từ `hud2.mjs`), nên playable 1 không gánh ảnh lẫn mã của playable 2 (đo: nếu chồng lên, màn 1 vượt 5 MB). Cần sửa lõi nhỏ: `resolveUiDoc(adapter, settings, level)` truyền màn cho `ui.defaultDoc(level)` (`doc.mjs`, `game-hooks.js`, `host.js`; ghi `core-deviations.json`). |
| D4 | Luồng chơi | Đợt 1: 14 zombie thường (2+4+3+2+1+2 như [ref] `ConfigGame_Tutorial`), huy hiệu, bình gas; **hướng dẫn "HOLD TO SHOOT"** (vòng đỏ quay trên zombie gần nhất cho 3 lần giết đầu, tay, vùng giữ nét đứt); còn 3 viên thì **đóng băng + làm tối + "TAP THIS BUTTON TO RELOAD"**, nạp đạn chạy chậm (0,5×) và chạm bất kỳ chỗ nào để kết thúc sớm cộng 40 viên (80 nếu ở phần đầu thanh) — [ref] `WeaponBase.Reload/OnReloadFast`. Còn ≤ 2 zombie thì **minigun rơi** (theo KICHBAN; bản tham chiếu thả súng đôi 1,5 s sau hướng dẫn nạp), bắn hoặc tự nhặt sau 6 s. Đợt 2: **một boss**, cutscene 3,5 s (camera trượt tới boss, hai dải đen che HUD, rung nhẹ), rồi hướng dẫn tên lửa (đóng băng + làm tối + tiêu điểm), 2 quả, hồi 6 s, hết thì GET MORE → store. |
| D5 | Boss | Logic theo [ref] `BossZomSwat_Attack`: nghỉ 2 s, chọn ngẫu nhiên (seed) một trong 3 chiêu (`BOSS_SKILLS`), hai chiêu có **cửa sổ chậm** (hoạt ảnh 0,2×, **không** phải `timeScale` toàn game: đúng bản tham chiếu) và **điểm yếu** hiện 5 s với 800 máu; gây đủ sát thương lên điểm yếu → **choáng** (ngắt đòn, không còn cú đánh nào của chiêu đó, tiếng choáng); rocket nổ trúng boss cũng làm choáng ([ref] `Rocket.CheckHitExplosion → ExplosinArrmor`). Boss bị đánh → `playerHit` + rung màn hình. **Mô hình boss là đồ thế chỗ**: `bot_zom_bighand` (boss_zom_swat không có trong WWZ/PLA); máu 20 000 (ref 11 500: minigun mạnh gấp 5 LMG của ref), sát thương 60, tốc độ 1,35 (ref). Không có clip choáng thật: dùng clip idle + rung (`ZOMBIE_STATES.stun`). |
| D6 | Bình gas | `OxygenTanks` của ref = `PLA/ManhGV/BinhGa/Oxygen_tanks_02` (đã chuyển đổi). Bắn trúng nổ, giết mọi zombie thường trong bán kính 3,5 m (boss nhận `damage`), bình bên cạnh nổ theo sau 0,18 s; kill tính vào huy hiệu. **Vị trí suy ra từ tuyến đi của map** (`explosivePoints`: cách tuyến 1,4 m, 30–70 % quãng đường, 7–32 m, trong góc nhắm, tránh collider) nên một kịch bản chạy trên mọi map; `layout.explosives` ghi đè (xoá khi đổi map). |
| D7 | Âm thanh | Huy hiệu: 5 clip `MedalsUI` của PLA; nổ bình = M320 (cùng tên lửa); boss: `BossComingAlert` (cutscene), `Tanker_Pain1` (choáng); nạp nhanh: chuông UI WWZ. Tiếng nổ gầm boss `Tanker_Roar` đã chuyển nhưng **không đóng gói** (25 KB, ngân sách). Chỉ phát đúng clip kịch bản dùng; chỉ mục âm thanh xuất ra rút gọn (chỉ clip dùng, chỉ tier `ad`). |
| D8 | Ngân sách | Xem mục dưới. Không cắt logic. |

## Tạm thời / tự dựng (báo người dùng)

- **Nhân vật hướng dẫn**: ảnh `Deco_tutorial_Lady` của WWZ (cùng phong cách, không phải ảnh của bản tham chiếu: không có trong PLA/WWZ).
- **Boss**: BigHand thay SWAT; tiếng boss/choáng/nạp nhanh là clip thế chỗ; không có nhạc riêng khi đánh boss (bản tham chiếu có `soundCombatBoss`, hai dự án không có).
- **Bàn tay giữ** ghép từ lớp `HandTut` của PLA (bố cục `uiTapToPlayZombie.prefab`); **mũi tên cong**, **vùng giữ nét đứt** và **thanh nạp nhanh** là hình tự vẽ (không có ảnh nguồn).
- Tên lửa vẫn là hỗ trợ tìm mục tiêu (KICHBAN 1), không phải đạn bay như bản tham chiếu.
- Số liệu studio: boss 20 000 máu / 60 sát thương, hiển thị boss ở 80 % tuyến đi, rocket 220 sát thương / bán kính 6 / hồi 6 s, bình gas bán kính 3,5.

## Đo dung lượng (bản xuất `generic`, byte; giới hạn 5.000.000)

Playable 2: Map 1 4.894.530 · Map 3 4.792.406 · Map 5 **4.957.502** · **Map 6 5.302.929 (BUDGET)** · Map 8 4.751.766. Map 6 vượt giới hạn với **mọi** kịch bản (KICHBAN 1 trên Map 6: 5.254.576 trước thay đổi này) — chọn preset Cân bằng ở tab Tối ưu. Màn 1 (PLA gốc) **4.999.259** (trước 4.977.555; chỉ còn 741 B dưới giới hạn), màn 2 4.865.556 (trước 4.843.633). Nguyên nhân tăng: **script runtime của bản xuất được nhúng thô** (không nén), mã playable 2 thêm ~36 KB. Đã lấy lại: HUD P2 (9,9 KB) chuyển thành dữ liệu của tài liệu kịch bản (`hudDoc`, `hud2.mjs` chỉ còn là bộ sinh dùng trong `pipeline/`, test canh việc runtime không import nó), chỉ mục âm thanh xuất ra rút gọn, bỏ clip gầm của boss, rút gọn chuỗi `origin`. Ai thêm tính năng vào runtime sau này phải tính đến: màn 1 gần như hết chỗ. Không có gì được đánh dấu `network-verified`.

## Chưa làm

- Sửa vị trí bình gas bằng chuột trong Scene (hiện sửa qua `layout.explosives`; mục `prop` của seam Scene chưa có).
- Ô chọn "Kiểu HUD" trong panel Kịch bản (hiện `hud` đặt trong `build.mjs` / tệp JSON).
- Boss Ogre của PLA (`boss_zom_ogre_optimize`, có cơ chế điểm yếu thật, đã chuyển đổi vào `data/unity/models`): thêm ~0,6–0,9 MB nên chưa dùng; người dùng quyết nếu muốn đổi ngân sách lấy hình boss đẹp hơn.
- Kiểm bằng bot người thật: bot kiểm tra thắng 36–48 s, không chết; người đứng yên thua ~43 s.

## Cập nhật 2026-12-10 (yêu cầu người dùng; các quyết định D2–D4 ở trên là bản gốc 03/12, giữ nguyên làm lịch sử)

| Hạng mục | Bản gốc (D2–D4) | Từ 10/12 |
|---|---|---|
| Huy hiệu multikill (`mechanics.medals`) + hàng 5 huy hiệu trên HUD | bật | **tắt**; `p2Elements({ medals })` mặc định `false`, không còn 5 sprite huy hiệu trong `hudDoc.assets`; tiếng multikill / megakill cổ điển **giữ** |
| Zombie thường đợt 1 | 14 (2+4+3+2+1+2) → thanh tiêu diệt 15 | **17** (3+5+3+2+1+3) → thanh tiêu diệt **18** |
| `roundGift.atLeft` (minigun rơi khi còn ≤ N con) | 2 | **14** |
| Ô vũ khí/đạn + bản sao nút nạp hướng dẫn | `y = -107` | `y = -123` (`AMMO_Y`, `hud.mjs`): sát thanh máu |

Ghi chú: hai nhóm UI "Vũ khí và đạn" / "Nút nạp đạn hướng dẫn" không gộp thành một nhóm vì bản sao hướng dẫn phải vẽ trên lớp làm tối; chúng đã được liên kết vị trí/cỡ (`linkAmmoHex`). Các kết quả đo và mô tả của task gốc (bot thắng 36–48 s, "14 zombie", "huy hiệu") là của **phiên bản cũ**. Bot kiểm tra với số mới: thắng 57–62 s.
