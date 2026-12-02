// test_all: timeout=120
// Model Lab core (src/shared/modelopt) on the MOCK game's MSH1 codec (src/game-mock/msh1.js), a second model format next to DieLoop's DLM1 (foreign-shape proof):
// reduction, the export / playtest banks of GameAdapter.modelOptimize + settings.modelDetail, a real export packing the reduced bytes, and an ad runtime
// that never carries meshoptimizer.   node tools/tests/modelopt_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { AssetBank, b64ToBytes } from '../../src/engine/bank.js';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString, ROOT } from '../../build/runtime.mjs';
import { mockAdapter } from '../../src/game-mock/index.js';
import { msh1, sphere } from '../../src/game-mock/msh1.js';
import { ready, simplifyModel, bankForExport, bankForPlaytest, clampDetail } from '../../src/shared/modelopt/index.js';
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

// ---- a real export packs the reduced bytes; modelDetail never reaches the ad
const runtimeJs = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const data = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) });
data.files.set('models/ball.msh', ball);
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const settings = { mockPackAll: true, modelDetail: { ball: 0.25 } };
const xs = exportSettingsFor({ adapter: mockAdapter, settings });
ok(!('modelDetail' in xs) && xs.mockPackAll === true, 'exportSettingsFor drops the editor-only modelDetail');
const r = await exportPlayable({ level, settings: xs, ad: { storeUrls: { default: 'https://example.com/app' } }, network: 'generic', bank: await bankForExport(mockAdapter, data, settings), runtimeJs, options: { throwOnError: false } });
const htmlText = Buffer.from(r.html).toString('utf8');
const pack = unzipSync(b64ToBytes(htmlText.match(/id="pl-assets">([^<]*)</)[1].replace(/\s+/g, '')));
ok(r.report.ok && pack['models/ball.msh'] && Buffer.compare(Buffer.from(pack['models/ball.msh']), Buffer.from(simplifyModel(msh1, ball, 0.25).bytes)) === 0, 'the exported pack holds the reduced model');
ok(!/modelDetail/.test(htmlText), 'no modelDetail in the exported html');
ok(!/MeshoptSimplifier|meshopt_simplify/.test(runtimeJs), 'the ad runtime does not bundle meshoptimizer');

console.log(fail ? `FAIL ${fail}/${pass + fail} checks` : `PASS ${pass}/${pass} checks`);
process.exit(fail ? 1 : 0);
