# Script C# dùng với Unity MCP `execute_code` (đã chạy ngày 2026-12-04 trên PLA_ZombieHunter)

Quy ước: dán nguyên khối làm *thân phương thức* vào `mcp__UnityMCP__execute_code` (`action: "execute"`). Trình biên dịch là **C# 6 (codedom)**: không `using` ở đầu, dùng tên đầy đủ (`UnityEngine.…`), không hàm cục bộ (dùng `System.Func<…>`), không nội suy chuỗi `$""`. **Chỉ đọc**: mở scene bằng `OpenSceneMode.Additive`, đóng bằng `CloseScene(sc, true)`, **không** `SaveScene`. Ghi file ra **ngoài** dự án Unity (đường dẫn tuyệt đối trong repo Studio) — đừng dùng `output_folder` mặc định của `manage_camera` vì nó ghi vào `Assets/Screenshots` của dự án Unity.

Sau khi chạy, đưa scene gốc về: `EditorSceneManager.OpenScene("Assets/Scenes/scene_wwz_map_6_round_9.unity", Single)` (scene đang mở lúc bắt đầu phiên).

Sửa đường dẫn đầu ra `outDir` nếu repo ở chỗ khác.

## 1. Dump component điều khiển màn → `unity/<scene>.components.json`

```csharp
string outDir = "/mnt/DULIEU/Threejs/ZombieHunter_Studio/docs/analysis/data/maps/unity";
System.IO.Directory.CreateDirectory(outDir);
string[] paths = new string[]{
"Assets/Map/Map WWZombie2/Scene/scene_wwz02_section1.unity",
"Assets/Map/Map WWZombie3/Scene/scene_wwz03_section3.unity",
"Assets/ManhGV/Map/Map WWZombie8/Scene/scene_WWZ08-section1.unity",
"Assets/Scenes/Map6_Zombie.unity","Assets/Scenes/Map6_Zombie_Test.unity","Assets/Scenes/scene_wwz_map_6_round_9.unity",
"Assets/ManhGV/Map/Map WWZombie8/Scene/Map_1.unity","Assets/ManhGV/Map/Map WWZombie8/Scene/Map_Pefoment.unity","Assets/ManhGV/CreateZombie.unity"};
var want = new System.Collections.Generic.HashSet<string>{"PathManager","Spawn","LocalPlayer","PlayerView","PlayerHP","GamePlayManager","SewerController","SpawnRewardManager","BotNetwork","HumanMoveBase","botZomNorsuit","Detector","BinhGa","BotLandingManager","GameResultManager","BotManager","WeaponController","BossWeakPointManager","BotBigHandState","BossOgreStateMachine","BotBomberStateMachine","physicexplo","RocketController","RewardManager"};
var inv = System.Globalization.CultureInfo.InvariantCulture;
System.Func<UnityEngine.Transform,string> pathOf = null;
pathOf = (t) => { if (t==null) return ""; string s=t.name; var p=t.parent; while(p!=null){ s=p.name+"/"+s; p=p.parent;} return s; };
System.Func<string,string> esc = (s) => { if(s==null) return ""; return s.Replace("\\","\\\\").Replace("\"","\\\"").Replace("\n","\\n").Replace("\r","").Replace("\t"," "); };
System.Func<UnityEngine.Vector3,string> v3 = (v) => "["+System.Math.Round(v.x,3).ToString(inv)+","+System.Math.Round(v.y,3).ToString(inv)+","+System.Math.Round(v.z,3).ToString(inv)+"]";
System.Func<UnityEngine.Object,string> descObj = (o) => {
  if (o==null) return "null";
  UnityEngine.Transform t=null; var go=o as UnityEngine.GameObject; var cp=o as UnityEngine.Component;
  if (go!=null) t=go.transform; else if (cp!=null) t=cp.transform; else { return "asset:"+UnityEditor.AssetDatabase.GetAssetPath(o)+"#"+o.name; }
  string ap = UnityEditor.AssetDatabase.GetAssetPath(o);
  return (string.IsNullOrEmpty(ap)? "" : "asset:"+ap+"#")+pathOf(t)+" @"+v3(t.position)+" r"+v3(t.eulerAngles)+(o.GetType().Name!="Transform"&&o.GetType().Name!="GameObject"?" <"+o.GetType().Name+">":"");
};
var summary = new System.Text.StringBuilder();
foreach (var p in paths){
  var sc = UnityEditor.SceneManagement.EditorSceneManager.OpenScene(p, UnityEditor.SceneManagement.OpenSceneMode.Additive);
  var sb = new System.Text.StringBuilder(); sb.Append("{\"scene\":\""+esc(p)+"\",\"components\":[\n");
  bool first=true; int n=0;
  foreach (var root in sc.GetRootGameObjects()){
    foreach (var c in root.GetComponentsInChildren<UnityEngine.MonoBehaviour>(true)){
      if (c==null) continue; var tn=c.GetType().Name; if(!want.Contains(tn)) continue; n++;
      var so = new UnityEditor.SerializedObject(c);
      if(!first) sb.Append(",\n"); first=false;
      var src = UnityEditor.PrefabUtility.GetCorrespondingObjectFromSource(c.gameObject);
      sb.Append("{\"type\":\""+tn+"\",\"path\":\""+esc(pathOf(c.transform))+"\",\"activeSelf\":"+(c.gameObject.activeSelf?"true":"false")+",\"activeInHierarchy\":"+(c.gameObject.activeInHierarchy?"true":"false")+",\"enabled\":"+(c.enabled?"true":"false")+",\"pos\":"+v3(c.transform.position)+",\"rot\":"+v3(c.transform.eulerAngles)+",\"scale\":"+v3(c.transform.lossyScale)+",\"prefab\":\""+esc(src!=null? UnityEditor.AssetDatabase.GetAssetPath(src):"")+"\",\"f\":{");
      var it = so.GetIterator(); bool enter=true; bool f2=true;
      while (it.Next(enter)){
        enter=true;
        if (it.propertyPath=="m_Script"||it.propertyPath.StartsWith("m_ObjectHideFlags")||it.propertyPath.StartsWith("m_Corresponding")||it.propertyPath.StartsWith("m_PrefabInstance")||it.propertyPath.StartsWith("m_PrefabAsset")||it.propertyPath=="m_GameObject"||it.propertyPath=="m_Enabled"||it.propertyPath=="m_EditorHideFlags"||it.propertyPath=="m_Name"||it.propertyPath.StartsWith("m_EditorClassIdentifier")) continue;
        string val=null;
        switch (it.propertyType){
          case UnityEditor.SerializedPropertyType.Integer: val=it.longValue.ToString(); break;
          case UnityEditor.SerializedPropertyType.Boolean: val=it.boolValue?"true":"false"; break;
          case UnityEditor.SerializedPropertyType.Float: val=System.Math.Round(it.doubleValue,4).ToString(inv); break;
          case UnityEditor.SerializedPropertyType.String: val="\""+esc(it.stringValue)+"\""; break;
          case UnityEditor.SerializedPropertyType.Enum: val="\""+esc(it.enumValueIndex>=0&&it.enumValueIndex<it.enumNames.Length? it.enumNames[it.enumValueIndex]:it.enumValueIndex.ToString())+"\""; break;
          case UnityEditor.SerializedPropertyType.ObjectReference: val="\""+esc(descObj(it.objectReferenceValue))+"\""; break;
          case UnityEditor.SerializedPropertyType.Vector3: val=v3(it.vector3Value); break;
          case UnityEditor.SerializedPropertyType.Vector2: val="["+it.vector2Value.x+","+it.vector2Value.y+"]"; break;
          case UnityEditor.SerializedPropertyType.Color: val="\""+it.colorValue.ToString()+"\""; break;
          case UnityEditor.SerializedPropertyType.ArraySize: val=it.intValue.ToString(); break;
          case UnityEditor.SerializedPropertyType.LayerMask: val=it.intValue.ToString(); break;
          default: break; }
        if (val==null) continue;
        if(!f2) sb.Append(","); f2=false;
        sb.Append("\""+esc(it.propertyPath)+"\":"+val);
      }
      sb.Append("}}");
    }
  }
  sb.Append("\n]}");
  string fn = System.IO.Path.GetFileNameWithoutExtension(p).Replace(" ","_");
  System.IO.File.WriteAllText(outDir+"/"+fn+".components.json", sb.ToString());
  summary.AppendLine(fn+" comps="+n+" bytes="+sb.Length);
  UnityEditor.SceneManagement.EditorSceneManager.CloseScene(sc, true);
}
return summary.ToString();
```
Rồi: `python3 docs/analysis/data/maps/tools/summarize_scene.py`.

## 2. Ảnh nhìn từ camera người chơi + ảnh nhìn từ trên xuống (render tạm, không đụng dự án)

```csharp
string outDir = "/mnt/DULIEU/Threejs/ZombieHunter_Studio/docs/analysis/data/maps/img";
System.IO.Directory.CreateDirectory(outDir);
string[] paths = new string[]{"Assets/Map/Map WWZombie2/Scene/scene_wwz02_section1.unity","Assets/Scenes/Map6_Zombie.unity"};
System.Action<UnityEngine.Camera,string,int,int> shot = (cam, file, w, h) => {
  var rt = new UnityEngine.RenderTexture(w,h,24); var old = cam.targetTexture; cam.targetTexture = rt; cam.Render();
  UnityEngine.RenderTexture.active = rt; var tex = new UnityEngine.Texture2D(w,h,UnityEngine.TextureFormat.RGB24,false);
  tex.ReadPixels(new UnityEngine.Rect(0,0,w,h),0,0); tex.Apply(); UnityEngine.RenderTexture.active=null; cam.targetTexture=old;
  System.IO.File.WriteAllBytes(file, tex.EncodeToPNG()); UnityEngine.Object.DestroyImmediate(tex); rt.Release(); UnityEngine.Object.DestroyImmediate(rt); };
foreach (var p in paths){
  UnityEditor.SceneManagement.EditorSceneManager.OpenScene(p, UnityEditor.SceneManagement.OpenSceneMode.Single);
  string fn = System.IO.Path.GetFileNameWithoutExtension(p).Replace(" ","_");
  UnityEngine.Camera main=null; foreach(var c in UnityEngine.Object.FindObjectsOfType<UnityEngine.Camera>(true)){ if(c.name=="MainCamera"){main=c;break;} }
  if (main!=null) shot(main, outDir+"/"+fn+"_pov.png", 960, 540);
  var go = new UnityEngine.GameObject("tmpTop"); var cam = go.AddComponent<UnityEngine.Camera>();
  cam.orthographic = true; cam.orthographicSize = 34; cam.transform.position = new UnityEngine.Vector3(3,60,24); cam.transform.rotation = UnityEngine.Quaternion.Euler(90,0,0);
  cam.nearClipPlane = 54; cam.farClipPlane = 200;           // near-plane cắt phần mái để thấy sàn trong nhà
  cam.clearFlags = UnityEngine.CameraClearFlags.SolidColor; cam.backgroundColor = new UnityEngine.Color(0.1f,0.1f,0.12f);
  shot(cam, outDir+"/"+fn+"_top.png", 1024, 1024); UnityEngine.Object.DestroyImmediate(go);
}
return "ok";
```
Rồi: `python3 docs/analysis/data/maps/tools/overlay_routes.py` (ánh xạ: tâm (3, 24), nửa cạnh 34 m, ảnh 1024 px).

## 3. Lấy mẫu clip trên prefab thật (độ cao lúc xuất hiện) — oracle của `zh_arrival_clip_test`

```csharp
var inv = System.Globalization.CultureInfo.InvariantCulture; var sb = new System.Text.StringBuilder();
string[][] cases = new string[][]{
 new string[]{"Assets/NAMHP/Prefab/bot/bot_zombie_nor_bikini_Fall.prefab","Assets/ManhGV/Map/BotRoiTrentran/Nhay.anim","Assets/ManhGV/Map/BotRoiTrentran/zom_nhayxuong.anim","Assets/NAMHP/Zombie/Bot_Bikini/Zombie_StandUp.anim"},
 new string[]{"Assets/NAMHP/Prefab/bot/bot_zombie_nor_crawl_bikini.prefab","Assets/NAMHP/Zombie/Bot_Bikini/ClimbUp.anim","Assets/NAMHP/Zombie/Bot_Bikini/Zombie_StandUp.anim"},
 new string[]{"Assets/ManhGV/Bot/bot_zombie_nor_woman_mixTestClim.prefab","Assets/ManhGV/Map/BotRoiTrentran/zom_nhayxuong.anim","Assets/ManhGV/Map/BotRoiTrentran/Nhay.anim"}};
foreach (var cs in cases){
  var prefab = UnityEditor.AssetDatabase.LoadAssetAtPath<UnityEngine.GameObject>(cs[0]);
  var inst = (UnityEngine.GameObject)UnityEditor.PrefabUtility.InstantiatePrefab(prefab);
  inst.transform.position = UnityEngine.Vector3.zero; inst.transform.rotation = UnityEngine.Quaternion.identity;
  var anim = inst.GetComponentInChildren<UnityEngine.Animator>(true); var animGo = anim.gameObject; anim.enabled=false;
  for (int i=1;i<cs.Length;i++){
    var clip = UnityEditor.AssetDatabase.LoadAssetAtPath<UnityEngine.AnimationClip>(cs[i]);
    float[] ts = new float[]{0f, clip.length*0.15f, clip.length*0.3f, clip.length*0.5f, clip.length};
    foreach (var t in ts){
      clip.SampleAnimation(animGo, t);
      var hips = animGo.transform.Find("root/hip"); if (hips==null) hips = animGo.transform.Find("Root/Hips");
      sb.AppendLine(cs[0]+" "+clip.name+" t="+System.Math.Round(t,2).ToString(inv)+" hip="+(hips!=null?hips.position.ToString("F2"):"?")+" animGO.y="+System.Math.Round(animGo.transform.position.y,2).ToString(inv));
    }
  }
  UnityEngine.Object.DestroyImmediate(inst);
}
return sb.ToString();
```
(Lưu ý: bounds của `SkinnedMeshRenderer` không cập nhật khi lấy mẫu thủ công — chỉ tin toạ độ hông.)

## 4. Dump cấu trúc prefab MapHouse → `unity/MapHouse_prefabs.json`

```csharp
string outDir = "/mnt/DULIEU/Threejs/ZombieHunter_Studio/docs/analysis/data/maps/unity";
var guids = UnityEditor.AssetDatabase.FindAssets("t:Prefab", new string[]{"Assets/Map/Map WWZombie2/MapHouse","Assets/Map/Map WWZombie3/MapHouse"});
var inv = System.Globalization.CultureInfo.InvariantCulture;
System.Func<string,string> esc = (s) => s.Replace("\\","\\\\").Replace("\"","\\\"");
System.Func<UnityEngine.Vector3,string> v3 = (v) => "["+System.Math.Round(v.x,2).ToString(inv)+","+System.Math.Round(v.y,2).ToString(inv)+","+System.Math.Round(v.z,2).ToString(inv)+"]";
var sb = new System.Text.StringBuilder(); sb.Append("{"); bool firstP=true;
foreach (var g in guids){
  var p = UnityEditor.AssetDatabase.GUIDToAssetPath(g);
  var root = UnityEditor.PrefabUtility.LoadPrefabContents(p);
  if(!firstP) sb.Append(","); firstP=false; sb.Append("\n\""+esc(p)+"\":["); bool f=true;
  foreach (var t in root.GetComponentsInChildren<UnityEngine.Transform>(true)){
    if(!f) sb.Append(","); f=false; int depth=0; var q=t; while(q.parent!=null){depth++; q=q.parent;}
    var mf = t.GetComponent<UnityEngine.MeshFilter>(); string mesh = mf!=null && mf.sharedMesh!=null ? mf.sharedMesh.name : "";
    string comps=""; foreach (var c in t.GetComponents<UnityEngine.Component>()){ if(c==null){comps+="MISSING,"; continue;} var n=c.GetType().Name; if(n!="Transform"&&n!="MeshFilter"&&n!="MeshRenderer") comps+=n+","; }
    sb.Append("[\""+esc(t.name)+"\","+depth+","+v3(t.localPosition)+","+v3(t.localEulerAngles)+","+(t.gameObject.activeSelf?1:0)+",\""+mesh+"\",\""+comps+"\"]");
  }
  sb.Append("]"); UnityEditor.PrefabUtility.UnloadPrefabContents(root);
}
sb.Append("\n}"); System.IO.File.WriteAllText(outDir+"/MapHouse_prefabs.json", sb.ToString());
return "ok";
```

## 5. Bảng clip (độ dài, fps, chuyển vị gốc, event) → `unity/zombie_clips.txt`

Xem lệnh trong lịch sử phiên: duyệt `AssetDatabase.FindAssets("t:AnimationClip", folders)` rồi `AnimationUtility.GetCurveBindings` lấy các đường cong `m_LocalPosition.*` ở độ sâu ≤ 2 có chênh lệch đầu–cuối > 0,3 m. (Kết quả đã lưu; chạy lại chỉ khi thêm thư mục.)
