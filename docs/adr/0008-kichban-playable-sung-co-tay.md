# ADR 0008 — Kịch bản playable KICHBAN, súng có tay, số liệu súng, 2026-12-02

Trạng thái: **Đã áp dụng** (người dùng giải quyết các xung đột nêu ở lượt trước bằng `Playable/KICHBAN.md` và 5 điểm trả lời, 2026-12-02). Làm rõ ADR 0001 D3.

## Bối cảnh

ADR 0001 D3 quyết định "5 bản ads, mỗi bản một map". `KICHBAN.md` (WWZ `_Game/Playable`) mô tả cụ thể hơn: **một kịch bản chung, năm map tự chọn**; đợt 1 zombie thường + vật phẩm bắn nhanh; hết đợt 1 rơi minigun (nhận súng → store, quay lại chơi tiếp); đợt 2 boss + tên lửa (2 quả, hồi chiêu, hết thì GET MORE → store); đầu game có tay hướng dẫn nhấp nháy, nút FIRE đỏ; kết thua/thắng có tên game và nút Replay / Play Now nhấp nháy dẫn tới store. Ba gói súng có tay (carbine, LMG, minigun) không có file số liệu.

## Quyết định

| # | Vấn đề | Quyết định |
|---|---|---|
| D1 | Số liệu súng | Giá trị studio hợp loại súng (carbine 30 dmg / 30 viên / nạp 1 s; LMG 50 / 100 / 2 s); minigun dùng `Weapon50.asset` của PLA. Mỗi dòng ghi nguồn; sửa được từng kịch bản (`PLAYABLE_WEAPONS`) |
| D2 | Màn giao hàng | 1 = bản gốc PLA; **2–6 = KICHBAN × 5 map** (Map 1, 3, 5, 6, 8, khu 1); S0–S4 chuyển thành màn 7–11 (thư viện, không giao hàng: `zh_release` chỉ xuất 1–6) |
| D3 | Prefab súng của người dùng | `Weapon_canbine/LMG/minigun.prefab` (`Resources/Weapons/FM/Beachhead/Primaries`) là bản sao prefab Beachhead `Weapon107_Z_Vicker`: **`Weapon_canbine` vẫn tham chiếu FBX Vicker, không phải `arms@carbine.fbx`** (LMG và minigun đã trỏ đúng FBX nhưng còn nút phụ kiện của Vicker, không có Animator / WeaponController). Chỉ lấy từ prefab: cỡ node tay `0,507`. Pose trên màn hình chỉnh bằng mắt theo ảnh tham chiếu, sửa được trong **Camera người chơi** (`level.weaponView`). Không sửa prefab trong dự án Unity (chỉ đọc) |
| D4 | Nhận súng → store | Không tự chuyển hướng (nhiều mạng cấm, `cta.autoAfterSec` bị khoá): hiện nút "CLAIM YOUR GIFT!" (mở store khi bấm) 5 s; game không chờ nên quay lại từ store là chơi tiếp |
| D5 | Âm thanh bắn | Thư viện người chơi `Weapon/FP/Shot` của WWZ: carbine `SN_SCAR_FIRE`, LMG `weapon_M249_new` — **chọn tạm** vì không có WeaponInfo; âm lượng 0,85 thay vì 0,4 của PLA (KICHBAN: "tiếng đạn to, rõ"). Khi xung đột, ưu tiên playable (KICHBAN) |
| D6 | Nhấp nháy | Nút kết: nhịp phóng to (`pulse`); chữ và bàn tay: nhấp nháy mờ — idle mới `blink` của UI runtime (lõi `runtime.js`, `doc.mjs`, ghi `core-deviations.json`) |

## Công tắc / dữ liệu mới (đều trơ khi tắt, test chứng minh)

`mechanics.roundGift`, `missileSupport.{count,unlockRound,getMore}`, `level.weaponView`, tutorial step `from`, sự kiện `giftDrop|giftTaken|missileUnlock|getMore`. Chi tiết: `docs/GAMEPLAY.md` mục 2, `docs/CONTRACTS.md` §3.

## Hệ quả

- `docs/SCENARIOS.md` viết lại phần đầu; `README.md` và `Input/README.md` cập nhật theo cấu trúc mới (`Input/` ở gốc, GDD ở `docs/_Docs/GameDocs/`).
- `AGENTS.md` mục 0/1 vẫn ghi `_Docs/GameDocs/` (nay `docs/_Docs/GameDocs/`): **chưa sửa**, chờ người dùng.
- Dung lượng: bản xuất màn 2 ≈ 4,50 MB (carbine + minigun, tier `ad`); LMG chỉ nhúng khi kịch bản dùng.
