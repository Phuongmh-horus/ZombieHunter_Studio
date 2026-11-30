---
name: playable-studio-audio-optimization
description: >-
  Tối ưu âm thanh Unity cho playable ads và xây dựng Audio Lab trong studio:
  trim, resample, mono, bit depth, gain, BGM loop, chọn clip theo gameplay,
  lưu theo variant và đồng bộ nghe thử với preview/export. Dùng khi giảm
  dung lượng audio hoặc bổ sung chức năng chỉnh và kiểm âm thanh cho studio.
---

# Tối ưu âm thanh cho Playable Ads Studio

## Mục tiêu và phạm vi

Tái sử dụng kinh nghiệm từ hệ thống âm thanh của Infinite Defense ThreeAI: giảm dung lượng clip thực sự được đóng gói, giữ âm thanh đúng gameplay, và bảo đảm nghe thử trong editor, preview và quảng cáo xuất ra dùng cùng kết quả xử lý.

Khi chỉ được yêu cầu tối ưu asset, thực hiện pipeline liên quan. Chỉ xây dựng Audio Lab hoặc mở rộng runtime khi phạm vi yêu cầu có phần đó. Dùng công cụ, engine và schema phù hợp dự án đích; các tên module trong skill là cách phân chia trách nhiệm, không phải dependency cần có sẵn.

## 1. Khảo sát và baseline

- Đọc AGENTS.md, importer, audio catalog, project store, event mapping, asset collector, editor audition, runtime audio và exporter.
- Kiểm tra công cụ thực sự có sẵn: browser Web Audio, encoder/decoder, FFmpeg hoặc script của dự án. Không gọi script chỉ vì tên nó xuất hiện trong ví dụ studio khác.
- Lập inventory: id, nguồn, codec/container, bytes chính xác, duration, sample rate, channels, bit depth nếu có, loop, vai trò gameplay và variant sử dụng.
- Phân biệt clip Unity nguyên bản, BGM đã biên tập và âm thanh được tạo mới. Giữ nguồn bất biến; ghi source hash/output hash khi cần tái tạo hoặc kiểm provenance.
- Nghe và đo baseline. Không tuyên bố đã nghe nếu chỉ kiểm metadata hoặc chạy phép đo tự động.
- Ghi kích thước gói HTML/ZIP và decoded memory ban đầu. Không suy ra toàn bộ lợi ích từ tổng bytes thư viện khi chỉ một phần được dùng.

## 2. Catalog và chọn đúng dependency

Giữ một catalog và các bảng mapping dùng chung cho editor, runtime và export. Metadata nên gồm tên, loại, owner hero/skill, event, loop và dấu hiệu loop đã biên tập; default volume chỉ có tác dụng nếu playback thực sự đọc nó.

Tách hai tập:

- Tập mặc định/đủ điều kiện của variant: BGM đã chọn, đòn đánh của hero, skill có thể nhận qua start skills/cards, ultimate được bật, shared match/UI events.
- Tập thật sự được phát và đóng gói: tập mặc định sau khi áp dụng master enabled, music enabled, excluded clips, mute và clip gain=0 theo schema dự án.

Clip bị tắt vẫn phải xuất hiện trong danh sách editor phù hợp để bật lại. Đổi hero phải cập nhật attack/skill dependencies và giữ các shared events cần dùng. Kiểm cả skill có thể nhận sau này trong gameplay, không chỉ skill đang active ở frame đầu.

Không đóng gói toàn bộ catalog. Không loại clip chỉ vì chưa nghe nó phát trong một lượt test. Clip missing hoặc mapping sai phải được báo đúng ngữ cảnh; không âm thầm tổng hợp âm thay thế nếu người dùng chưa yêu cầu.

## 3. Cấu hình chỉnh sửa và phạm vi

Mặc định của studio nguồn là cấu hình theo variant, khác với modelPrefs ở cấp project:

```json
{
  "audio": {
    "enabled": true,
    "music": true,
    "volume": 0.7,
    "bgmTrackAsset": "audio_bgm_ingame",
    "excludedClips": [],
    "prefs": {
      "audio_sfx_attack": {
        "sampleRate": 16000,
        "bitDepth": 8,
        "mono": true,
        "trimStart": 0.02,
        "trimEnd": 0.22,
        "volume": 0.5
      }
    }
  }
}
```

Đây là schema minh họa; adapter phải map sang dự án đích, không thêm asset giả trong ví dụ vào catalog thật.

- Thay một clip chỉ ảnh hưởng mọi lần dùng clip đó trong variant hiện tại. Nút áp dụng cho tất cả variants phải là thao tác riêng, sao chép cả settings và trạng thái bật/tắt bằng deep copy.
- Hỗ trợ undo/redo, autosave, save/import JSON, clone variant và reset. Reset clip về nguyên bản phải xóa đầy đủ trim, sample rate, mono, bit depth, gain, mute tương ứng; ghi rõ reset có bao gồm exclusion hay không.
- Validate finite numbers; bảo toàn volume=0 bằng nullish checks. Clamp trim theo duration đã decode, bảo đảm end > start và output có ít nhất một sample.
- Phân biệt giá trị thiếu, false, zero và thao tác xóa field. Khi merge patch, false/null phải thực sự bỏ tùy chỉnh cũ nếu UI đang yêu cầu reset.
- Migrate prefs legacy về schema duy nhất, ưu tiên giá trị variant rõ ràng hơn giá trị legacy chung. Xóa cờ cũ sau migration để chúng không vô tình tắt playback hoặc làm lệch export.

## 4. Engine xử lý audio dùng chung

Tách các trách nhiệm decode, sanitize settings, process PCM, encode, metrics và prepare playback. Editor và exporter dùng cùng engine; runtime dùng cùng quy ước về clip đã xử lý.

1. Mỗi lần chỉnh bắt đầu từ asset baseline bất biến. Prefs rỗng trả nguyên bytes/data URL nguồn; decode chỉ phục vụ metrics/audition không được tự tái mã hóa bản gốc.
2. Decode ở môi trường hỗ trợ định dạng thật. Lưu ý decodeAudioData có thể resample theo AudioContext: sampleRate của AudioBuffer không nhất thiết là sample rate encoded ban đầu; muốn báo metadata file gốc phải probe header/decoder phù hợp.
3. Chuyển trim sang sample boundaries, downmix nếu cần, resample bằng bộ lọc phù hợp và áp gain qua một pipeline nhất quán. Với browser, OfflineAudioContext là cách triển khai của studio nguồn; chỉ dùng fallback khi nó thực sự giữ được các phép biến đổi.
4. Downmix stereo phải kiểm phase cancellation và mức âm lượng; không chỉ bỏ kênh phải. Giữ stereo khi cần thiết cho trải nghiệm. Mono 2D không yêu cầu spatial panner; nếu dự án cần định hướng âm thanh thì bảo toàn yêu cầu đó.
5. Kiểm peak/clipping sau gain và khi phối nhiều event. Gain thủ công không phải loudness normalization; không ghi “chuẩn hóa” nếu chưa đo loudness và áp thuật toán tương ứng. Gain trên 1 có thể clipping khi encode PCM.
6. Encode theo format đã chọn và kiểm decode lại trên trình duyệt/WebView đích. Chuyển OGG/MP3 nén sang WAV PCM có thể tăng bytes dù giảm sample rate/channels. Báo tăng kích thước trung thực; phân biệt “đã xử lý” với “đã giảm dung lượng”.
7. Cache theo source content hash/version, settings đã sanitize, decoder context sample rate nếu liên quan, và phiên bản xử lý. Không dùng id hoặc độ dài file đơn độc. Deduplicate promise đang xử lý, giới hạn cache và loại kết quả cũ khi đổi clip/variant/settings.
8. Nếu decode hoặc processing không khả dụng, báo lỗi cùng clip/settings. Không export nguồn chưa chỉnh nhưng ghi nhận là đã tối ưu thành công.

### WAV PCM khi dự án chọn định dạng này

Nguồn studio hỗ trợ PCM 8/16-bit với header RIFF/WAVE. 8-bit PCM là unsigned, 16-bit PCM là signed little-endian. Ghi sample rate, channels, byte rate, block align và data length từ output thật; interleave channels đúng thứ tự. Xử lý padding word của RIFF khi chunk có số bytes lẻ; tính size theo file thực.

Công thức PCM payload = frames × channels × bytesPerSample. Với WAV PCM đơn giản, header thường 44 bytes trước data nhưng file có thể có padding hoặc chunks khác. Không hard-code bytes cho clip im lặng; loại clip khỏi asset collector khi không cần đóng gói nó.

Bit depth 8 có thể tạo noise và mất chi tiết ở âm nhỏ. Chọn theo nghe thử và số đo; không mặc định chất lượng nghe không đổi.

### Preset tham khảo từ studio nguồn

| Preset | Sample rate | Bit depth PCM | Channels | Trim BGM chưa biên tập |
| --- | ---: | ---: | --- | --- |
| Original | Giữ nguồn | Giữ nguồn | Giữ nguồn | Không cắt |
| Balanced | 22.050 Hz | 8 | Mono | Tối đa 16 s |
| Saver | 16.000 Hz | 8 | Mono | Tối đa 14 s |
| Ultra | 11.025 Hz | 8 | Mono | Tối đa 10 s |

Đây là lựa chọn của studio nguồn, không phải tiêu chuẩn network hay mức chất lượng bảo đảm. Original phải trả nguồn nguyên vẹn kể cả codec gốc không phải PCM. Preset tối ưu chỉ thay các field được định nghĩa, giữ các chỉnh sửa khác trừ khi UI ghi rõ reset. BGM có authored seamless loop phải giữ toàn bộ loop; không dùng thời lượng trim chung trong bảng để phá seam.

## 5. BGM loop và clip duy trì

- Với nhạc dài, chọn đoạn theo nhịp/câu nhạc và sự tương đồng về âm sắc, năng lượng tại hai đầu. Thời lượng khoảng 25 s của studio nguồn là ví dụ theo bản nhạc cụ thể.
- Giữ full-length source riêng. Ghi edit start/end, output duration, cách crossfade, codec/settings và hashes để importer không ghi đè nhầm loop đã biên tập bằng bản nhạc dài.
- Có thể blend tail vào đoạn ngay trước loop start để mẫu cuối dẫn tự nhiên vào mẫu đầu; kiểm gain/peak khi crossfade. Không ghép fade-out/fade-in mặc định gây hụt nhịp hoặc khoảng lặng mỗi vòng.
- Kiểm loop sau khi encode và decode thật, vì padding hoặc codec delay có thể ảnh hưởng seam. Nghe ít nhất vài vòng và render qua điểm wrap để kiểm click, khoảng trống, nhịp và loudness; sample jump nhỏ không tự chứng minh loop nghe tự nhiên.
- Lưu metadata seamlessLoop hoặc loop markers; các preset cần bảo vệ edit đó. Khi người dùng tự trim loop, đánh dấu cần kiểm seam lại thay vì tiếp tục coi seamless là đã được chứng minh.
- Loop beam/charge hoặc âm duy trì cần start/stop theo gameplay; chỉ một source cho mỗi loop key nếu thiết kế yêu cầu. Không để source giải mã xong muộn tự phát sau khi skill đã kết thúc.

## 6. Nghe thử, runtime và export phải tương đương

Một clip chỉ áp trim/resample/mono/clip gain một lần. Chọn rõ một trong hai cơ chế: bake chỉnh sửa vào asset trước export, hoặc xử lý runtime theo thiết kế. Studio nguồn bake khi export và ghi processedClips để runtime bỏ bước xử lý lại.

- Inspector audition và preview lấy output từ cùng preparePlaybackClip với exported runtime. Nghe clip đã cắt từ thời điểm 0 của output, không áp lại trimStart của nguồn.
- Phân biệt clip gain đã bake với event gain và master gain runtime. Giữ cùng công thức trong editor, preview, export; tránh nhân clip volume lần hai hoặc cộng catalog default volume không có trong đường phát thật.
- Master/music/mute/exclusion phải chi phối cả playback lẫn collection theo chính sách rõ ràng. Không coi master gain=0 mặc nhiên là xóa toàn bộ asset nếu cần unmute trong runtime.
- Tạo/resume AudioContext từ user gesture theo môi trường đích. Kiểm cả browser có chính sách autoplay bình thường; cờ test bỏ autoplay restriction không xác nhận hành vi mobile.
- Dùng generation/token để vô hiệu hóa decode/play pending sau khi đổi variant, configure, mute, stopAll hoặc dừng loop. Kiểm lại allowed và context state sau await.
- Quản lý sources, gains, onended và disconnect; pause/resume theo vòng đời ad. Cân nhắc giới hạn voice/throttle cho event dày đặc dựa trên gameplay, không làm mất cue quan trọng.
- Export chụp snapshot variant rồi await xử lý mọi clip được collect; chỉ sau đó tạo HTML/ZIP. Export ngay sau chỉnh hoặc import phải đúng dù chưa có cache từ audition.
- Sync exporter chỉ được dùng cache đã sẵn sàng; cache miss không được trả nguồn rồi báo thành công. Đặt guard hoặc route mọi entrypoint qua async preparation.
- Asset output và danh sách processedClips phải thuộc cùng snapshot. Không đặt cờ processed cho clip chưa xử lý; không đưa source catalog chỉ dành cho editor vào gói cuối.

## 7. Audio Lab khi được yêu cầu xây dựng studio

Giao diện nên có danh sách trong variant/toàn thư viện, tìm kiếm và nhóm owner/category; nhãn đang dùng/bị tắt; waveform và play/pause/loop audition; trim start/end và trọn clip/trọn loop; sample rate, mono, bit depth, gain; preset; reset; áp dụng clip cho tất cả variants.

Hiển thị duration/bytes trước và sau, trạng thái đang xử lý/lỗi và phần tăng/giảm kích thước thực. Waveform nên phản ánh vùng xử lý; nếu normalize chiều cao chỉ để dễ nhìn thì không dùng nó làm thước loudness hoặc bằng chứng gain không đổi.

Khi đổi settings, dừng hoặc cập nhật audition nhất quán. Đổi hero/variant không để âm đang nghe hoặc callback metrics của clip cũ tràn sang màn mới. Nêu rõ phạm vi preset, reset và batch; không suy ra phạm vi từ bộ lọc tìm kiếm nếu thao tác thực sự dùng tập khác.

## 8. Ngân sách và kiểm chứng

Đếm bytes từ binary đã decode base64 hoặc file thực, có trừ padding base64. Dữ liệu base64 có độ dài 4 × ceil(binaryBytes / 3), chưa tính prefix và wrapper. Đo riêng audio payload, HTML và ZIP cuối; ZIP không giảm mọi codec giống nhau.

Decoded Float32 audio memory xấp xỉ frames × channels × 4 bytes, ở sample rate của buffer runtime. Giảm bit depth file không tự giảm memory AudioBuffer, và thiết bị có thể resample lại. Đặt ngân sách theo thời lượng ad, số clip, voices và network profile hiện hành của dự án, không áp con số MB phổ quát.

Chọn kiểm tra phù hợp thay đổi, gồm các bất biến quan trọng:

1. Original giữ bytes nguồn; import không ghi đè authored loop; output hash/provenance rõ ràng khi cần.
2. Dùng input PCM biết trước để kiểm duration, channels, sample rate, header bit depth, biên trim và mức gain thật. Có trường hợp zero gain, reset, thay source cùng id, trim vượt duration, chunk lẻ và decode lỗi.
3. Prefs chỉ đổi variant hiện tại; apply-all sao chép settings lẫn disabled state; undo/reset/save/import/clone giữ đúng phạm vi và không chia sẻ object mutable.
4. Hero/skill/card/ultimate/BGM dependencies đúng; tắt clip thì runtime không phát và export không nhúng, editor vẫn có thể bật lại.
5. So sánh inspector → preview → exported runtime bằng buffer duration/channels/PCM samples và gain chain. So PCM trong cùng điều kiện decoder/context; tránh yêu cầu byte/hash tuyệt đối giữa decoder hoặc thiết bị khác nhau nếu chúng có sai khác hợp lệ.
6. Export cache lạnh ngay sau edit/import chứa bytes đã xử lý, processed marker đúng và playback không trim/gain hai lần. Decode lỗi không bị che bằng nguồn nguyên bản.
7. Render hoặc nghe BGM qua nhiều vòng sau nén/resample; kiểm seam, khoảng lặng, clipping và timing của attack/charge/release/impact. Không coi một screenshot waveform là bằng chứng có âm thanh.
8. Kiểm user gesture unlock, pause/resume, mute/unmute, stop-all khi decode pending, thay variant lúc BGM đang khởi tạo và stop loop trước khi decode xong.
9. Mở HTML/ZIP thật, phát event và đo kích thước gói cuối. Chỉ kết luận phù hợp thiết bị/network sau khi có phép kiểm tương ứng.

## Bàn giao

Báo clip/variant đã xử lý, output paths, codec/settings, duration và bytes trước–sau, BGM loop còn giữ hay đã biên tập, kết quả playback/export và điều chưa kiểm được. Không gọi xử lý thành công là tiết kiệm khi output lớn hơn, và không tuyên bố nghe tốt chỉ dựa trên tests tự động.

Skill tự chứa hướng dẫn, không yêu cầu repo gốc. Các trách nhiệm để đối chiếu khi áp dụng: audio catalog/importer, audio_opt, audio_playback, Audio tab, project store, runtime audio, asset collector và async exporter. Không sao chép danh sách hero/skill, gain ngoại lệ hoặc đường dẫn máy cũ sang studio mới nếu chưa có căn cứ từ dự án đó.
