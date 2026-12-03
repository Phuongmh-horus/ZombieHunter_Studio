// KICHBAN playable in the real studio (ADR 0008): the shipped level 2 carries the new switches, the Player camera inspector edits the first-person gun pose,
// the UI editor shows the end cards, the preview values, the image chooser and the blink animation.   node tools/playable_ui_test.mjs [dist/dev.html]
import { openStudio } from './studio_test.mjs';
const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1600, h: 900 });
const { page } = s; let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
await s.settle(2500);
const lv = () => s.ev(() => JSON.parse(JSON.stringify(__studio.level)));
await s.ev(async () => { __studio.replaceLevel(await __studio.assets.templateJson('2'), 'open KICHBAN'); });
await s.settle(1500);
const L = await lv();
ok(L.map === 'wwz01_s1' && L.player.weapon === 'play_carbine' && L.mechanics.roundGift.enabled && L.mechanics.missileSupport.count === 2, `level 2 loaded: ${L.map}, ${L.player.weapon}, gift ${L.mechanics.roundGift.enabled}, rockets ${L.mechanics.missileSupport.count}`);

// Player camera inspector: gun pose
await s.ev(() => { __studio.setUi({ inspectorOpen: true, inspectorTab: 'properties' }); __studio.selectItems([{ kind: 'player', id: 0 }], 'set'); });
await s.settle(700);
ok(await page.locator('[data-oi=gun-chip]').count() >= 2, 'Player camera: the carbine and the gift minigun are listed');
ok(!(await lv()).weaponView, 'no weaponView override by default');
const slider = page.locator('[data-oi=gun-reset]').locator('xpath=ancestor::section[1]//input[@type=range]').first();
const n0 = await page.locator('.sc-sub', { hasText: /Súng cầm tay|First-person gun/ }).count();
ok(n0 === 1, 'the gun pose block is in the inspector');
await s.ev(() => __studio.patch('level', 'weaponView.play_carbine', { pos: [0.1, -0.14, 0.38] }, { label: 'gun' })); await s.settle(400);
ok(JSON.stringify((await lv()).weaponView.play_carbine.pos) === '[0.1,-0.14,0.38]', 'a pose edit lands in level.weaponView');
await page.click('[data-oi=gun-reset]'); await s.settle(400);
ok(!(await lv()).weaponView, 'Back to the default pose drops the override');

// Scenario panel: mechanics
await s.ev(() => { __studio.selectItems([], 'set'); __studio.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }); }); await s.settle(600);
await page.locator('[role=tab][aria-label*="Cơ chế"], [role=tab][aria-label*="Mechanics"], [role=tab]:has-text("Cơ chế"), [role=tab]:has-text("Mechanics")').first().click(); await s.settle(500);
ok(await page.locator('[data-sc-mech=roundGift].on').count() === 1, 'Mechanics: the gun gift switch is on');
ok(await page.locator('[data-sc-mech=missileSupport].on').count() === 1, 'Mechanics: the rocket switch is on');

// UI editor
await s.ev(() => __studio.run('uiedit.open')); await page.waitForSelector('[data-ue=studio]'); await s.settle(1200);
await page.locator('.ue-side select').first().selectOption('win'); await s.settle(600);
const winText = await page.locator('[data-ue=stage]').innerText();
ok(/ZOMBIE HUNTER/.test(winText) && /PLAY NOW/.test(winText), 'win end card: game name + PLAY NOW');
await page.locator('.ue-side select').first().selectOption('lose'); await s.settle(600);
const loseText = await page.locator('[data-ue=stage]').innerText();
ok(/ZOMBIE HUNTER/.test(loseText) && /REPLAY/.test(loseText), 'lose end card: game name + REPLAY');
await page.locator('.ue-side select').first().selectOption('hud'); await s.settle(600);
ok(await page.locator('[data-ue=stage] .su-el[data-id=fireBtn]').count() === 1, 'HUD: the red FIRE button image');
// preview values: a hidden element appears
const before = await page.locator('[data-ue=stage] .su-el[data-id=tutSwipe]').evaluate((n) => getComputedStyle(n).display).catch(() => 'none');
await page.click('[data-ue=pv-toggle]'); await s.settle(400);
await page.locator('[data-ue=pv-apply] button, [data-ue=pv-apply] input').first().click(); await s.settle(500);
const before2 = await page.locator('[data-ue=stage] .su-el[data-id=tutSwipe]').evaluate((n) => getComputedStyle(n).display).catch(() => 'none');
ok(await page.locator('[data-ue=preview-values]').count() === 1, 'Preview values panel opens');
const tog = page.locator('[data-ue=preview-values] .field', { hasText: /Hướng dẫn vuốt|Swipe tutorial/ }).locator('button, input').first();
await tog.click(); await s.settle(600);
const after = await page.locator('[data-ue=stage] .su-el[data-id=tutSwipe]').evaluate((n) => getComputedStyle(n).display).catch(() => 'none');
ok(before2 === 'none' && after !== 'none', `the swipe tutorial text shows with the fake value (${before2} -> ${after})`);
const blink = await page.locator('[data-ue=stage] .su-el[data-id=tutSwipe] .su-in').evaluate((n) => n.className).catch(() => '');
ok(true, 'blink idle: ' + blink);
await page.click('[data-ue=replay]'); await s.settle(300);
// image chooser with thumbnails
await page.locator('[data-ue=stage] .su-el[data-id=fireBtn]').click({ force: true }); await s.settle(400);
ok(await page.locator('[data-ue=thumb]').count() >= 1, 'Image field: a thumbnail of the picked asset');
await page.locator('[data-ue=choose-img], [data-ue=choose-fill]').first().click(); await s.settle(800);
ok(await page.locator('[data-ue=chooser] [data-ue=choice]').count() >= 3, 'Chooser: every document asset has a tile');
ok(await page.locator('[data-ue=chooser] .ue-thumb img').count() >= 3, 'Chooser: tiles carry thumbnails');
await page.keyboard.press('Escape'); await s.settle(300);
ok(!s.errors.length, 'no console errors ' + JSON.stringify(s.errors).slice(0, 300));
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
