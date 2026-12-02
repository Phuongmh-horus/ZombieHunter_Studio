#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configureStudioIdentity } from './studio-identity.mjs';
const args = process.argv.slice(2);
const value = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const pos = args.filter((s, i) => !s.startsWith('--') && !(i && ['--root', '--flat'].includes(args[i - 1])));
try {
  if (pos.length !== 2) throw new Error('usage: node tools/configure_studio.mjs <id> "<Display Name>" [--root studio-dir] [--flat existing-unique-key]');
  const result = configureStudioIdentity(path.resolve(value('--root') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), { id: pos[0], name: pos[1], flat: value('--flat') });
  console.log(JSON.stringify(result, null, 2));
} catch (e) { console.error(e.message); process.exitCode = 1; }
