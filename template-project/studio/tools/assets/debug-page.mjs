// Debug helper: open one viewer query and print renderer info + visible meshes. Usage: node tools/assets/debug-page.mjs "model=bot_zom_bomber"
import { launch } from '../browser.mjs';
import { serve } from '../serve.mjs';
const srv = await serve();
const b = await launch();
const p = await b.newPage({ viewport: { width: 320, height: 400 } });
p.on('console', (m) => console.log('[console]', m.type(), m.text()));
await p.goto(`${srv.url}/tools/assets/viewer.html?${process.argv[2]}&w=320&h=400`);
await p.waitForFunction(() => window.__VIEWER?.ready);
console.log(JSON.stringify(await p.evaluate(() => {
  const { scene, renderer, camera } = window.__THREE;
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) { let v = true; for (let x = o; x; x = x.parent) v = v && x.visible; meshes.push({ n: o.name, skinned: !!o.isSkinnedMesh, vis: v, mat: [].concat(o.material).map((m) => m.type + ':' + (m.map ? 'map' : '')), verts: o.geometry.attributes.position.count }); } });
  return { info: window.__VIEWER.info, calls: renderer.info.render.calls, cam: camera.position.toArray(), meshes };
}), null, 1));
await b.close(); srv.close();
