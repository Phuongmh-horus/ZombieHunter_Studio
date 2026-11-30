import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * Error Taxonomy & Classification
 */
export const ERROR_CATEGORIES = {
  SYNTAX: 'SYNTAX',
  CONTRACT: 'CONTRACT',
  SIM_NONDET: 'SIM_NONDET',
  GAMEPLAY: 'GAMEPLAY',
  BUDGET: 'BUDGET',
  POLICY: 'POLICY',
  UNKNOWN: 'UNKNOWN'
};

const FROZEN_PROTECTED_PATTERNS = [
  /^tests\//,
  /\/tests\//,
  /package\.json$/,
  /studio\.config\.json$/,
  /contract-freeze\.json$/,
  /\.schema\.json$/
];

/**
 * Classifies an error or validation finding into one of the 6 canonical categories.
 */
export function classifyError(findingOrError) {
  const code = (findingOrError?.code || findingOrError?.message || '').toUpperCase();
  const category = (findingOrError?.category || '').toUpperCase();

  if (category && ERROR_CATEGORIES[category]) {
    return ERROR_CATEGORIES[category];
  }
  if (code.startsWith('SYNTAX_') || code.includes('SYNTAX') || code.includes('UNEXPECTED TOKEN')) {
    return ERROR_CATEGORIES.SYNTAX;
  }
  if (code.startsWith('CONTRACT_') || code.includes('MISSING_METHOD') || code.includes('SCHEMA')) {
    return ERROR_CATEGORIES.CONTRACT;
  }
  if (code.startsWith('SIM_NONDET_') || code.includes('NONDET') || code.includes('RANDOM')) {
    return ERROR_CATEGORIES.SIM_NONDET;
  }
  if (code.startsWith('GAMEPLAY_') || code.includes('WIN_CONDITION') || code.includes('LOSE_CONDITION')) {
    return ERROR_CATEGORIES.GAMEPLAY;
  }
  if (code.startsWith('BUDGET_') || code.includes('OVER_BUDGET') || code.includes('SIZE_EXCEEDED')) {
    return ERROR_CATEGORIES.BUDGET;
  }
  if (code.startsWith('POLICY_') || code.includes('AUTH') || code.includes('LICENSE') || code.includes('CSP')) {
    return ERROR_CATEGORIES.POLICY;
  }
  return ERROR_CATEGORIES.UNKNOWN;
}

/**
 * Determines whether autonomous repair is permitted.
 */
export function canAutoRemediate(finding) {
  const category = classifyError(finding);
  if (category === ERROR_CATEGORIES.BUDGET || category === ERROR_CATEGORIES.POLICY) {
    return false;
  }
  if (category === ERROR_CATEGORIES.GAMEPLAY) {
    if (finding?.isAssumption || finding?.humanReviewRequired) {
      return false;
    }
  }
  return true;
}

/**
 * Parses editable blocks demarcated by AI_EDITABLE boundary tokens.
 */
export function parseEditableBlocks(code) {
  const startRegex = /\/\/\s*>>>\s*AI_EDITABLE_START:\s*([A-Za-z0-9_]+)/g;
  const endRegex = /\/\/\s*<<<\s*AI_EDITABLE_END:\s*([A-Za-z0-9_]+)/g;

  const starts = [];
  const ends = [];
  let match;

  while ((match = startRegex.exec(code)) !== null) {
    starts.push({ tag: match[1], index: match.index, length: match[0].length });
  }
  while ((match = endRegex.exec(code)) !== null) {
    ends.push({ tag: match[1], index: match.index, length: match[0].length });
  }

  if (starts.length !== ends.length) {
    throw new Error(`Mismatched AI_EDITABLE tags count: ${starts.length} starts vs ${ends.length} ends`);
  }

  const blocks = [];
  for (let i = 0; i < starts.length; i++) {
    if (starts[i].tag !== ends[i].tag) {
      throw new Error(`Mismatched AI_EDITABLE tag order: start '${starts[i].tag}' vs end '${ends[i].tag}'`);
    }
    if (starts[i].index >= ends[i].index) {
      throw new Error(`Malformed AI_EDITABLE block for tag '${starts[i].tag}': start is after end`);
    }
    blocks.push({
      tag: starts[i].tag,
      startIndex: starts[i].index,
      contentStart: starts[i].index + starts[i].length,
      contentEnd: ends[i].index,
      endIndex: ends[i].index + ends[i].length
    });
  }

  return blocks;
}

/**
 * Extracts non-editable parts of the code.
 */
function extractFrozenSegments(code, blocks) {
  const segments = [];
  let currentIndex = 0;

  for (const block of blocks) {
    segments.push(code.slice(currentIndex, block.contentStart));
    currentIndex = block.contentEnd;
  }
  segments.push(code.slice(currentIndex));
  return segments;
}

/**
 * Validates that all modifications between originalCode and modifiedCode
 * reside strictly within the designated AI editable blocks.
 */
export function validateDiffBoundaries(originalCode, modifiedCode) {
  try {
    const origBlocks = parseEditableBlocks(originalCode);
    const modBlocks = parseEditableBlocks(modifiedCode);

    if (origBlocks.length !== modBlocks.length) {
      return {
        valid: false,
        reason: 'DIFF_BOUNDARY_VIOLATION',
        error: `Number of editable blocks changed from ${origBlocks.length} to ${modBlocks.length}`
      };
    }

    for (let i = 0; i < origBlocks.length; i++) {
      if (origBlocks[i].tag !== modBlocks[i].tag) {
        return {
          valid: false,
          reason: 'DIFF_BOUNDARY_VIOLATION',
          error: `Block tag mismatch at index ${i}: '${origBlocks[i].tag}' vs '${modBlocks[i].tag}'`
        };
      }
    }

    const origFrozen = extractFrozenSegments(originalCode, origBlocks);
    const modFrozen = extractFrozenSegments(modifiedCode, modBlocks);

    for (let i = 0; i < origFrozen.length; i++) {
      if (origFrozen[i] !== modFrozen[i]) {
        return {
          valid: false,
          reason: 'DIFF_BOUNDARY_VIOLATION',
          error: `Unauthorized modification detected in frozen segment ${i} outside AI_EDITABLE boundaries`
        };
      }
    }

    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      reason: 'DIFF_BOUNDARY_VIOLATION',
      error: err.message
    };
  }
}

/**
 * Verifies that no protected or test files have been altered.
 */
export function validateTampering(changedFiles = []) {
  for (const file of changedFiles) {
    const normalized = file.replaceAll('\\', '/');
    for (const pattern of FROZEN_PROTECTED_PATTERNS) {
      if (pattern.test(normalized)) {
        return {
          valid: false,
          reason: 'CORRECTION_TAMPERING_DETECTED',
          file: normalized,
          error: `Tampering detected: protected file '${normalized}' cannot be modified by autonomous correction`
        };
      }
    }
  }
  return { valid: true };
}

/**
 * Generates a simple unified patch representation for audit logs.
 */
export function createPatchDiff(originalCode, modifiedCode, filePath = 'code.mjs') {
  const origLines = originalCode.split('\n');
  const modLines = modifiedCode.split('\n');
  const patchLines = [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    `@@ -1,${origLines.length} +1,${modLines.length} @@`
  ];

  let hasDiff = false;
  const max = Math.max(origLines.length, modLines.length);
  for (let i = 0; i < max; i++) {
    const o = origLines[i];
    const m = modLines[i];
    if (o !== m) {
      hasDiff = true;
      if (o !== undefined) patchLines.push(`-${o}`);
      if (m !== undefined) patchLines.push(`+${m}`);
    } else if (o !== undefined) {
      patchLines.push(` ${o}`);
    }
  }

  return hasDiff ? patchLines.join('\n') : null;
}

/**
 * Main Guarded Self-Correction Execution Function
 */
export async function executeSelfCorrection({
  runId,
  stageId,
  currentAttempt = 0,
  finding,
  editableFilePath,
  originalCode,
  repairedCode,
  changedFiles = [],
  saveAttemptDir = null
}) {
  // 1. Guard against retry exhaustion
  if (currentAttempt >= 2) {
    return {
      status: 'ESCALATED',
      reason: 'MAX_RETRIES_EXHAUSTED',
      attempt: currentAttempt,
      finding,
      message: `Stage ${stageId} exhausted maximum of 3 attempts (0, 1, 2)`
    };
  }

  // 2. Guard against test/schema tampering
  if (changedFiles.length > 0) {
    const tamperCheck = validateTampering(changedFiles);
    if (!tamperCheck.valid) {
      return {
        status: 'ESCALATED',
        reason: 'CORRECTION_TAMPERING_DETECTED',
        attempt: currentAttempt,
        details: tamperCheck,
        finding
      };
    }
  }

  // 3. Classify finding category and check remediation permissions
  const category = classifyError(finding);
  if (category === ERROR_CATEGORIES.BUDGET || category === ERROR_CATEGORIES.POLICY) {
    return {
      status: 'ESCALATED',
      reason: 'NON_AUTONOMOUS_CATEGORY',
      attempt: currentAttempt,
      category,
      finding,
      message: `Category ${category} requires human authority / decision`
    };
  }

  if (category === ERROR_CATEGORIES.GAMEPLAY && (finding.isAssumption || finding.humanReviewRequired)) {
    return {
      status: 'ESCALATED',
      reason: 'GAMEPLAY_ASSUMPTION_REQUIRES_HUMAN',
      attempt: currentAttempt,
      finding,
      message: 'Gameplay deviation rooted in assumption requires human gameplay review'
    };
  }

  // 4. Validate Diff Boundaries if repaired code is provided
  let patchDiff = null;
  if (originalCode && repairedCode) {
    const diffCheck = validateDiffBoundaries(originalCode, repairedCode);
    if (!diffCheck.valid) {
      return {
        status: 'ESCALATED',
        reason: 'DIFF_BOUNDARY_VIOLATION',
        attempt: currentAttempt,
        details: diffCheck,
        finding
      };
    }
    patchDiff = createPatchDiff(originalCode, repairedCode, editableFilePath || 'code.mjs');
  }

  const nextAttempt = currentAttempt + 1;

  // 5. Append-only artifact saving if directory provided
  if (saveAttemptDir && repairedCode) {
    const attemptFolder = join(saveAttemptDir, 'attempts', String(nextAttempt));
    await mkdir(attemptFolder, { recursive: true });
    if (patchDiff) {
      await writeFile(join(attemptFolder, 'patch.diff'), patchDiff, 'utf8');
    }
    if (editableFilePath) {
      const fileName = editableFilePath.split(/[/\\]/).pop();
      await writeFile(join(attemptFolder, fileName), repairedCode, 'utf8');
    }
  }

  return {
    status: 'RETRY_READY',
    attempt: nextAttempt,
    category,
    patchDiff,
    message: `Attempt ${currentAttempt} remediated. Ready for attempt ${nextAttempt}.`
  };
}
