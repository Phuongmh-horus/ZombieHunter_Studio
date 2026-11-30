# Giai đoạn 1 — Tổng hợp phân tích (dừng tại Human Gate 1)

Ngày: 2026-11-30. Nguồn: 5 báo cáo chi tiết trong `docs/analysis/` (01–05), dữ liệu máy đọc trong `docs/analysis/data/`, ảnh bằng chứng trong `docs/analysis/img/`, gói phân tích theo schema template `workflow/game-analysis-pack.json`.

Quy ước: **[ĐÃ XÁC MINH]** = tôi tự chạy/đọc lại trong phiên này; **[THEO BÁO CÁO]** = số liệu do fork phân tích ghi, tôi chưa tự kiểm lại; **[GIẢ ĐỊNH]** = chưa có bằng chứng.

## 1. Kết luận quan trọng nhất

Ba thứ bạn đưa **không phải cùng một game**, và ảnh chụp bạn gửi là của bản mẫu:

| | Gói | Là gì | Gameplay |
|---|---|---|---|
| A | `WorldWarZ` | "Zombie War" của Horus (`com.horus.zombie.war`) **[ĐÃ XÁC MINH]**, Unity 2022.3.62f3, mã `BeachHead` | Người chơi ngồi CỐ ĐỊNH trong tháp pháo (súng máy + bệ phóng rocket), chỉ xoay; 9 thế giới × 9 level, 72 level, 62 vũ khí, 28 loại chỉ số zombie **[THEO BÁO CÁO 01]** |
| B | `PLA_ZombieHunter` | Playable Luna của Horus, scene đóng gói `scene_wwz02_section1` (map WWZ02) | Đứng yên, vuốt để ngắm, minigun hitscan (sát thương 100, 0,1 s/phát, 80 viên, nạp 2 s), 1 round 18 zombie, HP người chơi 1000 **[THEO BÁO CÁO 03]** |
| C | File HTML mẫu "Zombie Fire 3D" | Playable Mintegral của một game KHÁC (`com.cover.zombie.fire.shooter` **[ĐÃ XÁC MINH]**), dự án nguồn "GameCore-DeadTarget / ZH Scenes", scene `PA46_Subways_Vulcan_Gun` | M4A1 30/480, 5 wave, 8 zombie + 1 NPC, thua mềm → rơi súng Vulcan → CTA **[THEO BÁO CÁO 04]** |

- Ảnh chụp của bạn **khớp 1-1 với HUD của mẫu C** (tim + thanh máu đỏ sẫm, avatar + "KILL THEM ALL", icon M4A1 + `28/480`, nút R, nút bắn tròn). WorldWarZ và PLA không có chuỗi "KILL THEM ALL": `grep -ril "kill them all"` trên `.cs/.prefab/.unity/.asset/.json/.txt/.csv/.xml` cho 0 kết quả ở cả hai dự án **[ĐÃ XÁC MINH]** (chưa quét dữ liệu nhị phân/protobuf); avatar và định dạng `28/480` cũng không thấy **[THEO BÁO CÁO 01, 03]**.
- Mẫu C chỉ là file HTML: engine, mã game, mesh/animation nằm trên CDN của Mintegral (đã giải mã trong headless Chrome chỉ để đối chiếu thông số; **không** dùng lại model/animation đó). Mẫu cho ta: kịch bản, HUD, nhịp độ, danh sách luật; **không** cho model gốc.
- Trong hai dự án Unity **không có** `M4A1` hay `Vulcan` theo tên file **[ĐÃ XÁC MINH: `find -iname`]**. Có ga tàu: `WorldWarZ/Assets/Map/Map WWZombie1/Prefab/Asset_Subway_001.prefab` và `Asset_SubwayEnch_001.prefab` **[ĐÃ XÁC MINH]**. Súng cầm tay + tay FPS của PLA (`FPS_anim_W87`, `T_FP_W86`) là ứng viên cho khẩu súng trong ảnh, **chưa xác nhận** **[THEO BÁO CÁO 02]**.
- Hệ quả với quy tắc "model/animation phải giống Unity": mọi asset sẽ lấy từ WorldWarZ/PLA; HUD/kịch bản bám mẫu C. Nếu bạn muốn đúng khẩu M4A1 và 3 zombie của mẫu, cần bạn chỉ ra dự án Unity chứa chúng.

## 2. Ma trận cơ chế (cái gì có thật ở đâu → studio làm công tắc)

| Cơ chế | WorldWarZ gốc | PLA | Mẫu C | Studio |
|---|---|---|---|---|
| Ngắm/bắn | Xoay tháp (yaw ±35°, pitch ±70°) | Vuốt xoay, hitscan | Vuốt xoay, giữ nút bắn, crosshair đổi màu khi trúng | Giữ một mô hình ngắm FPS; giới hạn góc là tham số |
| Đạn/nạp | theo từng súng | 80 viên, nạp 2 s | 30/480, tự nạp khi hết băng, nút R | Giữ cả hai (tự nạp bật/tắt) |
| Wave | Classic (round, `BotKilled`) / Survival (power rating, 8 s) | 1 round (18 kill) | 5 wave tuần tự, người chơi tự xoay sang điểm kế | Wave là dữ liệu chỉnh được |
| Loại zombie | horde, normal, jumper, dog, bomber, floater, armored, bighand, ogre, stinger | nurse, suicide dog, bomber | Male, Female, FatMan (HP 90–120) | Chỉ loại có prefab+clip thật |
| Booster | pickup HP/rocket/cash (bắn để nhặt) | RapidFire 6 s, ChangeMachineGun/laser 10 s (bắn vật phẩm) | quà vũ khí Vulcan | Bật/tắt từng loại |
| Support | 4 vé, hồi chiêu 5 s: Healing (+50% HP), Ballistic Missile, Laser Trap, Auto Turret | không | không | Bật/tắt; đúng số liệu gốc |
| Sắp thua (pre-lose) | HP thấp ≤30% (cảnh báo, tim đập, viền đỏ), slow-mo kill-cam, "ít địch còn lại", hồi sinh ≤2 lần (15 s, bảo vệ 2 s, 80% HP) | không (đếm giờ bị comment) | thua mềm: HP=0 hoặc NPC chết → rơi Vulcan, đóng băng zombie, bật CTA; viền máu + rung cam khi bị đánh | Bật/tắt từng thứ |
| Cơ chế ẩn | `NearDeath`: **có trong mã nhưng `null` ở cả 72 level** (tắt trong dữ liệu, không có giá trị thật); `UndyingRound` hồi 30% khi ≤20% HP, =0 mọi level | `shootBasedOnGunDirection=1` (tắt aim assist) | `SFX_DOUBLEKILL/MULTIKILL/HEADSHOT` có trong SoundConfig | Công tắc; giá trị NearDeath do kịch bản tự đặt và ghi rõ là giá trị của studio, không phải của game gốc |
| Tutorial | có tutorial riêng | không rõ | "SWIPE TO KILL ZOMBIES" → "TAP TO SHOOT", chờ vô hạn | Tutorial Editor: bật/tắt từng bước, chờ tối đa |

Chưa trích được: HP/sát thương zombie của mẫu C (HP đọc từ runtime), bảng Booster/Supporter/Armor của WWZ (nằm phía server), chỉ số boss, vị trí spawn/waypoint của PLA **[THEO BÁO CÁO 01, 03, 04]**.

## 3. Asset và rủi ro "giống Unity" (từ báo cáo 02, 03)

- 8 map × 3 section = 24 scene; hình học nhỏ (~1 MB FBX/map), texture 21–57 MB/map; **lightmap EXR 32 tệp 281 MB + light probe** → port trung thực phải xử lý ánh sáng đã bake **[THEO BÁO CÁO 02]**.
- Zombie: 14 skin `Full_Zom_*` dùng chung `Zombie_Normal.controller` (35 state, 13 blend tree); Humanoid; shader `Horus/Emission Mask Only` có dissolve. FBX clip bị cắt theo `.meta` nên FBXLoader chỉ thấy một `Take 001` → cần đọc range frame từ `.meta`.
- **PLA và WWZ có bản asset KHÁC nhau**: 561/2.032 GUID của PLA trùng WWZ, 224 tệp khác kích thước (ví dụ `WWZ_02.fbx` 10.536 tris ở PLA vs 8.576 ở WWZ). Mỗi lần nói "giống Unity" phải nêu bản nào.
- Đọc FBX: three đọc được 165/170 tệp; thất bại: `Stone1.FBX` (v6100) và 4 tệp clip. Có sẵn bộ chuyển trong `MobAttack_Studio/pipeline/unity/` và `AgeEvolution_Studio/pipeline/unity/`.
- Kích thước: bao đóng scene `wwz02` ≈ 248 MB nguồn (441 tệp); mẫu C thực tế ≈ 4,1 MB sau nén. Mục tiêu <5 MB cho gói xuất là khả thi nếu theo mức mẫu (mesh <7k đỉnh/đối tượng, texture ≤512) **nhưng** quy tắc của bạn là không hạ chất lượng bằng cách đổi primitive → giữ bản gốc, sinh bản production/lite riêng, có số liệu đối chiếu.

## 4. Nền tảng studio và kiến trúc đề xuất (từ báo cáo 05)

- **Nền**: `template-project/studio` của template (Core mới hơn zip Downloads; có Playtest, Properties, UI Editor, Scene, Video Editor/Recorder, Auto Test, Model Lab, Profiler, Tour, CTA tracking, Publish 15 mạng). Giữ `workflow/`, `pipeline/`, `Input/`, 12 stage và 2 Human Gate.
- **Port từ MobAttack/AgeEvolution** (template không có): schema kịch bản (`events[]`, effects, tutorial, hud, cta, endCard), timeline sự kiện, storyboard, mẫu/preset, wizard, biến thể A/B, HUD&CTA lab, Model/Texture/Audio Lab, vai trò Dev/UA/VE, bản single-HTML.
- **Đã chạy thử trong scratch** [theo báo cáo 05]: `npm ci` OK, build template ra 2.146.247 B, shell test trên Chrome 22/22, 0 lỗi; Node v26.13.1, Chrome có, có mạng npm.
- **Điểm lệch kiến trúc**: Core giả định màn chơi dạng lưới; game này là FPS đứng yên. Đề xuất: mô hình **dự án kịch bản** (không lưới) như MobAttack, viewport 3D là runtime thật. Chưa xác minh viewport chạy được khi bỏ lưới.
- **Submodule thiếu**: `OtherProject/StudioCore_source` và `SKILLs` không có trên đĩa → test chống lệch lõi không chạy được; template studio đã khác zip Core ở 4 tệp lõi. Quy tắc: chỉ sửa trong `src/game/*`, adapter, module mới, cấu hình; ghi rõ ngoại lệ nếu phải sửa lõi.
- **Giao hàng studio**: một file HTML mở thẳng bằng Chrome (`file://`), lưu dự án IndexedDB, xuất/đo chạy trong trình duyệt (kỹ thuật `pack-studio` của hai studio anh em; chúng nặng 25–33 MB — chấp nhận được vì 5 MB chỉ áp cho playable).

## 5. Danh sách xuất cho mạng quảng cáo (15 profile — đầy đủ trước khi triển khai)

Nguồn: `docs/NETWORKS.md` của Studio Core, spec đọc ngày 2026-10-02 (đã ~2 tháng, **phải xác minh lại**). **Tất cả mới kiểm bằng mock**, chưa mạng nào duyệt thật. Một đường dẫn store URL duy nhất cho mọi kịch bản.

| # | Profile | Dạng gói | Giới hạn | Gọi CTA | Tin cậy |
|---|---|---|---|---|---|
| 1 | generic | 1 HTML | 5 MB | `window.open` | cao |
| 2 | mraid | 1 HTML | 5 MB | `mraid.open` | cao |
| 3 | applovin | 1 HTML | 5 MB | `mraid.open` + `ALPlayableAnalytics` | cao |
| 4 | unity | 1 HTML | 5 MB | `mraid.open` | cao |
| 5 | ironsource | 1 HTML | 5 MB (khuyên 4) | `dapi.openStoreUrl` / `mraid.open` | **thấp** |
| 6 | mintegral | 1 HTML | 5 MB | `window.install()` + `gameReady/Start/End/Close` | trung bình |
| 7 | mintegral_zip | zip | 5 MB | như trên | **thấp** |
| 8 | vungle | zip (index.html ở gốc) | 5 MB | `parent.postMessage('download')` | trung bình |
| 9 | liftoff | 1 HTML | 5 MB (khuyên **1 MB**) | `Liftoff.open` / `mraid.open` | trung bình |
| 10 | facebook | zip | 5 MB | `FbPlayableAd.onCTAClick` | **thấp** |
| 11 | facebook_html | 1 HTML | **2 MB** | như trên | **thấp** |
| 12 | google | zip (≤512 tệp) | 5 MB | `ExitApi.exit()` + `exitapi.js` | cao |
| 13 | tiktok | zip + `config.json` | 5 MB | `window.openAppStore()` + SDK ngoài bắt buộc | trung bình |
| 14 | moloco | 1 HTML | 5 MB | `FbPlayableAd.onCTAClick` | cao |
| 15 | inmobi | 1 HTML | 5 MB | `mraid.open` | trung bình |

Cam kết khi xuất thật: không CDN (ngoại lệ chỉ SDK chính thức: `mraid.js`, `exitapi.js`, `playable-sdk.js`); Facebook 2 MB và Liftoff 1 MB khó đạt với 3D → sẽ báo rõ "vượt khuyến nghị" chứ không âm thầm hạ chất lượng; tự chuyển store bị khóa ở mạng cấm; báo cáo chỉ ghi "mock-pass", không bao giờ "network-verified".

## 6. Bốn kịch bản đề xuất (chỉ dùng cơ chế có thật, không đổi luật)

Mỗi kịch bản là một preset lưu/mở lại được gồm: góc camera & FOV, bố cục HUD, nhịp wave, chuỗi sự kiện, tutorial, mốc sắp thua, bất ngờ, hiệu ứng vui, chuyển end card/CTA.

1. **S0 — "Ga tàu Vulcan" (nền chuẩn, tái hiện mẫu C)**: tutorial vuốt → bắn, 5 wave tăng dần, thua mềm → rơi súng mạnh → CTA. Dùng để so với mẫu.
2. **S1 — "Giữ vững" (căng thẳng/sắp thua)**: bắt đầu HP ≤30% (cảnh báo, tim đập, viền đỏ có thật ở WWZ), zombie chạy + chó tự sát + bomber dồn; bắn pickup hồi máu; kill-cam slow-mo ở con bomber cuối; CTA ngay sau khoảnh khắc sống sót.
3. **S2 — "Bảo vệ NPC" (bất ngờ)**: NPC cần bảo vệ (luật thua có thật ở mẫu C); giữa chừng ném support Laser Trap/Auto Turret (có thật ở WWZ) hoặc quái lớn (ogre/bighand) xuất hiện ngoài dự kiến; thưởng quà vũ khí khi diệt boss.
4. **S3 — "Mưa đạn" (vui/ngắn ~20 s)**: bắn vật phẩm lấy RapidFire rồi laser MG (có thật ở PLA), Ballistic Missile quét bầy zombie, banner double/multi kill + headshot (SFX có thật ở mẫu C), end card theo số kill.

Mỗi tham số vui/bất ngờ phải tra được về một cơ chế trong mục 2; cái nào không có nguồn thì bị loại khỏi studio.

## 7. Phân rã nhiệm vụ (mỗi nhiệm vụ commit khi xong; chỉ bắt đầu sau khi bạn duyệt)

| Task | Nội dung | Bằng chứng nghiệm thu |
|---|---|---|
| T0 | Bootstrap từ template, `git`, `init:studio` (id `zombie-hunter`), `Input/Task/1/task.md`, `NOTES.md`; baseline build+test xanh | build 2 lần cùng sha256, test xanh |
| T1 | Spec/contract (`specs/NNN/`, `CONTRACTS.md`, schema dữ liệu), quyết định mô hình màn chơi | tài liệu ≥200 B/tệp, adapter test |
| T2 | Bộ trích xuất Unity → dữ liệu (vũ khí, zombie, wave, booster, support, pre-lose), đường dẫn Unity qua biến môi trường | oracle: so với bản giải mã protobuf và YAML PLA |
| T3 | Chuyển model/texture/animation **bản gốc** (skin, pivot, scale, clip theo range `.meta`) + công cụ đối chiếu | contact sheet, diff số liệu (đỉnh, bone, độ dài clip), ảnh/video so Unity |
| T4 | Môi trường (ga tàu, ánh sáng, lightmap) | ảnh so scene Unity |
| T5 | Mô phỏng tất định (ngắm, đạn, zombie, wave, booster, support, pre-lose, thắng/thua) | trace từ mã C#, bot thắng đủ, digest ổn định |
| T6 | Runtime render chung cho playtest và export (FPS, tay/súng, VFX, âm thanh, rung cam) | 0 lỗi console, ảnh các trạng thái |
| T7 | Vỏ studio tiếng Việt, vai trò, dự án kịch bản, lưu/mở lại, undo | e2e lưu→mở→chơi |
| T8 | Editor kịch bản: camera, bố cục/HUD, nhịp, timeline sự kiện, tutorial, sắp thua, bất ngờ, hiệu ứng, CTA/end card, preset | e2e từng module |
| T9 | Model/Texture/Audio Lab + ba tầng asset (original/production/lite) | bảng đo trước/sau + ảnh |
| T10 | Xuất 15 mạng thật + validator + đo dung lượng trên tệp cuối | bảng 15 × kịch bản, mỗi gói <giới hạn, mở `file://` 0 request ngoài |
| T11 | Dựng 4 kịch bản, bot chơi, ảnh/video xem lại | thư mục ảnh/video |
| T12 | Đóng gói studio một file HTML + trang preview mở trực tiếp bằng Chrome | mở `file://`, lưu/mở dự án |
| T13 | Test tổng, `VERIFICATION.md` (đã kiểm / chưa), `HUONG_DAN.md` tiếng Việt, release | báo cáo trung thực |

Ước lượng công sức tương đối ở báo cáo 05 mục 8 (T2, T5 là XL; T3 L–XL) — là phỏng đoán, chưa đo.

## 8. Cần bạn quyết định (Human Gate 1)

| # | Câu hỏi | Khuyến nghị của tôi |
|---|---|---|
| 1 | "Game thật" cho cơ chế: PLA/mẫu (FPS đứng yên, vuốt ngắm) hay WorldWarZ gốc (tháp pháo)? | FPS đứng yên theo ảnh/mẫu/PLA, dùng số liệu WWZ/PLA; support, hồi sinh, pre-lose của WWZ làm công tắc |
| 2 | Asset mẫu C (M4A1, Vulcan, 3 zombie, `PA28 Subways`) không có trong hai dự án Unity. Dùng asset WWZ/PLA (giống Unity, khác mẫu) hay bạn có dự án Unity chứa chúng? | Dùng WWZ/PLA (ga tàu `Asset_Subway_001`, tay + súng FPS của PLA); HUD bám ảnh |
| 3 | Link store duy nhất: `com.horus.zombie.war` (game gốc, chưa kiểm còn trên store) hay `com.cover.zombie.fire.shooter` (của mẫu)? | Cấu hình một ô duy nhất; mặc định game gốc, bạn xác nhận |
| 4 | Mô hình studio: dự án kịch bản không lưới (đề xuất) hay hook `scene` của template? | Dự án kịch bản |
| 5 | Cho phép `git submodule` kéo `StudioCore_source`/`SKILLs` từ mạng? | Có, nếu truy cập được; nếu không ghi ngoại lệ |

## 9. Chưa xác minh / giới hạn

- Số liệu trong 01–05 do fork trích; tôi chỉ tự kiểm: ID bundle, link store của mẫu, Subway prefab, không có M4A1/Vulcan theo tên, gói phân tích đúng luật schema.
- Nhánh thắng của mẫu chỉ quan sát một phần; nút CTA/end card Mintegral không quan sát được ngoài mạng; hướng ngang chưa chụp.
- Mạng quảng cáo: tất cả mock; spec ngày 2026-10-02.
- Chưa chạy `init:studio`, `test_all`, xuất 15 mạng, hay bản single của hai studio anh em.
- Nhiều lần fork bị lỗi xác thực 401 giữa chừng; các báo cáo đã được hoàn tất sau khi tiếp tục, nhưng phần đã chạy trước lúc lỗi không có log liền mạch.
