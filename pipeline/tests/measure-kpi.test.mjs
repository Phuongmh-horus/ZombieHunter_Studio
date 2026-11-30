import test from 'node:test';
import assert from 'node:assert';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { measureKpi } from '../src/measure-kpi.mjs';

function createMockRunState({
  stagesCount = 6,
  escalatedStage = null,
  stage5Attempt = 0,
  stage6Attempt = 0,
  durationMinutes = 3.45
} = {}) {
  const stageHistory = {};
  const baseTime = Date.now();

  for (let i = 0; i < stagesCount; i++) {
    const isEscalated = escalatedStage === i;
    const isStage5 = i === 5;
    const isStage6 = i === 6;

    let attempts = 1;
    let attemptHistory = [
      {
        attempt: 0,
        status: 'completed',
        startedAt: new Date(baseTime + i * 30000).toISOString(),
        endedAt: new Date(baseTime + (i + 1) * 30000).toISOString()
      }
    ];

    if (isStage5 && stage5Attempt > 0) {
      attempts = stage5Attempt + 1;
      attemptHistory = [
        { attempt: 0, status: 'failed', startedAt: new Date(baseTime).toISOString(), endedAt: new Date(baseTime + 10000).toISOString() },
        { attempt: 1, status: 'completed', startedAt: new Date(baseTime + 15000).toISOString(), endedAt: new Date(baseTime + 30000).toISOString() }
      ];
    }

    if (isStage6 && stage6Attempt > 0) {
      attempts = stage6Attempt + 1;
      attemptHistory = [
        { attempt: 0, status: 'failed', startedAt: new Date(baseTime).toISOString(), endedAt: new Date(baseTime + 10000).toISOString() },
        { attempt: 1, status: 'completed', startedAt: new Date(baseTime + 15000).toISOString(), endedAt: new Date(baseTime + 30000).toISOString() }
      ];
    }

    stageHistory[i] = {
      status: 'completed',
      attempts,
      attemptHistory,
      findings: isEscalated
        ? [{ code: 'CTA_TRIGGER', message: 'CTA trigger ambiguity', humanReviewRequired: true }]
        : [],
      escalated: isEscalated
    };
  }

  return {
    runId: 'test-run-kpi-001',
    status: 'completed',
    stageHistory
  };
}

test('TC-KPI-01: AutomationRatio computes 80-90% accurately with human review escalation', async () => {
  // 6 stages total: Stage 1 requires human review on CTA trigger -> 5/6 = 83.3%
  const runState = createMockRunState({ stagesCount: 6, escalatedStage: 1 });
  const report = await measureKpi(runState, { firstNStages: 6 });

  assert.strictEqual(report.metrics.automationRatio.target, '80% - 90%');
  assert.strictEqual(report.metrics.automationRatio.measured, '83.3%');
  assert.strictEqual(report.metrics.automationRatio.status, 'PASS');
  assert.match(report.metrics.automationRatio.details, /5\/6 stages completed automatically/);
  assert.match(report.metrics.automationRatio.details, /Stage 1 required human review on CTA_TRIGGER/);
});

test('TC-KPI-01b: AutomationRatio fails when automated stages drop below 80%', async () => {
  // 6 stages total: 2 stages escalated -> 4/6 = 66.7%
  const runState = createMockRunState({ stagesCount: 6, escalatedStage: 1 });
  runState.stageHistory[2].escalated = true;
  runState.stageHistory[2].findings = [{ code: 'BUDGET_EXCEEDED', category: 'BUDGET', escalated: true }];

  const report = await measureKpi(runState, { firstNStages: 6 });
  assert.strictEqual(report.metrics.automationRatio.measured, '66.7%');
  assert.strictEqual(report.metrics.automationRatio.status, 'FAIL');
});

test('TC-KPI-02: FirstPassCompileRate calculates attempt-0 completion rate for Stages 5 and 6', async () => {
  // Both Stage 5 and 6 succeed on attempt 0 -> 100%
  const runStatePass = createMockRunState({ stagesCount: 7, stage5Attempt: 0, stage6Attempt: 0 });
  const reportPass = await measureKpi(runStatePass);

  assert.strictEqual(reportPass.metrics.firstPassCompileRate.target, '>= 85%');
  assert.strictEqual(reportPass.metrics.firstPassCompileRate.measured, '100.0%');
  assert.strictEqual(reportPass.metrics.firstPassCompileRate.status, 'PASS');
  assert.match(reportPass.metrics.firstPassCompileRate.details, /attempt 0/i);

  // Stage 5 required retry (completed on attempt 1) -> 1/2 = 50.0%
  const runStateFail = createMockRunState({ stagesCount: 7, stage5Attempt: 1, stage6Attempt: 0 });
  const reportFail = await measureKpi(runStateFail);

  assert.strictEqual(reportFail.metrics.firstPassCompileRate.measured, '50.0%');
  assert.strictEqual(reportFail.metrics.firstPassCompileRate.status, 'FAIL');
});

test('TC-KPI-03: AssetBudgetCompliance measures 100% compliance vs over-budget assets', async () => {
  const compliantAssets = [
    { id: 'hero_sprite', fileSizeBytes: 120000 },
    { id: 'bg_texture', fileSizeBytes: 350000 },
    { id: 'coin_icon', fileSizeBytes: 45000 }
  ];

  const reportPass = await measureKpi(createMockRunState(), { assets: compliantAssets, budgetKb: 512 });
  assert.strictEqual(reportPass.metrics.assetBudgetCompliance.target, '100%');
  assert.strictEqual(reportPass.metrics.assetBudgetCompliance.measured, '100.0%');
  assert.strictEqual(reportPass.metrics.assetBudgetCompliance.status, 'PASS');
  assert.strictEqual(reportPass.metrics.assetBudgetCompliance.details, '3/3 assets under 512 KB.');

  // One asset exceeds 512 KB (e.g. 600,000 bytes)
  const nonCompliantAssets = [
    { id: 'hero_sprite', fileSizeBytes: 120000 },
    { id: 'heavy_texture', fileSizeBytes: 600000 }
  ];

  const reportFail = await measureKpi(createMockRunState(), { assets: nonCompliantAssets, budgetKb: 512 });
  assert.strictEqual(reportFail.metrics.assetBudgetCompliance.measured, '50.0%');
  assert.strictEqual(reportFail.metrics.assetBudgetCompliance.status, 'FAIL');
  assert.strictEqual(reportFail.metrics.assetBudgetCompliance.details, '1/2 assets under 512 KB.');
});

test('TC-KPI-04: E2E duration calculates elapsed minutes from stage timestamps', async () => {
  const runState = createMockRunState();
  const startTime = new Date('2026-10-10T12:00:00.000Z');
  const endTime = new Date('2026-10-10T12:03:27.000Z'); // 3m 27s = 3.45 minutes

  runState.stageHistory[0].attemptHistory[0].startedAt = startTime.toISOString();
  runState.stageHistory[5].attemptHistory[0].endedAt = endTime.toISOString();

  const report = await measureKpi(runState, { firstNStages: 6 });
  assert.strictEqual(report.metrics.e2eDurationMinutes.measured, 3.45);
  assert.strictEqual(report.metrics.e2eDurationMinutes.unit, 'minutes');
});

test('TC-KPI-05: CLI and artifact persistence outputs valid kpi-baseline-report.json', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'kpi-test-'));
  try {
    const runDir = join(tempDir, 'runs', 'sample-run');
    await mkdir(runDir, { recursive: true });

    const runState = createMockRunState({ stagesCount: 7, escalatedStage: 1 });
    const runStatePath = join(runDir, 'run-state.json');
    await writeFile(runStatePath, JSON.stringify(runState, null, 2), 'utf8');

    // Create a mock webp-conversion-report in stage 3
    const stage3Dir = join(runDir, 'stages', '03-normalize', 'attempts', '00', 'artifacts');
    await mkdir(stage3Dir, { recursive: true });
    const webpReport = {
      summary: { totalConverted: 2, totalOverBudget: 0 },
      results: [
        { path: 'assets/hero.png', convertedBytes: 150000 },
        { path: 'assets/bg.png', convertedBytes: 280000 }
      ]
    };
    await writeFile(join(stage3Dir, 'webp-conversion-report.json'), JSON.stringify(webpReport, null, 2), 'utf8');

    const outReportPath = join(runDir, 'kpi-baseline-report.json');
    const measureCliPath = fileURLToPath(new URL('../src/measure-kpi.mjs', import.meta.url));

    // Run CLI
    const exitCode = await new Promise((resolvePromise) => {
      const child = spawn(process.execPath, [
        measureCliPath,
        '--run-dir', runDir,
        '--out', outReportPath
      ], { windowsHide: true });
      child.on('close', resolvePromise);
    });

    assert.strictEqual(exitCode, 0);
    assert.strictEqual(await readFile(outReportPath, 'utf8').then(() => true), true);

    const savedReport = JSON.parse(await readFile(outReportPath, 'utf8'));
    assert.strictEqual(savedReport.runId, 'test-run-kpi-001');
    assert.strictEqual(savedReport.metrics.assetBudgetCompliance.measured, '100.0%');
    assert.strictEqual(savedReport.metrics.assetBudgetCompliance.details, '2/2 assets under 5120 KB.');
    assert.strictEqual(savedReport.metrics.firstPassCompileRate.status, 'PASS');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
