# 07 — HƯỚNG DẪN cho người dùng: đọc kết quả, duyệt quyết định, dựng và thử flow một map

> Dành cho người không cần đọc mã. Phần "Hiện tại làm được gì" nói thẳng cái gì dùng được **ngay hôm nay** và cái gì **chờ cài đặt** (chưa có dòng code nào được sửa trong đợt phân tích này).

## 1. Tóm tắt 10 dòng (đọc cái này trước)

1. Playable Unity (PLA) **không có cầu thang / leo tường** cho zombie. Zombie đi thẳng giữa các điểm, **mọi waypoint ở mặt đất**.
2. **"Tụt từ mái"** của playable là do **animation**: `bikini_Fall` xuất hiện cao ≈ 6,3 m rồi rơi (0,7 s), `Clim` xuất hiện cao 4–5 m rồi tụt; cả hai **bất tử 2,3–4 s** rồi mới chạy.
3. **"Leo từ cống"** là animation `ClimbUp`: zombie xuất hiện **dưới đất 2,1 m** đúng miệng cống, trồi lên trong ≈ 1,2 s, bất tử 4 s. **Nắp cống chỉ là cú bật nắp theo giờ (3 s)**, không sinh zombie, không nổ khi bắn.
4. Game gốc **WWZ** mới có địa hình thật: **nhảy từ mái** (parabol 5 m/s, cao +1,5 m) ở 20/24 khu, nhiều nhất **Map 7** (tới 18 m), rồi Map 2, 6, 5, 1; **Map 4 gần như phẳng**.
5. **Điểm dừng tấn công**: zombie thường dừng cách người chơi **3–8 m** (trung bình ≈ 4,5 m); Big Hand 4,6–6,9 m; Bomber/Dog 3,2–3,9 m; Chainsaw 5–6 m; **Ogre ≈ 16–18 m** (ném đạn máu).
6. **Studio hiện chỉ nội suy thẳng** giữa các điểm ⇒ chưa có rơi/nhảy/trồi/ngủ; cú nhảy mái của map WWZ đang bị làm thành **dốc thẳng**.
7. Đã viết **Spec** (`04`) và **9 flow map** (`05`) + hướng dẫn cho AI (`06`).
8. **7 câu hỏi Q1–Q7 bạn đã chốt** (mục 4); câu C1 (miệng cống) cũng đã chốt: ẩn nắp.
9. Mọi flow cần **bạn chơi thử ≥ 30 s** (Human Gate 2) — AI không tự duyệt cảm giác chơi.
10. Dung lượng: **Ogre +0,6–0,9 MB**, Map 6 đã vượt 5 MB — bạn **đã chấp nhận vượt** (Q4) và sẽ tối ưu sau; AI vẫn ghi số liệu, không tự cắt logic.

## 2. Xem kết quả phân tích bằng mắt

| Muốn xem | Mở file |
|---|---|
| Ảnh nhìn từ camera người chơi của từng scene | `docs/analysis/data/maps/img/<scene>_pov.png` |
| Đường đi zombie vẽ lên bản đồ nhìn từ trên (chấm = spawn, ô vuông = điểm đánh, tam giác xanh = bạn, vòng cam = cống) | `docs/analysis/data/maps/img/<scene>_routes.png` |
| Tất cả 17 map Studio một lượt | `docs/analysis/data/maps/img/studio_maps_montage.png` |
| Bảng số theo từng scene PLA | `docs/maps/01_PLA_SCENES.md` |
| Mỗi loại zombie làm gì, đứng đâu, anim/effect | `docs/maps/02_ZOMBIE_CATALOG.md` |
| Địa hình + map nào có gì | `docs/maps/03_TERRAIN_BEHAVIOURS.md` (bảng mục 4) |
| Flow từng map | `docs/maps/05_MAP_FLOWS.md` mục 3 |

Ảnh `scene_WWZ08-section1_*` bị **tối đen** (ánh sáng chưa nạp trong editor) — chưa xác minh bằng ảnh.

## 3. Hiện tại làm được gì trong Studio (chưa cần AI cài thêm)

* Mở màn mẫu rồi **đổi map** (Kịch bản › Bản đồ) và **chọn đường/điểm ra**: kéo điểm spawn, thêm/xoá điểm sau điểm ra (`ADR 0007`).
* Dùng khung nhịp có sẵn để dựng **phiên bản gần đúng** của flow `05` (chỉ dùng thứ Studio đã có): bầy theo đợt, Big Hand, bình gas, RapidFire, quà minigun, rocket, cutscene boss. Phần **rơi/nhảy/trồi/ngủ** thì ở bản hiện tại chỉ **bắt chước** bằng zombie đi thường (chưa có cú nhảy thật) — nhìn sẽ chưa giống mục tiêu.
* Chạy **Chạy bot kiểm tra** (tab Nhịp độ) để xem thắng/thua và thời gian.
* **Chơi thử**/**PlayTest** để cảm nhận; **Xuất bản › Xuất hàng loạt** để ra file theo map × mạng.

## 4. Quyết định bạn đã chốt (2026-12-04)

| # | Chốt | Ghi chú |
|---|---|---|
| Q1 | Theo gợi ý: cung Unity mặc định; rơi tự do khi rơi > 8 m **chỉ ở flow Map 7** | |
| Q2 | **Không** thêm bụi/rung khi chạm đất | giữ đúng Unity (chỉ có âm `zom_body_drop`) |
| Q3 | **Không** bật nắp cống | |
| Q4 | Chấp nhận vượt 5 MB (Ogre), bạn tối ưu sau | AI vẫn ghi số liệu |
| Q5 | Chỉ Big Hand + Ogre | bỏ Chainsaw |
| Q6 | Luôn tắt tách chồng | zombie có thể đứng chồng nhau như Unity |
| Q7 | Không tạo nắp/cống nhân tạo | |

**C1 — bạn đã chọn: ẩn nắp cống** ở `wwz02` (không animation), để zombie `crawl_bikini` trồi từ miệng hở.

## 5. Cách dựng/thử một flow map (khi đã cài đặt xong các Phase)

1. Mở studio (`ZombieHunterStudio.sh` hoặc `npm run studio`), chọn **Kịch bản › Thư viện**.
2. Chọn thẻ **flow của map** (ví dụ "Phố mái nhà (Map 7)") → **Áp dụng**. Studio nạp map + kịch bản.
3. Mở **Scene View**: xem đường zombie — màu **cam = chặng nhảy** (vẽ cung), **xanh lá = dốc**, biểu tượng ở điểm spawn cho **rơi/trồi/ngủ**. Kéo điểm nếu muốn đổi chỗ rơi/đáp. Vòng 3–8 m quanh người chơi = vùng điểm dừng hợp lệ; điểm đỏ = quá xa/gần.
4. Tab **Nhịp độ**: chỉnh số lượng/giãn cách/chờ từng đợt. Bấm **Chạy bot kiểm tra** → so với bảng nghiệm thu (`05 §5`): thắng 40–60 s, HP thấp nhất ≥ 35 %, người đứng yên thua 35–70 s.
5. **PlayTest ≥ 30 s**: kiểm 5 thứ — (a) 6–14 s đầu có zombie đến gần chưa; (b) set-piece có "wow" không; (c) cú rơi/nhảy mượt, không giật; (d) điểm dừng có hợp lý, zombie có chồng lên nhau xấu không; (e) ánh sáng/âm đủ rõ.
6. **Xuất bản › Xuất file**: chọn mạng; xem dòng **dung lượng** — **> 5 000 000 B là BUDGET** (xem mục 6; riêng Ogre bạn đã chấp nhận vượt).

## 6. Khi AI báo "BUDGET"

Nghĩa là bản build cuối > 5 MB. AI **không** tự bỏ logic. Cách xử lý do bạn chọn: (a) đổi map/bỏ Ogre (hiện bạn chấp nhận vượt cho Ogre); (b) chấp nhận chỉ xuất cho mạng không giới hạn thấp; (c) cho phép nén thêm (model/clip/audio) — AI sẽ đo và báo trước/sau.

## 7. Câu hỏi thường gặp

* **"Zombie nhảy giống Unity gốc không?"** Giống **cú nhảy WWZ** (đúng tốc độ, đúng độ cao cung). PLA không có cú nhảy này (nó có **rơi bằng animation**), nên Studio có cả hai.
* **"Sao Ogre đứng xa vậy?"** Nó đánh bằng đạn máu bay Bezier 3 s và sóng nổ mặt đất, không cận chiến (đúng code Unity). Đạn máu **bắn hạ được**.
* **"Zombie ăn xác thức khi nào?"** PLA: bắn trúng (cả nhóm dậy) hoặc hết 11 s. WWZ: **bắn bất kỳ phát nào** là dậy.
* **"Có cầu thang để zombie đi lên không?"** Dữ liệu chỉ có dốc thoai thoải (Map 4: 1,1–1,5 m; Map 2 khu 3: 5 m). Zombie dùng cùng animation đi, Y bám mặt dốc. Không có animation "bước từng bậc".
* **"Tại sao có chỗ ghi 'suy đoán'?"** Vì dữ liệu gốc không đủ (ví dụ hố/cống của WWZ không có marker; thứ tự đường của Licker/Stinger đoán từ tên). Mọi chỗ như vậy được gắn nhãn; đừng coi là chắc chắn.

### Kiểm hai mẫu trong Studio

Mở KICHBAN hoặc KICHBAN 2, chọn khu trong **Kịch bản › Bản đồ**, rồi mở **Chơi thử**. Ở **Cơ chế › Địa hình zombie**, bật **Dùng nhịp theo bản đồ** để nhóm dùng tuyến và zombie của khu đang mở. **Nhịp độ** hiện loại zombie và tuyến thực tế bên dưới nhóm tự chọn theo map. Khi chọn waypoint trong Scene View, mục **Kiểu chặng đến điểm này** cho phép chỉnh đi bộ, dốc hoặc nhảy. Tuyến dốc hiện màu xanh, tuyến nhảy hiện màu cam.

Ảnh đối chiếu nằm trong `studio/scratch/terrain-review/`. Để duyệt địa hình, xem cống và mặt tiền ở PLA wwz02, mái ở Map 7, cùng HUD giữ để bắn và nạp đạn ở Map 8. Xem các quyết định triển khai tại [ADR 0014](../adr/0014-dia-hinh-zombie.md).
