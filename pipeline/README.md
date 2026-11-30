# Pipeline v1 candidate

This package is the strict consumer of `../workflow/` for local candidate
execution. It is a library skeleton, not a production pipeline and not network
acceptance evidence.

## Safety rules

- `ManifestLoader` runs the full Workflow v1 schema and semantic validator.
- Every required stage needs an explicit handler; missing handlers fail closed.
- Automatic remediation uses only attempts `0`, `1`, and `2`.
- Exhausted stages remain failed when a run resumes.
- Network Proof (stage 10) is skipped unless its stage ID is explicitly
  authorized by the caller.
- A successful local run finishes as `candidate`, never `verified`.

For a contract manifest, the caller must provide `options.evidenceManifest`
with the real `projectId`, `profileId`, and classified source hashes. The
runner creates `runs/{runId}/evidence-manifest.json` from that metadata and
appends generated finding IDs; it never invents a successful source, command,
or acceptance record.

Each handler must write every declared stage output through `StateManager` and
return evidence required by that stage gate:

```js
async function validate(stage, runId, attempt) {
  await stateManager.writeArtifact(runId, stage, 'validation-report', attempt, report);
  return { evidence: [{ kind: 'command-log', uri: 'logs/validate.log' }] };
}
```

The runner rejects missing output/evidence, keeps each attempt directory
append-only, records a `ValidationFinding` for every failed automatic attempt,
and resumes an interrupted stage at the next permitted attempt.

## Execution State Chain (P0.1)

The Pipeline runner enforces progressive execution states across stages:
`generated` (Stage 5) -> `authored` (Stage 6) -> `validated` (Stage 7) -> `built` (Stage 8) -> `packaged` (Stage 9) -> `network-verified` (Stage 10).
- A stage fails immediately if its prerequisite stage has not reached the expected completion state.
- Stages prior to Stage 10 are strictly prohibited from claiming `network-verified`.

## Test

From the repository root:

```powershell
npm --prefix dist/v1/pipeline test
```

The focused tests cover manifest rejection, package exports, required
output/evidence gates, three-attempt retry/resume, structured findings,
append-only artifacts, traversal rejection, persistent state, and unauthorized
Network Proof behavior.

## Headless Asset Extractor CLI (Stage 2 Automation)

Stage 2 (Extract) is powered by `src/asset-extractor.mjs` and `src/cli-asset-extractor.mjs`. It extracts only referenced assets from Unity projects via scene and prefab YAML traversal and GUID lookup in `.meta` files:

```powershell
node src/cli-asset-extractor.mjs `
  --unity-project <unity-project-dir> `
  --entry-scene <path-to-scene> `
  --entry-prefab <path-to-prefab> `
  --out-studio <path-to-studio-root> `
  --dry-run
```

Key features:
- **GUID Registry & Dependency Graph:** Traverses transitive references (Scene -> Prefab -> Material -> Texture) and avoids copying unreferenced assets.
- **Categorization:** Automatically routes assets to `studio/data/sprites/`, `models/`, or `audio/`.
- **Hybrid Escalation Detection:** Scans `.cs` scripts for `Resources.Load`, `Addressables.LoadAsset`, or `AssetBundle.Load`, setting `hasDynamicReferences: true` and flagging for human review.
- **Contract Compliant Outputs:** Generates `asset-manifest.json` strictly validating against `AssetManifest.schema.json` (0.1.0) and `extraction-report.json`.

## Self-Correction Loop & Diff Boundary Validator (P0.3)

`src/self-correction.mjs` implements an autonomous repair module designed to prevent hallucination regressions and endless retry loops:
- **Strict 3-Attempt Budget:** Limits automated corrections to attempts `0`, `1`, and `2`. When attempt `2` fails, the stage is terminated with `escalated: true`.
- **6-Category Error Classification:**
  - `SYNTAX`, `CONTRACT`, `SIM_NONDET`: Auto-remediated locally within editable blocks.
  - `GAMEPLAY`: Remediated if code divergence is localized without contradicting the analysis pack; escalated to Human if assumptions or ambiguities exist.
  - `BUDGET`, `POLICY`: Blocked from automated retry and escalated immediately to Human review.
- **Diff Boundary Validator:** Parses `// >>> AI_EDITABLE_START: <TAG>` and `// <<< AI_EDITABLE_END: <TAG>` blocks. Rejects any patch modifying code outside these markers (`DIFF_BOUNDARY_VIOLATION`).
- **Tampering Guard:** Intercepts any attempted edits targeting tests, schemas, package manifests, or engine configs (`tests/*`, `package.json`, `studio.config.json`, `*.schema.json`), failing closed with `TAMPERING_DETECTED`.
- **Unified Public API:**
  - `classifyError(error, context)`
  - `canAutoRemediate(category, attempt)`
  - `validateDiffBoundaries(originalCode, patchedCode)`
  - `validateTampering(targetPath)`
  - `createPatchDiff(originalCode, patchedCode)`
  - `executeSelfCorrection({ stage, runId, attempt, error, originalCode, patchGenerator, targetPath, spec })`

