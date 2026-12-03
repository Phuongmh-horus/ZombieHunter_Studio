import { chromium } from '/mnt/DULIEU/Threejs/ZombieHunter_Studio/studio/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
const out = '/tmp/ref2/play2'; fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true});
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage({viewport:{width:390,height:844}});
await p.goto('file:///home/phuongmh/Downloads/html_ZH14_op4_Playable_Tutorial_Manh.html');
await p.waitForTimeout(6000);
const t0=Date.now(); let n=0;
const shot=async(tag='')=>{ const t=(Date.now()-t0)/1000; await p.screenshot({path:`${out}/${String(n++).padStart(3,'0')}_${t.toFixed(0)}s${tag}.jpg`, type:'jpeg', quality:55}); };
await shot('a');
await p.mouse.move(195,420); await p.mouse.down();
for(let i=0;i<10;i++){ await p.waitForTimeout(400); await shot('hold'); }
await p.mouse.up();
// try reload tap
await p.mouse.move(28,762); await p.mouse.down(); await p.waitForTimeout(150); await p.mouse.up(); await shot('tap');
await p.waitForTimeout(1500); await shot('after');
await p.mouse.move(195,420); await p.mouse.down();
for(let i=0;i<150;i++){
  const x=195+Math.sin(i/6)*140, y=420+Math.cos(i/9)*70;
  await p.mouse.move(x,y,{steps:2});
  await p.waitForTimeout(250);
  if(i%2==0) await shot();
  // periodically tap reload when ammo may be low (every ~10s)
  if(i%38==37){ await p.mouse.up(); await p.mouse.move(28,762); await p.mouse.down(); await p.waitForTimeout(120); await p.mouse.up(); await p.mouse.move(x,y); await p.mouse.down(); }
}
await p.mouse.up();
await b.close();
