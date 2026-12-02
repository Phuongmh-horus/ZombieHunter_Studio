// .zmesh Model Lab codec: lossless round trip of every converted mesh (all triangles kept) and a real reduction through src/shared/modelopt.
//   node tools/tests/zmesh_modelopt_test.mjs
import fs from 'node:fs';
import { zmeshCodec } from '../../src/game/engine/zmesh-modelopt.js';
import { decodeZMesh } from '../../src/game/engine/mesh-codec.js';
import { simplifyModel, ready } from '../../src/shared/modelopt/index.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const dir = new URL('../../data/unity/production/meshes/', import.meta.url).pathname;
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.zmesh'));
let maxErr = 0;
for (const f of files) {
  const u8 = new Uint8Array(fs.readFileSync(dir + f)), a = zmeshCodec.decode(u8);
  const counts = a.parts.map((p) => p.triCount);
  const back = zmeshCodec.encode(u8, Int32Array.from(a.index), counts);
  const A = decodeZMesh(u8), B = decodeZMesh(back);
  let err = 0, same = A.indices.length === B.indices.length;
  for (let t = 0; same && t < A.indices.length; t++) for (const n of Object.keys(A.attrs)) {
    const sa = A.attrs[n], sb = B.attrs[n], s = sa.size, ia = A.indices[t], ib = B.indices[t];
    for (let k = 0; k < s; k++) err = Math.max(err, Math.abs(sa.array[ia * s + k] - sb.array[ib * s + k]));
  }
  maxErr = Math.max(maxErr, err);
  ok(same && err <= 1e-6, `${f}: corner-exact round trip (max diff ${err})`);
  ok(back.length <= u8.length + 16, `${f}: same encoding, no size inflation (${u8.length} -> ${back.length})`);
}
await ready;
const big = files.map((f) => [f, fs.statSync(dir + f).size]).sort((x, y) => y[1] - x[1])[0][0];
const r = simplifyModel(zmeshCodec, new Uint8Array(fs.readFileSync(dir + big)), 0.5);
ok(r.reduced && r.stats.trisAfter < r.stats.trisBefore, `simplify 50 % reduces ${big}: ${r.stats.trisBefore} -> ${r.stats.trisAfter} tris, ${r.stats.bytesBefore} -> ${r.stats.bytesAfter} B`);
console.log(`checked ${files.length} meshes, max round-trip diff ${maxErr}; ${big}: ${r.stats.trisBefore} -> ${r.stats.trisAfter} tris`);
console.log(`zmesh_modelopt_test ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
