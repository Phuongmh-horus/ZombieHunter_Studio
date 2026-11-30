#!/usr/bin/env node
import { existsSync, readdirSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Searches for artifact files matching a filename in a run directory.
 */
function findArtifacts(dir, fileName) {
  const found = [];
  if (!existsSync(dir)) return found;

  function walk(current) {
    try {
      const entries = readdirSync(current, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(current, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && entry.name === fileName) {
          found.push(fullPath);
        }
      }
    } catch {
      // ignore unreadable dirs
    }
  }

  walk(dir);
  return found;
}

/**
 * Parses and evaluates the 4 core pipeline KPIs from a run state and its artifacts.
 *
 * @param {string|Object} input - Path to run-state.json, run directory, or in-memory runState object.
 * @param {Object} [options]
 * @param {string} [options.runDir] - Root directory of the run for finding artifacts.
 * @param {string} [options.outputPath] - Path to write kpi-baseline-report.json.
 * @param {number} [options.budgetKb=5120] - Maximum asset budget in KB.
 * @param {Array<Object>} [options.assets] - Explicit list of assets to check budget compliance.
 * @param {number} [options.firstNStages] - Limit automation ratio calculation to the first N stages (e.g. 6).
 * @param {number} [options.durationMinutes] - Override duration in minutes if timestamps are unavailable.
 * @returns {Promise<Object>} The KPI baseline report.
 */
export async function measureKpi(input, options = {}) {
  let runState = null;
  let resolvedRunDir = options.runDir ? resolve(options.runDir) : null;

  if (typeof input === 'string') {
    const inputPath = resolve(input);
    if (existsSync(inputPath)) {
      try {
        const content = await readFile(inputPath, 'utf8');
        const parsed = JSON.parse(content);
        if (parsed.stageHistory) {
          runState = parsed;
          if (!resolvedRunDir) {
            resolvedRunDir = dirname(inputPath);
          }
        }
      } catch {
        // Not a direct JSON file, might be a directory
      }

      if (!runState) {
        // Check if inputPath is a directory containing run-state.json
        const candidateState = join(inputPath, 'run-state.json');
        if (existsSync(candidateState)) {
          runState = JSON.parse(await readFile(candidateState, 'utf8'));
          resolvedRunDir = inputPath;
        }
      }
    }
  } else if (input && typeof input === 'object') {
    runState = input;
  }

  if (!runState && options.runState) {
    runState = options.runState;
  }

  if (!runState) {
    throw new Error('measureKpi: Invalid input. A valid runState object or path to run-state.json is required.');
  }

  const runId = runState.runId || options.runId || 'unknown-run';
  const stageHistory = runState.stageHistory || {};

  // -------------------------------------------------------------
  // 1. AutomationRatio
  // AutomationRatio = (Stages completed automatically without Human Escalate / Total stages run) * 100%
  // -------------------------------------------------------------
  const stageIds = Object.keys(stageHistory)
    .map(Number)
    .sort((a, b) => a - b);

  let evaluatedStages = stageIds.filter((id) => {
    const stage = stageHistory[id];
    return stage && stage.status && stage.status !== 'pending' && stage.status !== 'skipped';
  });

  if (typeof options.firstNStages === 'number' && options.firstNStages > 0) {
    evaluatedStages = evaluatedStages.filter((id) => id < options.firstNStages);
  }

  let autoCompletedCount = 0;
  const escalationNotes = [];

  for (const id of evaluatedStages) {
    const stage = stageHistory[id];
    let isEscalated = Boolean(stage.escalated || stage.humanReviewRequired);
    let escalationReason = stage.escalationReason || stage.error || null;

    if (Array.isArray(stage.findings)) {
      for (const finding of stage.findings) {
        if (
          finding.escalated ||
          finding.humanReviewRequired ||
          finding.category === 'POLICY' ||
          finding.category === 'BUDGET' ||
          finding.status === 'escalated'
        ) {
          isEscalated = true;
          if (!escalationReason) {
            escalationReason = finding.code || finding.message || finding.trigger || null;
          }
        } else if (isEscalated && !escalationReason) {
          escalationReason = finding.code || finding.message || finding.trigger || null;
        }
      }
    }

    if (!isEscalated && stage.status === 'completed') {
      autoCompletedCount++;
    } else if (isEscalated) {
      const reason = escalationReason || 'human intervention';
      escalationNotes.push(`Stage ${id} required human review on ${reason}.`);
    }
  }

  const totalRanStages = evaluatedStages.length;
  const automationPercent = totalRanStages > 0 ? (autoCompletedCount / totalRanStages) * 100 : 100;
  const automationStatus = automationPercent >= 80 ? 'PASS' : 'FAIL';
  let automationDetails = `${autoCompletedCount}/${totalRanStages} stages completed automatically`;
  if (escalationNotes.length > 0) {
    automationDetails += `; ${escalationNotes.join(' ')}`;
  } else {
    automationDetails += '.';
  }

  // -------------------------------------------------------------
  // 2. FirstPassCompileRate
  // FirstPassCompileRate = (Stages 5 & 6 completed at Attempt 0 / Total runs of Stages 5 & 6) * 100%
  // -------------------------------------------------------------
  const compileStageIds = [5, 6];
  let ranCompileCount = 0;
  let firstPassCount = 0;
  const compileNotes = [];

  for (const id of compileStageIds) {
    const stage = stageHistory[id];
    if (stage && stage.status && stage.status !== 'pending' && stage.status !== 'skipped') {
      ranCompileCount++;
      const attemptsCount = stage.attempts ?? stage.attemptHistory?.length ?? 1;
      const attempt0 = stage.attemptHistory?.[0];
      const isAttempt0Success =
        stage.status === 'completed' &&
        (attemptsCount === 1 || attempt0?.status === 'completed') &&
        attempt0?.status !== 'failed';

      if (isAttempt0Success) {
        firstPassCount++;
      } else {
        compileNotes.push(`Stage ${id} required retry or failed at attempt 0`);
      }
    }
  }

  const firstPassPercent = ranCompileCount > 0 ? (firstPassCount / ranCompileCount) * 100 : 100;
  const firstPassStatus = firstPassPercent >= 85 ? 'PASS' : 'FAIL';
  let firstPassDetails = '';
  if (ranCompileCount === 0) {
    firstPassDetails = 'Stages 5 & 6 not executed in this run.';
  } else if (firstPassCount === ranCompileCount) {
    firstPassDetails = 'GameAdapter generated and passed schema check at attempt 0.';
  } else {
    firstPassDetails = `${firstPassCount}/${ranCompileCount} stages passed on attempt 0 (${compileNotes.join('; ')}).`;
  }

  // -------------------------------------------------------------
  // 3. AssetBudgetCompliance
  // AssetBudgetComplianceRate = (Assets after normalization <= 5120 KB / Total assets in build) * 100%
  // -------------------------------------------------------------
  const budgetKb = options.budgetKb ?? 5120;
  const budgetBytes = budgetKb * 1024;
  let assetList = [];

  if (Array.isArray(options.assets) && options.assets.length > 0) {
    assetList = options.assets;
  } else if (resolvedRunDir) {
    // Attempt to locate webp-conversion-report.json or asset-manifest.json
    const webpReports = findArtifacts(resolvedRunDir, 'webp-conversion-report.json');
    if (webpReports.length > 0) {
      try {
        const webpData = JSON.parse(await readFile(webpReports[0], 'utf8'));
        if (Array.isArray(webpData.results)) {
          assetList = webpData.results.map((r) => ({
            id: r.assetId || r.path,
            fileSizeBytes: r.convertedBytes ?? r.originalBytes ?? 0
          }));
        }
      } catch {
        // ignore
      }
    }

    if (assetList.length === 0) {
      const manifestFiles = findArtifacts(resolvedRunDir, 'asset-manifest.json');
      for (const mf of manifestFiles) {
        try {
          const mfData = JSON.parse(await readFile(mf, 'utf8'));
          const items = Array.isArray(mfData) ? mfData : (mfData.assets || []);
          if (items.length > 0) {
            assetList = items.map((a) => ({
              id: a.id || a.path || a.name,
              fileSizeBytes: a.fileSizeBytes ?? a.bytes ?? a.size ?? 0
            }));
            break;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  let compliantAssetCount = 0;
  let overBudgetAssetCount = 0;

  for (const asset of assetList) {
    const size = asset.fileSizeBytes ?? asset.size ?? asset.bytes ?? 0;
    if (size <= budgetBytes) {
      compliantAssetCount++;
    } else {
      overBudgetAssetCount++;
    }
  }

  const totalAssets = assetList.length;
  const assetCompliancePercent = totalAssets > 0 ? (compliantAssetCount / totalAssets) * 100 : 100;
  const assetComplianceStatus = assetCompliancePercent === 100 ? 'PASS' : 'FAIL';
  const assetComplianceDetails = totalAssets > 0
    ? `${compliantAssetCount}/${totalAssets} assets under ${budgetKb} KB.`
    : `All evaluated assets within budget (0 assets evaluated).`;

  // -------------------------------------------------------------
  // 4. E2E_Duration_Minutes
  // E2E_Duration_Minutes = T_hoàn thành Stage 6 - T_bắt đầu Stage 0
  // -------------------------------------------------------------
  let e2eDurationMinutes = 0;
  if (typeof options.durationMinutes === 'number') {
    e2eDurationMinutes = options.durationMinutes;
  } else {
    const stage0 = stageHistory[0];
    const targetEndStageId = stageHistory[6] ? 6 : (evaluatedStages[evaluatedStages.length - 1] ?? 0);
    const endStage = stageHistory[targetEndStageId];

    const stage0Start = stage0?.attemptHistory?.[0]?.startedAt;
    const endStageEnd = endStage?.attemptHistory?.slice(-1)[0]?.endedAt;

    if (stage0Start && endStageEnd) {
      const diffMs = new Date(endStageEnd).getTime() - new Date(stage0Start).getTime();
      if (!Number.isNaN(diffMs) && diffMs >= 0) {
        e2eDurationMinutes = Math.round((diffMs / 60000) * 100) / 100;
      }
    } else {
      let earliestStart = null;
      let latestEnd = null;

      for (const id of evaluatedStages) {
        const stage = stageHistory[id];
        if (Array.isArray(stage.attemptHistory)) {
          for (const attempt of stage.attemptHistory) {
            if (attempt.startedAt) {
              const startMs = new Date(attempt.startedAt).getTime();
              if (!Number.isNaN(startMs) && (earliestStart === null || startMs < earliestStart)) {
                earliestStart = startMs;
              }
            }
            if (attempt.endedAt) {
              const endMs = new Date(attempt.endedAt).getTime();
              if (!Number.isNaN(endMs) && (latestEnd === null || endMs > latestEnd)) {
                latestEnd = endMs;
              }
            }
          }
        }
      }

      if (earliestStart !== null && latestEnd !== null && latestEnd >= earliestStart) {
        const diffMs = latestEnd - earliestStart;
        e2eDurationMinutes = Math.round((diffMs / 60000) * 100) / 100;
      }
    }
  }

  const report = {
    runId,
    evaluatedAt: new Date().toISOString(),
    metrics: {
      automationRatio: {
        target: '80% - 90%',
        measured: `${automationPercent.toFixed(1)}%`,
        status: automationStatus,
        details: automationDetails
      },
      firstPassCompileRate: {
        target: '>= 85%',
        measured: `${firstPassPercent.toFixed(1)}%`,
        status: firstPassStatus,
        details: firstPassDetails
      },
      assetBudgetCompliance: {
        target: '100%',
        measured: `${assetCompliancePercent.toFixed(1)}%`,
        status: assetComplianceStatus,
        details: assetComplianceDetails
      },
      e2eDurationMinutes: {
        measured: e2eDurationMinutes,
        unit: 'minutes'
      }
    }
  };

  if (options.outputPath) {
    const outPath = resolve(options.outputPath);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(report, null, 2), 'utf8');
  }

  return report;
}

/**
 * CLI Argument Parser
 */
function parseCliArgs(args) {
  const options = {
    runDir: null,
    runState: null,
    out: null,
    budgetKb: 5120,
    help: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--run-dir') {
      options.runDir = args[++i];
    } else if (arg === '--run-state') {
      options.runState = args[++i];
    } else if (arg === '--out' || arg === '-o') {
      options.out = args[++i];
    } else if (arg === '--budget-kb') {
      options.budgetKb = Number(args[++i]) || 5120;
    }
  }

  return options;
}

function printCliUsage() {
  console.log(`ToolPLA Pipeline KPI Engine v1
Usage:
  node dist/v1/pipeline/src/measure-kpi.mjs [options]

Options:
  --run-dir <dir>       Path to pipeline run directory (e.g. build/pipeline-runs/runs/run-01)
  --run-state <file>    Path to run-state.json file
  --out, -o <file>      Output path for kpi-baseline-report.json
  --budget-kb <number>  Maximum asset budget in KB (default: 5120)
  --help, -h            Show this help message
`);
}

/**
 * CLI Execution Handler
 */
export async function runCli(argv = process.argv.slice(2)) {
  const options = parseCliArgs(argv);

  if (options.help) {
    printCliUsage();
    return { exitCode: 0 };
  }

  const targetInput = options.runState || options.runDir;
  if (!targetInput) {
    console.error('Error: Either --run-state or --run-dir is required.');
    printCliUsage();
    return { exitCode: 1 };
  }

  try {
    const report = await measureKpi(targetInput, {
      runDir: options.runDir,
      budgetKb: options.budgetKb,
      outputPath: options.out
    });

    console.log(`[KPI Engine] Evaluated Run: ${report.runId}`);
    console.log(`  - Automation Ratio:         ${report.metrics.automationRatio.measured} [${report.metrics.automationRatio.status}] (${report.metrics.automationRatio.details})`);
    console.log(`  - First Pass Compile Rate:  ${report.metrics.firstPassCompileRate.measured} [${report.metrics.firstPassCompileRate.status}] (${report.metrics.firstPassCompileRate.details})`);
    console.log(`  - Asset Budget Compliance:  ${report.metrics.assetBudgetCompliance.measured} [${report.metrics.assetBudgetCompliance.status}] (${report.metrics.assetBudgetCompliance.details})`);
    console.log(`  - E2E Duration:             ${report.metrics.e2eDurationMinutes.measured} ${report.metrics.e2eDurationMinutes.unit}`);

    if (options.out) {
      console.log(`[KPI Engine] Report saved to: ${resolve(options.out)}`);
    }

    return { exitCode: 0, report };
  } catch (err) {
    console.error(`[KPI Engine Error]: ${err.message}`);
    return { exitCode: 1, error: err };
  }
}

// Auto-run when executed directly from command line
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? resolve(process.argv[1]) : null;

if (invokedFile && currentFile.toLowerCase() === invokedFile.toLowerCase()) {
  const { exitCode } = await runCli(process.argv.slice(2));
  process.exitCode = exitCode ?? 0;
}
