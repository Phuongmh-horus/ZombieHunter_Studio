# Kịch bản playable

## Cấu hình đang chạy (Studio v11, 12/12/2026)

- **Order 1, màn 2** mở ở Map 5 Khu 3 với Assault Rifle, nút FIRE, FOV 60° và ánh sáng 1,5 / 1,5 / 1,5 (lightmap / brightness / ambient). Đợt 1 có 10 zombie, RapidFire ở giây 6. Dọn hết đợt thì minigun rơi. Nhận súng bằng cách bắn trúng hoặc đợi 5 s, sau đó mở store. Đợt 2 có 3 Big Hand và 7 zombie thường. Mở 2 tên lửa, bán kính 5 m, hồi 6 s. Mẫu lưu tắt hướng dẫn nút tên lửa.
- **Order 2, màn 3** mở ở Map 1 Khu 1 với LMG, giữ để bắn, FOV 60° và ánh sáng 1,5 / 1,5 / 1,5. Zombie hướng dẫn đứng cách 25 m. Đợt 1 có 17 zombie (14 walker, 3 chó tự nổ). Minigun rơi khi còn 14 con, nhận súng rồi tiếp tục chơi. Hướng dẫn nạp ở 5 viên, nạp nhanh cộng 40/80 viên. Đợt 2 có một Ogre và cutscene 3 s. Mở 2 tên lửa, bán kính 5 m, hồi 6 s, có hướng dẫn đóng băng. HUD không hiện hàng huy hiệu. Cờ `mechanics.medals` vẫn bật để phát tiếng multikill/megakill theo bộ đếm huy hiệu.
- Cả hai mẫu có 2 thùng dầu đặt tay (1000 sát thương lên boss; bán kính 5 m ở Order 1, 4 m ở Order 2), viền zombie đỏ và nút GET MORE khi hết tên lửa. End card hiện khi thắng/thua, chạm nền hoặc nút CTA để mở store.

Xem [nhịp từng nhóm và các cài đặt chi tiết](../docs/SCENARIOS.md#ba-mẫu-đang-mở-trong-studio) và [bảng chỉ số](Zombie_Weapon_Value.md).

## Brief gốc của Order 1
- 1 kịch bản chung, 5 map tự chọn, chỉ hiện những UI cơ bản giống ảnh ref 
- (Ghi chú 2026-12-09) 5 map được chọn, dùng cho cả Order 1 và Order 2: Map 1 Khu 1 (`wwz01_s1`), Map 3 Khu 3 (`wwz03_s3`), Map 7 Khu 1 (`wwz07_s1`), Map 5 Khu 3 (`wwz05_s3`), Map 4 Khu 1 (`wwz04_s1`). Xem `docs/adr/0016-nam-map-duoc-chon.md`.
- Phía trên có thanh máu, text "Kill Them All" hoặc tương tự và lượng đạn giống ref: /mnt/DULIEU/GameGoc/WorldWarZ/Assets/_Game/Playable/Screenshot from 2026-11-30 11-28-50.png
- Chọn model súng có cánh tay cầm(khởi đầu với assault rifle hoặc LMG), có nút Fire đỏ ở bottom-right:/mnt/DULIEU/GameGoc/WorldWarZ/Assets/_Game/Playable/fire_button.png
- Text: Swipe To Kill Zombies nhấp nháy
- Mục tiêu xuất hiện to, có viền đỏ bên ngoài để nhìn rõ ràng hơn
- Ban đầu có key tay nhấp nháy hướng dẫn 
- Chia thành 2 đợt, đợt 1 có các loại zombie thường, máu thấp-vừa. Khi chơi có rơi vật phẩm tăng tốc bắn hoặc tăng sát thương
- Hoàn thành đợt 1 sẽ drop súng mới(minigun), khi nhận súng mới thì chuyển store
- Có thể back lại từ store => chơi tiếp 
- Đợt 2 có 1 hoặc 2 zombie boss(to, nhiều máu, đi chậm), mở thêm chức năng rocket hỗ trợ-có hướng dẫn
- Có 2 quả rocket, sát thương vừa phải, có cooldown
- Sau khi dùng hết rocket thì nút bắn tên lửa đổi thành button getmore. Nhấn vào chuyển sang store
- Nhạc ingame, nghe tiếng đạn to, rõ ràng

Asset: 
- Tham chiếu, dùng các asset trong game gốc, nếu ko có thì tạm thời tự sáng tạo & render, đồng thời báo lại cho t để t tìm đường dẫn.
- Các effect Vfx/Sfx cần tuân thủ đủ số lượng, đúng chất theo dự án game gốc, và unity playable. Nếu có xung đột thì ưu tiên unity playable. Tối ưu effect(giảm tần suất phát, giảm setup) để cải thiện dung lượng và hiệu năng của playable đồng thời cải thiện trải nghiệm ng chơi.
- Setup các giá trị súng mới phù hợp với loại súng, với các giá trị game khác hay dùng. Hoặc tham khảo các file stat đã setup sẵn trong dự án game gốc hoặc unity playable.

Endcard:
- Nếu user chơi thua => Hiện tên game + UI thua + nút Replay nhấp nháy => Nhấn vào Replay sẽ chuyển sang store 
- Nếu user chơi thắng => Hiện end card gồm tên game + UI thắng + nút Play Now nhấp nháy => Nhấn vào button chuyển sang store
- Trên bản Studio hiện hành, chạm nền hoặc nút CTA của end card thắng/thua đều mở store.

## Brief gốc của Order 2
- Sửa lại Playable ref: /home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html; giữ nguyên gameplay, chỉ thay các map, vũ khí, zombie khác.
- Phía trên có thanh tiến độ tiêu diệt zombie và hàng ngang các thành tựu multikill (CẬP NHẬT 2026-12-10: không hiện hàng huy hiệu trên HUD, vẫn phát tiếng multikill/megakill; Studio v11 giữ cờ `mechanics.medals` bật cho phần tiếng); bên trái có thanh máu và ô hiển thị số đạn, đồng thời ô đó cũng là nút reload. Giống trong ref: /mnt/DULIEU/Threejs/ZombieHunter_Studio/Playable/Screenshot from 2026-12-03 09-47-41.png
- Chọn model súng có cánh tay cầm(LMG)
- Map có 1 số vật gây nổ(bình khí gas, thùng xăng/dầu hoặc cái khác tương tự) để tiêu diệt cùng lúc nhiều zombie
- Tutorial có text Hold to shoot, 1 vòng đỏ xoay tròn vào người/đầu zombie, bàn tay hướng dẫn giữ và vuốt; giống ảnh /mnt/DULIEU/Threejs/ZombieHunter_Studio/Playable/Tutorial.png
- Khi người chơi giữ để bắn thì bắt đầu pla, khi bắn gần hết đạn thì freeze gameplay, có tutorial text Tap button to reload, dim màn hình và focus vào ô hiển thị đạn. bấm reload thì tiếp tục chơi
- Có 2 đợt, đợt 1 có các loại zom thường, tốc độ trung bình, máu thấp-vừa. khi giết được gần hết thì rơi vật phẩm đổi súng minigun (CẬP NHẬT 2026-12-10: 17 zom thường + 1 boss = 18; quà rơi khi còn ≤ 14 con)
- Đợt 2 chỉ có 1 boss(rất mạnh, đi chậm, máu/sát thương lớn), có 1 đoạn cutscene + shake màn hình nhẹ, giống trong ref
- Khi boss tấn công sẽ slowmo, lộ điểm yếu trong 1 khoảng thời gian; nếu gây đủ sát thương sẽ ngắt đòn tấn công, boss chạy anim và sfx bị stun. Nếu bị boss tấn công thì shake màn hình.
- mở thêm chức năng rocket hỗ trợ-có hướng dẫn(freeze, dim và focus nút tên lửa); Có 2 quả rocket, sát thương vừa phải, có cooldown. Sau khi dùng hết rocket thì nút bắn tên lửa đổi thành button getmore. Nhấn vào chuyển sang store
- Nhạc ingame, nghe tiếng đạn to, rõ ràng

Asset: 
- Tham chiếu, dùng các asset trong game gốc và playable unity; nếu ko có thì tạm thời tự sáng tạo & render, đồng thời báo lại cho t để t tìm đường dẫn.
- Các effect Vfx/Sfx cần tuân thủ đủ số lượng, đúng chất lượng theo dự án game gốc và unity playable. Nếu có xung đột thì ưu tiên dùng bên unity playable. Tối ưu effect/giảm tần suất phát để cải thiện dung lượng và hiệu năng của playable đồng thời tăng trải nghiệm ng chơi.


Endcard:
- Nếu user chơi thua => Hiện tên game + UI thua + nút Replay nhấp nháy => Nhấn vào Replay sẽ chuyển sang store 
- Nếu user chơi thắng => Hiện end card gồm tên game + UI thắng + nút Play Now nhấp nháy => Nhấn vào button chuyển sang store
- Trên bản Studio hiện hành, chạm nền hoặc nút CTA của end card thắng/thua đều mở store.


### Yêu cầu biến thể Order 1 (11/12/2026)

Mẫu Order 1 hiện hành vẫn rơi súng sau khi dọn đợt 1 và nhận súng sẽ mở store. Các dòng dưới đây mô tả biến thể được yêu cầu.
- Toàn bộ setup, UI, logic giữ nguyên.
- Đổi flow vật phẩm nâng cấp súng sang giết được vài con thì hiện giống kịch bản 2
- Ko dùng logic nhận vật phẩm thì chuyển store, chơi đủ 2 đợt đến cuối mới chuyển store
