# ADR 0016 — 5 map được chọn cho Order 1 và Order 2 (2026-12-07)

Trạng thái: chấp nhận (người dùng chốt trong chat ngày 07/12/2026, trong lúc review GPA-802).

| # | Quyết định | Lý do / hệ quả |
|---|---|---|
| D1 | Cả Order 1 và Order 2 dùng cùng 5 map: **Map 1 Khu 1** (`wwz01_s1`), **Map 3 Khu 3** (`wwz03_s3`), **Map 7 Khu 1** (`wwz07_s1`), **Map 5 Khu 3** (`wwz05_s3`), **Map 4 Khu 1** (`wwz04_s1`). | Thay danh sách của ADR 0008 D2 (Map 1, 3, 5, 6, 8 khu 1) và `KICHBAN.md` ("5 map tự chọn"). ADR 0001 D3 và ADR 0008 giữ nguyên như lịch sử |
| D2 | Map 6 không còn trong danh sách. | Khoản "Map 6 vượt 5 MB" (ADR 0013) không còn chặn các màn giao |
| D3 | `data/levels` không đổi (màn 1 PLA, 2 Order 1, 3 Order 2, đều trên Map 1 Khu 1 trừ PLA). Map còn lại tạo bằng Publish › Xuất hàng loạt (`withMap`). | ADR 0012 D1 |

Ngày 08/12, Map 8 Khu 1 thay Map 4 Khu 3. Ngày 09/12, Map 4 Khu 1 thay Map 8 Khu 1 cho cả hai Order. Xuất hàng loạt dùng danh sách D1 làm mặc định cho hai mẫu Order và ưu tiên lựa chọn đã lưu trong trình duyệt. Xem số đo hiện hành trong [SCENARIOS.md](../SCENARIOS.md).

Dung lượng lịch sử (generic, base85, `build/export-cli.mjs` + `withMap`, cây làm việc 07/12, HEAD `cc80451` cộng 18 file chưa commit), đơn vị byte:

| Map | Order 1 | Order 2 |
|---|---:|---:|
| `wwz01_s1` | 4.308.910 | 4.571.142 |
| `wwz03_s3` | 4.513.980 | 4.776.124 |
| `wwz04_s3` | 4.637.120 | 4.899.148 |
| `wwz05_s3` | 4.669.522 | 4.931.643 |
| `wwz07_s1` | 4.274.943 | 4.537.078 |

Order 2 trên Map 5 Khu 3 dư ~68 KB, Map 7 Khu 1 dư ~101 KB: thêm asset sẽ vượt 5 MB. Chưa chạy sim bot và chưa chơi thử Order 2 trên Map 3 Khu 3, Map 7 Khu 1, Map 5 Khu 3.
