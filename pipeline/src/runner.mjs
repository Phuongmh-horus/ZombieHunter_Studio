function requiredEvidenceMissing(stage, artifacts, evidence) {
  const kinds = new Set([
    ...(artifacts.length > 0 ? ['artifact'] : []),
    ...evidence.map((item) => item.kind)
  ]);
  return (stage.gate?.requiredEvidenceKinds ?? []).filter((kind) => !kinds.has(kind));
}

const STAGE_EXECUTION_STATE_MAP = {
  5: 'generated',
  6: 'authored',
  7: 'validated',
  8: 'built',
  9: 'packaged',
  10: 'network-verified'
};

const EXECUTION_STATE_PREREQUISITES = {
  6: { stageId: 5, expectedState: 'generated' },
  7: { stageId: 6, expectedState: 'authored' },
  8: { stageId: 7, expectedState: 'validated' },
  9: { stageId: 8, expectedState: 'built' },
  10: { stageId: 9, expectedState: 'packaged' }
};

export class PipelineRunner {
  /**
   * Handlers return `{ evidence?: Array<{kind: string, uri: string, sha256?: string}> }`.
   * Required output files are written through StateManager before returning.
   */
  constructor(manifest, stateManager, handlers = {}, options = {}) {
    this.manifest = manifest;
    this.stateManager = stateManager;
    this.handlers = handlers;
    this.authorizedStageIds = new Set(options.authorizedStageIds ?? []);
    this.evidenceManifest = options.evidenceManifest;
  }

  attemptLimit(stage) {
    return stage.retry?.automaticAllowed ? stage.retry.maxAutomaticAttempts : 1;
  }

  async failAttempt(runId, stage, attempt, error, finalFailure) {
    await this.stateManager.finishAttempt(runId, stage.id, attempt, {
      status: 'failed',
      error: error.message
    });
    await this.stateManager.writeFailureFinding(runId, stage, attempt, error, finalFailure);
    if (finalFailure) {
      return this.stateManager.updateRunState(runId, { status: 'failed', currentStageId: stage.id });
    }
    return this.stateManager.initRun(runId);
  }

  async run(runId) {
    if (this.manifest.evidenceContracts) {
      await this.stateManager.initEvidenceManifest(runId, this.evidenceManifest);
    }
    let state = await this.stateManager.initRun(runId);
    const stages = [...this.manifest.stages].sort((a, b) => a.id - b.id);

    for (const stage of stages) {
      let stageState = state.stageHistory[stage.id];
      const isAuthorizedOptional = this.manifest.runPolicy?.authorizedOptionalStageIds?.includes(stage.id);

      if (stageState.status === 'completed') {
        console.log(`[Run: ${runId}] Skipping Stage ${stage.id} (${stage.name}) - already completed`);
        continue;
      }
      if (isAuthorizedOptional && !this.authorizedStageIds.has(stage.id)) {
        state = await this.stateManager.updateStageState(runId, stage.id, {
          status: 'skipped',
          reason: 'not-authorized'
        });
        console.log(`[Run: ${runId}] Skipping Stage ${stage.id} (${stage.name}) - explicit authorization required`);
        continue;
      }

      for (const dependencyId of stage.dependencies ?? []) {
        if (state.stageHistory[dependencyId]?.status !== 'completed') {
          await this.stateManager.updateRunState(runId, { status: 'failed', currentStageId: stage.id });
          throw new Error(`Stage ${stage.id} cannot run because dependency ${dependencyId} is not completed.`);
        }
      }

      const prereq = EXECUTION_STATE_PREREQUISITES[stage.id];
      if (prereq && state.stageHistory[prereq.stageId]?.status === 'completed') {
        const priorStage = state.stageHistory[prereq.stageId];
        if (priorStage.completionState && priorStage.completionState !== prereq.expectedState) {
          await this.stateManager.updateRunState(runId, { status: 'failed', currentStageId: stage.id });
          throw new Error(`Stage ${stage.id} cannot run: prerequisite stage ${prereq.stageId} reached state '${priorStage.completionState}', expected '${prereq.expectedState}'`);
        }
      }

      const limit = this.attemptLimit(stage);
      let attempt = stageState.attempts ?? 0;
      if (attempt >= limit) {
        state = await this.stateManager.updateStageState(runId, stage.id, { status: 'failed' });
        await this.stateManager.updateRunState(runId, { status: 'failed', currentStageId: stage.id });
        throw new Error(`Pipeline halted at Stage ${stage.id}: exhausted ${limit} attempts`);
      }

      while (attempt < limit) {
        state = await this.stateManager.beginAttempt(runId, stage, attempt);
        console.log(`[Run: ${runId}] Starting Stage ${stage.id} (${stage.name}) attempt ${attempt}`);
        try {
          const handler = this.handlers[stage.id];
          if (!handler) {
            throw new Error(`Pipeline halted at Stage ${stage.id}: no handler configured`);
          }
          const result = (await handler(stage, runId, attempt)) ?? {};
          const artifacts = await this.stateManager.collectStageArtifacts(runId, stage, attempt);
          const evidence = result.evidence ?? [];
          const missingEvidence = requiredEvidenceMissing(stage, artifacts, evidence);
          if (missingEvidence.length > 0) {
            throw new Error(`Stage ${stage.id} is missing required evidence: ${missingEvidence.join(', ')}`);
          }

          const completionState = stage.completionState ?? STAGE_EXECUTION_STATE_MAP[stage.id];
          if (stage.id !== 10 && completionState === 'network-verified') {
            throw new Error(`Stage ${stage.id} cannot claim completionState 'network-verified'. Only Stage 10 may set network-verified.`);
          }

          state = await this.stateManager.finishAttempt(runId, stage.id, attempt, {
            status: 'completed',
            artifacts,
            evidence,
            ...(completionState ? { completionState } : {})
          });
          console.log(`[Run: ${runId}] Stage ${stage.id} completed on attempt ${attempt}`);
          break;
        } catch (error) {
          const finalFailure = attempt + 1 >= limit;
          console.error(`[Run: ${runId}] Stage ${stage.id} failed on attempt ${attempt}: ${error.message}`);
          state = await this.failAttempt(runId, stage, attempt, error, finalFailure);
          if (finalFailure) {
            throw new Error(`Pipeline halted at Stage ${stage.id} after ${attempt + 1} attempts: ${error.message}`);
          }
          attempt += 1;
          console.log(`  -> Retrying Stage ${stage.id} (next attempt: ${attempt})`);
        }
      }
    }

    state = await this.stateManager.updateRunState(runId, { status: 'candidate', currentStageId: null });
    console.log(`[Run: ${runId}] Pipeline execution finished successfully.`);
    return state;
  }
}
