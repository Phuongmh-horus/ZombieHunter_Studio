// UI editor U2 pure maths (src/app/modules/uiedit/align.mjs): snapping, align, distribute, marquee, copy / paste with fresh ids.
//   node tools/tests/uiedit_align_test.mjs
import { snapLines, snapMove, alignDeltas, distributeDeltas, inRect, copyElements, pasteElements, bounds } from '../../src/app/modules/uiedit/align.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const stage = { x: 0, y: 0, w: 400, h: 800 }, A = { x: 10, y: 10, w: 100, h: 50 }, B = { x: 200, y: 300, w: 80, h: 40 };
const L = snapLines(stage, [B]);
let r = snapMove(A, 192, 0, L);     // A.left 202 -> B.left 200
ok(r.dx === 190 && r.guides.some((g) => g.axis === 'x' && g.at === 200), `edge snaps to a box edge (${r.dx})`);
r = snapMove(A, 140, 0, L);         // A centre 200 -> stage centre 200
ok(r.dx === 140 && r.guides[0].at === 200, 'centre snaps to the stage centre');
r = snapMove(A, 50, 33, L, 6);
ok(r.dx === 50 && r.dy === 33 && !r.guides.length, 'nothing within 6 px: no snap');
ok(JSON.stringify(alignDeltas([A], 'right', stage)) === JSON.stringify([{ dx: 290, dy: 0 }]), 'one box aligns to the stage');
const al = alignDeltas([A, B], 'top', stage);
ok(al[0].dy === 0 && al[1].dy === -290, 'several boxes align to their bounds');
const C = { x: 50, y: 0, w: 20, h: 10 }, D = { x: 300, y: 0, w: 20, h: 10 }, E = { x: 90, y: 0, w: 20, h: 10 };
const dd = distributeDeltas([D, C, E], 'h');
ok(dd[0].dx === 0 && dd[1].dx === 0 && Math.abs(E.x + dd[2].dx - 175) < 1e-9, `distribute: equal gaps, the outer two stay (${dd.map((d) => d.dx)})`);
ok(distributeDeltas([C, D], 'h').every((d) => !d.dx), 'distribute needs 3 boxes');
ok(inRect({ x: 0, y: 0, w: 120, h: 70 }, [{ id: 'a', box: A }, { id: 'b', box: B }]).map((x) => x.id).join() === 'a', 'marquee picks intersecting boxes');
ok(JSON.stringify(bounds([A, B])) === JSON.stringify({ x: 10, y: 10, w: 270, h: 330 }), 'bounds');
const doc = { screens: { hud: [{ id: 'g', type: 'group', x: 0, y: 0, children: [{ id: 't', type: 'text', x: 1, y: 2 }] }], win: [] } };
const clip = copyElements(doc, ['g']);
let p = pasteElements(doc, 'hud', clip);
ok(p.ids[0] !== 'g' && p.doc.screens.hud.length === 2 && p.doc.screens.hud[1].x === 30 && p.doc.screens.hud[1].children[0].id !== 't', `paste on the same screen: fresh ids incl. children, offset (${p.ids})`);
p = pasteElements(doc, 'win', clip);
ok(p.doc.screens.win.length === 1 && p.doc.screens.win[0].x === 0 && doc.screens.win.length === 0, 'paste on another screen: no offset, the input is not mutated');
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
