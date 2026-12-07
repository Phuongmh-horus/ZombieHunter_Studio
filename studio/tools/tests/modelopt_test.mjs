// test_all: timeout=120
// Model Lab core (src/shared/modelopt) on the MOCK game's MSH1 codec (src/game-mock/msh1.js), a second model format next to DieLoop's DLM1 (foreign-shape proof):
// reduction, the export / playtest banks of GameAdapter.modelOptimize + settings.modelDetail / modelGlobal, a real export packing the reduced bytes, and an ad runtime
// that never carries meshoptimizer.   node tools/tests/modelopt_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { AssetBank, b64ToBytes } from '../../src/engine/bank.js';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString, ROOT } from '../../build/runtime.mjs';
import { mockAdapter } from '../../src/game-mock/index.js';
import { msh1, sphere } from '../../src/game-mock/msh1.js';
import { ready, simplifyModel, bankForExport, bankForPlaytest, clampDetail, cleanGlobal, detailEntry, planDetail, fitDetail, globalDetail } from '../../src/shared/modelopt/index.js';
import { exportPlayable } from '../../src/export/exporter.js';
import { exportSettingsFor } from '../../src/export/presets.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
await ready;

// ---- codec + reduction
const ball = sphere(32), M = msh1.decode(ball);
ok(M.nTri === 2 * 32 * 32 - 2 * 32 && M.parts.length === 2 && M.parts[0].triCount + M.parts[1].triCount === M.nTri, `sphere: ${M.nTri} tris in 2 parts`);
const re = msh1.encode(ball, Int32Array.from(M.index), M.parts.map((p) => p.triCount)), R = msh1.decode(re);   // drops unused vertices (pole seam), first-use order
ok(R.nTri === M.nTri && R.nVert < M.nVert && Buffer.compare(Buffer.from(msh1.encode(re, Int32Array.from(R.index), R.parts.map((p) => p.triCount))), Buffer.from(re)) === 0, 'MSH1 encode keeps every triangle and is stable');
ok(simplifyModel(msh1, ball, 1).bytes === ball, 'detail 1 = the input bytes');
const vkey = (m, v) => `${m.position[v * 3]},${m.position[v * 3 + 1]},${m.position[v * 3 + 2]}|${m.uv[v * 2]},${m.uv[v * 2 + 1]}`;
const orig = new Set(Array.from({ length: M.nVert }, (_, v) => vkey(M, v)));
let prev = M.nTri;
for (const d of [0.75, 0.5, 0.25, 0.1]) {
  const r = simplifyModel(msh1, ball, d), b = msh1.decode(r.bytes);
  ok(r.reduced && b.nTri < prev && (d < 0.5 || b.nTri <= Math.ceil(M.nTri * d * 1.15)), `@${d}: ${M.nTri} -> ${b.nTri} tris (monotonic; near the target down to 50 %, below that the 0.02 error bound decides)`);
  ok(b.parts.length === 2 && b.parts[0].triCount + b.parts[1].triCount === b.nTri && b.index.every((i) => i < b.nVert), `@${d}: parts cover the index list, indices in bounds`);
  ok(Array.from({ length: b.nVert }, (_, v) => vkey(b, v)).every((k) => orig.has(k)), `@${d}: every vertex is an original vertex`);
  ok(Buffer.compare(Buffer.from(simplifyModel(msh1, ball.slice(), d).bytes), Buffer.from(r.bytes)) === 0, `@${d}: deterministic`);
  prev = b.nTri;
}
ok(clampDetail(0) === 0.05 && clampDetail('x') === 1 && clampDetail(2) === 1, 'clampDetail');

// ---- banks of the adapter seam
const bank = new AssetBank(new Map([['models/ball.msh', ball], ['models/box.msh', sphere(4)]]));
ok(await bankForExport(mockAdapter, bank, {}) === bank && await bankForExport({}, bank, { modelDetail: { ball: 0.5 } }) === bank, 'no modelDetail / no modelOptimize: the bank itself');
const eb = await bankForExport(mockAdapter, bank, { modelDetail: { ball: 0.25, nope: 0.5 } });
ok(eb !== bank && (await eb.bytes('models/ball.msh')).length < ball.length && await eb.bytes('models/box.msh') === await bank.bytes('models/box.msh'), 'export bank: only the chosen model is reduced, unknown ids skipped');
ok(bank.files.get('models/ball.msh') === ball, 'the editor bank is untouched');
const pb = bankForPlaytest(mockAdapter, bank, { modelDetail: { ball: 0.25 } });
ok(Buffer.compare(Buffer.from(await pb.bytes('models/ball.msh')), Buffer.from(await eb.bytes('models/ball.msh'))) === 0, 'playtest bank gives the export bytes');
ok(JSON.stringify(mockAdapter.modelOptimize.models({ assets: { bank } })) === JSON.stringify([{ id: 'ball', kind: 'prop' }, { id: 'box', kind: 'prop' }]), 'mock lists its models from the bank');

// ---- global setting (settings.modelGlobal): every listed model without an own entry; an own entry (1 included) wins; fit to budget
const gbank = new AssetBank(new Map([['models/ball.msh', ball], ['models/small.msh', sphere(8)]]));   // 1984 tris (over the mock prop budget of 1000) and 126 tris
const nTri = async (b, id) => msh1.decode(await b.bytes(`models/${id}.msh`)).nTri;
ok(cleanGlobal({ detail: 1 }) === null && cleanGlobal(null) === null && JSON.stringify(cleanGlobal({ fit: 'budget', detail: 0.5 })) === '{"fit":"budget"}' && cleanGlobal({ detail: 0.5 }).detail === 0.5 && cleanGlobal({ detail: 0 }).detail === 0.05, 'cleanGlobal');
ok(detailEntry(1, {}) === undefined && detailEntry(1, { modelGlobal: { detail: 0.5 } }) === 1 && detailEntry(0.3, {}) === 0.3, 'detailEntry: an explicit 1 only under a global setting');
const g50 = await bankForExport(mockAdapter, gbank, { modelGlobal: { detail: 0.5 } });
ok(await nTri(g50, 'ball') < 1984 && await nTri(g50, 'small') < 126 && g50 !== gbank, 'global detail 0.5 reduces every listed model');
ok(JSON.stringify(await planDetail(mockAdapter.modelOptimize, gbank, { modelGlobal: { detail: 0.5 }, modelDetail: { ball: 0.25 } })) === JSON.stringify({ ball: 0.25, small: 0.5 }), 'planDetail: own entries + the global setting over the listed models');
const own = await bankForExport(mockAdapter, gbank, { modelGlobal: { detail: 0.5 }, modelDetail: { ball: 0.25 } });
ok(Buffer.compare(Buffer.from(await own.bytes('models/ball.msh')), Buffer.from(simplifyModel(msh1, ball, 0.25).bytes)) === 0 && await nTri(own, 'small') === await nTri(g50, 'small'), 'an own entry wins over the global one, the others follow it');
const one = await bankForExport(mockAdapter, gbank, { modelGlobal: { detail: 0.5 }, modelDetail: { ball: 1 } });
ok(Buffer.compare(Buffer.from(await one.bytes('models/ball.msh')), Buffer.from(ball)) === 0 && await nTri(one, 'small') < 126, 'an own 1 under a global setting keeps that model at full detail');
const fitB = await bankForExport(mockAdapter, gbank, { modelGlobal: { fit: 'budget' } });
ok(await nTri(fitB, 'ball') <= 1000 && await nTri(fitB, 'ball') > 400 && Buffer.compare(Buffer.from(await fitB.bytes('models/small.msh')), Buffer.from(await gbank.bytes('models/small.msh'))) === 0, 'fit to budget: the model over budget goes under 1000 tris (not far below), the one in budget is untouched');
const f1 = fitDetail(msh1, ball, 1000), f2 = fitDetail(msh1, ball.slice(), 1000);
ok(f1.detail === f2.detail && f1.tris <= 1000 && !f1.over && f1.steps <= 4 && f1.detail < 1, `fitDetail is deterministic and finishes in <= 4 corrections (${f1.detail} -> ${f1.tris} tris in ${f1.steps})`);
const fFloor = fitDetail(msh1, ball, 10);
ok(fFloor.detail >= 0.1 && fFloor.over, 'fitDetail: a target below what the floor can reach is reported (over), the model is not destroyed');
ok(fitDetail(msh1, ball, 5000).detail === 1 && globalDetail(mockAdapter.modelOptimize, { fit: 'budget' }, sphere(8), 'prop') === 1 && globalDetail({ ...mockAdapter.modelOptimize, budgets: {} }, { fit: 'budget' }, ball, 'prop') === 1, 'fit: a model in budget, or of a kind without a budget, keeps detail 1');
ok(Buffer.compare(Buffer.from(await (bankForPlaytest(mockAdapter, gbank, { modelGlobal: { fit: 'budget' } })).bytes('models/ball.msh')), Buffer.from(await fitB.bytes('models/ball.msh'))) === 0, 'playtest bank gives the export bytes for the global fit too');
ok(await bankForExport(mockAdapter, gbank, { modelGlobal: { detail: 1 } }) === gbank && await bankForExport({}, gbank, { modelGlobal: { detail: 0.5 } }) === gbank, 'no reduction asked / no modelOptimize: the bank itself');
ok(gbank.files.get('models/ball.msh') === ball, 'the editor bank is untouched');

// ---- a real export packs the reduced bytes; modelDetail never reaches the ad
const runtimeJs = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const data = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) });
data.files.set('models/ball.msh', ball);
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const settings = { mockPackAll: true, modelDetail: { ball: 0.25 } };
const xs = exportSettingsFor({ adapter: mockAdapter, settings });
ok(!('modelDetail' in xs) && xs.mockPackAll === true, 'exportSettingsFor drops the editor-only modelDetail');
ok(!('modelGlobal' in exportSettingsFor({ adapter: mockAdapter, settings: { modelGlobal: { fit: 'budget' } } })), 'exportSettingsFor drops the editor-only modelGlobal');
const r = await exportPlayable({ level, settings: xs, ad: { storeUrls: { default: 'https://example.com/app' } }, network: 'generic', bank: await bankForExport(mockAdapter, data, settings), runtimeJs, options: { throwOnError: false } });
const htmlText = Buffer.from(r.html).toString('utf8');
const pack = unzipSync(b64ToBytes(htmlText.match(/id="pl-assets">([^<]*)</)[1].replace(/\s+/g, '')));
ok(r.report.ok && pack['models/ball.msh'] && Buffer.compare(Buffer.from(pack['models/ball.msh']), Buffer.from(simplifyModel(msh1, ball, 0.25).bytes)) === 0, 'the exported pack holds the reduced model');
ok(!/modelDetail|modelGlobal/.test(htmlText), 'no modelDetail / modelGlobal in the exported html');
ok(!/MeshoptSimplifier|meshopt_simplify/.test(runtimeJs), 'the ad runtime does not bundle meshoptimizer');

console.log(fail ? `FAIL ${fail}/${pass + fail} checks` : `PASS ${pass}/${pass} checks`);
process.exit(fail ? 1 : 0);
