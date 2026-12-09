# CONTRACTS — hợp đồng dữ liệu và quy ước (v0.1, 2026-11-30)

Đọc trước khi viết bất kỳ mã nào. Phiên bản này **chưa đóng băng**: các trường đánh dấu `[chờ T2b]`/`[chờ T5]` sẽ được chốt bằng số liệu trích từ Unity. Khi đóng băng, ghi ngày và băm ở cuối tệp.

## 1. Quy tắc chung

1. Dự án Unity (`WorldWarZ`, `PLA_ZombieHunter`) **chỉ đọc**: không ghi vào chúng, chỉ `git --no-optional-locks`, không đọc keystore/`google-services.json`/`.env`. Đường dẫn Unity đi qua biến môi trường `ZH_WWZ_ROOT`, `ZH_PLA_ROOT` (mặc định theo `NOTES.md`), không cứng trong mã.
2. Mọi chuyển đổi có **oracle**: một thứ Unity đã lưu để so từng bit hoặc trong sai số ghi rõ. Không tuyên bố "giống" khi chưa có số liệu + ảnh/video; luôn nêu **bản nào** (PLA hay WWZ) đã đối chiếu.
3. Tất định: cùng đầu vào cho cùng kết quả mô phỏng và cùng byte xuất. RNG chỉ qua `src/shared/rng.mjs` có seed. Không `Math.random` trong sim/sinh dữ liệu.
4. Tệp lõi (89 tệp trong `studio/core-baseline.json`) không sửa; nếu bắt buộc, ghi lý do vào `core-deviations.json`.
5. Gói xuất: một tệp HTML hoặc zip theo profile, **không** CDN, **không** mã editor, **không** dữ liệu chỉ-studio (ghi chú, storyboard). Chỉ SDK chính thức của mạng được tải ngoài.
6. Mọi tính năng runtime là **công tắc**, mặc định **tắt và trơ**: tắt thì vật thể + UI biến mất ở sân khấu **và** gói xuất, và digest của kịch bản cũ không đổi (có test).

## 2. Quy ước số liệu

| Mục | Quy ước |
|---|---|
| Tọa độ lưu | Giá trị **Unity** (trục Y lên, Z tiến, tay trái). Renderer đổi `three.z = -unity.z` và đảo thứ tự quay tương ứng; không đổi giá trị trong dữ liệu |
| Góc | độ, Euler Unity (`rot:[x,y,z]`) |
| Thời gian | giây (số thực); sim bước cố định **0,02 s** |
| Màu | thành phần 0..1, không gamma (project Unity dùng Linear; ghi chú riêng nếu asset khác) |
| ID | `kebab-case` thường cho scenario/wave/zombie; ID Unity giữ nguyên dạng số (vd. vũ khí `26`) kèm tên |
| Số lượng chỉ số | giữ đúng số Unity (vd. sát thương, HP), không làm tròn |
| Khung HUD tham chiếu | dọc 412×915 (đơn vị theo chiều rộng); ngang/vuông là ghi đè `responsive[aspect]` |

## 3. Tài liệu kịch bản `zh-scenario/1`

Mọi thứ người dùng chỉnh nằm trong một tài liệu JSON; playtest, Game window và gói xuất đọc **cùng** tài liệu qua một hàm resolve (`resolveScenario`). Link store **không** nằm ở đây: một link duy nhất ở cấp dự án (`project.ad.storeUrl`), áp cho mọi kịch bản.

```jsonc
{
  "format": "zh-scenario", "version": 1, "id": "s0-subway-vulcan", "name": "...",
  "$base": "base",                 // chỉ biến thể: kế thừa tài liệu gốc
  "$patch": { "waves.2.delay": 1.5 },   // chỉ biến thể: ghi đè theo đường dẫn chấm
  "world":   { "map": "wwz1-subway", "lighting": "baked", "fog": {...} },       // tham chiếu asset, [chờ T2a]
  "camera":  { "projection": "perspective", "pos": [x,y,z], "rot": [x,y,z], "fov": 60, "weaponFov": 40,
               "hand": { "portrait": [x,y,z], "landscape": [x,y,z] }, "shake": { "shoot": 1, "hit": 1 } },
  "player":  { "hp": 1000, "weapon": "<weaponId>", "swapWeapon": "<weaponId>|null", "autoReload": true,
               "aim": { "sensitivity": 1, "yawLimit": [min,max], "pitchLimit": [min,max], "assist": false } }, // [chờ T2b]
  "waves":   [ { "id": "w1", "delay": 0, "spawns": [ { "zombie": "<zombieId>", "count": 4, "point": "<spawnPoint>",
                 "hp": null, "speed": null, "action": "walk|run|crawl|idle" } ], "afterClear": { "playerMoveTo": "<point>|null" } } ],
  "npc":     { "enabled": false, "hp": 100, "deathLoses": true },
  "mechanics": {                                      // mọi cơ chế: enabled=false là trơ [chờ T5]
    "boosters": { "rapidFire": {"enabled":false,"fireRate":0.05}, "changeGun": {"enabled":false,"weapon":"w87"} },  // PLA: vĩnh viễn sau khi nhặt (WeaponEvent.cs); 6 s/10 s cũ là thời điểm XUẤT HIỆN, không phải thời lượng
    "pickups":  { "hp": {"enabled":false}, "rocket": {"enabled":false}, "cash": {"enabled":false} },
    "supports": { "heal": {"enabled":false,"healPct":50,"cooldown":5}, "missile": {...}, "laserTrap": {...}, "autoTurret": {...} },
    "preLose":  { "lowHp": {"enabled":false,"thresholdPct":30}, "slowMoKill": {"enabled":false}, "fewLeftWarning": {"enabled":false},
                  "respawn": {"enabled":false,"max":2,"protectSec":2,"hpPct":80}, "undying": {"enabled":false,"healPct":30,"atPct":20},
                  "nearDeath": {"enabled":false, "_origin":"studio"} },   // NearDeath: có trong mã gốc nhưng rỗng ở 72 level => giá trị do studio đặt
    "softLose": { "enabled": false, "gift": "<weaponId>" }                // hành vi của playable mẫu (HP=0 hoặc NPC chết -> quà vũ khí -> CTA)
  },
  "tutorial": { "steps": [ { "id": "swipe", "text": "...", "completeOn": "aimMoved" }, { "id": "tap", "completeOn": "firstShot" } ] },
  "fx":      { "rules": [ { "on": "<event>", "cond": {...}, "do": [ { "kind": "camera|slowmo|vfx|audio|text|banner", ... } ] } ] },
  "ui":      { "format": "studio-ui/1", "...": "tài liệu HUD của module uiedit" },
  "endcard": { "showWhen": "won|lost|both", "timing": {...}, "elements": [] },
  "cta":     { "button": {...}, "autoAfterSec": null }   // tự mở store bị khóa theo profile mạng cấm auto-redirect
}
```

Sự kiện sim (tên cố định, hàng đợi): `waveStart, waveClear, spawn, shot, hit, headshot, kill, multiKill, reload, boosterPick, supportUse, hpLow, playerHit, playerDown, respawn, npcHit, npcDown, lastZombie, giftDrop, win, lose, ctaShown`. Luật FX và tutorial chỉ phản ứng với các sự kiện này; **không** có đường nào để FX thay đổi trạng thái sim.

Bố cục kịch bản `layout` (studio, 2026-12-01, ADR 0003; vắng mặt = map nguyên gốc, biên dịch y như cũ):
- `spawns{"botType:i": [x,y,z]}` điểm đầu đã kéo của đường i, `rewardPoints{type:[x,y,z]}` điểm vật phẩm đã kéo;
- `routesAdd{botType:[{from, start:[x,y,z]}]}` đường thêm = bản sao đường `from` bắt đầu ở `start` (khoá "botType:a<n>");
- `routesOff["botType:src"]` đường bỏ khỏi kịch bản (luôn giữ ít nhất một đường mỗi loại);
- `weaponView{weaponId:{pos?,eulerDeg?,scale?}}` pose của súng cầm tay (gói `play_*`) trong khung nhìn, ghi đè mặc định (ADR 0008);
- `mechanics.roundGift{enabled,afterRound,reward,weapon,timeout,ctaSec}`, `missileSupport.{count,unlockRound,getMore}` (GAMEPLAY.md mục 2); tutorial step `{id,text,from?,until}` (`from` = sự kiện bắt đầu hiện bước);
- `routePoints{"botType:src": [[x,y,z], ...]}` các điểm **sau** điểm ra của đường đó (ADR 0007); điểm hỏng bị bỏ qua, vắng khoá = điểm của map;
- `routeStarts{"botType:src": [x,y,z]}` lưu điểm spawn tự động tại lúc sửa waypoint của route playable. Điểm spawn đặt thủ công trong `spawns` được ưu tiên.
- `zombieStats{zombieKey:{health?,damage?,moveSpeed?,timeReload?}}` số liệu zombie theo loại trong kịch bản, cùng kiểu `weapons`; giá trị không dương / không phải số bị bỏ, vắng khoá = số PLA (ADR 0011);
- `lighting{brightness?,ambient?,lights?:[{pos,color,intensity,range}]}` ánh sáng của kịch bản (ADR 0011): `brightness` 0,5–2 (độ sáng khung hình, 1 = Unity), `ambient` 0–3 (ánh sáng lên zombie/súng/vật phẩm), `lights` ≤ 8 đèn điểm động, chỉ chiếu lên đối tượng động (ánh sáng map đã nướng). Sim không đọc; vắng khoá = không thêm gì vào cảnh, biên dịch y như cũ;
- `presetSource{id,name}` chỉ cho studio (preset gốc của kịch bản), bị bỏ khi xuất.

Biến thể `{ $base, $patch }`: tài liệu gốc `id:"base"`; sửa gốc thì mọi biến thể nhận theo, trừ các đường dẫn đã bị vá. `resolveScenario(doc, store)` trả về tài liệu đã gộp, thuần và tất định.

## 4. Dữ liệu gameplay trích từ Unity (T2b) `[chờ T2b]`

Tệp ở `data/gameplay/*.json`, mỗi bản ghi mang `source: { project: "WWZ"|"PLA", path, guid?, field? }` để truy ngược:
- `weapons.json`: damage, fireInterval, magazine, reserve, reload, pellets, spread, recoil, range, tay/súng/âm thanh (tham chiếu asset). Nguồn WWZ: giải mã protobuf bằng DLL của dự án; nguồn PLA: ScriptableObject YAML.
- `zombies.json`: HP, tốc độ, sát thương, tầm/nhịp tấn công, controller, clip, vùng đầu (nhân sát thương đầu = 2 theo `BeachHeadDamageConfig`), hành vi chết.
- `boosters.json`, `supports.json`, `prelose.json`: thông số cơ chế đã liệt kê ở `docs/PHASE1_TONG_HOP.md` mục 2, mỗi giá trị đánh dấu `observed` hay `studio`.
- Oracle: bản giải mã protobuf lặp lại được cho ra cùng JSON; số của PLA khớp YAML.

## 5. Asset `data/assets/manifest.json` (T2a/T3) `[chờ T2a]`

Mỗi asset: `{ id, role, source:{project,path,guid,sha256}, importer:{...từ .meta}, tiers:{ original:{path,bytes,sha256}, production:{...}, lite:{...} }, evidence:[ảnh/video/số liệu] }`.
- `original`: bản trích nguyên vẹn, **không bao giờ bị ghi đè** bởi bản tối ưu.
- `production`/`lite`: sinh bằng script lặp lại, có sha nguồn→đích; bản stale bị bỏ qua. Không tự hạ chất lượng để vừa ngân sách: việc đó là thao tác người dùng bấm, có liệt kê giá phải trả.
- Lỗi `missingAssets` từ extractor phải được xử lý từng dòng (GUID thật bị thiếu hay GUID built-in).

## 6. Hợp đồng với Core (GameAdapter)

`src/game/index.js` đăng ký adapter qua `registerGameAdapter` (`src/shared/game-adapter.mjs`): bắt buộc `compileLevel`, `createSim`, `createRenderer`, `assetManifest`. Game FPS không có lưới: `compileLevel` trả khung giả `{id, cols:1, rows:1, cell:1, bounds}` và dùng các hook `scene`, `adapter.camera`, `ui`; kết quả spike ở `docs/analysis/07_SPIKE_NOGRID.md` quyết định giữ hay sửa. Chi tiết hook: `studio/docs/{EDITOR_CONTRACT,SCENE,UI_EDITOR}.md`.

## 7. Sở hữu thư mục

| Thư mục | Chủ | Ghi chú |
|---|---|---|
| `studio/src/game/**` | game của ta | adapter, sim, runtime, dữ liệu kịch bản |
| `studio/src/app/modules/<mới>/**` | module của ta | tiền tố CSS riêng mỗi module |
| `studio/data/**` | dữ liệu | sinh bởi `pipeline/` |
| `pipeline/zh/**` (mới) | trích xuất + chuyển đổi | script lặp lại được; vào: biến môi trường Unity; ra: `data/` |
| Tệp lõi (xem baseline) | không ai sửa | xem quy tắc 4 |
| `OtherProject/**`, `References/**` | chỉ đọc | |
| `docs/**`, `specs/**` | người viết tính năng | tiếng Việt |

## 8. Giao thức yêu cầu

Cần sửa tệp ngoài sở hữu của mình: ghi một dòng đánh số `R<n>` vào `docs/REQUESTS.md` (ai cần, tệp nào, vì sao, bản vá tối thiểu); chủ đánh dấu `DONE <ngày>`. Phát hiện lỗi ở nơi khác: làm cách đi vòng cục bộ và báo cùng một dòng đề xuất sửa; không sửa âm thầm.

## 9. Bằng chứng nghiệm thu

Mỗi task nêu: lệnh đã chạy, số đếm, ảnh/video đã **mở xem**, điều chưa kiểm. Mock SDK ≠ mạng duyệt; báo cáo tối đa `mock-pass` cho tới khi người dùng hoặc mạng xác nhận.

## 9. Đính chính sau khi đọc lại mã C# của PLA (2026-11-30)

| Báo cáo cũ | Mã thật | Nguồn |
|---|---|---|
| RapidFire 6 s, ChangeMachineGun/laser 10 s | 6 s và 10 s là `WaitToSpawn` của reward. Nhặt RapidFire đặt `FireRate = rewardValue` (0,05 s) cho mọi súng + đổi đạn điện, **vĩnh viễn**; Powerup_Lazer (`rewardType 2`) chỉ đổi sang Weapon87; `OnLazerGun` không có ai nghe | `WeaponEvent.cs`, `PowerUpDisplay.cs`, prefab `powerup_reward_hitable` (`_maxHealth 150`, `rewardValue 0.05`), `Powerup_Lazer` (`_maxHealth 200`) |
| Zombie bị bắn thì khựng 1,5 s | Khựng chỉ khi nhận `OnTakeDamageBot`, sự kiện này chỉ do `Rocket.cs` phát; đạn súng KHÔNG làm khựng | `HumanMoveBase.cs`, grep toàn bộ C# |
| Giật điện lan khi có booster | `GamePlayManager.CanPlayEffectGiatDien` là cờ của scene, wwz02 = 0 (tắt) | `scene_wwz02_section1.unity` |
| Vuốt xoay theo độ nhạy 15 | scene đặt `_sensitivity 1`, trục `Mouse X/Y` có `sensitivity 0.1` → 0,1°/px; giữ chuột vừa xoay vừa BẮN (một ngón) | `PlayerView.cs`, `WeaponController.OnShooting`, `InputManager.asset` |
| Nurse đi từ waypoint 0 | `moveIndexList = [2,1]` → bắt đầu từ waypoint 1; `Move.Init` trễ 0,1 s | prefab `bot_zombie_nor_nurse` |
| Bomber/chó tấn công lặp | Tới cuối đường: quay về người chơi, phát anim `isAttack`, sự kiện anim `TakeDamageToPlayer` trừ máu MỘT lần, ẩn thân, tính là 1 kill (`BotDeath`) | `AnimEventBomber.cs`, `BotBomberAttackState.cs` |

### Địa hình zombie trong hai mẫu playable

`mechanics.terrain.enabled` bật chuyển động theo kiểu chặng và trạng thái xuất hiện. `flow` áp vai trò của nhóm (`rounds[].bots[].terrainRole`) theo thiết lập map. `arrival` cho phép tắt riêng `fall`, `descend`, `emerge` hoặc `sleep`. Nhóm có thể ghi đè hướng bằng `lane` hoặc khoảng vào tuyến bằng `startFrac`.

Dữ liệu map mô tả chặng bằng `kinds` hoặc một tuyến có kiểu chặng trong `terrain`. Một chặng chưa đặt kiểu dùng `walk`. Scene View và sim dùng chung cấu hình nhảy. `layout.routeKinds["botType:src"]` giữ kiểu chặng người dùng đã sửa theo thứ tự waypoint.

Renderer và audio nhận các sự kiện `arrive`, `jumpStart`, `land`, `wake`, `slam`, `ogreRoar` và `ogreBlast`. Snapshot cung cấp `pose` và `phaseT` trong trạng thái xuất hiện để phát clip theo thời gian mô phỏng.
