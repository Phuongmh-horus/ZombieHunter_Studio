# SCENARIOS — bốn kịch bản đi kèm studio

Cập nhật 2026-11-30. Sinh bằng `node pipeline/scenarios/build.mjs` (hàm thuần trên bản gốc PLA) → `data/levels/2..5.json`; `data/levels/1.json` là bản gốc PLA (`BotConfigGameZombie 1`, 18 zombie). Trong studio: panel **Kịch bản › Thư viện › Áp dụng**. Mọi kịch bản chỉ dùng cơ chế có thật (xem `docs/GAMEPLAY.md`), một link store chung.

| # | Tên | Ý tưởng | Cơ chế dùng | Trình bày (không đổi luật) |
|---|---|---|---|---|
| S0 | Ga ngầm — Vũ khí quà | Nhịp của playable mẫu trên game thật: 5 đợt ngắn, đợt cuối dồn | điều khiển kiểu mẫu (vuốt + nút bắn), đạn dự trữ 480, thua mềm → quà Weapon87, cảnh báo máu thấp, RapidFire ở đợt 3 | hướng dẫn vuốt → bắn, banner WAVE n, zoom khi nhận súng quà, multi-kill |
| S1 | Giữ vững — Suýt thua | Bắt đầu ở 35 % máu, chó + bomber + 20 nurse dồn tới | máu khởi đầu 35 %, cảnh báo máu thấp, nút hồi máu, Undying, chậm dần kill cuối | banner "LOW HP — TAP + TO HEAL!", "SECOND WIND!", zoom + "YOU SURVIVED!" |
| S2 | Phục kích — Bất ngờ | Mở đầu yên tĩnh; kill thứ 4 kích hoạt bomber + chó (BotConfig `BotkillSpawn`) | onKill spawn, nút tên lửa, Respawn, báo còn ít zombie, RapidFire ở kill 3, đổi súng đợt 2 | "AMBUSH! BOMBERS INCOMING" + rung + loé cam, rung khi tên lửa nổ |
| S3 | Mưa đạn — Sảng khoái | Ngắn, đã tay: booster ngay từ đầu, bầy 24 nurse | RapidFire 0,5 s, đổi súng 4 s, giật điện lan (cờ PLA), chậm dần kill cuối | FOV 40, multi-kill với loé xanh + rung, "CLEARED!" |

## Kết quả bot (sim tất định, 3 seed mỗi dòng; `docs/analysis/data/scenario_check.txt`)

Bot = ngắm có tốc độ quay (90 + 270 × skill °/s) và thời gian phản xạ (0,12 + 0,5 × (1 − skill) s), giữ cò khi đã vào mục tiêu. Đây là **ước lượng**, không phải người chơi thật.

| Kịch bản | bot 1.0 | bot 0.6 | bot 0.3 | đứng yên |
|---|---|---|---|---|
| S0 | thắng 26–31 s, HP 100 % | thắng 28–33 s | thắng 35–39 s, HP thấp nhất 97 % | thua ~92,6 s (thua mềm nếu bật) |
| S1 | thắng 18–25 s, HP thấp nhất 35 % | thắng 19–25 s | thắng 22–28 s, HP thấp nhất 22 % | thua ~16,5 s |
| S2 | thắng 17–22 s | thắng 18–35 s, HP thấp nhất 99 % | thắng 26–31 s, HP thấp nhất 95 % | không kết thúc trong 120 s (5 nurse yếu, chưa kill thì không có phục kích) |
| S3 | thắng ~10,2 s | thắng 10–11 s | thắng 10–15 s | thua ~23,5 s |

Nhận xét trung thực:
- Game gốc PLA dễ (minigun 100 dmg hạ nurse 100 HP một phát; nurse chỉ trừ 15 máu mỗi 5 s). Không đổi số liệu luật để làm khó; cảm giác "suýt thua" của S1 đến từ 35 % máu ban đầu + cảnh báo + hồi máu + Undying, và người chơi chần chừ sẽ thua trong ~16 s. Bot có kỹ năng thấp nhất vẫn sống sót với 22 % máu.
- Muốn khó hơn mà vẫn đúng luật: tăng số chó/bomber, giảm giãn cách, cho chúng đi đường ngắn (`ZombieSuicide` có 4 đường), hạ máu khởi đầu.
- S2 với người chơi đứng yên không kết thúc: nên đặt "Hiện màn kết thúc sau … giây" (tab Kết thúc) khi xuất cho mạng cần thời lượng cố định.

## Tự tạo kịch bản mới

1. Thư viện › Áp dụng một kịch bản gần giống → sửa ở các tab Nhịp độ / Người chơi / Cơ chế / Sự kiện / Kết thúc.
2. Nhịp độ › **Chạy bot kiểm tra** sau mỗi thay đổi lớn.
3. Thư viện › **Lưu thành preset** (lưu trong trình duyệt) và **Tải file .json** để chia sẻ.
4. Chơi thử (nút Chơi thử / PlayTest), rồi Xuất bản.
