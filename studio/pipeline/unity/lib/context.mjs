// Shared setup: Unity project roots from env (read-only), YAML project, artifact index, prefab loader, output dirs.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { UnityProject } from './unity-yaml.mjs';
import { ArtifactIndex } from './artifacts.mjs';
import { PrefabLoader } from './prefab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO = path.resolve(here, '../../..');
export const OUT = path.join(STUDIO, 'data/unity');
export const CACHE = path.resolve(here, '../.cache');

export const ROOTS = {
  PLA: process.env.ZH_PLA_ROOT || '/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter',
  WWZ: process.env.ZH_WWZ_ROOT || '/mnt/DULIEU/GameGoc/WorldWarZ',
};

const projects = {};
/** Lazily opened project context { tag, root, project, artifacts, loader }. */
export function ctx(tag) {
  if (!projects[tag]) {
    const root = ROOTS[tag];
    const project = new UnityProject(path.join(root, 'Assets'), [path.join(root, 'Assets')]);
    const artifacts = new ArtifactIndex(root, project, CACHE);
    projects[tag] = { tag, root, project, artifacts, loader: new PrefabLoader(project, artifacts) };
  }
  return projects[tag];
}

/** Path relative to the Unity project root (stable across machines). */
export const relOf = (c, abs) => path.relative(c.root, abs).split(path.sep).join('/');

const shaCache = new Map();
export function sha256File(file) {
  if (!shaCache.has(file)) shaCache.set(file, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  return shaCache.get(file);
}

/** Manifest accumulator: one row per output file (merged into data/unity/manifest.json by each converter). */
export class Manifest {
  constructor(section) {
    this.section = section;
    this.rows = [];
  }
  add(outAbs, info) {
    const bytes = fs.statSync(outAbs).size;
    this.rows.push({ file: path.relative(OUT, outAbs).split(path.sep).join('/'), bytes, sha256: crypto.createHash('sha256').update(fs.readFileSync(outAbs)).digest('hex'), ...info });
  }
  /** Source descriptor of a Unity asset. */
  static source(c, abs) {
    return { project: c.tag, path: relOf(c, abs), guid: c.project.guidOf(abs) || null, sha256: sha256File(abs) };
  }
  save() {
    const file = path.join(OUT, 'manifest.json');
    let m = { format: 'zh-unity-manifest', version: 1, sections: {} };
    try {
      m = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {}
    m.sections[this.section] = this.rows.sort((a, b) => a.file.localeCompare(b.file));
    const totals = {};
    for (const rows of Object.values(m.sections)) for (const r of rows) totals[r.tier || 'data'] = (totals[r.tier || 'data'] || 0) + r.bytes;
    m.totals = totals;
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(m, null, 1));
  }
}

export function writeJson(abs, obj, pretty = false) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, pretty ? JSON.stringify(obj, null, 1) : JSON.stringify(obj));
  return abs;
}
