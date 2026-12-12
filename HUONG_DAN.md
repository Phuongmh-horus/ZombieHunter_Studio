# Hướng dẫn sử dụng Zombie Hunter Playable Ads Studio

Dành cho người dựng playable (PLA), người chạy quảng cáo (UA) và người dựng video (VE). Không cần biết lập trình để tạo, chơi thử và xuất playable. Hướng dẫn ngắn theo vai trò: [PLA](docs/huong-dan/PLA.md), [UA](docs/huong-dan/UA.md), [VE](docs/huong-dan/VE.md).

## Chọn vai trò

Lần mở đầu, chọn **PLA** để biên tập toàn bộ, **UA** để tối ưu và xuất quảng cáo, hoặc **VE** để chỉnh camera quay và ghi hình. Studio hiển thị tour phù hợp sau khi chọn. Có thể đổi vai trò từ header và mở lại tour bằng nút **?**. Dự án đang mở tiếp tục được dùng khi đổi vai trò. [Xem ma trận panel, nút và lệnh](STUDIO_ROLES.md).

Dùng **← / →** để chuyển vai trò hoặc tab đang focus, **Home / End** để đến mục đầu hoặc cuối. Có thể cuộn ngang dải tab khi dock hẹp. Khi focus thanh phân cách, dùng các phím mũi tên để đổi kích thước theo từng bước. Trong ô văn bản, **Enter** xác nhận giá trị và **Esc** bỏ bản nháp đang gõ. Với xuất một mạng, Studio hiện «Đang đóng gói file…» cho đến khi file sẵn sàng hoặc có lỗi.

## 1. Mở studio

- Từ 2026-12-01 studio chạy bằng **máy chủ cục bộ** (17 bản đồ nằm trên đĩa, studio chỉ tải phần đang xem hoặc đang xuất). Cần Node.js 20+.
  - Windows: nháy đúp `ZombieHunterStudio.cmd` ở thư mục gốc repo. Linux/macOS: `./ZombieHunterStudio.sh`. Lần đầu tự cài thư viện và dựng trang.
  - Hoặc trong `studio`: `npm run studio`, mở `http://127.0.0.1:5159/` bằng **Google Chrome**.
  - Không cần mạng. Đóng cửa sổ máy chủ (Ctrl+C) là tắt studio. Đổi cổng: biến `PORT` (dự án đã lưu gắn với địa chỉ trang, nên giữ cổng cố định).
- Lần đầu mở: studio nạp kịch bản " wwz02 (bản gốc)" và chuyển sang khung nhìn **3D**.
- Studio tự lưu (khoảng 2 giây sau mỗi thay đổi) vào bộ nhớ của trình duyệt. Dự án lưu khi mở bản một-file cũ (`file://`) **không tự sang** bản máy chủ: dùng menu dự án › tải file dự án rồi mở lại ở bản mới.
- Ngôn ngữ: nút **VI / EN** góc trên phải. Vai trò: **PLA / UA / VE** (mỗi vai trò thấy các bảng cần cho công việc của mình; mã lưu trữ cũ `dev` hiển thị là PLA).

![Studio: chơi thử bên trái, cảnh 3D ở giữa, panel Kịch bản bên phải](img/studio_playtest_scene.png)

## 2. Các vùng màn hình

| Vùng | Dùng để |
|---|---|
| Thanh trên | mở/tạo màn, hoàn tác/làm lại, **Chơi thử**, **Giao diện** (sửa HUD), **Model** (Model Lab), **Xuất** |
| Giữa | cảnh 3D của bản đồ thật (scene `wwz02` của Unity): đường đi của zombie đang dùng, điểm rơi vật phẩm (kéo để đổi chỗ), camera người chơi |
| Trái | **PlayTest**: chơi thử ngay trong khung điện thoại (9:16, 9:19.5, 16:9…), bật "Bot tự chơi" để xem bot chơi |
| Phải | **Kịch bản** (8 thẻ: Bản đồ, Thư viện, Nhịp độ, Người chơi, Cơ chế, Sự kiện, VFX / SFX, Kết thúc; mục 3) và **Thuộc tính** (đối tượng đang chọn, nền, âm thanh, camera) |
| Dưới | **Xuất bản** (chọn mạng, đo dung lượng thật), **Tài nguyên (ảnh, âm thanh)**, **Tối ưu**, **Kiểm thử tự động** (độ khó theo kiểu người chơi, chỉ PLA) |

## 3. Panel Kịch bản

### 3.0 Bản đồ
Lưới ảnh các bản đồ của game gốc: wwz02 và khu 1, khu 3 của 8 bản đồ WorldWarZ (khu 1 = level đầu, khu 3 = level trùm). Lọc theo **Map 1…8**. Bấm một ảnh: sân khấu đổi sang bản đồ đó (cảnh, ánh sáng, sương mù, vị trí và góc camera người chơi, đường đi của zombie), FOV lấy theo bản đồ, các điểm đã kéo trên bản đồ cũ bị bỏ. Một bước hoàn tác. Rê chuột lên ảnh để xem file scene Unity gốc và dung lượng.

### 3.1 Thư viện
Ba kịch bản có sẵn gồm bản gốc PLA, Order 1 và Order 2 (`docs/SCENARIOS.md`). Menu ⋯ của thẻ mẫu có **Ghi đè mẫu bằng kịch bản đang mở**; menu ⋯ của preset của tôi có **Ghi đè lên mẫu…** (mẫu mở với nội dung mới từ giờ, **Khôi phục mẫu gốc** để quay lại). **Áp dụng** thay nội dung kịch bản đang mở bằng một bước hoàn tác (Ctrl+Z để quay lại). Dòng trên cùng cho biết kịch bản đang mở khác bản gốc PLA ở phần nào, và nút **Về bản gốc PLA**.

- **Lưu thành preset**: đặt tên rồi lưu; preset nằm trong trình duyệt này, dùng lại được ở dự án khác.
- **Tải file .json** / **Nhập file preset**: chia sẻ preset cho đồng nghiệp hoặc sao lưu.
- Nút **⋯** trên thẻ preset của tôi: Áp dụng, **Lưu thay đổi vào preset** (đưa chỉnh sửa của kịch bản đang mở về preset gốc), Đổi tên, Nhân bản, Tải file .json, Xoá (có hỏi lại). Lưu trùng tên cũng hỏi trước khi ghi đè.
- Nút **⋯** trên kịch bản có sẵn: Áp dụng, **Nhân bản vào Preset của tôi** (để sửa mà không mất bản có sẵn).
- Khi kịch bản đang mở lấy từ một preset, dòng trên cùng ghi tên preset và "đã sửa / chưa sửa", kèm **Lưu thay đổi vào preset** và **Bỏ thay đổi**.
- Dự án đã lưu (nút **Mở màn / dự án** › Dự án): nút **⋯** có Mở, Đổi tên, Nhân bản, Xoá.

![Thư viện kịch bản](img/studio_library.png)

### 3.2 Nhịp độ
**Vũ khí** (đầu thẻ): chọn súng (chấm • = kịch bản đang dùng, ✎ = đã chỉnh), sửa **sát thương / viên**, **băng đạn**, **thời gian giữa 2 phát**, **thời gian nạp**, **không cần nạp**, và **đạn dự trữ**. Ô có chấm màu là khác số gốc (rê chuột xem số gốc); **Về số gốc** bỏ mọi chỉnh của súng đó. Dòng dưới cùng tính sẵn sát thương/giây, số phát hạ một Nurse và thời gian bắn hết băng. Số chỉnh lưu trong kịch bản (`weapons`), bot kiểm tra và bản xuất dùng đúng số này.

Mỗi **đợt** (round) gồm các nhóm zombie và vật phẩm:
- **Loại** (số mặc định chung, sửa riêng được ở Kịch bản › Người chơi › Zombie): Nurse và zombie thường khác (200 máu, 15 sát thương, đi bộ 2 m/s), Chó tự sát (150 máu, nổ 40 sát thương, chạy 4 m/s), Bomber (1500 máu, 100 sát thương, 2 m/s, nổ khi tới), Big Hand (1000 máu, 50 sát thương, 3 m/s, trùm: bắn trúng điểm yếu ×1,5, đủ 600 sát thương vào điểm yếu thì chết ngay).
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
- **Chuỗi sự kiện & hiệu ứng**: "Khi <sự kiện> thì <hiệu ứng>". Sự kiện: đợt bắt đầu, kill, multi kill, kill cuối, trúng điểm yếu, nhặt booster, máu thấp, hồi sinh, phát nổ, còn ít zombie… Hành động: **chữ lớn** (banner). Có "Mẫu nhanh". Rung camera, vết máu, kính vỡ… không còn là luật: game tự phát đúng như PLA cho từng sự kiện (rung nhẹ mỗi phát bắn, rung khi tên lửa nổ, vết cào đỏ khi bị đánh, kính vỡ khi thua; ADR 0005). Banner không bao giờ đổi luật chơi.

### 3.6 Kết thúc
- **Hiện màn kết thúc sau … giây chơi** (0 = khi thắng/thua).
- **Thua mềm**: máu về 0 thì zombie đứng im, rơi súng quà, đổi súng rồi hiện CTA (như playable mẫu).
- **Chất lượng asset** dùng chung cho Studio. **Lite** là mặc định của Zombie Hunter (mesh, clip và texture lite). **Quảng cáo** dùng mesh và clip production với texture lite. Xem [thiết lập Tối ưu](studio/docs/OPTIMIZE.md).
- Mặc định mở trang Google Play của `com.horus.zombie.war` (Android) và trang App Store `id6746404278` (iOS). Sửa link ở Xuất bản › Ad. Hai Order dùng chạm nền hoặc nút CTA trên end card để mở store. [Xem các mẫu đang chạy](docs/SCENARIOS.md#ba-mẫu-đang-mở-trong-studio).

### 3.7 Đối tượng đang chọn (thẻ Thuộc tính)
Bấm một vật trong cảnh 3D hoặc trong danh sách bên trái (vật phẩm, **điểm ra zombie**, camera người chơi): thẻ **Thuộc tính** mở và hiện
- **Vị trí** X/Y/Z (kéo trên chữ hoặc gõ số; mỗi lần đổi là một bước hoàn tác) và **Về vị trí của map**. Camera người chơi gắn với ụ súng của bản đồ nên chỉ xem.
- **Chung cho mọi … loại này**: vật phẩm: máu (bắn bao nhiêu để nhặt), nhịp bắn khi tăng tốc, tốc độ xoay; điểm ra zombie: số đường và các nhóm zombie dùng loại đường này; camera: FOV, độ nhạy, giới hạn xoay.
- **Riêng đối tượng này**: đợt nào thả vật phẩm này; số điểm trên đường và khoảng cách tới người chơi. Nút **Sửa ở Nhịp độ** mở đúng thẻ.
- **Nhân bản** (Ctrl+D, điểm ra zombie): thêm một đường ra giống đường này, bắt đầu cạnh nó 1,5 m; kéo để đặt lại. **Xoá** (Delete): điểm ra zombie = bỏ đường đó khỏi kịch bản (không xoá được đường cuối cùng của một loại zombie); vật phẩm = kịch bản không thả vật phẩm đó nữa. Mọi thao tác là một bước hoàn tác.
- Khi đang chọn một đối tượng, thẻ Thuộc tính chỉ hiện đối tượng đó (giống Inspector của Unity); bỏ chọn thì Nền, Âm thanh hiện lại. Camera người chơi theo từng bản đồ Unity nên không có mục Camera chung (ADR 0002).
- Không chọn gì: mục **Thêm đối tượng** thêm một điểm ra zombie cho loại đang dùng, hoặc một vật phẩm chưa dùng (thả một lần ở đợt 1).
- Danh sách đối tượng bên trái kéo mép phải để đổi độ rộng (nháy đúp = mặc định).

### 3.8 Xem trước camera và chế độ thiết bị
- Góc phải dưới khung Scene có ô **Xem trước camera game**: cảnh nhìn qua camera người chơi (bật/tắt trong menu Gizmo). Bấm vào ô: tab **PlayTest** mở ở chế độ thiết bị.
- Tab PlayTest › danh sách khung có nhóm **Thiết bị** (iPhone SE/13/15 Pro/15 Pro Max, Pixel 7, Galaxy S23, Galaxy A 16:9, iPad). Khi chọn một máy: nút **xoay** ngang/dọc, **tỉ lệ** (Vừa khung, 50–150 %; 100 % = đúng cỡ CSS của máy), **Tai thỏ** (vẽ tai thỏ/Dynamic Island/lỗ camera đè lên game), **Vùng an toàn** (viền xanh; phần tô đỏ có thể bị che).
- Dùng để kiểm HUD và vị trí đối tượng trên nhiều máy. Lưu ý: tai thỏ và vùng an toàn chỉ được **vẽ** để kiểm; bản quảng cáo chưa tự né vùng an toàn (xem kế hoạch UI Editor).

## 4. Giao diện (HUD)
Nút **Giao diện** mở trình sửa UI: kéo thả, đổi chữ/màu/cỡ cho thanh máu, khung nhiệm vụ, khung đạn, tâm ngắm, nút bắn, nút R, các màn thắng/thua và nút CTA. Bố cục mặc định đo theo ảnh tham chiếu (khung 412×915).

Bảng bên phải (inspector) của phần tử: **đổi loại** (ảnh / chữ / nút / thanh), **kích thước** có khoá giữ tỉ lệ, **Về kích thước gốc của ảnh**, **Về mặc định** (vị trí, cỡ, neo, xoay như HUD gốc của game), với ảnh: **Cách đặt ảnh** (kéo giãn / vừa khung / phủ kín); với chữ: **căn trái/giữa/phải**, **chữ đậm**, **đổ bóng**.

## 5. Tối ưu

Mức ảnh, âm thanh, model và tầng asset áp dụng chung cho các kịch bản mở trong Studio. Mặc định ảnh là WebP chất lượng 80 ở 50% kích thước nguồn. UI production dùng 100% kích thước, chất lượng 100. Texture production giữ dữ liệu gốc. Tầng mặc định của Zombie Hunter là `lite`. Bản máy chủ lưu mức chung vào `studio-defaults.json` để lần build sau dùng lại. Bản offline lưu lựa chọn trong trình duyệt.

- **Model (lưới 3D)** (nút **Mô hình** hoặc tab **Mô hình (lưới 3D)** ở thanh dưới, cùng kiểu với tab Tài nguyên):
  - **Cài đặt chung** (luôn ở trên cùng): một mức cho mọi model của game. Mẫu sẵn **Gốc / Cân bằng 75% / Nhỏ 50% / Rất nhỏ 25% / Vừa ngân sách** hoặc tự kéo. **Vừa ngân sách** giảm từng model vừa đủ để về dưới ngân sách tam giác của loại nó (zombie, súng, vật phẩm, map), model đã đạt giữ nguyên, tối đa giảm còn 10%. **So sánh trước / sau** đo tổng tam giác, dung lượng và số model vượt ngân sách (chưa ghi gì); **Áp dụng cho tất cả**, **Hoàn tác**.
  - Chọn một model ở danh sách: phần chỉnh **riêng** (kéo "Giữ lại", so sánh gốc | đã giảm, ngân sách) hiện bên dưới và thắng cài đặt chung (chấm vàng = chỉnh riêng, chấm viền xanh = theo cài đặt chung; "Theo cài đặt chung" bỏ chỉnh riêng). Áp dụng cho Chơi thử và mọi bản xuất. Mức mặc định của bản build là 75% chi tiết lưới. Chi tiết: `studio/docs/MODELLAB.md`.
- **Tài nguyên (ảnh, âm thanh)**:
  - **Cài đặt chung** (luôn ở trên cùng): một mức cho mọi ảnh (hoặc mọi âm thanh) mà kịch bản đang mở dùng. Mẫu sẵn **Gốc / Cân bằng / Nhỏ / Rất nhỏ** hoặc tự kéo. **So sánh trước / sau** đo tổng dung lượng và cho xem file lớn nhất (ảnh: thanh kéo so sánh; âm thanh: nghe A/B). **Áp dụng cho tất cả**, **Hoàn tác** (hoặc Ctrl+Z). Ảnh dữ liệu (normal, mask…) không bị nén theo cài đặt chung.
  - Chọn một file ở danh sách: phần chỉnh **riêng** của file hiện bên dưới và thắng cài đặt chung (chấm vàng = chỉnh riêng, chấm viền xanh = theo cài đặt chung). Ô **Chỉ file màn này dùng** ẩn các file của bản đồ khác.

![Model Lab](img/studio_modellab.png)

## 6. Chơi thử và kiểm tra
- **Chơi thử** (phím P) mở popup toàn màn hình; thẻ PlayTest bên trái chơi ngay cạnh cảnh 3D. Bấm vào màn để bắt đầu.
- **Kiểm thử tự động** (thanh dưới, chỉ PLA): bot 4–5 kiểu người chơi chơi mọi kịch bản, cho điểm độ khó.

## 7. Xuất playable
1. Thanh dưới › **Xuất bản** › chọn mạng (15 mạng).
2. Studio đo **dung lượng thật** của file sẽ xuất và cảnh báo nếu vượt giới hạn.
3. **Xuất** (một mạng) hoặc **Xuất tất cả** (zip mỗi mạng một thư mục + bảng dung lượng).

| Mạng | Dạng | Giới hạn | Ghi chú |
|---|---|---|---|
| generic, mraid, applovin, unity, ironsource, mintegral, liftoff, moloco, inmobi | 1 file HTML | 5 MB | 3,15–3,43 MB tùy map và Order (Studio v7, đo 10/12/2026; các mạng này chênh nhau dưới 2 KB) |
| mintegral_zip, vungle, facebook, google, tiktok | zip | 5 MB | 2,09–2,23 MB (Order 1) và 2,18–2,31 MB (Order 2) tùy map |
| facebook_html | 1 file HTML | **2 MB** | **không đạt**: 3,15–3,31 MB (Order 1) và 3,27–3,43 MB (Order 2), vượt 1,15–1,43 MB (xem `docs/VERIFICATION.md`) |

Tất cả chỉ mới kiểm bằng SDK giả lập (mock) của studio; mạng thật chưa duyệt.

![Bản xuất S1 chạy trên Chrome](img/ad_s1_horde.png)

Số đo Studio v11 (12/12/2026): Order 1 và Order 2 xuất Generic từ Studio khoảng 3,34 MB (CLI 3,36 MB), các mạng zip khoảng 2,24 MB. Giao cho UA bản `facebook` (zip); `facebook_html` (2 MB) không đạt nên không dùng.

## 7b. Quay video (VE)
Chọn vai trò **VE**, mở màn, mở panel **Video** (camera quay, ẩn UI, bàn tay chỉ) và **Trình quay** (FPS, độ phân giải, codec, âm thanh, thư mục). Bấm **Quay** trên thanh trên: đếm 3-2-1 rồi **Dừng**; file MP4 hoặc WebM lưu vào thư mục đã chọn hoặc tải về. Quay cần WebCodecs của Chrome và ngữ cảnh an toàn: chạy Studio bằng `ZombieHunterStudio.sh` (`http://127.0.0.1:5159/`), HTTPS, hoặc tải tệp Studio `.html` về và mở bằng Chrome qua `file://` (đã kiểm). Bản GameStorage chạy HTTP thường (`http://192.168.10.29:59411`) không có `VideoEncoder` nên không quay được, và nút **Xuất file ngay** cũng cần HTTPS hoặc localhost.

## 8. Câu hỏi thường gặp
- *Không thấy dự án cũ?* Studio lưu theo trình duyệt + file. Mở bằng cùng Chrome, cùng file; hoặc nhập file dự án đã tải.
- *Âm thanh không kêu trong chơi thử?* Trình duyệt chỉ cho phát âm thanh sau lần chạm đầu.
- *Muốn khó hơn?* Tăng số chó/bomber, giảm giãn cách, hạ máu khởi đầu, chạy bot kiểm tra.

### Cỡ chữ và cột nhãn
Nút **thanh trượt** trên thanh trên (cạnh Giao diện): **Cỡ chữ panel** (mặc định 100%, khoảng 90–150%, bước 5 điểm phần trăm) và **Cột nhãn** (mặc định 104 px, khoảng 80–220 px, bước 4 px). Lưu theo trình duyệt. Panel vẫn kéo rộng bằng thanh chia ở mép dock, thả nổi hoặc phóng to (F11); tab trong panel cuộn ngang khi hẹp.
