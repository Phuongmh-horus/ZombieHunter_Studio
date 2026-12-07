// First-person weapon packs (play_carbine, play_lmg, play_minigun): the converted production data loads without a browser (no WebGL) and is sane.
//   node tools/tests/zh_fps_weapon_test.mjs
// Checks per gun: bone count, clip durations (= the Unity .anim durations), skinning indices in range + weights sum to 1, no NaN anywhere (nodes, meshes,
// bindposes, clips, skinned vertices after the skeleton update at several clip times), the data on disk is exactly what the converter recorded
// (sha256 in data/unity/playable-guns.json: determinism of the committed output), the size budget, texture cap, and the runtime playback state machine.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import sharp from 'sharp';
import * as THREE from 'three';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { createFpsWeapon, loadFpsWeaponData } from '../../src/game/engine/fps-weapon.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DATA = path.join(ROOT, 'data');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const finite = (arr) => { for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false; return true; };

// Expected values come from the Unity source (not from the converter): bones = SkinnedMeshRenderer bone count of the FBX, durations = .anim m_StopTime - m_StartTime
const EXPECT = {
  play_carbine: { bones: 48, dur: { Idle: 0.733334, Fire: 0.2, Reload: 4.3 } },
  play_lmg: { bones: 46, dur: { Idle: 0.833334, Fire: 0.133333, Reload: 3.3 } },
  play_minigun: { bones: 48, dur: { Idle: 1.666667, Fire: 0.133333, Reload: 2.266667 } },
};
const BUDGET = { gunGzip: 650 * 1024, clipsRawAllGuns: 1024 * 1024, textureMax: 512 };

const rec = JSON.parse(fs.readFileSync(path.join(DATA, 'unity/playable-guns.json'), 'utf8'));
// 1. what is on disk is what the converter wrote (two converter runs gave identical sha256, see docs/PLAYABLE_GUNS.md)
let drift = 0;
for (const f of rec.files) {
  const abs = path.join(DATA, 'unity', f.file);
  if (!fs.existsSync(abs)) { if (f.tier === 'original') continue; drift++; console.log('missing', f.file); continue; }   // original tier is git-ignored
  if (crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex') !== f.sha256) { drift++; console.log('sha differs', f.file); }
}
ok(drift === 0, `all recorded files present and byte-identical to the converter output (${drift} differ)`);

const bank = bankFromDir(DATA, { filter: (p) => /^unity\/(models\/play_|production\/(meshes|clips|textures)\/play_|lite\/(meshes|clips|textures)\/play_)/.test(p) });
let clipRawAll = 0;
const sw = {};
for (const [id, exp] of Object.entries(EXPECT)) {
  const data = await loadFpsWeaponData({ bank, id, tier: 'production' });
  const { json } = data;
  ok(json.role === 'weapon-fps' && json.format === 'zh-unity-model', `${id}: model json role/format`);
  // nodes
  ok(json.nodes.every((n) => finite(n.t) && finite(n.r) && finite(n.s) && n.p < json.nodes.indexOf(n)), `${id}: node TRS finite, parents precede children`);
  ok(json.nodes.every((n) => Math.abs(Math.hypot(...n.r) - 1) < 1e-4), `${id}: node rotations are unit quaternions`);
  // skinning
  const skinned = json.parts.filter((p) => p.skin);
  ok(skinned.length === 1, `${id}: one skinned part (the arms), got ${skinned.length}`);
  const sp = skinned[0];
  ok(sp.skin.bones.length === exp.bones, `${id}: bone count ${sp.skin.bones.length} == ${exp.bones}`);
  ok(sp.skin.bones.every((b) => b > 0 && b < json.nodes.length) && new Set(sp.skin.bones).size === exp.bones, `${id}: skin bones are distinct valid nodes`);
  const mi = json.meshes[sp.id];
  ok(mi.bindposes.length === exp.bones && mi.bindposes.every((m) => m.length === 16 && finite(m)), `${id}: ${exp.bones} finite bindposes`);
  const dec = data.meshes[sp.id];
  const si = dec.attrs.skinIndex.array, swt = dec.attrs.skinWeight.array;
  let maxIdx = 0, wBad = 0;
  for (let v = 0; v < si.length / 4; v++) {
    let s = 0;
    for (let k = 0; k < 4; k++) { maxIdx = Math.max(maxIdx, si[v * 4 + k]); s += swt[v * 4 + k]; }
    if (Math.abs(s - 255) > 0) wBad++;
  }
  ok(maxIdx < exp.bones, `${id}: skin indices in range (max ${maxIdx} < ${exp.bones})`);
  ok(wBad === 0, `${id}: every vertex's four skin weights sum to 255 (${wBad} bad)`);
  // geometry
  for (const [mid, d] of Object.entries(data.meshes)) {
    const n = d.header.vc;
    ok(finite(d.attrs.position.array) && finite(d.attrs.normal.array) && finite(d.attrs.uv.array), `${mid}: finite attributes`);
    ok(d.indices.length > 0 && d.indices.length % 3 === 0 && Math.max(...d.indices) < n, `${mid}: indices valid (${d.indices.length / 3} tris, ${n} verts)`);
    const p = d.attrs.position.array;
    let ext = 0; for (let i = 0; i < p.length; i++) ext = Math.max(ext, Math.abs(p[i]));
    ok(ext < 2, `${mid}: vertices within 2 m of the origin (max ${ext.toFixed(3)})`);
  }
  // clips
  for (const [name, d] of Object.entries(exp.dur)) {
    const c = data.clips[name];
    ok(c && Math.abs(c.duration - d) < 1e-5, `${id}/${name}: duration ${c && c.duration} == ${d}`);
    ok(c.tracks.every(([n, p, t, v]) => n > 0 && n < json.nodes.length && 'qps'.includes(p) && v.length === t.length * (p === 'q' ? 4 : 3) && finite(t) && finite(v) && t.every((x, i) => i === 0 || x > t[i - 1]) && t[t.length - 1] <= c.duration + 1e-4), `${id}/${name}: tracks well formed (finite, increasing times, within duration)`);
    ok(c.tracks.filter(([, p]) => p === 'q').every(([, , , v]) => { for (let i = 0; i < v.length; i += 4) if (Math.abs(Math.hypot(v[i], v[i + 1], v[i + 2], v[i + 3]) - 1) > 2e-3) return false; return true; }), `${id}/${name}: rotation keys are unit quaternions`);
    ok(json.clips[json.named[name]].tiers.production.error.rotation_rad <= 0.0015 && json.clips[json.named[name]].tiers.production.error.position_m <= 0.00025, `${id}/${name}: recorded reduction error within bounds`);
  }
  ok(json.named.Idle && json.named.Fire && json.named.Reload, `${id}: Idle/Fire/Reload named`);
  // sizes
  const g = rec.guns[id];
  ok(g.tiers.production.all.gzip < BUDGET.gunGzip, `${id}: production ${g.tiers.production.all.gzip} B gzip < ${BUDGET.gunGzip}`);
  clipRawAll += g.tiers.production.clips.bytes;
  for (const t of Object.values(json.textures)) {
    for (const tier of ['production', 'lite']) {
      const m = await sharp(path.join(DATA, 'unity', t.tiers[tier].file)).metadata();
      ok(m.format === 'webp' && Math.max(m.width, m.height) <= BUDGET.textureMax, `${t.tiers[tier].file}: webp <= ${BUDGET.textureMax} px (${m.width}x${m.height})`);
    }
  }
  // 2. rig build in Node (no WebGL): textures stubbed, skeleton updated by hand at several clip times
  for (const tier of ['production', 'ad', 'lite']) {
    const w = createFpsWeapon({ THREE, bank, id, tier, loadTexture: async () => new THREE.Texture() });
    await w.ready;
    ok(w.rig && w.rig.skeletons.length === 1 && w.rig.skeletons[0].bones.length === exp.bones, `${id}[${tier}]: rig has the ${exp.bones}-bone skeleton`);
    if (tier !== 'production') { w.dispose(); continue; }
    const arms = w.rig.meshes.find((m) => m.isSkinnedMesh);
    const v = new THREE.Vector3();
    for (const [name, d] of Object.entries(exp.dur)) {
      const a = w.rig.actions[name];
      let bad = 0, far = 0;
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        w.rig.mixer.stopAllAction(); a.reset(); a.play(); a.time = f * d * 0.999; a.paused = true; w.rig.mixer.update(0);
        w.object.updateMatrixWorld(true);
        arms.skeleton.update();
        for (let i = 0; i < arms.geometry.attributes.position.count; i += 7) {
          arms.getVertexPosition(i, v);   // skinned, mesh space
          if (!Number.isFinite(v.x + v.y + v.z)) bad++;
          else if (Math.abs(v.x) > 3 || Math.abs(v.y) > 3 || Math.abs(v.z) > 3) far++;
        }
        for (const b of arms.skeleton.boneInverses) if (!finite(b.elements)) bad++;
        for (const n of w.rig.nodes) if (!finite(n.matrixWorld.elements)) bad++;
      }
      ok(bad === 0, `${id}/${name}: skinned vertices and bone matrices finite at 5 clip times (${bad} bad)`);
      ok(far === 0, `${id}/${name}: skinned vertices stay within 3 m (${far} beyond)`);
    }
    // 3. playback state machine
    w.rig.mixer.stopAllAction();
    w.play('Idle'); w.update(0.016);
    ok(w.state.current === 'Idle', `${id}: Idle at start`);
    w.play('Fire'); w.update(0.016);
    ok(w.state.current === 'Fire', `${id}: Fire plays on a shot`);
    w.update(exp.dur.Fire + 0.2); w.update(0.05);
    ok(w.state.current === 'Idle', `${id}: back to Idle after the Fire clip (${w.state.current})`);
    w.play('Reload', { duration: 2 }); w.update(0.016);
    ok(w.state.reloading && w.state.current === 'Reload', `${id}: Reload plays`);
    ok(w.play('Fire') === false && w.state.current === 'Reload', `${id}: a shot does not interrupt the reload`);
    w.update(2.2); w.update(0.05);
    ok(!w.state.reloading && w.state.current === 'Idle', `${id}: reload ends after the requested 2 s duration -> Idle`);
    w.setFireHeld(true); w.update(exp.dur.Fire * 2.5);
    ok(w.state.current === 'Fire', `${id}: held fire keeps looping Fire`);
    w.setFireHeld(false); w.update(exp.dur.Fire + 0.3); w.update(0.05);
    ok(w.state.current === 'Idle', `${id}: releasing the trigger returns to Idle`);
    // determinism of the built pose: same inputs -> same bone matrices
    const pose = () => { w.rig.mixer.stopAllAction(); const a = w.rig.actions.Reload; a.reset(); a.play(); a.time = 1.7; a.paused = true; w.rig.mixer.update(0); w.object.updateMatrixWorld(true); return crypto.createHash('sha256').update(Buffer.from(Float64Array.from(w.rig.nodes.flatMap((n) => n.matrixWorld.elements)).buffer)).digest('hex'); };
    const h1 = pose(), h2 = pose();
    ok(h1 === h2, `${id}: Reload pose at 1.7 s is deterministic`);
    sw[id] = h1.slice(0, 12);
    w.dispose();
    // 4. driven by the sim snapshot (user, 2026-12-04, LMG): the sim reloads in slow motion (active reload) or jumps ahead (fast reload), so the Reload clip follows snap.reloadFrac; a clip timed in
    //    real seconds ended early, restarted (a second magazine swap) and drifted from the reload sounds, which the sim fires at its own thirds
    {
      const w2 = createFpsWeapon({ THREE, bank, id, tier: 'production', loadTexture: async () => new THREE.Texture() }); await w2.ready;
      const snap = (f, reloading = true) => ({ reloading, reloadDuration: 3, reloadFrac: f, firing: false, events: [] }), rd = w2.rig.clips.Reload.duration;
      w2.update(0.016, snap(0, false));
      let starts = 0, prev = null, worst = 0;
      for (let i = 0; i <= 100; i++) {   // 6 real seconds for a 3 s reload (half speed): the host draws a frame every 0.06 s
        const f = Math.min(0.999, i / 100);
        w2.update(0.06, snap(f));
        if (w2.state.current === 'Reload' && prev !== 'Reload') starts++;
        prev = w2.state.current;
        if (i > 0) worst = Math.max(worst, Math.abs(w2.rig.actions.Reload.time / rd - f));
      }
      ok(starts === 1 && w2.state.current === 'Reload' && w2.state.reloading, `${id}: a slow-motion reload plays the Reload clip once, never restarts it (${starts} starts)`);
      ok(worst < 0.02, `${id}: the clip time follows the sim's reload progress (worst gap ${worst.toFixed(3)} of the clip)`);
      w2.update(0.06, snap(0, false)); w2.update(0.2, snap(0, false));
      ok(w2.state.current === 'Idle' && !w2.state.reloading, `${id}: back to Idle when the sim's reload is over`);
      w2.dispose();
    }
  }
}
ok(clipRawAll < BUDGET.clipsRawAllGuns, `three guns' production clips ${clipRawAll} B < ${BUDGET.clipsRawAllGuns}`);
// production data is gzip-stable: the packed size reported equals a fresh gzip of the files
for (const [id] of Object.entries(EXPECT)) {
  const rows = rec.files.filter((f) => f.tier === 'production' && f.id.startsWith(id));
  const sum = rows.reduce((s, f) => s + zlib.gzipSync(fs.readFileSync(path.join(DATA, 'unity', f.file)), { level: 9 }).length, 0);
  const g = rec.guns[id].tiers.production;
  ok(sum + rec.guns[id].modelJson.gzip === g.all.gzip, `${id}: recorded gzip size matches a fresh gzip (${sum + rec.guns[id].modelJson.gzip} vs ${g.all.gzip})`);
}
console.log(`zh_fps_weapon_test: ${pass} passed, ${fail} failed`);
for (const [id, d] of Object.entries(rec.guns)) console.log(`  ${id}: production ${d.tiers.production.all.bytes} B (gzip ${d.tiers.production.all.gzip}), ad mix ${d.tiers.ad.bytes} B (gzip ${d.tiers.ad.gzip}), lite ${d.tiers.lite.all.bytes} B (gzip ${d.tiers.lite.all.gzip}); Reload pose hash ${sw[id]}`);
process.exitCode = fail ? 1 : 0;
