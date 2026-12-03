import { chromium } from '/mnt/DULIEU/Threejs/ZombieHunter_Studio/studio/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage({viewport:{width:390,height:844}});
await p.goto('file:///home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html');
await p.waitForTimeout(9000);
const res = await p.evaluate(()=>{
  const prim=(o)=>{ const r={}; for(const k of Object.keys(o||{})){ if(/\$$/.test(k)||k.startsWith('$')) continue; const v=o[k]; if(['number','string','boolean'].includes(typeof v)) r[k]=v; else if(v&&typeof v==='object'&&'x' in v&&'y' in v&&typeof v.x==='number') r[k]=[v.x,v.y,v.z]; } return r; };
  const list=(l)=>{ const a=l&&(l.items||l._items||l); return (Array.isArray(a)?a:[]).slice(0,40).map(x=>prim(x)); };
  const out={};
  const ae=Singleton$1(AchievementEvaluator).Instance; out.medalDetails=list(ae.medalDetails);
  const mu=ae._medalsUI; out.medalTexts=mu&&mu._medalTexts; out.medalHasBorder=mu&&mu._hasBorderEffect;
  const sb=Singleton$1(SpawnBotManager).Instance; const cfg=sb.dataBotSpawn; out.config=prim(cfg); out.round=prim(cfg.fightRound); out.botConfigs=list(cfg.fightRound.botConfigs);
  // BotConfigSO of first bots from pool? try dataBotSpawn
  out.boss={}; try{ const bz=sb._bossZomSwat; out.bossGo=bz&&bz.name; }catch(e){}
  return out;
});
fs.writeFileSync('/tmp/ref2/lists.json', JSON.stringify(res,null,1)); console.log(JSON.stringify(res).slice(0,3500));
await b.close();
