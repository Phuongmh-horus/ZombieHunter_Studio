import { chromium } from '/mnt/DULIEU/Threejs/ZombieHunter_Studio/studio/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage({viewport:{width:390,height:844}});
await p.goto('file:///home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html');
await p.waitForTimeout(9000);
const names = ['AchievementEvaluator','BallisticArmor','BossZomSwat','BotZombieNor','BotConfig','BotConfigSO','ConfigGame','DataAttackBoss','Detector','EventAnim_BossZomSwat','ExplosionDor','FightRound','GameConstants','MedalType','MedalsUI','OxygenTanks','PlayerView','PowerUpDisplay','RewardNetwork','WeaponBase','WeaponInfo','AudioManager','BossZomSwatState','BotNetwork','BotZomNorState','Canvas_BazookaIntroduction','Canvas_GamePlay','Canvas_HoldToShood','Canvas_ReloadIntroduction','CutSceneCam','GameManager','LocalPlayer','PlayerHP','SpawnBotManager','UIManager','WeaponEvent','Rocket','RocketController','BossZomSwat_Attack','BossZomSwat_Dead','BossZomSwat_Idle','BossZomSwat_Move','BossZomSwat_Start','BossZomSwat_Stun_1','BossZomSwat_Stun_2','BotZombieNor_Attack','BotZombieNor_Dead','BotZombieNor_DeadExplosion','BotZombieNor_Idle','BotZombieNor_Move','BotZombieNor_Start','Weapon26','Weapon81','EffectUI','Effect','UICrosshairItem','PathManager','HumanMoveBase','WayPoint','WayPointlist','ButtonAnimSimulator','GradientText','DamageInfo','DamageScale','DamageType'];
fs.mkdirSync('/tmp/ref2/src',{recursive:true});
for (const n of names) {
  const s = await p.evaluate((n)=>{ try { const c=window[n]; if(!c) return null; let out=''; out+= String(c)+'\n'; const pr=c.prototype; if(pr){ for(const k of Object.getOwnPropertyNames(pr)){ if(k==='constructor') continue; const d=Object.getOwnPropertyDescriptor(pr,k); if(d.value&&typeof d.value==='function') out+=`\n// ${k}\n`+String(d.value); else if(d.get||d.set) out+=`\n// accessor ${k}\n`+(d.get?String(d.get):'')+(d.set?String(d.set):''); } } for(const k of Object.getOwnPropertyNames(c)){ if(['length','name','prototype'].includes(k)) continue; try{ const v=c[k]; out+=`\n// static ${k} = `+(typeof v==='function'?String(v):JSON.stringify(v)); }catch(e){} } return out; } catch(e){ return 'ERR '+e.message; } }, n);
  if(s) { fs.writeFileSync('/tmp/ref2/src/'+n+'.js', s); }
}
console.log(fs.readdirSync('/tmp/ref2/src').map(f=>f+':'+fs.statSync('/tmp/ref2/src/'+f).size).join(' '));
await b.close();
