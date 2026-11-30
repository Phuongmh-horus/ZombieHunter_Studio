import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const testsRoot = dirname(fileURLToPath(import.meta.url));
const workflowRoot = dirname(testsRoot);
const validator = join(workflowRoot, 'validate-stage-manifest.mjs');

function runValidator(manifestPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [validator, manifestPath], {
      cwd: workflowRoot,
      windowsHide: true
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (exitCode) => resolve({ exitCode, output: output.trim() }));
  });
}

const validManifestPath = join(workflowRoot, 'turn-gated-conduit.stage-manifest.json');
const validManifest = JSON.parse(await readFile(validManifestPath, 'utf8'));
const temporaryRoot = await mkdtemp(join(tmpdir(), 'toolpla-workflow-tests-'));

async function writeVariant(name, mutate) {
  const value = structuredClone(validManifest);
  mutate(value);
  const path = join(temporaryRoot, name);
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

const cases = [
  {
    name: 'accepts the complete Turn-Gated Conduit candidate manifest',
    file: validManifestPath,
    expectedExitCode: 0,
    expectedText: 'VALID'
  },
  {
    name: 'rejects a manifest with a missing required consumer',
    file: await writeVariant('missing-consumer.invalid.json', (value) => { value.stages[0].outputs[0].consumers = []; }),
    expectedExitCode: 1,
    expectedText: 'consumer'
  },
  {
    name: 'rejects duplicate stage identifiers',
    file: await writeVariant('duplicate-stage.invalid.json', (value) => { value.stages[1].id = 0; }),
    expectedExitCode: 1,
    expectedText: 'stage IDs must be exactly 0 through 11'
  },
  {
    name: 'rejects references outside the frozen contract set',
    file: await writeVariant('unknown-contract.invalid.json', (value) => { value.stages[0].contractRefs.push('UnknownContract'); }),
    expectedExitCode: 1,
    expectedText: 'unknown frozen contract'
  },
  {
    name: 'rejects official network status authority before Network Proof',
    file: await writeVariant('premature-network-authority.invalid.json', (value) => { value.stages[9].gate.networkAcceptanceEffect = 'may-set-official-status'; }),
    expectedExitCode: 1,
    expectedText: 'official network status authority'
  },
  {
    name: 'rejects official network status authority after Network Proof',
    file: await writeVariant('late-network-authority.invalid.json', (value) => { value.stages[11].gate.networkAcceptanceEffect = 'may-set-official-status'; }),
    expectedExitCode: 1,
    expectedText: 'official network status authority'
  },
  {
    name: 'rejects network-verified completion state before Network Proof',
    file: await writeVariant('premature-network-verified.invalid.json', (value) => { value.stages[7].completionState = 'network-verified'; }),
    expectedExitCode: 1,
    expectedText: 'network-verified'
  },
  {
    name: 'rejects a required stage input whose producer is not a dependency',
    file: await writeVariant('missing-dependency.invalid.json', (value) => { value.stages[1].dependencies = []; }),
    expectedExitCode: 1,
    expectedText: 'required input'
  },
  {
    name: 'rejects a declared stage consumer that does not consume the artifact',
    file: await writeVariant('phantom-consumer.invalid.json', (value) => {
      value.stages[0].outputs[0].consumers.push({ type: 'stage', stageId: 11 });
    }),
    expectedExitCode: 1,
    expectedText: 'does not consume'
  },
  {
    name: 'rejects verified status without verification evidence',
    file: await writeVariant('verified-without-evidence.invalid.json', (value) => { value.status = 'verified'; }),
    expectedExitCode: 1,
    expectedText: 'verificationEvidence'
  },
  {
    name: 'rejects an incomplete required companion skill package',
    file: await writeVariant('missing-required-skill.invalid.json', (value) => { value.deliveryPolicy.companionSkillPackage.skills.pop(); }),
    expectedExitCode: 1,
    expectedText: 'companionSkillPackage'
  },
  {
    name: 'rejects mock-pass authority outside Package/Profile',
    file: await writeVariant('misplaced-mock-authority.invalid.json', (value) => { value.stages[8].gate.networkAcceptanceEffect = 'may-set-mock-pass'; }),
    expectedExitCode: 1,
    expectedText: 'mock-pass authority'
  }
];

let failures = 0;
for (const testCase of cases) {
  const result = await runValidator(testCase.file);
  const passed = result.exitCode === testCase.expectedExitCode
    && result.output.toLowerCase().includes(testCase.expectedText.toLowerCase());
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${testCase.name}`);
  if (!passed) {
    failures += 1;
    console.log(`  expected exit ${testCase.expectedExitCode} containing: ${testCase.expectedText}`);
    console.log(`  actual exit ${result.exitCode}: ${result.output || '(no output)'}`);
  }
}

console.log(`${cases.length - failures}/${cases.length} workflow manifest tests passed.`);
await rm(temporaryRoot, { recursive: true, force: true });
if (failures > 0) process.exitCode = 1;
