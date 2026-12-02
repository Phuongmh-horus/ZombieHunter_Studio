// node tools/tests/path_url_test.mjs : native paths become valid file URLs on every platform
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pathToUrl } from '../../build/runtime.mjs';

let passed = 0;
let total = 0;
const ok = (condition, message) => {
  total++;
  if (condition) passed++;
  else {
    console.log(`FAIL ${message}`);
    process.exitCode = 1;
  }
};

const fixture = path.resolve('node_modules', 'three', 'build', 'three.module.js');
let fileUrl;
try {
  fileUrl = pathToUrl(fixture);
  ok(fileUrl.startsWith('file:///'), 'uses an absolute file URL');
  ok(fileURLToPath(fileUrl) === fixture, 'round-trips the native absolute path');
  if (process.platform === 'win32') ok(/^file:\/\/\/[A-Za-z]:\//.test(fileUrl), 'keeps the Windows drive separator valid');
} catch (error) {
  ok(false, `creates a valid file URL (${error.message})`);
}

console.log(`${process.exitCode ? 'FAIL' : 'PASS'} ${passed}/${total} checks`);
