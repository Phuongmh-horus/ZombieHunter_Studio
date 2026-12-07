# 05 — Flow từng map: nhịp chơi, địa hình, zombie, set-piece

> Mục đích: mỗi map có một **kịch bản chơi riêng** hợp địa hình thật của nó (dữ liệu khảo sát WWZ + playable PLA), đúng luật (dùng cơ chế có thật), nhìn đẹp, có nhịp hấp dẫn.
> Cách đọc: mục 1–2 là khung chung; mục 3 là **thẻ flow** cho từng map (Map 1…8 + wwz02 PLA); mục 4 là ví dụ kịch bản JSON hoàn chỉnh; mục 5 là bảng nghiệm thu.
> Nhãn: **[DATA]** lấy từ khảo sát (`docs/maps/data/map_sheets.md`, `docs/analysis/data/maps/wwz_houses_survey.md`), **[PLA]** từ playable, **[DESIGN]** đề xuất của tài liệu này (cần duyệt bằng mắt/chơi thử), **[P2…P5]** = cần Phase tương ứng của `04_STUDIO_SPEC.md` (nếu chưa xong, dùng phương án "bây giờ").
> Tất cả số `spawn x` là toạ độ ngang so với người chơi (âm = trái màn hình, dương = phải; mọi map yaw = 0 trừ Map 6 s1 2,49°). Số "cách mắt" tính theo mặt phẳng ngang.

## 1. Khung chung — "KICHBAN++" (2 vòng)

Giữ khung đã duyệt của `Playable/KICHBAN.md` / ADR 0008 / ADR 0013 (HUD, FIRE, SWIPE TO KILL, 2 vòng, quà minigun, rocket, end card) và **chỉ thay nội dung từng vòng bằng nhịp theo địa hình**. Không đổi luật lõi.

| Giai đoạn | Thời lượng đích | Mục đích trải nghiệm | Thành phần |
|---|---:|---|---|
| **Mở đầu** | 0–6 s | người chơi hiểu cách bắn, thấy mục tiêu rõ | tay chỉ + chữ nhấp nháy; 2–3 zombie thường vào *gần* nhất map cho phép; RapidFire thả ở ≈ 4 s |
| **Beat A — khởi động** | 6–15 s | thắng nhỏ đầu tiên | 4–6 zombie thường, làn trái → phải xen kẽ |
| **Beat B — set-piece địa hình 1** | 15–25 s | "wow" thứ nhất: thứ gì đó **xuất hiện bằng cách riêng của map** | rơi/nhảy mái, trồi cống/hố, thức dậy hàng loạt |
| **Beat C — đông** | 25–38 s | áp lực, combo/multikill (huy hiệu) | bầy rộng + bình gas nổ chuỗi |
| **Quà** | khi còn ≤ 2 zombie | phần thưởng + CTA | minigun rơi, "CLAIM YOUR GIFT!" (store) |
| **Vòng 2 — vào boss** | 0–5 s | điểm nhấn | cutscene boss 3,5 s (đã có), rocket mở khoá + hướng dẫn |
| **Beat D — boss + hộ tống** | 5–35 s | đối đầu | boss (hiện: Big Hand; sau: Ogre — không dùng Chainsaw, Q5) + 4–6 zombie địa hình |
| **Beat E — set-piece 2 / "mưa"** | 30–48 s | đỉnh | đợt cuối to nhất, dùng loại địa hình *thứ hai* của map |
| **Kết** | — | thắng/thua → end card | như ADR 0012 |

Mục tiêu tổng: thắng bot kỹ năng 1,0 trong **40–60 s**, HP thấp nhất ≥ 35 %; người đứng yên thua trong **35–70 s**; zombie đầu tiên vào vị trí đánh trong **6–14 s** (Map 6 ≤ 20 s).

### 1.1 Công cụ nhịp có sẵn trong Studio (không cần mã mới)
`rounds[].bots[]` `{zombie, botType, quantity, interval, wait, onKill}` · `rewards[]` · `roundGift.atLeft` · `bossFight` (cutscene, điểm yếu, choáng) · `missileSupport` · `gasProps` (bình gas đặt tự động gần đường zombie, `explosivePoints` ở `sim/p2.mjs`) · `medals` · `lighting.lightmap` · `layout.routesAdd/routesOff/spawns/routePoints` · `rounds[].lookAt`.

### 1.2 Hai tuỳ chọn nhỏ đề xuất thêm vào `bots[]` ([DESIGN], Phase 1 — rẻ, tất định)
* `lane: "left"|"center"|"right"` — lọc đường theo **dấu x của điểm spawn** (< −4 trái, > 4 phải) để đạo diễn hướng zombie đến (cần cho các beat "từ bên phải xuống"). Không đổi `PathManager.GetWayPoint`: chỉ thu hẹp danh sách đường.
* `startFrac: 0…0.9` — spawn ở `startFrac` chiều dài đường (đã có `routeFrom` cho boss; mở cho mọi zombie) để rút ngắn thời gian tới nơi trên map có đường 50–70 m (Map 6, Map 7). Mặc định 0 = như cũ.

## 2. Bảng chọn nhanh: map nào hợp gì

| Map (id Studio) | Cảnh | Địa hình nổi bật [DATA] | Tuyến hay dùng | Boss khả dụng *bây giờ* / *sau* | Độ khó nhịp |
|---|---|---|---|---|---|
| **Map 1** `wwz01_s1`/`s3` | phố hoàng hôn, nhà cao tầng | rơi mái 6–15 m; hố +2,7 m; hàng rào (bỏ) | eater giữa trước mặt, mái | Big Hand / — (không có nhà Ogre) | trung bình |
| **Map 2 PLA** `wwz02` | quảng trường bệnh viện, nắng | **cống ×2, chó hố y −4,95, Clim từ mặt tiền** (PLA) | crawl-cống, Clim, chó | Big Hand / Ogre (đường PLA) | dễ → vừa |
| **Map 2** `wwz02_s1` | như trên (đường WWZ) | rơi mái 6,3–6,5 m; chó 1 phía trái | mái, chó | Big Hand / Ogre (dừng 10–11 m) | vừa |
| **Map 2** `wwz02_s3` | trung tâm thương mại trong nhà, **hố sâu 5 m** | **59 điểm spawn ở hố (y −7,4)**, BigHand lên dốc +4,9 m | trồi hố, dốc | Big Hand / Ogre (dừng 15–16 m) | khó (nhiều từ hố) |
| **Map 3** `wwz03_s1`/`s3` | hầm xe buýt tối | không rơi; eater sát 10–11 m; chó 28–57 m; bomber | eater, chó, bomber | Big Hand / Ogre (dừng 9,9–12,8 m) | vừa, ngột ngạt |
| **Map 4** `wwz04_s1`/`s3` | bãi tàu trong rừng, nắng | **gần như phẳng**; dốc 1,1–1,5 m | bầy đông, eater | Big Hand (dữ liệu dùng đường thường thay thế) | dễ; nhịp bằng số lượng |
| **Map 5** `wwz05_s1`/`s3` | phố có cầu cạn đường ray | rơi mái 4–7 m; chó nhảy 4–7 m; **điểm dừng chỉ 2,8–3,6 m** | mái, chó nhảy, 48 đường đi bộ | Big Hand / Ogre (dừng 12–19 m) | khó (áp sát) |
| **Map 6** `wwz06_s1`/`s3` | đầm lầy + công viên giải trí | bờ đê rơi/leo 3,6–4 m; **đường dài 28–74 m**; Ogre dừng 20–22 m | chó, thrower, ném xa | Big Hand / Ogre (xa nhất) | vừa, chậm vào trận |
| **Map 7** `wwz07_s1`/`s3` | phố tuyết trời cam, thang thoát hiểm | **nhiều nhất: 34–49 đường nhảy mái, rơi 5–18 m; 31 thang** | mưa zombie từ mái | Big Hand / Ogre (dừng 13–16 m) | khó, kịch tính |
| **Map 8** `wwz08_s1` | hành lang bệnh viện tối (hẹp) | rơi 3,9 m (cửa sổ); **bomber ×9** | bomber hành lang, chó nhảy | Big Hand (không có Ogre) | vừa, hẹp |
| **Map 8** `wwz08_s3` | phòng đỏ | phẳng (chỉ đi bộ/eater) | bầy + eater | Big Hand (thay thế) | dễ |

(Khu 3 của mỗi map có bảng số riêng ở `docs/maps/data/map_sheets.md`; thẻ dưới đây chỉ ghi chỗ khác biệt đáng kể.)

## 3. Thẻ flow từng map

> Mỗi thẻ có: **Cảnh · Địa hình · Nhịp (vòng 1 / vòng 2) · Tuyến đề xuất · Điểm nhấn hình/âm · Phụ thuộc · Số bot kiểm tra**. Số lượng zombie là *điểm khởi đầu* để chỉnh bằng cách chơi thử; `zombie` dùng khoá Studio (`bot_zombie_nor_nurse`, `bot_zom_bighand`, …; khoá mới của P2: `bot_zombie_nor_bikini_Fall`, `bot_zombie_nor_woman_mixTestClim`, `bot_zombie_nor_crawl_bikini`, `bot_zombie_nor_nurse_eat`).

### 3.1 Map 1 — "Phố hoàng hôn" (`wwz01_s1`, `s3`)

* **Cảnh** (thumb): đại lộ giữa các toà nhà, trời nhiều mây, tối dần; xe bỏ lại. FOV 60, mắt (0, 2,18, 0).
* **Địa hình [DATA]** s1: walk 18 (spawn x −19…17, 22–56 m, dừng 3,7–5,7 m) · **eater 10 ở giữa trước mặt, cách 11–13 m** · idle 6 (15–20 m) · crawl 6 (21–27 m) · **jump 6 (rơi 6,3–11 m, spawn 48–62 m)** · bighand 4 (dừng 6–7 m) · stinger 3 (dừng 13–25 m). s3: rơi tới 15,5 m, bighand có leo 3,1 m. Hố +2,7 m ở 5 đường walk. Hàng rào 4 đường (bỏ).
* **Vòng 1 [DESIGN]**
  * 0–5 s: **4 `nurse_eat` nằm ăn ở 11–13 m trước mặt** (P4) — người chơi thấy ngay "bầy đang ăn". Bắn phát đầu ⇒ **cả nhóm đứng dậy** (thức nhóm). Phương án bây giờ: 4 nurse `lane:"center"`, `startFrac 0,7`.
  * 4 s: RapidFire.
  * 6–14 s: 5 nurse/nurse_mix từ **trái** (`lane:left`, x −19…−4).
  * 15–24 s (**set-piece 1**): 3 zombie **rơi từ mái** phải (`jump`, drop 6–11 m, `lane:right`; P3). Bây giờ: 3 `bikini_Fall` rơi tại điểm `ground` (P2).
  * 25–38 s: 6 nurse hai bên + 3 crawl dưới xe (đi thường).
  * Quà minigun khi ≤ 2 còn lại.
* **Vòng 2**: cutscene Big Hand (2 con, đường 4 tuyến, dừng 6–7 m) + 4 nurse; set-piece 2 ở 30 s: **2 zombie nhảy 11 m** từ mái cao nhất (khung hình đẹp: nhảy giữa hoàng hôn).
* **Hình/âm [DESIGN]**: `lighting.lightmap 1,5`; gas barrel 2 cái cạnh bầy eater (nổ chuỗi → huy hiệu); `zom_body_drop` khi rơi.
* **Phụ thuộc**: P2 (fall), P3 (jump), P4 (sleep). **Bot**: thắng 42–55 s.

### 3.2 Map 2 PLA — "Quảng trường bệnh viện" (`wwz02`, dữ liệu PLA, có cống)

Đây là map **duy nhất có đủ 3 hành vi gốc của playable**: cống, Clim, chó hố.
* **Cảnh**: sân bệnh viện ngoài trời ban ngày, cầu thang sắt lên cầu vượt phía sau, taxi, xe cứu thương (ảnh `img/scene_wwz02_section1_pov.png`).
* **Địa hình [PLA]**: nắp cống (1,56, −0,08, 13,81) và (7,61, −0,02, 25,20); Crawl spawn y −0,35 ngay dưới cống; Clim 10 đường thẳng từ mặt tiền (x −2…3, z 19–27); chó/bomber 4 đường từ **hố y −4,95** (x 4–7, z 40–43, **rồi chạy xiên lên 4,9 m**); walker từ mép phải (x 9,5–17, z 16–21); Ogre dừng (3,46/−2,07, 16,8).
* **Vòng 1 [DESIGN, bám BotConfigGameZombie 1/2]**
  * 0 s: 3 nurse từ phải (17–23 m, tới ≈ 7 s).
  * 8 s: **3 `crawl_bikini` trồi** (P2) từ hai miệng cống — **không có nắp bay** (Q3); mesh nắp ẩn sẵn (C1 đã chốt, `04 §5.8`). Phương án bây giờ: nurse thường spawn tại điểm crawl, bất tử 4 s giả bằng `start.timeDelay`.
  * 8–14 s: **5 Clim tụt từ mặt tiền** (`woman_mixTestClim`, descend, bất tử 2,3 s) thẳng trước mặt — tia nhìn của người chơi phải chuyển lên cao rồi xuống thấp (`lookAt`).
  * 16 s: 3 crawl đợt 2 (cống), RapidFire ở 4 s.
  * 20–32 s: 3 chó tự sát từ hố (y −4,95) + 3 bomber 6 s sau ⇒ nổ dây chuyền (Gas 800/2 m) giết nhóm nurse đứng gần — "combo".
* **Vòng 2**: **Ogre** (P5) hoặc Big Hand ×3 (4,5 s/con) + bikini rơi ×5 (`bikini_Fall`, 6,3 m). Ogre: vào 11,4 m, gầm 5 s, đứng 16–18 m ném đạn máu Bezier (bắn hạ được!) — rocket (bán kính 8 m) hợp.
* **Hình/âm**: không nắp cống (Q3/Q7); âm bò/trồi tuỳ chọn.
* **Bot**: dễ (Studio: người đứng yên thua ≈ 43 s ở KICHBAN2). Đây là map **mẫu nghiệm thu P2**.

### 3.3 Map 2 — "Hố trung tâm thương mại" (`wwz02_s3`; `s1` ghi chú cuối)

* **Cảnh**: sảnh trong nhà, mái kính, tầng trệt thấp hơn; người chơi ở y −2 (hố đối diện).
* **Địa hình [DATA]**: **mọi spawn ở y ≈ −7,4** (59 điểm "pit", +5 m); BigHand 5 điểm leo dốc (+4,9 m trong 5 chặng); jump 8 (spawn trên 4,9–11,1 m); bomber 3; ogre dừng 15–16 m.
* **Vòng 1**: bầy **lên từ hố** — đây là chỗ dùng `ramp`/`emerge`: nurse đi từ y −7,4 lên bậc (P3), tốc độ mặt phẳng không đổi. Beat: 4 nurse (0 s) → 6 nurse (8 s, hai bên) → **set-piece 1 ở 16 s: 4 zombie nhảy từ ban công 5–11 m** → crawl ×3 (nằm trong hố, `emerge` P2).
* **Vòng 2**: Big Hand lên dốc 5 chặng (nhìn thấy to dần từ dưới lên: cảnh đẹp) + Ogre xa 15–16 m; bomber 3 ở 30 s.
* **Ghi chú `s1`** (`wwz02_s1`): rơi 6,3–6,5 m từ mái bệnh viện (đúng ví dụ WWZ), chó chỉ ở **trái** (`lane:left`, x −31…−8): dùng như "cánh trái nguy hiểm".

### 3.4 Map 3 — "Hầm xe buýt" (`wwz03_s1`, `s3`)

* **Cảnh**: hầm tối, trần ống, xe buýt vàng, lửa xa (ảnh `scene_wwz03_section3_pov.png`).
* **Địa hình [DATA]**: **phẳng** (s1 không có nhà Jump); eater 10 sát ở 10–11 m; idle 6 (10–15 m); crawl 6 (24–30 m); dog 8 (28–51 m, x ±13); bomber 3; ogre 3 (**dừng 9,9–10,8 m — gần nhất mọi map**); stinger 3 (8–9 m).
* **Vòng 1**: tập trung **bất ngờ cự ly gần**: 5 `nurse_eat` ở 10–11 m (P4) + gas barrel; 12 s: chó từ hai bên tối; 22 s: 2 bomber chạy dọc hầm (nổ dây chuyền giết cả nhóm).
* **Vòng 2**: Big Hand ×2 + **Ogre dừng 10 m** (P5) giữa hầm hẹp ⇒ đạn máu bay chỉ ≈ 10 m (3 s) — người chơi có đủ thời gian bắn hạ đạn; nhấn mạnh cutscene gầm + rung camera.
* **Hình/âm**: `lightmap 1,5–2,0` (tối), nháy đèn nổ; echo súng (nếu có) — **tránh** đặt set-piece nhảy vì không có dữ liệu.
* `s3`: giống s1 nhưng bighand dừng 6,5–8,1 m và Ogre 12–13 m.

### 3.5 Map 4 — "Bãi tàu rừng" (`wwz04_s1`, `s3`)

* **Cảnh**: đường ray, nhà xưởng, rừng thông, ban ngày sáng (thumb sáng nhất).
* **Địa hình [DATA]**: **gần như phẳng**; walk 21 (x ±17, 22–53 m, dừng 3,7–6,5 m); eater 10; idle 6; **dốc 1,1–1,5 m** ở đoạn walk (`ramp`); không có BigHand/Ogre/dog/bomber riêng (Studio dùng đường thường làm thay: `pathSource.fallback`).
* **Flow [DESIGN]** (nhịp bằng số lượng, không bằng địa hình): R1: 6 nurse **dọc theo đường ray** (làn trái/phải xen kẽ) → 14 s: 4 `nurse_eat` thức (P4) → 24 s: bầy 9 + bình gas 3 (nổ chuỗi); R2: Big Hand ×2 trên đường walk thường (dừng 4–6,5 m) + 6 nurse; 32 s "bầy cuối" 12 con trong 6 s.
* **Nhấn**: nắng sáng + bụi; map **dễ** — chọn làm map *giới thiệu/nhẹ*. Không dùng Ogre (không có dữ liệu).

### 3.6 Map 5 — "Phố cầu cạn" (`wwz05_s1`, `s3`)

* **Cảnh**: đại lộ với cầu đường ray cao cắt ngang phía xa.
* **Địa hình [DATA]**: **48 đường walk (s1), điểm dừng chỉ 2,8–3,6 m** (mắt lùi z = 2,62); jump 12 (rơi 4,2–6,9 m, **hạ cánh cách mắt 3,1–3,5 m**); dog 8 + **dogjump 4** (rơi 4,3–7,2 m); bomber 4 (dừng 2,8–3,0 m); ogre dừng 12–19 m. s3: walk rơi 6,2–7,6 m; floater 12.
* **Vòng 1**: áp sát — R1: 3 nurse (0 s) → **bầy 8 từ hai cánh** (x −17…16) → **set-piece 1 (14 s): 3 zombie nhảy từ cầu cạn xuống ngay trước mặt** (P3; hạ cánh 3,1–3,5 m) → 2 chó **nhảy từ mái** (dùng clip `bot_zom_dog_jump_start/onair/landing` **đã chuyển sẵn**; P3).
* **Vòng 2**: Ogre (dừng 12–19 m) + 6 nurse + 2 bomber (dừng 2,8 m — nổ sát); rocket giải tỏa.
* **Cân bằng**: vì dừng rất gần, **giảm sát thương hoặc tăng nghỉ giữa đòn** (Studio 3,0 s → 3,5 s) hoặc đẩy `startFrac 0,2` để zombie vào chậm; thử bot 0,3.

### 3.7 Map 6 — "Đầm lầy công viên" (`wwz06_s1`, `s3`)

* **Cảnh**: đầm nước, bánh xe quay (Ferris wheel), lều xiếc, cây khô; xanh tối; yaw 2,49° ở s1 (đã dùng).
* **Địa hình [DATA]** s1: walk 20 (spawn x −23…25, **28–74 m**, dừng 4,3–5,2 m); **jump 6 (rơi 3,6–3,8 m, leo 3,7 m: bờ đê)**; dog 12 (32–70 m); thrower 12 (dừng 9–22 m); **ogre 5 (dừng 20–22 m — xa nhất)**; bighand 4 (6–7 m); sàn turret y −0,38.
* **Vấn đề nhịp**: đường dài ⇒ zombie tới mất 15–25 s. **Dùng `startFrac 0,35–0,5`** cho beat mở đầu để zombie đầu tiên tới trong ≈ 10 s [DESIGN].
* **Vòng 1**: 4 nurse `startFrac 0,5` (0 s) → 8 nurse (8 s) → **set-piece 1 (16 s): 3 zombie nhảy xuống bờ đê** (3,7 m, vừa phải; P3) → 3 chó chạy xa (5–6,5 m/s) từ hai cánh (24 s).
* **Vòng 2**: **Ogre đứng 20 m** giữa đầm (đẹp nhất phối cảnh: bóng khổng lồ phía bánh xe); đạn máu bay 3 s ⇒ rocket + bắn hạ đạn; Big Hand ×2 từ cánh. Thời gian R2 dài hơn (45–55 s).
* **Hình/âm**: sương nước (fog dày), phản chiếu giả mặt nước nếu có; `lookAt` kéo mắt ra xa trước cutscene.

### 3.8 Map 7 — "Phố mái nhà" (`wwz07_s1`, `s3`) — **map địa hình số 1**

* **Cảnh**: phố tuyết, trời cam, nhà thấp tầng nhiều thang thoát hiểm (31 node `Ladder`/`Stair`).
* **Địa hình [DATA]**: **jump 34 (s1) / 49 (s3)**, rơi **5,0–15,8 m (s1)** / **6,9–18,2 m (s3)**; dog 18 + dogjump 7–8 (rơi 5–9,3 m); bighand 5–8; ogre 2–3 (dừng 13–16 m); s3 mắt lùi z = −8,36.
* **Vòng 1 — "mưa zombie"**: 
  * 0–6 s: 3 nurse đi bộ (làn trái, x −20…0).
  * 8 s: **3 zombie nhảy 5–7 m** (thấp nhất — làm quen).
  * 16 s: **4 zombie nhảy 9–11 m** từ các mái khác nhau, cách nhau 1,2 s (**Q1: Map 7 bật rơi tự do cho độ cao > 8 m**).
  * 26 s: **cú rơi 15 m** (1 zombie "nhảy sân khấu", cutscene mini 1 s zoom) + 2 chó nhảy.
* **Vòng 2**: Big Hand (không nhảy: 28–62 m) + Ogre dừng 13 m; **set-piece 2 ở 32 s**: 6 zombie nhảy gần như đồng thời từ 3 mái (dùng `wait` giống nhau, `interval 0,3`).
* **Hình/âm [DESIGN]**: **không** bụi/rung khi chạm đất (Q2 — giữ đúng Unity: không hiệu ứng tiếp đất); bình gas ở chân toà nhà (nổ giết nhóm vừa đáp).
* **Phụ thuộc**: P3 (bắt buộc — không có jump thì map này mất ý nghĩa). **Bot**: khó nhất; cần `zh_flow_test` để chắc không thua tức thì với bot 0,3.

### 3.9 Map 8 — "Hành lang bệnh viện" (`wwz08_s1`; `s3` ghi chú)

* **Cảnh**: hành lang hẹp tối, kính vỡ, vết máu, bàn ghế (ảnh `Map_1`/`scene_WWZ08` trong playable thử; thumb Studio tối).
* **Địa hình [DATA]** s1: walk 18 **hẹp (x −7…7), 31–40 m**; **bomber 9 (cách mắt 8–40 m)**; jump 4 (rơi **3,9 m**, từ cửa sổ, x −2…1); dogjump 4; crawl 6; bighand 4 (dừng 4,8–5,3 m); không Ogre; stinger 3 (8–16 m).
* **Vòng 1**: dồn vào *hành lang*: 4 nurse (0 s) → 12 s: **bomber ×3 dọc hành lang** (một con dừng 4,7 m ⇒ ép người chơi bắn xa) → 20 s: **2 chó nhảy từ cửa sổ** (3,9 m, P3) → bầy 8 + bình gas (nổ chuỗi trong chỗ hẹp rất đã).
* **Vòng 2**: Big Hand ×2 (4 tuyến) + bomber ×4 hộ tống; set-piece 2: 3 zombie rơi từ cửa sổ cùng lúc.
* **Hình/âm**: **tối** — `lightmap ≥ 2,0` và đèn nháy khi nổ; âm vang hành lang. `s3` (phòng đỏ, phẳng): chỉ bầy + eater (nhẹ).

### 3.10 Ghi chú chung cho khu 3 (`*_s3`)
Khu 3 thường *khác một vài thông số* (mắt, điểm dừng, rơi sâu hơn); chạy `docs/maps/data/map_sheets.md` đối chiếu trước khi copy flow khu 1 sang khu 3. Ví dụ: `wwz01_s3` rơi tới 15,5 m; `wwz03_s3` có 1 đường jump; `wwz05_s3` bomber ×7; `wwz07_s3` mắt lùi 8,36 m (điểm dừng 5,1–5,8 m).

## 4. Ví dụ kịch bản hoàn chỉnh (Map 7 s1) — định dạng `zh-scenario/1` (+ tuỳ chọn mới)

```jsonc
{
  "format": "zh-scenario", "version": 1, "id": "flow-wwz07-s1", "name": "Phố mái nhà (Map 7)",
  "map": "wwz07_s1",
  "player": { "hp": 1000, "weapon": "play_carbine", "control": "hold" },
  "mechanics": {
    "roundGift": { "enabled": true, "afterRound": 0, "reward": "Powerup_MachineGun", "weapon": "play_minigun", "atLeft": 2 },
    "missileSupport": { "enabled": true, "unlockRound": 1, "count": 2, "tutorial": true, "getMore": true },
    "bossFight": { "enabled": true, "cutsceneSec": 3.5 },
    "gasProps": { "enabled": true, "count": 4 },
    "medals": { "enabled": true },
    "terrain": { "enabled": true, "jump": { "freeFallAbove": 8 } }       // P3 (04 §4.3)
  },
  "lighting": { "lightmap": 1.5 },
  "rounds": [
    { "bots": [
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNornurse",  "quantity": 3, "interval": 1.2, "wait": 1,  "lane": "left" },
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNorwormanmixClim", "quantity": 3, "interval": 1.0, "wait": 8 },    // đường JumpMapHouse: rơi 5–7 m
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNorwormanmixClim", "quantity": 4, "interval": 1.2, "wait": 16 },   // rơi 9–11 m
        { "zombie": "bot_zom_dog_suicide",  "botType": "ZombieSuicide",   "quantity": 2, "interval": 2.0, "wait": 26 },
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNornurse",  "quantity": 6, "interval": 0.6, "wait": 22 }
      ],
      "rewards": [ { "reward": "powerup_reward_hitable", "rewardType": "RapidFire", "quantity": 1, "wait": 4 } ] },
    { "bots": [
        { "zombie": "bot_zom_bighand",      "botType": "zombieNorsuit",   "quantity": 2, "interval": 4.5, "wait": 2 },   // như KICHBAN: Big Hand đi pool walker
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNorwormanmixClim", "quantity": 6, "interval": 0.3, "wait": 32 },   // set-piece 2: 6 nhảy gần như đồng thời
        { "zombie": "bot_zombie_nor_nurse", "botType": "zombieNornurse",  "quantity": 4, "interval": 0.8, "wait": 10 }
      ], "rewards": [] }
  ]
}
```
Tên khoá `botType` là **khoá pool đường** của Studio (không phải loại zombie): `zombieNorwormanmixClim` = đường `JumpMapHouse`; `ZombieSuicide` = đường chó/bomber; `BossChainsaw` = đường `BigHandHouse` (chuỗi 3 điểm, 30–55 m; WWZ không có Chainsaw). Các kịch bản hiện có (`pipeline/scenarios/build.mjs`) cho Big Hand đi pool `zombieNorsuit` — giữ cách đó cho nhất quán, chỉ đổi sang `BossChainsaw` khi muốn đường dài riêng của Big Hand. Số lượng tổng (R1 18 + R2 12) nên ≈ 30 để khớp 40–60 s.

## 5. Nghiệm thu flow (cho `zh_flow_test` và người chơi thử)

| Chỉ số | Mục tiêu | Ghi chú |
|---|---|---|
| Thắng bot 1,0 | 40–60 s, HP min ≥ 35 % | 3 seed |
| Bot 0,3 | không thua trước vòng 2 | |
| Đứng yên | thua trong 35–70 s | |
| Zombie đầu tiên vào `attack` | 6–14 s (Map 6 ≤ 20 s) | đo bằng sim |
| Loại địa hình khác nhau thấy được trong 30 s đầu | ≥ 2 (Map 4: không yêu cầu) | arrive/jump/ramp/sleep |
| Điểm dừng ∈ [3,0; 8,0] m (cận chiến) | 100 % đường dùng | ngoại lệ: Map 5 (2,8–3,6) có ghi chú |
| Dung lượng xuất `generic` | mục tiêu ≤ 5 000 000 B | vượt (Ogre) đã được chấp nhận (Q4): ghi số liệu, không cắt logic |
| **Duyệt bằng mắt** | PlayTest ≥ 30 s mỗi flow | Human Gate 2 (AGENTS.md) — không tự bỏ qua |

## 6. Quyết định người dùng đã chốt (rút từ `04` mục 12)
Đã chốt (2026-12-04, `04 §12`): Q1 cung Unity, chỉ Map 7 rơi tự do > 8 m · Q2 không bụi/rung · Q3, Q7 không nắp cống, không cống nhân tạo · Q4 chấp nhận vượt 5 MB (người dùng tối ưu sau) · Q5 chỉ Big Hand + Ogre · Q6 không tách chồng. C1: **ẩn mesh nắp cống** ở `wwz02` để zombie trồi từ miệng hở.
