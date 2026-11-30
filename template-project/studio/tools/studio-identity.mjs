// Identity contract v1. Generic: never substitute branding tokens in this file.
import fs from 'node:fs';
import path from 'node:path';

export const IDENTITY_BRANDING_EXEMPT = new Set([
  'tools/studio-identity.mjs', 'tools/tests/studio_identity_test.mjs',
  'docs/STUDIO_IDENTITY.md', 'docs/contracts/studio-identity.schema.json',
  'src/app/core/persist.js', 'src/app/modules/videoeditor/outdir.js',
]);
const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FLAT = /^[a-z][a-z0-9_]*$/;
const token = (value, re) => typeof value === 'string' && !/\s/.test(value) && re.test(value);
const reserved = { core: { id: 'studio-core', flat: 'studiocore' }, template: { id: 'template-project', flat: 'templateproject' } };
function fail(code, message) { const e = new Error(`${code}: ${message}`); e.code = code; throw e; }

export function validateStudioIdentity(c, project) {
  if (!c || c.identityVersion !== 1 || !['core', 'template', 'product'].includes(c.kind)
      || !token(c.id, ID) || !token(c.flat, FLAT)
      || typeof c.name !== 'string' || !c.name.trim() || !token(c.pascal, /^[A-Z][A-Za-z0-9]*$/)
      || (c.projectExtension !== undefined && !token(c.projectExtension, FLAT))) {
    fail('STUDIO_IDENTITY_INVALID', 'studio.config.json requires identityVersion: 1, kind, a kebab-case id, a safe flat key, name and PascalCase pascal. Initialize the Studio before building.');
  }
  if (c.kind === 'product') {
    if (Object.values(reserved).some((r) => c.id === r.id || c.flat === r.flat))
      fail('STUDIO_IDENTITY_RESERVED', 'A derived product must have its own id AND flat; Core/Template namespaces are reserved.');
  } else if (c.id !== reserved[c.kind].id || c.flat !== reserved[c.kind].flat) {
    fail('STUDIO_IDENTITY_RESERVED', `${c.kind} must use its reserved identity; derived Studios must declare kind: product.`);
  }
  if (project !== undefined) {
    const expected = c.kind === 'template' ? 'template-project-v1' : c.id;
    if (!project || typeof project !== 'object' || project.projectKind !== c.kind || project.projectId !== expected)
      fail('STUDIO_IDENTITY_MISMATCH', `project.config.json must have projectKind=${c.kind} and projectId=${expected}; changing projectId alone does not configure browser storage.`);
  }
  return c;
}

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const outerProjectFile = (root) => {
  const p = path.resolve(root, '..', 'project.config.json');
  return path.basename(root).toLowerCase() === 'studio' && fs.existsSync(p) ? p : null;
};
export function loadStudioIdentity(root, project) {
  const file = path.join(root, 'studio.config.json');
  if (project === undefined) { const p = outerProjectFile(root); project = p ? read(p) : undefined; }
  const identity = validateStudioIdentity(read(file), project);
  const pkg = path.join(root, 'package.json');
  if (fs.existsSync(pkg) && read(pkg)?.name !== identity.id)
    fail('STUDIO_IDENTITY_MISMATCH', 'Studio package.json.name must be a projection of studio.config.json.id. Run the initializer.');
  return identity;
}

export function productIdentity(id, name, flat) {
  flat ??= typeof id === 'string' ? id.replace(/-/g, '_') : undefined;
  const pascal = typeof name === 'string' ? name.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Game' : '';
  return validateStudioIdentity({ identityVersion: 1, kind: 'product', id, name, flat, pascal, projectExtension: `${flat}proj` });
}

/** Explicit first-time setup. No project/level database is read, migrated or removed. */
export function configureStudioIdentity(root, { id, name, flat, projectConfigPath } = {}) {
  root = path.resolve(root);
  const file = path.join(root, 'studio.config.json'), old = read(file);
  const next = { ...old, ...productIdentity(id, name, flat ?? (old.kind === 'product' ? old.flat : undefined)) };
  if (old.kind === 'product' && (next.id !== old.id || next.flat !== old.flat))
    fail('STUDIO_IDENTITY_IMMUTABLE', 'This product already has an identity. Keep id/flat stable; changing them needs an explicit data migration plan.');
  if (!token(old.flat, FLAT)) fail('STUDIO_IDENTITY_INVALID', 'The existing flat key is invalid; cannot safely configure preference keys.');
  const outer = projectConfigPath || outerProjectFile(root);
  const project = outer ? { ...read(outer), projectKind: 'product', projectId: next.id } : undefined;
  const pkgFile = path.join(root, 'package.json'), pkg = fs.existsSync(pkgFile) ? { ...read(pkgFile), name: next.id } : null;
  validateStudioIdentity(next, project);
  const changed = [];
  // Existing editor preferences still contain literal branding keys. Re-key those
  // strings (including the browser test harness), preserving game logic and assets.
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.isFile() && /\.(?:js|jsx|mjs|cjs)$/.test(e.name)) {
        const rel = path.relative(root, f).split(path.sep).join('/');
        if (IDENTITY_BRANDING_EXEMPT.has(rel)) continue;
        const before = fs.readFileSync(f, 'utf8'), after = before.split(old.flat + '.').join(next.flat + '.');
        if (after !== before) { fs.writeFileSync(f, after); changed.push(rel); }
      }
    }
  };
  if (old.flat !== next.flat) { walk(path.join(root, 'src')); walk(path.join(root, 'tools')); }
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
  if (pkg) fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  if (outer) fs.writeFileSync(outer, JSON.stringify(project, null, 2) + '\n');
  return { identity: next, changedPreferenceFiles: changed };
}
