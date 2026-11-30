import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { loadProjectContext, templateProjectRoot, validateDeliveryInventory } from '../project-context.mjs';

const context = await loadProjectContext();
await context.adapter.initialize({ profileId: context.config.profileId });
const inventory = await validateDeliveryInventory(context);
const findings = await context.adapter.validate(context.payload, { stage: 7, evidenceUri: context.config.payloadPath });
if (inventory.missing.length > 0 || inventory.mismatched.length > 0) {
  findings.push({
    schemaVersion: '0.1.0', id: 'VF-DELIVERY_INVENTORY_MISSING', stage: 7,
    severity: 'blocker', code: 'DELIVERY_INVENTORY_MISSING',
    message: `Required delivery inventory mismatch: ${JSON.stringify({ missing: inventory.missing, mismatched: inventory.mismatched })}`,
    evidence: [{ kind: 'artifact', uri: 'project.config.json' }], status: 'open'
  });
}
const report = {
  studioIdentity: context.studioIdentity,
  status: findings.some((finding) => ['blocker', 'error'].includes(finding.severity)) ? 'failure' : 'candidate-pass',
  descriptor: context.adapter.describe(), studioCore: context.config.studioCore,
  companionSkills: context.config.companionSkills, inventory, findings
};
const outputPath = resolve(templateProjectRoot, context.config.outputs.validationReport);
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`Validation ${report.status}: ${outputPath}`);
if (report.status === 'failure') process.exitCode = 1;
