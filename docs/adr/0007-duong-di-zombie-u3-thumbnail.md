# ADR 0007 — Đường đi (waypoint) của zombie, thiết bị trong UI Editor (U3), thẻ màn chơi, 2026-12-02

Trạng thái: **Đã áp dụng** (B4 và A5/U3 của ADR 0001; không xung đột với tài liệu hiện có).

## Bối cảnh

- B4: thuộc tính zombie chưa chỉnh được đường đi. ADR 0003 chỉ cho kéo/thêm/xoá **điểm ra**; các điểm sau điểm ra (mà sim đi qua lần lượt, rồi tấn công ở điểm cuối) lấy cứng từ map.
- U3 (docs/UI_EDITOR_PLAN.md): UI Editor chưa có máy cụ thể, tai thỏ, vùng an toàn.
- Hộp thoại "Chọn màn chơi": chữ trên ảnh thẻ bị cắt hai đầu ("ợt · 18 zom"), thẻ không có tên kịch bản.

## Quyết định

1. **`layout.routePoints{"botType:src": [[x,y,z], ...]}`** (CONTRACTS.md §3): thay các điểm **sau** điểm ra của đường đó. Khoá `src` giống `routesAdd/routesOff` nên còn đúng sau khi xoá đường. Điểm hỏng hoặc đường không có thì bỏ qua; vắng khoá thì biên dịch y như cũ (`applyRoutePoints` trả nguyên đối tượng). Hàm thuần ở `src/game/sim/routes.mjs` (đặt, chèn, xoá, về đường map, sao chép khi nhân bản đường), có test `tools/tests/zh_routes_test.mjs` và kiểm sim thật đi qua điểm đã sửa.
2. **Entry mới `waypoint`** trong seam Scene (`adapter.scene`): kéo trong Scene, nhập toạ độ, Ctrl+D = thêm điểm ngay sau, Delete = xoá (luôn giữ ≥ 1 điểm), "Về đường của map". Inspector của điểm ra cũng hiện danh sách điểm và nút **Thêm điểm cuối**. Mỗi thao tác là một bước hoàn tác.
3. **Nhóm gập sẵn**: entry có `collapsed: true` (nhóm "Điểm đường đi" có hàng trăm điểm) được `Hierarchy.jsx` (module `scene`, ngoài 89 tệp baseline) gập lần đầu; lựa chọn của người dùng thắng sau đó.
4. **U3 xong**: UI Editor dùng chung `devices.mjs` của PlayTest (ADR 0004): chọn máy, xoay, vẽ tai thỏ + vùng an toàn; phần tử gốc có `safe: true` neo theo vùng an toàn (runtime `src/shared/ui/runtime.js`, đã ghi `core-deviations.json`). Test `tools/uiedit_u3_test.mjs`, `tools/ui_safe_test.mjs`.
5. **Thẻ màn chơi** (`src/game/studio.js`): chữ co lại cho vừa thẻ, qua i18n vi/en, thêm tên kịch bản (`DraftName`).

## Hệ quả

- Bản xuất cũ không đổi byte khi kịch bản không có `routePoints` (test).
- Test mới: `zh_routes_test` (24), `scene_routes_ui_test` (10), `uiedit_u3_test` (7).
- Tài liệu: `docs/CONTRACTS.md` §3, `studio/docs/SCENE.md`.
