# Kiểm chứng hai kịch bản playable theo bản đồ

## Đối chiếu hình ảnh

| Trường hợp | Đã kiểm | Khác biệt còn thấy |
|---|---|---|
| KICHBAN 1 | Máu, mục tiêu và đạn ở trên. Viền đỏ bám hình zombie. Nút FIRE đỏ và hướng dẫn vuốt. | Map, tay súng, biểu tượng và đạn lấy theo cấu hình Studio. |
| KICHBAN 2 | Hướng dẫn HOLD TO SHOOT, vòng đỏ trên zombie, thanh tiêu diệt, 5 huy hiệu, máu dọc. Ở 3 viên, PlayTest làm tối và làm nổi nút reload. | HUD đếm 15 mục tiêu thật, LMG giữ 300 đạn dự trữ theo bảng của dự án. Ảnh nhân vật tutorial và bố cục vẫn có sai khác với ảnh tham chiếu. |
| Địa hình và boss | Hai tuyến trồi ở PLA wwz02, zombie tụt mặt tiền, cung nhảy Map 7, cutscene, gầm Ogre và tutorial rocket. | Ảnh chỉ bao phủ các map đại diện. Dốc dùng waypoint và collider tĩnh, còn VFX đập đất Big Hand dùng biến thể ConcreteImpact của Studio. |

Ảnh nằm trong `studio/scratch/terrain-review/`. Xem `doi-chieu-hud.png`, `2-wwz02-wall-descent.png`, `3-wwz07_s1-roof-jump.png`, `3-wwz08_s1-reload.png` và `3-wwz02-rocket.png`.

## Mô phỏng

- Kiểm 34 cặp kịch bản/map. Cả 102 lượt bot mức 1 thắng với ba seed cho mỗi cặp. Bot kiểm có ngắm đầu, điểm yếu, bình gas và dùng rocket.
- KICHBAN 1 thắng trong 43,2–71,5 giây. KICHBAN 2 thắng trong 40,9–79,8 giây. Có 61/102 lượt thỏa cả thời lượng 40–60 giây và HP tối thiểu 35%.
- Nhịp zombie đầu tiên chạm điểm đánh còn khác mục tiêu ở một số map. Phép thử đứng yên tuyệt đối của KICHBAN 2 chờ ở zombie hướng dẫn cho tới khi người chơi bắn hạ nó.
- 9/9 mẫu độ cao hông khớp dữ liệu Unity trong 0,15 m. Đã kiểm tắt riêng trồi/tụt, chỉnh rồi xóa waypoint trên chặng nhảy, và ngưỡng rơi riêng của Map 7.

## Build và giới hạn

Đã dựng Studio có máy chủ và bản HTML độc lập. Ba lượt xuất thử Generic/base85 đều khởi động trong Chrome qua `file://` và báo `ready`.

| Mẫu xuất thử | Byte |
|---|---:|
| Màn 1 · PLA | 4.993.478 |
| Màn 2 · KICHBAN mặc định | 4.965.408 |
| Màn 3 · KICHBAN 2 mặc định | 4.950.864 |
| KICHBAN · wwz02_s3 | 5.536.363 |
| KICHBAN · wwz05_s3 | 5.421.388 |
| KICHBAN · wwz08_s1 | 4.957.580 |

`zh_maps_test` đạt 177/179. Hai lỗi còn lại là dung lượng ở `wwz02_s3` và `wwz05_s3`. `zh_playable_test` đạt 48/51 với ba lỗi có trước phiên sửa. Workflow manifest đạt 12/12. Pipeline template đạt 34/35 và bộ template đạt 43/52. Kiểm tra baseline lõi của Studio đạt 3/3.

Duyệt cảm giác chơi trực tiếp ở Human Gate 2 vẫn còn. Các lần xuất trên dùng để đo và kiểm tra khởi động tại chỗ.
