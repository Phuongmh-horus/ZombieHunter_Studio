# Ma trận dung lượng Generic

Dữ liệu mẫu thực tế sau áp dụng sample override, Base85, runtime thô, auto-fit tắt. Giới hạn Generic là 5.000.000 byte. Bảng ghi lại lần đo với danh sách trước ngày 09/12/2026. Hai dòng cuối tái kiểm ngân sách cho các map ngoài danh sách lúc đó. Xem danh sách và số đo hiện hành trong [SCENARIOS.md](../../SCENARIOS.md).

| Map | Order 1 (byte) | Order 2 (byte) |
| --- | ---: | ---: |
| `wwz01_s1` | 4.725.404 | 4.897.666 |
| `wwz03_s3` | 4.683.533 | 4.855.437 |
| `wwz07_s1` | 4.919.014 | **5.090.150 · vượt** |
| `wwz05_s3` | 4.796.887 | 4.968.555 |
| `wwz08_s1` | 4.600.054 | 4.771.760 |
| `wwz02_s3` | **5.104.822 · vượt** | **5.276.639 · vượt** |
| `wwz06_s3` | **5.341.750 · vượt** | **5.513.696 · vượt** |

Order 2 trên `wwz07_s1` xuất bằng `--compress` thành **4.555.450 byte**. Đây là tùy chọn của lần thử Generic, vì một số mạng có thể từ chối cách tải runtime này.
