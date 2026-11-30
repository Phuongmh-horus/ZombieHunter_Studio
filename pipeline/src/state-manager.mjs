import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

function now() {
  return new Date().toISOString();
}

export class StateManager {
  constructor(baseDir, manifest) {
    this.baseDir = resolve(baseDir);
    this.manifest = manifest;
  }

  assertRunId(runId) {
    if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId)) {
      throw new Error('runId must use only letters, numbers, hyphens, and underscores');
    }
  }

  resolveInsideBase(...segments) {
    const resolved = resolve(this.baseDir, ...segments);
    const relativePath = relative(this.baseDir, resolved);
    if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || resolve(relativePath) === resolved) {
      throw new Error(`Resolved path escapes pipeline base directory: ${resolved}`);
    }
    return resolved;
  }

  resolveTemplate(template, runId, attempt = 0, stage = null) {
    this.assertRunId(runId);
    let resolvedTemplate = template
      .replaceAll('{runId}', runId)
      .replaceAll('{attempt}', String(attempt).padStart(2, '0'));
    if (stage) {
      const stageFolderName = `${String(stage.id).padStart(2, '0')}-${stage.key}`;
      resolvedTemplate = resolvedTemplate.replaceAll('{stageId}', stageFolderName);
    }
    return this.resolveInsideBase(resolvedTemplate);
  }

  getRunStatePath(runId) {
    this.assertRunId(runId);
    return this.resolveInsideBase('runs', runId, 'run-state.json');
  }

  getEvidenceManifestPath(runId) {
    this.assertRunId(runId);
    return this.resolveInsideBase('runs', runId, 'evidence-manifest.json');
  }

  getAttemptRoot(runId, stage, attempt) {
    this.assertRunId(runId);
    return this.resolveInsideBase(
      'runs',
      runId,
      'stages',
      `${String(stage.id).padStart(2, '0')}-${stage.key}`,
      'attempts',
      String(attempt).padStart(2, '0')
    );
  }

  createStageState() {
    return { status: 'pending', attempts: 0, attemptHistory: [], findings: [] };
  }

  normaliseState(state) {
    state.status ??= 'planned';
    state.currentStageId ??= null;
    state.stageHistory ??= {};
    for (const stage of this.manifest.stages) {
      state.stageHistory[stage.id] = { ...this.createStageState(), ...state.stageHistory[stage.id] };
      state.stageHistory[stage.id].attemptHistory ??= [];
      state.stageHistory[stage.id].findings ??= [];
    }
    return state;
  }

  async initRun(runId) {
    const statePath = this.getRunStatePath(runId);
    if (existsSync(statePath)) {
      return this.normaliseState(JSON.parse(await readFile(statePath, 'utf8')));
    }

    const initialState = {
      runId,
      manifestId: this.manifest.manifestId,
      status: 'planned',
      currentStageId: null,
      stageHistory: {}
    };
    for (const stage of this.manifest.stages) {
      initialState.stageHistory[stage.id] = this.createStageState();
    }
    await mkdir(dirname(statePath), { recursive: true });
    await this.saveRunState(runId, initialState);
    return initialState;
  }

  async saveRunState(runId, state) {
    const statePath = this.getRunStatePath(runId);
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(statePath, JSON.stringify(this.normaliseState(state), null, 2), 'utf8');
  }

  async updateRunState(runId, update) {
    const state = await this.initRun(runId);
    Object.assign(state, update);
    await this.saveRunState(runId, state);
    return state;
  }

  async updateStageState(runId, stageId, updateObj) {
    const state = await this.initRun(runId);
    state.stageHistory[stageId] = { ...this.createStageState(), ...state.stageHistory[stageId], ...updateObj };
    await this.saveRunState(runId, state);
    return state;
  }

  async initEvidenceManifest(runId, metadata) {
    const requiredFields = ['projectId', 'profileId', 'sources'];
    for (const field of requiredFields) {
      if (metadata?.[field] == null || (Array.isArray(metadata[field]) && metadata[field].length === 0)) {
        throw new Error(`EvidenceManifest metadata requires ${field}`);
      }
    }
    const manifestPath = this.getEvidenceManifestPath(runId);
    if (existsSync(manifestPath)) {
      return JSON.parse(await readFile(manifestPath, 'utf8'));
    }
    const evidenceManifest = {
      schemaVersion: '0.1.0',
      runId,
      projectId: metadata.projectId,
      profileId: metadata.profileId,
      sources: metadata.sources,
      tools: metadata.tools ?? [],
      commands: metadata.commands ?? [],
      artifacts: metadata.artifacts ?? [],
      acceptanceStatus: metadata.acceptanceStatus ?? 'not-tested',
      knownGaps: metadata.knownGaps ?? [],
      validationFindingIds: []
    };
    await mkdir(dirname(manifestPath), { recursive: true });
    await writeFile(manifestPath, JSON.stringify(evidenceManifest, null, 2), { encoding: 'utf8', flag: 'wx' });
    return evidenceManifest;
  }

  async appendFindingToEvidenceManifest(runId, findingId) {
    const manifestPath = this.getEvidenceManifestPath(runId);
    if (!existsSync(manifestPath)) {
      return;
    }
    const evidenceManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    evidenceManifest.validationFindingIds ??= [];
    if (!evidenceManifest.validationFindingIds.includes(findingId)) {
      evidenceManifest.validationFindingIds.push(findingId);
      await writeFile(manifestPath, JSON.stringify(evidenceManifest, null, 2), 'utf8');
    }
  }

  async beginAttempt(runId, stage, attempt) {
    const state = await this.initRun(runId);
    const stageState = state.stageHistory[stage.id];
    for (const entry of stageState.attemptHistory) {
      if (entry.status === 'in-progress') {
        entry.status = 'interrupted';
        entry.endedAt = now();
        entry.error = 'Run resumed before this attempt completed';
      }
    }
    stageState.attemptHistory.push({ attempt, status: 'in-progress', startedAt: now() });
    stageState.status = 'in-progress';
    stageState.attempts = Math.max(stageState.attempts, attempt + 1);
    state.status = 'in-progress';
    state.currentStageId = stage.id;
    await this.saveRunState(runId, state);
    return state;
  }

  async finishAttempt(runId, stageId, attempt, update) {
    const state = await this.initRun(runId);
    const entry = state.stageHistory[stageId].attemptHistory.find((item) => item.attempt === attempt && item.status === 'in-progress');
    if (!entry) {
      throw new Error(`No in-progress attempt ${attempt} exists for stage ${stageId}`);
    }
    Object.assign(entry, update, { endedAt: now() });
    Object.assign(state.stageHistory[stageId], update);
    await this.saveRunState(runId, state);
    return state;
  }

  getArtifactPath(runId, stage, artifactId, attempt) {
    const outputConfig = stage.outputs?.find((output) => output.artifactId === artifactId);
    if (!outputConfig) {
      throw new Error(`Artifact ${artifactId} not found in stage ${stage.id} outputs`);
    }
    return this.resolveTemplate(outputConfig.pathTemplate, runId, attempt, stage);
  }

  async writeArtifact(runId, stage, artifactId, attempt, data) {
    const filePath = this.getArtifactPath(runId, stage, artifactId, attempt);
    await mkdir(dirname(filePath), { recursive: true });
    const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    try {
      await writeFile(filePath, content, { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') {
        throw new Error(`Artifact already exists and evidence is append-only: ${filePath}`);
      }
      throw error;
    }
    return filePath;
  }

  async collectStageArtifacts(runId, stage, attempt) {
    const artifacts = [];
    for (const output of stage.outputs ?? []) {
      const filePath = this.getArtifactPath(runId, stage, output.artifactId, attempt);
      try {
        await access(filePath);
        const content = await readFile(filePath);
        artifacts.push({ artifactId: output.artifactId, path: filePath, sha256: createHash('sha256').update(content).digest('hex') });
      } catch {
        throw new Error(`Stage ${stage.id} is missing required output ${output.artifactId} for attempt ${attempt}`);
      }
    }
    return artifacts;
  }

  async writeFailureFinding(runId, stage, attempt, error, finalFailure) {
    const attemptRoot = this.getAttemptRoot(runId, stage, attempt);
    const logPath = join(attemptRoot, 'logs', 'failure.log');
    await mkdir(dirname(logPath), { recursive: true });
    await writeFile(logPath, `${error.message}\n`, { encoding: 'utf8', flag: 'a' });
    const logContent = await readFile(logPath);
    const prefix = (stage.retry?.findingCodePrefix ?? `STAGE_${stage.id}_`).replace(/[^A-Z0-9_]/g, '');
    const finding = {
      schemaVersion: '0.1.0',
      id: `VF-${prefix}ATTEMPT_${attempt}`,
      stage: stage.id,
      severity: finalFailure ? 'blocker' : 'error',
      code: `${prefix}FAILED`,
      message: error.message,
      evidence: [{ kind: 'command-log', uri: logPath, sha256: createHash('sha256').update(logContent).digest('hex') }],
      status: finalFailure ? 'escalated' : 'open'
    };
    if (stage.retry?.automaticAllowed) {
      finding.retry = { attempt, maxAutomaticAttempts: 3 };
    }
    const findingPath = join(attemptRoot, 'findings', `${finding.id}.json`);
    await mkdir(dirname(findingPath), { recursive: true });
    await writeFile(findingPath, JSON.stringify(finding, null, 2), { encoding: 'utf8', flag: 'wx' });
    const state = await this.initRun(runId);
    state.stageHistory[stage.id].findings.push({ id: finding.id, path: findingPath, status: finding.status });
    await this.saveRunState(runId, state);
    await this.appendFindingToEvidenceManifest(runId, finding.id);
    return finding;
  }
}
