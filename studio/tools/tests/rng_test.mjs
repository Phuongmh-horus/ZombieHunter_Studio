// node tools/tests/rng_test.mjs : determinism + range of src/shared/rng.mjs
import { mulberry32, Rng, hashSeed } from '../../src/shared/rng.mjs';
let n = 0, all = 0; const ok = (c, m) => { all++; if (c) n++; else { console.log('FAIL ' + m); process.exitCode = 1; } };
const a = mulberry32(123), b = mulberry32(123), c = mulberry32(124);
const sa = Array.from({ length: 1000 }, a), sb = Array.from({ length: 1000 }, b), sc = Array.from({ length: 1000 }, c);
ok(sa.every((v, i) => v === sb[i]), 'same seed -> same sequence');
ok(sa.some((v, i) => v !== sc[i]), 'different seed -> different sequence');
ok(sa.every((v) => v >= 0 && v < 1), 'range [0,1)');
const mean = sa.reduce((x, y) => x + y, 0) / sa.length; ok(Math.abs(mean - 0.5) < 0.05, `mean ~0.5 (${mean.toFixed(3)})`);
const r = new Rng(7), f1 = r.fork('x'), f2 = new Rng(7).fork('x'); ok(f1.next() === f2.next(), 'fork deterministic');
ok(hashSeed('abc') === hashSeed('abc') && hashSeed('abc') !== hashSeed('abd'), 'hashSeed stable');
const arr = new Rng(5).shuffle([1, 2, 3, 4, 5, 6]); ok(arr.slice().sort().join() === '1,2,3,4,5,6', 'shuffle is a permutation');
console.log(`${process.exitCode ? 'FAIL' : 'PASS'} ${n}/${all} checks`);
