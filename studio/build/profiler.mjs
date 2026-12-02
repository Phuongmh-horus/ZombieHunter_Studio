// Bundle of the profiler add-on (docs/PROFILER.md section 3): src/profiler/entry.js -> one IIFE string that the exporter puts in the <head>
// of a playable only when the build option is on. An ordinary export never contains it.
//   const { code, bytes, warnings } = await buildProfiler({ minify = true });
//   node build/profiler.mjs [--out <file.js>] [--no-minify]        prints the size (and writes the bundle with --out)
// Same output rules as the runtime (build/runtime.mjs): es2019, ASCII only, no template literals (Google reads "${" as an ad macro), no "</script".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILER_ENTRY = path.join(ROOT, 'src', 'profiler', 'entry.js');
/** the global the add-on defines: the exporter's scan finds it in a file that must not carry the add-on */
export const PROFILER_MARKER = '__plProf';

export async function buildProfiler(o = {}) {
  const { minify = true, target = 'es2019' } = o;
  const r = await build({
    entryPoints: [PROFILER_ENTRY], bundle: true, format: 'iife', platform: 'browser', target, minify, write: false, logLevel: 'silent', legalComments: 'none',
    charset: 'ascii', supported: { 'template-literal': false },
  });
  const code = r.outputFiles[0].text;
  const warnings = (r.warnings || []).map((w) => w.text);
  if (/<\/script|<!--/i.test(code)) warnings.push('the add-on contains "</script" or "<!--"');
  if (!code.includes(PROFILER_MARKER)) warnings.push(`the add-on does not define ${PROFILER_MARKER}`);
  return { code, bytes: Buffer.byteLength(code), warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : '';
  const { code, bytes, warnings } = await buildProfiler({ minify: !args.includes('--no-minify') });
  if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, code); }
  console.log(`profiler add-on: ${bytes} B${out ? ' -> ' + out : ''}`);
  for (const w of warnings) console.log('warning: ' + w);
}
