import { chromium } from '/mnt/DULIEU/Threejs/ZombieHunter_Studio/studio/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage({viewport:{width:390,height:844}});
await p.goto('file:///home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html');
await p.waitForTimeout(9000);
const res = await p.evaluate(()=>{
  const prim=(o,deep)=>{ const r={}; for(const k of Object.keys(o||{})){ if(/\$$/.test(k)||k.startsWith('$')) continue; const v=o[k]; if(['number','string','boolean'].includes(typeof v)) r[k]=v; else if(v&&typeof v==='object'&&'x' in v&&'y' in v&&typeof v.x==='number') r[k]=[v.x,v.y,v.z]; } return r; };
  const out={};
  const sb=Singleton$1(SpawnBotManager).Instance; const go=sb._bossZomSwat;
  const tryGet=(go,C)=>{ try{ return go.GetComponent(window[C]); }catch(e){return null;} };
  const bn=tryGet(go,'BotNetwork'); out.bn=bn&&prim(bn);
  const cso=bn&&bn.botConfigSO; out.cso=cso&&prim(cso);
  out.csoScales=cso&&JSON.stringify(cso.damageScales||cso._damageScales||null).slice(0,400);
  const at=tryGet(go,'BossZomSwat_Attack'); out.attack=at&&prim(at);
  const dab=at&&at.dataAttackBoss; out.dab=dab&&prim(dab); const sk=dab&&dab._dataSkill; out.skills=sk&&(sk.items||sk).map?(sk.items||sk).map(s=>prim(s)):null;
  for(const C of ['BossZomSwat','BossZomSwat_Move','BossZomSwat_Idle','BossZomSwat_Start','BossZomSwat_Stun_1','BossZomSwat_Stun_2','BossZomSwat_Dead','EventAnim_BossZomSwat']){ const c=tryGet(go,C); out[C]=c&&prim(c); }
  // detectors
  try{ const ds=bn.detectors; const arr=ds.items||ds; out.detectors=arr.map(d=>{ const det=d.GetComponent(window.Detector); return {name:d.name, det: det&&prim(det)}; }); }catch(e){out.detErr=e.message;}
  // children: search all GameObjects under boss for Detector
  try{ const t=go.transform; const dets=go.GetComponentsInChildren$1? go.GetComponentsInChildren$1(window.Detector,true):null; out.detKids=dets&&(dets.items||dets).map(d=>({n:d.gameObject.name,...prim(d)})); }catch(e){out.detKidsErr=e.message;}
  // armor
  try{ const ba=go.GetComponentsInChildren$1(window.BallisticArmor,true); out.armors=(ba.items||ba).map(d=>({n:d.gameObject.name,...prim(d)})); }catch(e){out.armErr=e.message;}
  // nurse bot configs from pool? list sb dataBotSpawn types -> look at SimplePool prefabs
  return out;
});
fs.writeFileSync('/tmp/ref2/boss.json', JSON.stringify(res,null,1)); console.log(JSON.stringify(res).slice(0,6000));
await b.close();
