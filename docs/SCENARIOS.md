# SCENARIOS — năm kịch bản đi kèm studio

Cập nhật 2026-12-01 (ADR 0005: luật chỉ còn banner; rung/loé/zoom tự đặt đã bỏ, hiệu ứng màn hình là của PLA). Sinh bằng `node pipeline/scenarios/build.mjs` (hàm thuần trên bản gốc PLA) → `data/levels/2..6.json`; `data/levels/1.json` là bản gốc PLA (`BotConfigGameZombie 1`, 18 zombie). Trong studio: panel **Kịch bản › Thư viện › Áp dụng**. Mọi kịch bản chỉ dùng cơ chế có thật (xem `docs/GAMEPLAY.md`), một link store chung.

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
