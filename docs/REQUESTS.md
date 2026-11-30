# REQUESTS — yêu cầu sửa tệp ngoài sở hữu (giao thức: docs/CONTRACTS.md mục 8)

Mỗi dòng: `R<n> | ngày | ai cần | tệp | vì sao | bản vá tối thiểu | trạng thái`. Chủ tệp đánh dấu `DONE <ngày>`.

| # | Ngày | Ai cần | Tệp | Vì sao | Bản vá tối thiểu | Trạng thái |
|---|---|---|---|---|---|---|
| — | — | — | — | chưa có yêu cầu nào | — | — |
| R1 | 2026-11-30 | EXTRACTION | docs/CONTRACTS.md mục 2 (dòng "Màu") | PLA dùng Gamma color space (`ProjectSettings m_ActiveColorSpace: 0`), không phải Linear; runtime asset chạy pipeline gamma (`setupUnityRenderer`) | đổi thành "Gamma (PLA, m_ActiveColorSpace 0); màu/texture dùng nguyên giá trị, renderer không encode sRGB — xem docs/ASSETS_UNITY.md" | mở |
