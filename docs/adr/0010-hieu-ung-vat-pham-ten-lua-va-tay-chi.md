# ADR 0010 — Hiệu ứng vật phẩm, tên lửa và tay chỉ

Ngày 2026-12-02. Tiếp nối lựa chọn nguồn ở ADR 0005 và 0008.

## Nguồn và ánh xạ

| Khi nào | Nguồn Unity | Cách dùng trong Studio và bản xuất |
|---|---|---|
| Tên lửa nổ | PLA `Assets/SONTH/Prefabs/Rocket.prefab`, trường `_explosion` trỏ tới `BigExplosion_Rocket.prefab` | Bộ chuyển đổi hạt dùng prefab đó. Renderer phát tại toạ độ `missileBlast`. Kịch bản bật tên lửa mới cần gói hiệu ứng. |
| Vật phẩm được nhặt | PLA `PowerUpDisplay.CollectedEffect` trên `powerup_reward_hitable`, `Powerup_Lazer` và `Powerup_MachineGun` | Trích đúng các hệ hạt được prefab tham chiếu. Giữ thứ tự và khoảng cách 0,2 giây theo coroutine. |
| Hiệu lực vật phẩm bắt đầu | PLA `PowerUpDisplay.audioClips[1]` | Phát `AirDrop_1` hoặc `SFX_PopupPowerUP` của `Powerup_Lazer` khi áp hiệu lực. Sự kiện nhặt giữ mã `rewardCollect`, ghi loại vật phẩm ở trường `rewardType` và phát riêng `rewardApply`. |
| Hướng dẫn vuốt hoặc dùng tên lửa | WWZ `Assets/_Game/Playable/Hand Pointing.png` | HUD mặc định dùng bản WebP của ảnh. Các tài liệu UI đã lưu có thể tiếp tục dùng ảnh tay của PLA. |

Một số hệ hạt dùng texture tích hợp sẵn **Default-Particle** của Unity 2022.3.62f3. Đầu vào đã trích và siêu dữ liệu nguồn nằm trong `studio/pipeline/unity/vendor/`, để bộ chuyển đổi tạo lại các bản texture mà không phụ thuộc đường dẫn cài Unity.

## Kiểm chứng và giới hạn

- Unity MCP xác nhận trong `scene_wwz02_section1` cả MainCamera và WeaponCamera có FOV 37°, với depth lần lượt 0 và 1. Bản studio dùng pose theo map và giữ phần vẽ súng sau lượt vẽ thế giới.
- Kịch bản 2–6 dùng chung luồng trong KICHBAN với năm map. Bản dựng Generic cục bộ dùng Base85 và nén runtime, đạt lần lượt 4.118.832, 4.023.014, 4.177.882, 4.785.071 và 3.985.028 byte. Chế độ nén này cần kiểm chứng riêng trên từng mạng.
- Ảnh tham chiếu có viền đỏ theo thân zombie. Trong hai dự án Unity đã khảo sát chưa định vị được material hoặc component phát viền đó trên zombie. Nguồn tracer cũng chưa được xác định đủ chắc chắn.
- Chưa có đối chiếu ảnh Unity theo từng map. Kiểm thử mô phỏng 17 khu xác nhận đường đi và khả năng tiếp cận người chơi.
