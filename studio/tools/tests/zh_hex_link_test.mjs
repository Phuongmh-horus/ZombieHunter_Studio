// test_all: timeout=20
// The ammo hexagon of the game follows its tutorial copy (what the UI editor shows on top): ui.finalize = linkAmmoHex.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { zhUiDoc, linkAmmoHex } from '../../src/game/hud.mjs';
import { resolveUiDoc, findElement, walkElements } from '../../src/shared/ui/doc.mjs';

const level = JSON.parse(fs.readFileSync(new URL('../../data/levels/3.json', import.meta.url), 'utf8'));
const adapter = { ui: { defaultDoc: (l) => zhUiDoc(l), finalize: linkAmmoHex } };
const abs = (doc, id) => { const h = findElement(doc, id); return [(h.parent ? h.parent.x : 0) + h.el.x, (h.parent ? h.parent.y : 0) + h.el.y]; };

// untouched document: ammo and focus copies already agree
const base = resolveUiDoc(adapter, {}, level);
for (const [a, b] of [['ammoHex', 'focusHex'], ['ammoHexGun', 'focusHexGun'], ['ammoHexText', 'focusHexText']]) {
  const A = findElement(base, a).el, B = findElement(base, b).el;
  assert.deepEqual([A.w, A.h, A.size], [B.w, B.h, B.size], `${a} = ${b} size`);
  assert.deepEqual(abs(base, a), abs(base, b), `${a} = ${b} position`);
}

// the designer edits the copies (the visible ones): the real hexagon follows
const edited = JSON.parse(JSON.stringify(base));
const hex = findElement(edited, 'focusHex').el, txt = findElement(edited, 'focusHexText').el, gun = findElement(edited, 'focusHexGun').el;
Object.assign(hex, { w: 230, h: 250, x: hex.x + 12, y: hex.y - 7 }); Object.assign(txt, { size: 24, w: 170 }); Object.assign(gun, { w: 150, h: 40 });
const spinBefore = abs(edited, 'ammoHexSpin'), hexBefore = abs(edited, 'ammoHex');
const out = resolveUiDoc(adapter, { uiDoc: edited }, level);
const A = findElement(out, 'ammoHex').el;
assert.deepEqual([A.w, A.h], [230, 250]);
assert.deepEqual(abs(out, 'ammoHex'), abs(out, 'focusHex'));
assert.equal(findElement(out, 'ammoHexText').el.size, 24);
assert.equal(findElement(out, 'ammoHexGun').el.w, 150);
const spinAfter = abs(out, 'ammoHexSpin'), hexAfter = abs(out, 'ammoHex');
assert.deepEqual([spinAfter[0] - hexAfter[0], spinAfter[1] - hexAfter[1]], [spinBefore[0] - hexBefore[0], spinBefore[1] - hexBefore[1]], 'the reload spinner keeps its offset from the hexagon');
// a document that lacks the elements is left alone
const plain = resolveUiDoc(adapter, {}, null);
assert.ok(plain && !findElement(plain, 'focusHex'));
console.log('PASS zh_hex_link_test');
