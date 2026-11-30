import { normalizeAssetManifest } from './asset-pipeline.mjs';

const REQUIRED_METHODS = Object.freeze([
  ['compile', 'compileLevel'],
  ['simulate', 'createSim'],
  ['render', 'createRenderer'],
  ['collect-assets', 'assetManifest']
]);

function assertDescriptor(descriptor) {
  if (descriptor?.schemaVersion !== '0.1.0') {
    throw new Error('GameAdapter descriptor must use schemaVersion 0.1.0');
  }
  if (!descriptor.id || !/^\d+\.\d+\.\d+$/.test(descriptor.version ?? '')) {
    throw new Error('GameAdapter descriptor requires an id and semantic version');
  }
  const capabilities = new Set(descriptor.requiredCapabilities ?? []);
  const missing = REQUIRED_METHODS
    .map(([capability]) => capability)
    .filter((capability) => !capabilities.has(capability));
  if (missing.length > 0) {
    throw new Error(`GameAdapter descriptor missing required capabilities: ${missing.join(', ')}`);
  }
}

function assertGamePackage(gamePackage) {
  const missing = REQUIRED_METHODS
    .map(([, method]) => method)
    .filter((method) => typeof gamePackage?.[method] !== 'function');
  if (missing.length > 0) {
    throw new Error(`Game package missing required methods: ${missing.join(', ')}`);
  }
}

function findingId(namespace, code) {
  const prefix = namespace.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  return `VF-${prefix}_${code}`;
}

export class GameAdapter {
  constructor({ descriptor, gamePackage }) {
    assertDescriptor(descriptor);
    assertGamePackage(gamePackage);
    this.descriptor = structuredClone(descriptor);
    this.gamePackage = gamePackage;
    this.initialized = false;
  }

  describe() {
    return structuredClone(this.descriptor);
  }

  async initialize(context = {}) {
    if (typeof this.gamePackage.initialize === 'function') {
      await this.gamePackage.initialize(context);
    }
    this.initialized = true;
  }

  compileLevel(payload, options = {}) {
    return this.gamePackage.compileLevel(payload, options);
  }

  createSim(compiled, options = {}) {
    return this.gamePackage.createSim(compiled, options);
  }

  createRenderer(context = {}) {
    return this.gamePackage.createRenderer(context);
  }

  async assetManifest(compiled, settings = {}, context = {}) {
    const manifest = await this.gamePackage.assetManifest(compiled, settings, context);
    return normalizeAssetManifest(manifest, { adapterId: this.descriptor.id });
  }

  async validate(payload, { stage = 7, evidenceUri = 'studio/data/levels/1.json' } = {}) {
    let rawFindings;
    if (typeof this.gamePackage.validate === 'function') {
      rawFindings = await this.gamePackage.validate(payload);
    } else if (typeof this.gamePackage.validateLevel === 'function') {
      const result = await this.gamePackage.validateLevel(payload);
      rawFindings = [
        ...(result?.errors ?? []).map((finding) => ({ ...finding, severity: 'error' })),
        ...(result?.warnings ?? []).map((finding) => ({ ...finding, severity: 'warning' }))
      ];
    } else return [];
    const namespace = this.descriptor.extensionNamespaces[0] ?? this.descriptor.id;
    const codePrefix = namespace.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    return rawFindings.map((finding) => ({
      schemaVersion: '0.1.0',
      id: findingId(namespace, finding.code),
      stage,
      severity: finding.severity,
      code: `${codePrefix}_${finding.code}`,
      message: finding.message,
      evidence: [{ kind: 'artifact', uri: evidenceUri }],
      status: 'open'
    }));
  }
}

export { REQUIRED_METHODS };
