import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm, readFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import {
  runGameplayVerification,
  SCENARIO_IDS
} from '../studio/tools/verify-gameplay.mjs';
import { GameAdapter as GameAdapterTemplate } from '../studio/src/shared/GameAdapterTemplate.mjs';
import { templateProjectRoot } from '../src/project-context.mjs';

const execFileAsync = promisify(execFile);

test('P0.4 Gameplay Verification Runner Suite', async (t) => {
  const adapterPath = resolve(templateProjectRoot, 'studio/src/shared/GameAdapterTemplate.mjs');
  const analysisPath = [
    resolve(templateProjectRoot, '../workflow/game-analysis-pack.sample.json'),
    resolve(process.cwd(), 'dist/v1/workflow/game-analysis-pack.sample.json')
  ].find((p) => existsSync(p)) || resolve(templateProjectRoot, '../workflow/game-analysis-pack.sample.json');
  const testOutDir = resolve(templateProjectRoot, 'build/pipeline-runs/runs/test-gameplay-verify');

  t.afterEach(async () => {
    try {
      await rm(testOutDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  await t.test('TC-VERIFY-01: runGameplayVerification passes all 6 scenarios with GameAdapterTemplate', async () => {
    const result = await runGameplayVerification({
      adapterPath,
      analysisPath,
      outDir: testOutDir
    });

    assert.equal(result.evidence.verdict, 'PASS');
    assert.equal(result.evidence.passedScenarios, 6);
    assert.equal(result.evidence.failedScenarios, 0);
    assert.equal(result.evidence.scenarios.length, 6);

    const scenarioIds = result.evidence.scenarios.map((s) => s.id);
    assert.deepEqual(scenarioIds, [
      SCENARIO_IDS.BOOT,
      SCENARIO_IDS.INTERACTION,
      SCENARIO_IDS.PROGRESSION,
      SCENARIO_IDS.WIN_CONDITION,
      SCENARIO_IDS.LOSE_CONDITION,
      SCENARIO_IDS.CTA_TRIGGER
    ]);

    for (const scenario of result.evidence.scenarios) {
      assert.equal(scenario.status, 'PASS', `Scenario ${scenario.id} should pass`);
    }

    // Verify files on disk
    const evidencePath = join(testOutDir, 'simulation-evidence.json');
    const tracePath = join(testOutDir, 'simulation-trace.jsonl');

    await access(evidencePath);
    await access(tracePath);

    const diskEvidence = JSON.parse(await readFile(evidencePath, 'utf8'));
    assert.equal(diskEvidence.verdict, 'PASS');

    const traceContent = await readFile(tracePath, 'utf8');
    const traceLines = traceContent.trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(traceLines.length >= 6, 'Should record at least one trace per scenario');
    assert.ok(traceLines[0].scenarioId);
    assert.ok(traceLines[0].timestamp);
  });

  await t.test('TC-VERIFY-02: runGameplayVerification detects broken Win Condition and returns FAIL', async () => {
    // Create broken adapter that never completes win condition
    class BrokenWinAdapter extends GameAdapterTemplate {
      createSim(config) {
        const sim = super.createSim(config);
        const originalGetState = sim.getState.bind(sim);
        sim.getState = function () {
          const s = originalGetState();
          return { ...s, isWon: false };
        };
        return sim;
      }
    }

    const mockAdapter = new BrokenWinAdapter();
    const result = await runGameplayVerification({
      adapterInstance: mockAdapter,
      analysisPath,
      outDir: testOutDir
    });

    assert.equal(result.evidence.verdict, 'FAIL');
    assert.ok(result.evidence.failedScenarios > 0);

    const winScenario = result.evidence.scenarios.find((s) => s.id === SCENARIO_IDS.WIN_CONDITION);
    assert.ok(winScenario);
    assert.equal(winScenario.status, 'FAIL');
    assert.match(winScenario.error, /Expected isWon === true/);
  });

  await t.test('TC-VERIFY-03: runGameplayVerification detects broken Lose Condition and returns FAIL', async () => {
    // Create broken adapter that never expires timer / loses
    class BrokenLoseAdapter extends GameAdapterTemplate {
      createSim(config) {
        const sim = super.createSim(config);
        const originalGetState = sim.getState.bind(sim);
        sim.getState = function () {
          const s = originalGetState();
          return { ...s, isLost: false, timeRemaining: 999 };
        };
        return sim;
      }
    }

    const mockAdapter = new BrokenLoseAdapter();
    const result = await runGameplayVerification({
      adapterInstance: mockAdapter,
      analysisPath,
      outDir: testOutDir
    });

    assert.equal(result.evidence.verdict, 'FAIL');
    const loseScenario = result.evidence.scenarios.find((s) => s.id === SCENARIO_IDS.LOSE_CONDITION);
    assert.ok(loseScenario);
    assert.equal(loseScenario.status, 'FAIL');
    assert.match(loseScenario.error, /Expected isLost === true/);
  });

  await t.test('TC-VERIFY-04: CLI execution flags (--adapter, --analysis, --outDir) produce valid artifacts', async () => {
    const scriptPath = resolve(templateProjectRoot, 'studio/tools/verify-gameplay.mjs');
    const cliOutDir = resolve(templateProjectRoot, 'build/pipeline-runs/runs/test-cli-verify');

    try {
      const { stdout, stderr } = await execFileAsync(process.execPath, [
        scriptPath,
        '--adapter', adapterPath,
        '--analysis', analysisPath,
        '--outDir', cliOutDir
      ]);

      assert.ok(stdout.includes('[GameplayVerification] VERDICT: PASS'));

      const evidencePath = join(cliOutDir, 'simulation-evidence.json');
      const tracePath = join(cliOutDir, 'simulation-trace.jsonl');

      await access(evidencePath);
      await access(tracePath);

      const evidence = JSON.parse(await readFile(evidencePath, 'utf8'));
      assert.equal(evidence.verdict, 'PASS');
      assert.equal(evidence.passedScenarios, 6);
    } finally {
      await rm(cliOutDir, { recursive: true, force: true });
    }
  });

  await t.test('TC-VERIFY-05: Missing adapter or analysis throws meaningful error', async () => {
    await assert.rejects(
      async () => {
        await runGameplayVerification({
          adapterInstance: {}, // invalid adapter missing compileLevel / createSim
          analysisPath,
          outDir: testOutDir
        });
      },
      /Adapter must implement compileLevel and createSim/
    );
  });
});
