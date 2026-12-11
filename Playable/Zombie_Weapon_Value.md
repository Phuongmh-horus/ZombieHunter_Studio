Máu tối đa player 1000
Setup giá trị mặc định zombie và vũ khí. Sửa các giá trị này vào studio, áp dụng chung cho tất cả kịch bản. sửa các label hiện đúng theo giá trị tương ứng
A. ZOmbie
1. Zom thường nurse + patient: Máu 200 - dmg 15 - speed 2m/s - interval between atk 3.0s (zom fall / climb / crawl: speed 2m/s)
2. Zom chó                         150       20         4m/s                        2.0s (Chó cảm tử có dmg nổ 40, speed 4m/s)
3. Bomber                          1500      100        2m/s
4. Big hand                        1000      50         3m/s                        3.0s
5. Boss Ogre                       10000     55         3m/s                        3.0s(tính tg sau khi tấn công hoặc sau khi hết hiệu ứng stun)

B. Vũ khí
1. Assault Rifle: 
+ giá trị: dmg 30 - mag 30 - interval between shot 0.15 - reload time 2.5s - reserve ammo 180
+ FPP on screen: /mnt/DULIEU/Threejs/ZombieHunter_Studio/Playable/AssaultRifle-FPP.png
2. LMG
+ giá trị: dmg 20 - mag 50 - interval 0.11 - reload 3s - reserve 300
+ FPP    sideways 0.035, pitch -5, còn lại giống rifle
3. Minigun
+ giá trị: dmg 30 - mag 100 - interval 0.08 reload 2.5s - reserve infinite(Pla)
+ FPP      /mnt/DULIEU/Threejs/ZombieHunter_Studio/Playable/Minigun-FPP.png
4. Rocket: dmg 1000 - radius 8m - search radius 50m - cooldown 6s

## C. Giá trị mẫu lưu trong Studio (11/12/2026)

Bảng A và B ghi mặc định chung. Các mẫu lưu cục bộ trong `studio/data/sample-overrides/` có các giá trị sau.

| Giá trị | Order 1, màn 2 | Order 2, màn 3 |
|---|---|---|
| Map đang lưu | Map 5 Khu 3 | Map 1 Khu 1 |
| Big Hand | 1500 máu | 2,5 m/s |
| Chó tự nổ | 5 m/s | 4 m/s |
| Boss Ogre | 2 m/s | 2 m/s |
| Minigun | 30 sát thương | 50 sát thương |
| Bán kính nổ tên lửa | 5 m | 7 m |
| Vật gây nổ | 2 thùng dầu, bán kính 5 m, 1000 sát thương lên boss | 2 thùng dầu, bán kính 5 m, 500 sát thương lên boss |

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

Đây là giá trị từ `studio/src/game/engine/audio.js`. Khoảng cách giữa các phát súng trong bảng B chi phối gameplay.
