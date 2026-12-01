# Hướng dẫn sử dụng Zombie Hunter Playable Ads Studio

Dành cho người làm quảng cáo (UA), dựng video (VE) và lập trình (Dev). Không cần biết lập trình để tạo, chơi thử và xuất playable.

## 1. Mở studio

- Mở file `release/ZombieHunter.html` bằng **Google Chrome** (nháy đúp, hoặc kéo vào Chrome). Không cần server, không cần mạng.
- Lần đầu mở: studio nạp kịch bản "PLA wwz02 (bản gốc)" và chuyển sang khung nhìn **3D**.
- Studio tự lưu (khoảng 2 giây sau mỗi thay đổi) vào bộ nhớ của trình duyệt. Mở lại file là thấy dự án cũ. Muốn mang sang máy khác: menu dự án › tải file dự án.
- Ngôn ngữ: nút **VI / EN** góc trên phải. Vai trò: **VE / UA / Dev** (mỗi vai trò thấy các bảng cần cho công việc của mình).

![Studio: chơi thử bên trái, cảnh 3D ở giữa, panel Kịch bản bên phải](img/studio_playtest_scene.png)

## 2. Các vùng màn hình

| Vùng | Dùng để |
|---|---|
| Thanh trên | mở/tạo màn, hoàn tác/làm lại, **Chơi thử**, **Giao diện** (sửa HUD), **Model** (Model Lab), **Xuất** |
| Giữa | cảnh 3D của bản đồ thật (scene `wwz02` của Unity): đường đi của zombie đang dùng, điểm rơi vật phẩm (kéo để đổi chỗ), camera người chơi |
| Trái | **PlayTest**: chơi thử ngay trong khung điện thoại (9:16, 9:19.5, 16:9…), bật "Bot tự chơi" để xem bot chơi |
| Phải | **Kịch bản** (6 thẻ, mục 3) và **Thuộc tính** (nền, âm thanh, camera) |
| Dưới | **Xuất bản** (chọn mạng, đo dung lượng thật), **Asset (ảnh, âm thanh)**, **Auto Test** (độ khó theo kiểu người chơi) |

## 3. Panel Kịch bản

### 3.1 Thư viện
Sáu kịch bản có sẵn: bản gốc PLA và S0–S4 (`docs/SCENARIOS.md`). **Áp dụng** thay nội dung kịch bản đang mở bằng một bước hoàn tác (Ctrl+Z để quay lại). Dòng trên cùng cho biết kịch bản đang mở khác bản gốc PLA ở phần nào, và nút **Về bản gốc PLA**.

- **Lưu thành preset**: đặt tên rồi lưu; preset nằm trong trình duyệt này, dùng lại được ở dự án khác.
- **Tải file .json** / **Nhập file preset**: chia sẻ preset cho đồng nghiệp hoặc sao lưu.

![Thư viện kịch bản](img/studio_library.png)

### 3.2 Nhịp độ
Mỗi **đợt** (round) gồm các nhóm zombie và vật phẩm:
- **Loại**: Nurse (100 HP, đi bộ), Chó tự sát (800 HP, chạy nhanh, nổ khi tới), Bomber (3000 HP, nổ khi tới), Big Hand (800 HP, trùm: bắn trúng điểm yếu ×1,5, đủ 600 sát thương vào điểm yếu thì chết ngay).
- **Đường đi**: nhóm đường đi trong scene Unity (số sau tên = số đường).
- **Số lượng**, **Chờ (s)** (bắt đầu sau bao lâu), **Giãn cách (s)** (giữa hai con).
- **Ra khi đủ kill**: 0 = theo thời gian; N = xuất hiện khi số kill trong đợt đạt đúng N (dùng cho bất ngờ, phục kích).
- **Tính để thắng**: bỏ chọn = zombie "trang trí", không cần giết để qua đợt.
- **Vật phẩm**: Bắn nhanh (RapidFire) hoặc Đổi súng; người chơi bắn trúng để nhặt.

Bản xuất chỉ chứa model, hiệu ứng và âm thanh mà kịch bản dùng: thêm Big Hand hay chó/bomber sẽ làm file nặng hơn (xem số đo ở Xuất bản).

Dải chấm phía trên mỗi đợt là **dòng thời gian xuất hiện**. Nút **Chạy bot kiểm tra** mô phỏng 3 mức kỹ năng × 3 lần + một người đứng yên và cho bảng thắng/thua, thời gian, máu thấp nhất (chỉ là ước lượng).

![Nhịp độ và bot kiểm tra](img/studio_pacing_check.png)

### 3.3 Người chơi
Kiểu điều khiển (**Giữ để bắn** như PLA, hoặc **Vuốt + nút bắn** như playable mẫu), độ nhạy vuốt, giới hạn xoay, **góc nhìn camera (FOV)**, máu tối đa, **máu lúc bắt đầu** (tạo cảm giác sắp thua), súng khởi đầu, đạn dự trữ, dòng nhiệm vụ trên HUD.

### 3.4 Cơ chế
Công tắc của các cơ chế có thật. Nhãn cho biết nguồn: **PLA**, **Game gốc** (WorldWarZ), **Mẫu** (playable mẫu) hoặc **Giá trị studio** (cơ chế có thật nhưng game không có số liệu). Bật lên mới hiện ô chỉnh số. Tắt thì không ảnh hưởng gì.

![Cơ chế](img/studio_mechanics.png)

### 3.5 Sự kiện
- **Hướng dẫn**: bật/tắt, sửa chữ từng bước, chọn khi nào bước xong (vuốt, phát bắn đầu, chạm nút bắn, kill đầu).
- **Chuỗi sự kiện & hiệu ứng**: "Khi <sự kiện> thì <hiệu ứng>". Sự kiện: đợt bắt đầu, kill, multi kill, kill cuối, trúng điểm yếu, nhặt booster, máu thấp, hồi sinh, phát nổ, còn ít zombie… Hiệu ứng: **chữ lớn**, **rung camera**, **loé màn hình**, **zoom camera**. Có "Mẫu nhanh". Hiệu ứng không bao giờ đổi luật chơi.

### 3.6 Kết thúc
- **Hiện màn kết thúc sau … giây chơi** (0 = khi thắng/thua).
- **Thua mềm**: máu về 0 thì zombie đứng im, rơi súng quà, đổi súng rồi hiện CTA (như playable mẫu).
- **Chất lượng asset**: *Quảng cáo* (mặc định: mesh và animation như Unity, texture 512 px như playable PLA thật) hoặc *Lite* (nhẹ hơn nhưng giảm mesh, khác Unity).
- Link store: **một link chung** cho mọi kịch bản (`com.horus.zombie.war`), sửa ở Xuất bản › Ad.

## 4. Giao diện (HUD)
Nút **Giao diện** mở trình sửa UI: kéo thả, đổi chữ/màu/cỡ cho thanh máu, khung nhiệm vụ, khung đạn, tâm ngắm, nút bắn, nút R, các màn thắng/thua và nút CTA. Bố cục mặc định đo theo ảnh tham chiếu (khung 412×915).

## 5. Tối ưu
- **Model Lab** (nút **Model**): chọn model, kéo "Giữ lại" để giảm tam giác, so sánh trước/sau; áp dụng cho mọi bản xuất. Không giảm gì là mặc định.
- **Asset (ảnh, âm thanh)**: chỉnh chất lượng WebP, cắt và nén âm thanh từng file; nghe/xem trước–sau.

![Model Lab](img/studio_modellab.png)

## 6. Chơi thử và kiểm tra
- **Chơi thử** (phím P) mở popup toàn màn hình; thẻ PlayTest bên trái chơi ngay cạnh cảnh 3D. Bấm vào màn để bắt đầu.
- **Auto Test** (thanh dưới): bot 4–5 kiểu người chơi chơi mọi kịch bản, cho điểm độ khó.

## 7. Xuất playable
1. Thanh dưới › **Xuất bản** › chọn mạng (15 mạng).
2. Studio đo **dung lượng thật** của file sẽ xuất và cảnh báo nếu vượt giới hạn.
3. **Xuất** (một mạng) hoặc **Xuất tất cả** (zip mỗi mạng một thư mục + bảng dung lượng).

| Mạng | Dạng | Giới hạn | Ghi chú |
|---|---|---|---|
| generic, mraid, applovin, unity, ironsource, mintegral, liftoff, moloco, inmobi | 1 file HTML | 5 MB | 4,13–4,70 MB tùy kịch bản |
| mintegral_zip, vungle, facebook, google, tiktok | zip | 5 MB | 2,97–3,43 MB |
| facebook_html | 1 file HTML | **2 MB** | **không đạt** (xem `docs/VERIFICATION.md`) |

Tất cả chỉ mới kiểm bằng SDK giả lập (mock) của studio; mạng thật chưa duyệt.

![Bản xuất S1 chạy trên Chrome](img/ad_s1_horde.png)

## 8. Câu hỏi thường gặp
- *Không thấy dự án cũ?* Studio lưu theo trình duyệt + file. Mở bằng cùng Chrome, cùng file; hoặc nhập file dự án đã tải.
- *Âm thanh không kêu trong chơi thử?* Trình duyệt chỉ cho phát âm thanh sau lần chạm đầu.
- *Muốn khó hơn?* Tăng số chó/bomber, giảm giãn cách, hạ máu khởi đầu, chạy bot kiểm tra.
