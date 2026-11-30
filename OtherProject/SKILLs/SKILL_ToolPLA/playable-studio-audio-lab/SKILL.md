---
name: playable-studio-audio-lab
description: >-
  Dựng lại Audio Lab của Idle Farm studio cho tool/game mới: chế độ âm thanh
  Clips / Synth music / Synth all (synth procedural 0 byte theo mood, tempo,
  key, nhạc cụ), bảng mọi sound với nguồn riêng, bật/tắt, volume, thay file,
  vòng lặp nhạc kéo trên waveform (cắt frame MP3 không re-encode), clip editor
  (trim, gain, normalize, fade, crossfade loop, mono, 22/16/11 kHz, WAV 8/16-bit,
  so sánh trước/sau). Dùng khi thêm, chỉnh, port âm thanh hoặc giao diện audio.
---

# Audio Lab (chỉnh sửa + tối ưu âm thanh)

Bản tham chiếu:
- Runtime: `src/game/audio.js` (`Audio`, `SFX`, `CLIP_NAMES`, `SYNTH`, `CLIP_EVENT`), `src/game/synth.js` (dữ liệu thuần: `RECIPES`, `MOODS`, `PRESETS`, `musicSpec`, `musicStep`, `isSynth`).
- Studio: `src/app/modules/optimize/AudioLab.jsx` (tab `audio`), `audioenc.js` (xử lý clip + WAV), `mp3.js` (cắt frame), `store.js`/`ui.js` dùng chung với Optimize.
- Tài liệu gốc: `docs/modules/audio.md`.

Skill chung về pipeline audio từ Unity (inventory, codec, ngân sách): `playable-studio-audio-optimization`. Lever dung lượng/Fit: `playable-studio-optimize-lab`.

## 1. Nguyên tắc

1. **Một quy tắc định tuyến:** `isSynth(doc, name)` quyết định clip nào được synth. Thứ tự: `clips[name].mode === 'synth'` → true; `'clips'` → false; có `file` upload → false; còn lại theo `audio.mode` (`'synth'` = tất cả, `'mixed'` = chỉ `bg_music`). `Audio.play/load/startMusic` **và** `assetManifest` (bỏ clip synth: 0 byte) đều gọi hàm này — không được nhân bản logic.
2. **Mặc định `audio.mode = 'clips'`** → ad nghe y như trước khi có Lab.
3. **Synth là dữ liệu thuần, tất định:** recipe trả layer, không `Math.random`; 3 biến thể xoay vòng mỗi lần play (`Audio.vi`). Reverb phòng nhẹ dùng chung (convolver tạo một lần).
4. **Chỉnh clip luôn render từ bản GỐC** (hoặc file người dùng upload), không bao giờ từ output của lần chỉnh trước → không suy giảm chất lượng cộng dồn. Tham số lưu ở `clips[name].edit`, kết quả là `userAssets[clips[name].file]`.
5. **Apply bị khóa khi kết quả không nhỏ hơn nguồn** (nút disabled + tip). Chỉ trim → cắt frame MP3 (giữ nén, không re-encode); có gain/fade/mono/resample → WAV 8/16-bit.
6. **Nghe thử = cái ad phát:** synth nghe qua engine `Audio` của stage (`editor.service('stage').game().audio`), clip/loop nghe đúng bytes sẽ ship (bản đã trim). Mỗi Apply/Revert/Replace là một `editor.group(...)` = một bước undo; slider dùng `coalesce`.

## 2. Schema `doc.audio` (+ phần audio của `doc.optimize`)

```js
audio: { master: 1, music: 0.25, sfx: 0.9, musicOn: true,
         mode: 'clips' | 'mixed' | 'synth',
         synth: { mood: 'sunny'|'playful'|'calm', bpm: 0 /*=mood*/, key: 0..11, preset: '' /*=mood*/ | 'pluck'|'bell'|'soft'|'chip' },
         clips: { <name>: { on, volume 0..1.5, mode?: 'clips'|'synth', file?: <userAsset id>,
                            edit?: { start, end, gainDb, normalize, fadeIn, fadeOut, xfade, mono, sampleRate, bits, src } } } }
optimize: { music, musicSeconds /*0 = full*/, musicStart, voices, ... }
userAssets[id] = { name, mime, data: <dataURL>, kind: 'audio' }
```
Mọi key có default trong `defaultProject()` và được `normalizeDoc` điền.

## 3. Engine synth (`synth.js` + `audio.js`)

- Layer: `t` (oscillator + glide `f→f1`, type, attack `a`), `n` (noise lọc biquad `ft`, `f0→f1`, `q`), `v` (nguyên âm hát: sawtooth qua 2 band-pass formant — dùng cho tiếng khen GOOD/GREAT...). Helper `T N V arp`, `M(midi)→Hz`, bảng `VOW`.
- `RECIPES[event](v)` cho **mọi** key `SFX` + nhóm chỉ-synth `pop sparkle whoosh tick boom chime chirp` (FX Lab action `sound` gọi các key này).
- Nhạc: `musicSpec(doc)` gộp mood default ← `audio.synth`; `musicStep(spec, n)` = pattern 32 bước (4 ô nhịp × 8 nốt móc đơn) với lead/bass/hat/pad; `Audio.startSynthMusic` chạy lookahead scheduler trên đồng hồ AudioContext (đọc trước 0.4 s) → vòng lặp không hở.
- `Audio.setDoc` so chữ ký nhạc (`_musicSig`): đổi mood/bpm/key/preset hay chuyển clip↔synth thì khởi động lại nhạc tại chỗ.
- Cooldown theo bảng `SFX` (`event → [clip, giây]`) không đổi khi chuyển synth.

## 4. Giao diện (`op-root` data-op="audio", 3 cột)

```js
registerPanel({ id: 'audio', slot: 'dock', order: 16, title: 'au.title', icon: 'volume', component: AudioLab });
registerCommand({ id: 'audio.open', label: 'au.cmd.open', icon: 'volume', group: 'optimize', run: () => editor.setUi({ dockOpen: true, dockTab: 'audio' }) });
```

| Cột | Nội dung |
|---|---|
| **Mix** (trái) | **Engine card**: Segmented *Clips / Synth music / Synth all* + dòng giải thích; Synth: Mood (Segmented, đổi mood reset bpm/preset trong một group), Tempo 60–160, Key C..B, Instrument (Segmented), Music volume, nút nghe nhạc synth. **Loop card** (ẩn khi nhạc là synth): waveform có tay kéo vàng đầu/cuối (bước 0.5 s, tối thiểu 2 s), slider loop start + độ dài (0 = full), kích thước `trimmed / gốc`, nút nghe loop đúng bytes export; nhạc đã upload/chỉnh thì báo "loop cả bài". **Mix**: master, sfx, praise voices |
| **Sounds** (giữa) | Mỗi `CLIP_NAMES` một hàng `op-clip`: play/stop, tên (bỏ tiền tố `sfx_`/`praise_`), thời lượng (∿ nếu synth), KB (0 nếu synth), Toggle bật, Slider volume, Select nguồn *Auto/Clip/Synth*, Select file (gốc / upload), nút upload, nút mở editor (disabled khi synth). Hàng tắt mờ, hàng đang chỉnh sáng |
| **Clip editor** (phải, khi chọn) | Waveform trim kéo được, caption `a–b (n s)`; gain −12..+12 dB, normalize (đỉnh 0.97), fade in/out 0–2 s, **loop crossfade 0–4 s** (chỉ nhạc), mono, sample rate *Giữ/22k/16k/11k*, bits *16/8*; ô `Trước → Sau · s · định dạng` (xanh/vàng); nút Preview, **Apply** (accent, disabled khi lớn hơn), Revert |

Chi tiết: Lab có AudioContext riêng cho nghe clip (cache decode theo `name|file`), `stop()` khi rời tab. Control có `data-op` (`synth`, `synth-play`, `loop`, `loop-size`, `loop-play`, `clip-size`, `clip-edit`, `clip-editor`, `trim-wave`, `clip-after` kèm `data-bytes`, `clip-preview`, `clip-apply`, `clip-revert`) và `data-op-clip`, `data-synth` trên hàng. Chuỗi prefix `au.` (`[key, vi, en]`), CSS dùng chung `optimize.css`, kit `src/app/ui/kit.jsx`.

## 5. Xử lý clip (thuần, chạy cả browser lẫn node)

- `processClip({sr, ch:[Float32Array]}, p)`: trim → mono (trung bình kênh) → crossfade loop (trộn x mẫu cuối vào x mẫu đầu rồi bỏ đuôi) → gain/normalize → fade → clamp → `resample` box-filter khi hạ tần số.
- `encodeWav(clip, bits)` RIFF PCM 8-bit unsigned / 16-bit; `wavBytes` ước lượng trước khi encode; `decodeWav` cho test; `toDataUrl` theo chunk 32 KB.
- `trimMp3(bytes, {seconds, start})`: parse header MPEG 1/2/2.5 Layer III, bỏ ID3v2/Xing/Info/VBRI/ID3v1, giữ nguyên frame; bắt đầu giữa bài thì lấy thêm một frame trước (bit reservoir). Cùng hàm làm `encoders.audio` cho export (`musicSeconds`/`musicStart`) và cho preview loop.

## 6. Port sang game mới

1. Copy `src/game/audio.js`, `src/game/synth.js`, và các file audio trong `src/app/modules/optimize/` (Lab nằm trong module optimize; giữ `'optimize'` trong `MODULE_NAMES`).
2. Thay `SFX` bằng bảng `sự kiện → [clip, cooldown]` lấy từ SoundManager của game gốc; `CLIP_NAMES` tự suy ra (+ `bg_music`). Tên clip phải khớp `catalogue.audio[name] = { file, bytes, dur }`.
3. Viết `RECIPES` cho mọi key mới (test bắt thiếu). Giữ biên độ: tần số 20–16k Hz, vol ≤ 0.5, dài ≤ 2.5 s.
4. Chọn/sửa `MOODS` hợp game (bpm, root, scale, prog 4 hợp âm, preset).
5. `assetManifest`: `if (isSynth(doc, n)) continue;` và cắt `bg_music` khi `optimize.musicSeconds > 0` qua `encoders.audio`; clip có `file` lấy từ `userAssets`.
6. Runtime: `Audio.unlock()` ở cử chỉ đầu; network mute/pause gọi `setMuted`/`suspend`.

## 7. Kiểm chứng

- `node tools/modules/audio_test.mjs` — recipe phủ đủ sự kiện, layer trong biên, tất định, nhạc lặp đúng 32 bước, manifest không ship clip synth.
- `node tools/modules/mp3_test.mjs` — cắt frame hợp lệ, decode được, thời lượng đúng.
- `node build/build.mjs` rồi `node tools/modules/optimize.mjs dist/dev_<name>.html` — browser: Audio Lab, chuyển mode, editor Apply một undo, Apply disabled khi lớn hơn, kích thước loop.
- Export thật: `node build/export-cli.mjs --all --out dist/matrix`, so `audio` bytes giữa mode clips và synth.
- Gate chung: `node tools/test_all.mjs --fast --jobs 2`.

Bàn giao: mode mặc định, bytes audio trước/sau, clip nào đã chỉnh/synth, kết quả nghe thử trên thiết bị thật nếu có.
