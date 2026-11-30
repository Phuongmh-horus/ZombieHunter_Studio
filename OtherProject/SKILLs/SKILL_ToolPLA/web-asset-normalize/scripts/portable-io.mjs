import { realpath, lstat, readdir } from 'node:fs/promises';
import { resolve, dirname, basename, join, relative, isAbsolute, sep } from 'node:path';

// Resolve existing ancestors too: output often does not exist yet.
export async function canonicalPath(path) {
  const absolute = resolve(path);
  try { return await realpath(absolute); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try {
      await lstat(absolute);
      throw new Error('Dangling symlink: ' + absolute);
    } catch (statError) {
      if (statError.code !== 'ENOENT') throw statError;
    }
    if (dirname(absolute) === absolute) throw error;
    return join(await canonicalPath(dirname(absolute)), basename(absolute));
  }
}

export function isWithin(parent, child) {
  const rel = relative(parent, child);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
}

export function requireSeparate(input, output) {
  if (isWithin(input, output) || isWithin(output, input)) {
    throw new Error('Source and output overlap; choose an output outside the source tree.');
  }
}

export async function requireEmptyOutput(path) {
  let info;
  try { info = await lstat(path); } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  if (!info.isDirectory() || (await readdir(path)).length) {
    throw new Error('Output must be absent or an empty directory: ' + path);
  }
}

export async function walkFiles(root) {
  const files = [];
  async function visit(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Source symlink requires explicit staging: ' + path);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files.push(path);
    }
  }
  await visit(root);
  return files;
}

export function parseOptions(args, valueKeys, flagKeys = {}) {
  const options = {};
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    const field = valueKeys[key] || flagKeys[key];
    if (!field) throw new Error('Unknown option: ' + key);
    if (seen.has(field)) throw new Error('Duplicate option: ' + key);
    seen.add(field);
    if (flagKeys[key]) options[field] = true;
    else {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Missing value: ' + key);
      options[field] = args[++i];
    }
  }
  return options;
}
