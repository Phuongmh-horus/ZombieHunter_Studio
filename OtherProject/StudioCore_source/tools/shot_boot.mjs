// Boot screenshot: node tools/shot_boot.mjs [file] [out.png] [stage]   (fit view, then screenshot; prints console errors)
import { openStudio } from './studio_test.mjs';
const file = process.argv[2] || 'dist/dev.html', out = process.argv[3] || 'scratch/boot.png', stage = process.argv[4] || '1';
const s = await openStudio({ file });
await s.settle(500);
await s.ev((id) => __studio.openTemplate(id), stage); await s.settle(600);
await s.ev(() => __studio.focus({ fit: 'level', animate: false })); await s.settle(600);
await s.shot(out);
console.log('errors:', s.errors.length); for (const e of s.errors.slice(0, 10)) console.log('  ', e.slice(0, 300));
await s.close();
