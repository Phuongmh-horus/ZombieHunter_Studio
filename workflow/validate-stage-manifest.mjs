import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workflowRoot = dirname(fileURLToPath(import.meta.url));
const schemaPath = join(workflowRoot, 'workflow-stage-manifest.schema.json');
const freezePath = resolve(workflowRoot, '..', 'contract-freeze.json');
const manifestPath = resolve(process.cwd(), process.argv[2] ?? join(workflowRoot, 'turn-gated-conduit.stage-manifest.json'));

function runAjv() {
  const args = [
    '--yes',
    '--package=ajv-cli@5.0.0',
    '--package=ajv-formats@3.0.1',
    'ajv', 'validate',
    '--spec=draft2020',
    '-c', 'ajv-formats',
    '--errors=json',
    '-s', schemaPath,
    '-d', manifestPath
  ];
  const executable = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'npx';
  const commandArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', ['npx', ...args].join(' ')]
    : args;
  return new Promise((resolvePromise, reject) => {
    const child = spawn(executable, commandArgs, { cwd: workflowRoot, windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (exitCode) => resolvePromise({ exitCode, output: output.trim() }));
  });
}

function semanticErrors(manifest, freeze) {
  const errors = [];
  const expectedStageIds = Array.from({ length: 12 }, (_, index) => index);
  const actualStageIds = manifest.stages.map((stage) => stage.id).sort((a, b) => a - b);
  if (JSON.stringify(actualStageIds) !== JSON.stringify(expectedStageIds)) {
    errors.push('stage IDs must be exactly 0 through 11 with no duplicates');
  }

  const stagesById = new Map(manifest.stages.map((stage) => [stage.id, stage]));
  const frozenContracts = new Set(freeze.schemas.map((schema) => schema.name));
  const artifactProducers = new Map();

  for (const stage of manifest.stages) {
    for (const dependency of stage.dependencies) {
      if (!stagesById.has(dependency)) errors.push(`stage ${stage.id} depends on missing stage ${dependency}`);
      if (dependency >= stage.id) errors.push(`stage ${stage.id} dependency ${dependency} must be an earlier stage`);
    }

    for (const contractRef of stage.contractRefs) {
      if (!frozenContracts.has(contractRef)) {
        errors.push(`stage ${stage.id} references unknown frozen contract ${contractRef}`);
      }
    }

    for (const output of stage.outputs) {
      if (artifactProducers.has(output.artifactId)) {
        errors.push(`artifact ${output.artifactId} has multiple producers`);
      } else {
        artifactProducers.set(output.artifactId, stage.id);
      }
      if (output.contractRef !== null && !frozenContracts.has(output.contractRef)) {
        errors.push(`output ${output.artifactId} references unknown frozen contract ${output.contractRef}`);
      }
      for (const consumer of output.consumers) {
        if (consumer.type === 'stage' && !stagesById.has(consumer.stageId)) {
          errors.push(`output ${output.artifactId} references missing consumer stage ${consumer.stageId}`);
          continue;
        }
        if (consumer.type === 'stage') {
          const consumingStage = stagesById.get(consumer.stageId);
          const consumesArtifact = consumingStage.inputs.some((input) => input.artifactId === output.artifactId
            && input.source.type === 'stage'
            && input.source.stageId === stage.id);
          if (!consumesArtifact) {
            errors.push(`declared consumer stage ${consumer.stageId} does not consume artifact ${output.artifactId} from stage ${stage.id}`);
          }
        }
      }
    }

    if (stage.id !== 10 && stage.gate.networkAcceptanceEffect === 'may-set-official-status') {
      errors.push(`stage ${stage.id} cannot have official network status authority`);
    }
    if (stage.id !== 9 && stage.gate.networkAcceptanceEffect === 'may-set-mock-pass') {
      errors.push(`stage ${stage.id} cannot have mock-pass authority`);
    }
    if (stage.id === 9 && stage.gate.networkAcceptanceEffect !== 'may-set-mock-pass') {
      errors.push('stage 9 must be limited to mock-pass authority');
    }
    if (stage.id === 10 && stage.gate.networkAcceptanceEffect !== 'may-set-official-status') {
      errors.push('stage 10 must own official network status authority');
    }
    if ([8, 9, 10].includes(stage.id) && !stage.gate.profileRequired) {
      errors.push(`stage ${stage.id} requires a versioned profile`);
    }
    if (stage.id !== 10 && stage.completionState === 'network-verified') {
      errors.push(`stage ${stage.id} cannot claim network-verified completion state before Network Proof`);
    }
  }

  for (const stage of manifest.stages) {
    for (const input of stage.inputs) {
      if (input.source.type !== 'stage') continue;
      if (input.required && !stage.dependencies.includes(input.source.stageId)) {
        errors.push(`required input ${input.artifactId} at stage ${stage.id} must declare producer stage ${input.source.stageId} as a dependency`);
      }
      const producerId = artifactProducers.get(input.artifactId);
      if (producerId === undefined) {
        errors.push(`input ${input.artifactId} at stage ${stage.id} has no producer`);
      } else if (producerId !== input.source.stageId) {
        errors.push(`input ${input.artifactId} at stage ${stage.id} names producer ${input.source.stageId}, actual producer is ${producerId}`);
      }
      const producer = stagesById.get(input.source.stageId);
      const output = producer?.outputs.find((candidate) => candidate.artifactId === input.artifactId);
      const declaresConsumer = output?.consumers.some((consumer) => consumer.type === 'stage' && consumer.stageId === stage.id);
      if (!declaresConsumer) {
        errors.push(`producer of ${input.artifactId} does not declare stage ${stage.id} as consumer`);
      }
    }
  }

  if (manifest.contractFreeze.packageVersion !== freeze.contractPackageVersion) {
    errors.push('manifest contract package version does not match contract-freeze.json');
  }
  if (manifest.contractFreeze.fingerprint !== freeze.freezeFingerprint) {
    errors.push('manifest freeze fingerprint does not match contract-freeze.json');
  }

  return errors;
}

try {
  const schemaResult = await runAjv();
  if (schemaResult.exitCode !== 0) {
    console.error(`INVALID schema: ${schemaResult.output}`);
    process.exitCode = 1;
  } else {
    const [manifest, freeze] = await Promise.all([
      readFile(manifestPath, 'utf8').then(JSON.parse),
      readFile(freezePath, 'utf8').then(JSON.parse)
    ]);
    const errors = semanticErrors(manifest, freeze);
    if (errors.length > 0) {
      console.error(`INVALID semantics:\n- ${errors.join('\n- ')}`);
      process.exitCode = 1;
    } else {
      console.log(`VALID workflow manifest: ${manifestPath}`);
    }
  }
} catch (error) {
  console.error(`INVALID manifest: ${error.message}`);
  process.exitCode = 1;
}
