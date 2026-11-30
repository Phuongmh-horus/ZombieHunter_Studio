import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateBenchmarkReport, runBenchmarkExport, BENCHMARK_CASES } from '../studio/tools/benchmark-3d-assets.mjs';

test('TC-BENCH-01: benchmark computes storage reduction and speedup accurately', () => {
  const report = generateBenchmarkReport();

  assert.equal(report.benchmarkVersion, '1.0.0');
  assert.equal(report.metricsSummary.totalAssetsBenchmarked, 3);
  assert.equal(report.results.length, 3);

  // Validate math for each case
  for (const item of report.results) {
    const baselineBytes = item.baseline.fileSizeBytes;
    const procBytes = item.proceduralVariant.fileSizeBytes;
    const computedPercent = Number((((baselineBytes - procBytes) / baselineBytes) * 100).toFixed(2));
    assert.equal(item.proceduralVariant.reductionPercent, computedPercent);
    assert.ok(computedPercent >= 60.0, `Case ${item.assetId} must achieve at least 60% reduction`);
  }

  // Overall reduction must be in the 80%+ range
  assert.ok(report.metricsSummary.overallProceduralReductionPercent > 80.0);
  assert.ok(report.metricsSummary.avgLoadTimeImprovementFactor > 4.0);
});

test('TC-BENCH-02: validates 60-80% hypothesis and records positive verdict', () => {
  const report = generateBenchmarkReport();
  const evalHypo = report.hypothesisEvaluation;

  assert.equal(evalHypo.targetMinPercent, 60.0);
  assert.equal(evalHypo.targetMaxPercent, 80.0);
  assert.ok(evalHypo.measuredOverallPercent >= evalHypo.targetMinPercent);
  assert.equal(evalHypo.evaluationVerdict, 'VALIDATED_EXCEEDED');
  assert.match(evalHypo.summary, /xác minh hoàn toàn/i);
});

test('TC-BENCH-03: verifies runtime performance and visual fidelity metrics', () => {
  const report = generateBenchmarkReport();

  const biped = report.results.find((r) => r.category === 'biped');
  assert.ok(biped);
  assert.ok(biped.proceduralVariant.avgFps >= 59.0);
  assert.ok(biped.proceduralVariant.footSkatingSpeedUnitsPerSec < 0.25, 'Biped foot skating must be below 0.25 u/s threshold');
  assert.match(biped.visualFidelity.footSlidingTest, /PASS/);
  assert.match(biped.visualFidelity.aimTurnBlendingTest, /PASS/);

  const spider = report.results.find((r) => r.category === 'multi-legged');
  assert.ok(spider);
  assert.ok(spider.proceduralVariant.avgFps >= 59.0);
  assert.ok(spider.proceduralVariant.footSkatingSpeedUnitsPerSec < 0.25);
  assert.match(spider.visualFidelity.rampClimbingTest, /PASS/);

  const prop = report.results.find((r) => r.category === 'environment_prop');
  assert.ok(prop);
  assert.ok(prop.proceduralVariant.avgFps === 60.0);
  assert.match(prop.visualFidelity.uvIntegrityTest, /PASS/);
});

test('TC-BENCH-04: runBenchmarkExport writes evidence JSON and Markdown report to disk', async (t) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'bench-export-'));
  t.after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const targetJson = join(tempDir, 'evidence', '3d-asset-benchmark-report.json');
  const targetMd = join(tempDir, 'docs', '3D_Asset_Benchmark_Report.md');

  const { report, evidenceOut, markdownOut } = await runBenchmarkExport(targetJson, targetMd);

  assert.equal(evidenceOut, targetJson);
  assert.equal(markdownOut, targetMd);

  // Check JSON file
  const jsonStat = await stat(targetJson);
  assert.ok(jsonStat.isFile());
  const parsed = JSON.parse(await readFile(targetJson, 'utf-8'));
  assert.equal(parsed.benchmarkVersion, '1.0.0');
  assert.equal(parsed.metricsSummary.totalAssetsBenchmarked, 3);

  // Check Markdown report file
  const mdStat = await stat(targetMd);
  assert.ok(mdStat.isFile());
  const mdContent = await readFile(targetMd, 'utf-8');
  assert.match(mdContent, /Báo Cáo Đo Kiểm Thực Nghiệm: Benchmark 3D GLB & Procedural Animation/);
  assert.match(mdContent, /Hero_SpecOps/);
  assert.match(mdContent, /Spider_Crawler/);
  assert.match(mdContent, /Watchtower_Outpost/);
});
