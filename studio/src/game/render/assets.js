// Game visuals. Real Unity conversions (data/unity, pipeline/unity) are used when present in the bank; any piece still missing is drawn as a labelled
// placeholder and listed in `placeholders` so the studio can say so (no silent stand-ins).
const D2R = Math.PI / 180;
const ZCOLORS = { bot_zombie_nor_nurse: 0x9fb08a, bot_zom_dog_suicide: 0x7a5a48, bot_zom_bomber: 0x6f7d5c, bot_zom_bighand: 0x8d7f6a };

let provider = null;
/** src/game/index.js registers the pipeline/unity runtime (src/game/engine) here; without it every piece is a placeholder. */
export const registerUnityAssets = (fn) => { provider = fn; };

export async function loadGameAssets({ THREE, bank, map, mode, settings, compiled }) {
  const disposables = [];
  const own = (x) => { disposables.push(x); return x; };
  const placeholders = new Set();
  let real = null;
  if (provider) { try { real = await provider({ THREE, bank, map, mode, settings, compiled }); } catch (e) { console.warn('[zh] unity assets failed, placeholders used:', e && e.message); real = null; } }

  // ---- world
  let world = real && real.world, fog = real && real.fog, lights = real && real.lights;
  if (!world) {
    placeholders.add(`map:${map}`);
    world = new THREE.Group(); world.name = 'placeholder-world';
    const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(40, 90)), own(new THREE.MeshLambertMaterial({ color: 0x5b5f63 })));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -35);
    const wallMat = own(new THREE.MeshLambertMaterial({ color: 0x8a8f86 }));
    const wl = new THREE.Mesh(own(new THREE.BoxGeometry(0.5, 6, 90)), wallMat), wr = wl.clone();
    wl.position.set(-12, 3, -35); wr.position.set(12, 3, -35);
    world.add(floor, wl, wr);
    fog = new THREE.Fog(new THREE.Color(0.7971698, 0.9476744, 1.0), 6.6, 193.83);   // wwz02 RenderSettings: linear fog
    const hemi = new THREE.HemisphereLight(0xdfefff, 0x50463c, 1.1), sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(5, 10, 4);
    lights = [hemi, sun];
  }

  // ---- zombies
  const zombieGeo = { body: own(new THREE.CapsuleGeometry(0.3, 1.0, 4, 8)), head: own(new THREE.SphereGeometry(0.17, 10, 8)), dog: own(new THREE.BoxGeometry(0.4, 0.5, 0.9)) };
  function zombie(key) {
    if (real && real.zombie) { const z = real.zombie(key); if (z) return z; }
    placeholders.add(`zombie:${key}`);
    const mat = new THREE.MeshLambertMaterial({ color: ZCOLORS[key] || 0x9fb08a });
    const o = new THREE.Group(), pivot = new THREE.Group(); o.add(pivot);
    if (key.includes('dog')) { const b = new THREE.Mesh(zombieGeo.dog, mat); b.position.y = 0.4; pivot.add(b); }
    else {
      const b = new THREE.Mesh(zombieGeo.body, mat); b.position.y = 0.8;
      const h = new THREE.Mesh(zombieGeo.head, mat); h.position.y = 1.62;
      pivot.add(b, h);
      if (key.includes('bomber') || key.includes('bighand')) pivot.scale.set(1.35, 1.15, 1.35);
    }
    return {
      object: o,
      update(dt, s) {
        const hit = s.hitAge < 0.08;
        mat.emissive && mat.emissive.setHex(hit ? 0x660000 : 0x000000);
        if (s.state === 'dead') { const k = Math.min(1, s.deadT * 2.5); pivot.rotation.x = -k * Math.PI / 2; pivot.position.y = -k * 0.15; }
        else if (s.state === 'move' && !s.frozen) { pivot.position.y = Math.abs(Math.sin(s.t * 6)) * 0.06; pivot.rotation.x = 0; }
        else if (s.state === 'attack') { pivot.rotation.x = Math.sin(s.t * 5) * 0.15; }
      },
      dispose() { mat.dispose(); },
    };
  }

  // ---- rewards (powerups)
  function reward(key) {
    if (real && real.reward) { const r = real.reward(key); if (r) return r; }
    placeholders.add(`reward:${key}`);
    const o = new THREE.Group();
    const m = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.45)), own(new THREE.MeshLambertMaterial({ color: key.includes('Lazer') || key.includes('Machine') ? 0x58c2ff : 0xffc83a, emissive: 0x332200 })));
    o.add(m);
    return { object: o };
  }

  // ---- playable 2: the gas cylinder (a labelled red stand-in until the model is converted)
  function prop(barrel) {
    if (real && real.prop) { const r = real.prop(barrel); if (r) return r; }
    placeholders.add('prop:gas');
    const o = new THREE.Group();
    const m = new THREE.Mesh(own(new THREE.CylinderGeometry(0.28, 0.28, 1.05, 12)), own(new THREE.MeshLambertMaterial({ color: 0xc02a1e })));
    m.position.y = 0.55; o.add(m);
    return { object: o };
  }

  // ---- first-person weapon (hands + gun), parented to the camera
  function weaponView(id, mount) {
    if (real && real.weaponView) { const w = real.weaponView(id, mount); if (w) return w; }
    placeholders.add(`weapon:${id}`);
    const o = new THREE.Group(); o.position.set(0.2, -0.24, -0.75); o.rotation.y = 4 * D2R;
    const mat = own(new THREE.MeshLambertMaterial({ color: id === 'w87' ? 0x3d5a73 : 0x3a3f45 }));
    const body = new THREE.Mesh(own(new THREE.BoxGeometry(0.14, 0.16, 0.5)), mat);
    const barrels = new THREE.Group(); barrels.position.z = -0.38;
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(own(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6)), mat); b.rotation.x = Math.PI / 2; b.position.set(Math.cos(i * Math.PI / 3) * 0.045, Math.sin(i * Math.PI / 3) * 0.045, 0); barrels.add(b); }
    const muzzle = new THREE.Mesh(own(new THREE.PlaneGeometry(0.07, 0.07)), own(new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9, depthWrite: false })));
    muzzle.position.z = -0.62; muzzle.visible = false;
    o.add(body, barrels, muzzle);
    for (const c of [body, muzzle, ...barrels.children]) c.renderOrder = 1000;
    let spinA = 0, kick = 0;
    return {
      id, object: o,
      update(dt, s) {
        spinA += (s.spin || (s.firing ? 600 : 0)) * D2R * dt; barrels.rotation.z = spinA;
        muzzle.visible = s.firing && (Math.floor(s.time / 0.05) % 2 === 0); muzzle.rotation.z = spinA * 3;
        kick = s.firing ? 0.012 * Math.sin(s.time * 60) : kick * 0.8;
        o.position.z = -0.75 + kick + (s.reloading ? 0.05 : 0); o.rotation.x = s.reloading ? -0.35 : 0;
        o.position.y = s.swapping ? -0.6 : -0.24;
      },
    };
  }

  return {
    world, fog, lights, bullet: real?.bullet, zombie, reward, prop, weaponView, vfx: (real && real.vfx) || null,
    placeholders: () => [...placeholders],
    dispose() { for (const d of disposables) d.dispose && d.dispose(); if (real && real.dispose) real.dispose(); },
  };
}
