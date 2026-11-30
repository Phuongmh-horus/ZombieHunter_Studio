import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  executeSelfCorrection,
  validateDiffBoundaries,
  validateTampering,
  classifyError,
  ERROR_CATEGORIES
} from '../src/self-correction.mjs';

const SAMPLE_TEMPLATE_CODE = `
/**
 * GameAdapter boilerplate
 */
// >>> AI_EDITABLE_START: IMPORTS
import { createRng } from './rng.mjs';
// <<< AI_EDITABLE_END: IMPORTS

export class GameAdapter {
  compileLevel(data) {
    // >>> AI_EDITABLE_START: COMPILE_LOGIC
    return { id: 1 };
    // <<< AI_EDITABLE_END: COMPILE_LOGIC
  }
}
`.trim();

test('TC-CORRECT-01: Autonomous repair succeeds within editable boundary for syntax/contract error', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'self-correct-test-'));
  try {
    const repairedCode = `
/**
 * GameAdapter boilerplate
 */
// >>> AI_EDITABLE_START: IMPORTS
import { createRng } from './rng.mjs';
import { helper } from './helper.mjs';
// <<< AI_EDITABLE_END: IMPORTS

export class GameAdapter {
  compileLevel(data) {
    // >>> AI_EDITABLE_START: COMPILE_LOGIC
    return { id: data.id || 1, valid: true };
    // <<< AI_EDITABLE_END: COMPILE_LOGIC
  }
}
`.trim();

    const finding = {
      code: 'SYNTAX_UNEXPECTED_TOKEN',
      message: 'Unexpected token at line 14'
    };

    const result = await executeSelfCorrection({
      runId: 'run-001',
      stageId: 5,
      currentAttempt: 0,
      finding,
      editableFilePath: 'GameAdapter.mjs',
      originalCode: SAMPLE_TEMPLATE_CODE,
      repairedCode,
      saveAttemptDir: tempDir
    });

    assert.equal(result.status, 'RETRY_READY');
    assert.equal(result.attempt, 1);
    assert.ok(result.patchDiff.includes('return { id: data.id || 1, valid: true };'));

    // Verify artifact saved in attempt directory
    const savedPatch = await readFile(join(tempDir, 'attempts', '1', 'patch.diff'), 'utf8');
    assert.ok(savedPatch.includes('GameAdapter.mjs'));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('TC-CORRECT-02: Diff Boundary Validator rejects modifications outside editable markers', async () => {
  // Tamper with the class definition line outside any boundary marker
  const illegalCode = `
/**
 * GameAdapter boilerplate TAMPERED
 */
// >>> AI_EDITABLE_START: IMPORTS
import { createRng } from './rng.mjs';
// <<< AI_EDITABLE_END: IMPORTS

export class GameAdapterTAMPERED {
  compileLevel(data) {
    // >>> AI_EDITABLE_START: COMPILE_LOGIC
    return { id: 1 };
    // <<< AI_EDITABLE_END: COMPILE_LOGIC
  }
}
`.trim();

  const diffCheck = validateDiffBoundaries(SAMPLE_TEMPLATE_CODE, illegalCode);
  assert.equal(diffCheck.valid, false);
  assert.equal(diffCheck.reason, 'DIFF_BOUNDARY_VIOLATION');

  const finding = { code: 'CONTRACT_MISSING_METHOD' };
  const result = await executeSelfCorrection({
    runId: 'run-002',
    stageId: 5,
    currentAttempt: 0,
    finding,
    editableFilePath: 'GameAdapter.mjs',
    originalCode: SAMPLE_TEMPLATE_CODE,
    repairedCode: illegalCode
  });

  assert.equal(result.status, 'ESCALATED');
  assert.equal(result.reason, 'DIFF_BOUNDARY_VIOLATION');
});

test('TC-CORRECT-03: Tampering detector intercepts modifications to test or frozen configuration files', () => {
  const illegalFiles = [
    'tests/GameAdapter.contract.test.mjs',
    'src/game/index.mjs'
  ];

  const check = validateTampering(illegalFiles);
  assert.equal(check.valid, false);
  assert.equal(check.reason, 'CORRECTION_TAMPERING_DETECTED');
  assert.ok(check.error.includes('tests/GameAdapter.contract.test.mjs'));

  const pkgCheck = validateTampering(['package.json']);
  assert.equal(pkgCheck.valid, false);
  assert.equal(pkgCheck.reason, 'CORRECTION_TAMPERING_DETECTED');
});

test('TC-CORRECT-04: Non-autonomous categories (BUDGET and POLICY) are immediately escalated', async () => {
  const budgetFinding = {
    code: 'BUDGET_SIZE_EXCEEDED',
    message: 'Bundle size 5.2MB exceeds budget of 3MB'
  };

  const resBudget = await executeSelfCorrection({
    runId: 'run-004',
    stageId: 7,
    currentAttempt: 0,
    finding: budgetFinding
  });

  assert.equal(resBudget.status, 'ESCALATED');
  assert.equal(resBudget.reason, 'NON_AUTONOMOUS_CATEGORY');
  assert.equal(resBudget.category, ERROR_CATEGORIES.BUDGET);

  const policyFinding = {
    code: 'POLICY_CSP_VIOLATION',
    message: 'Forbidden inline script detected'
  };

  const resPolicy = await executeSelfCorrection({
    runId: 'run-004',
    stageId: 9,
    currentAttempt: 0,
    finding: policyFinding
  });

  assert.equal(resPolicy.status, 'ESCALATED');
  assert.equal(resPolicy.reason, 'NON_AUTONOMOUS_CATEGORY');
  assert.equal(resPolicy.category, ERROR_CATEGORIES.POLICY);
});

test('TC-CORRECT-05: Gameplay divergence rooted in assumption escalates to Human review', async () => {
  const gameplayAssumptionFinding = {
    code: 'GAMEPLAY_WIN_RULE_MISMATCH',
    isAssumption: true,
    message: 'Win condition based on AI assumption differs from expected trace'
  };

  const result = await executeSelfCorrection({
    runId: 'run-005',
    stageId: 7,
    currentAttempt: 0,
    finding: gameplayAssumptionFinding
  });

  assert.equal(result.status, 'ESCALATED');
  assert.equal(result.reason, 'GAMEPLAY_ASSUMPTION_REQUIRES_HUMAN');
});

test('TC-CORRECT-06: Retry limit is strictly enforced after attempt 2', async () => {
  const finding = { code: 'SYNTAX_ERROR' };

  // Attempt 1 -> allowed (next attempt 2)
  const res1 = await executeSelfCorrection({
    runId: 'run-006',
    stageId: 5,
    currentAttempt: 1,
    finding
  });
  assert.equal(res1.status, 'RETRY_READY');
  assert.equal(res1.attempt, 2);

  // Attempt 2 -> exhausted!
  const res2 = await executeSelfCorrection({
    runId: 'run-006',
    stageId: 5,
    currentAttempt: 2,
    finding
  });
  assert.equal(res2.status, 'ESCALATED');
  assert.equal(res2.reason, 'MAX_RETRIES_EXHAUSTED');
});
