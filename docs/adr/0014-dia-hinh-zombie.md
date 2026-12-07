# 0014 — Flow địa hình cho hai mẫu playable

Kịch bản 2 (KICHBAN) và 3 (KICHBAN 2) giữ hai bộ HUD và nhịp chơi riêng. Mỗi nhóm có thể chọn một vai trò trong `terrainRole`. Studio, PlayTest và HTML xuất đều giải vai trò qua `flow` trong JSON của map. Kịch bản tự biên tập có thể dùng loại zombie và tuyến cố định hoặc tắt phần địa hình trong **Kịch bản › Cơ chế**.

Tuyến WWZ giữ các điểm gốc của nhà spawn và đích tấn công. Chặng nhảy giữ nguyên hai đầu, chặng đi bộ và dốc dùng bộ định tuyến hiện có để tránh collider tĩnh. Việc đổi chặng trong inspector ghi `layout.routeKinds`. Đổi map bỏ chỉnh sửa vị trí và kiểu chặng thuộc map cũ. Tuyến cũ dùng lại được khi tắt địa hình.

PLA wwz02 dùng đúng tọa độ hai nắp động trong scene cho tuyến trồi. Asset có ba đối tượng tên `NapCong`. Chỉ hai nắp dưới `SewerWithEffect` được ẩn. Clip phụ trách độ cao rơi, tụt và trồi. WWZ dùng đường nhảy trong sim và pose từ clip FBX. Ngưỡng 8 m chỉ bật ở Map 7, theo quyết định Q1.

Ogre dùng tuyến riêng ở khu có nhà Ogre. Tại khu không có tuyến này, KICHBAN 2 dùng một Big Hand. Big Hand và Ogre dùng điểm yếu và đòn riêng. Hiệu ứng đập đất của Big Hand dùng particle `ConcreteImpact` có sẵn với ba mốc clip và âm gốc `Tanker_rock_light`. Dốc dùng các waypoint và collider đã trích xuất như một xấp xỉ NavMesh.

Đối chiếu yêu cầu trong `docs/maps/04_STUDIO_SPEC.md`, `docs/maps/05_MAP_FLOWS.md` và ảnh PlayTest trong `studio/scratch/terrain-review/`.
