# Giá trị zombie và vũ khí

Máu tối đa mặc định của người chơi là 1000. Bảng A và B ghi giá trị chung, phần C ghi cấu hình riêng của mẫu đã lưu.

## A. Zombie
1. Zombie thường (nurse, patient, fall, climb, crawl): 200 máu, 15 sát thương, 2 m/s, nghỉ 3 s giữa hai đòn.
2. Chó cảm tử: 150 máu, nổ 40 sát thương, 4 m/s, nghỉ 2 s. Các mẫu đang dùng chó cảm tử.
3. Bomber                          1500      100        2m/s
4. Big hand                        1000      50         3m/s                        3.0s
5. Boss Ogre                       10000     55         2m/s                        3.0s(tính tg sau khi tấn công hoặc sau khi hết hiệu ứng stun)

## B. Vũ khí
1. Assault Rifle: 
+ giá trị: dmg 30 - mag 30 - interval between shot 0.15 - reload time 2.5s - reserve ammo 180
+ FPP mặc định: vị trí (0,02; −0,12; 0,15), xoay (−3,5°; −2,5°; 0°), tỉ lệ 0,45. [Ảnh Assault Rifle](AssaultRifle-FPP.png).
2. LMG
+ giá trị: dmg 20 - mag 50 - interval 0.11 - reload 3s - reserve 300
+ FPP mặc định: vị trí (0,035; −0,12; 0,15), xoay (−5°; −2,5°; 0°), tỉ lệ 0,45. Order 2 đã lưu đẩy trục Z tới 0,39.
3. Minigun
+ giá trị: dmg 30 - mag 100 - interval 0.08 reload 2.5s - reserve infinite(Pla)
+ FPP mặc định: vị trí (0,035; −0,15; 0,40), xoay (−7°; −2°; 0°), tỉ lệ 0,45. [Ảnh Minigun](Minigun-FPP.png).
4. Rocket của hai Order: 1000 sát thương, bán kính mặc định 8 m, tầm tìm 50 m, hồi 6 s. Xem bán kính ghi đè ở bảng C.

Minigun mặc định bắt đầu bắn sau 0,5 s quay nòng. Màn PLA dùng mã `w50`, còn hai Order đổi sang `play_minigun`.

## C. Giá trị mẫu lưu trong Studio (v11, 12/12/2026)

Bảng A và B ghi mặc định chung. Các mẫu lưu cục bộ trong `studio/data/sample-overrides/` có các giá trị sau.

| Giá trị | Order 1, màn 2 | Order 2, màn 3 |
|---|---|---|
| Map đang lưu | Map 5 Khu 3 | Map 1 Khu 1 |
| Big Hand | 1500 máu | 2,5 m/s |
| Chó tự nổ | 5 m/s | 4 m/s |
| Boss Ogre | 2 m/s trong bảng chỉ số của mẫu | 2 m/s |
| Minigun | 30 sát thương | 50 sát thương |
| Bán kính nổ tên lửa | 5 m | 5 m |
| Vật gây nổ | 2 thùng dầu, bán kính 5 m, 1000 sát thương lên boss | 2 thùng dầu, bán kính 4 m, 1000 sát thương lên boss |
| Huy hiệu multikill | Tắt | Cờ bật, HUD không hiện hàng huy hiệu, phát tiếng medal |

Order 2 có 17 zombie trong đợt 1 và một Ogre ở đợt 2. Minigun rơi khi còn 14 con trong đợt 1.

## D. Âm lượng SFX và giới hạn phát

| SFX | Âm lượng | Số lần phát tối đa mỗi giây |
|---|---:|---:|
| Assault Rifle | 0,38 | 5 |
| LMG | 0,38 | 6 |
| Minigun | 0,38 | 6 |
| Bắt đầu / dừng quay nòng Minigun | 0,20 | 2 cho mỗi tiếng |
| Nổ | 0,75 | 3 |
| Tên lửa nổ | 0,95 | 3 |
| Tên lửa bay | 0,75 | — |

Đây là giá trị từ `studio/src/game/engine/audio.js`. Khoảng cách giữa các phát súng trong bảng B chi phối gameplay. Hai mẫu có giới hạn chung 2 lần/s cho nhóm tiếng chết nữ, nam và chó, 2 lần/s cho tiếng vỡ đầu. Multikill giới hạn 0,8 lần/s ở Order 1. Order 2 bật cờ huy hiệu nên dùng tiếng medal, giới hạn 1,5 lần/s. Tiếng nổ tên lửa M320 (`missileBoom`) có âm lượng 1, 3 lần/s.

Cài đặt mã hóa âm thanh là một lớp riêng. Studio đang lưu ba clip bắn ở mono 96 kbps, gain 1 và toàn bộ thời lượng. Clip nổ và bay của tên lửa dùng mono 48 kbps, gain 1 và cắt lần lượt đến khoảng 1,504 s và 1,199 s. [Thiết lập Assets](../studio/docs/ASSETS.md).
