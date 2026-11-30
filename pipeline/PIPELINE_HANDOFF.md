# Phase V1-2 Handoff — Pipeline MVP Skeleton

> Project: `Research_ToolPLA`  
> Concept: **Pipeline Core Execution Prototype**  
> Type: **Phase V1-2 Implementation Handoff**  
> Delivery: `dist/v1/pipeline`  
> Date: 2026-10-09  
> Status: `ready-for-review`

## 1. Executive Summary

This handoff delivers the **Pipeline MVP skeleton** for `Research_ToolPLA` as specified in Phase V1-2 of the `OUTPUT_V1_IMPLEMENTATION_PLAN.md`. 

The package is a minimal, executable Node.js runner that proves the operational model: reading the workflow manifest, persisting attempt and run states, applying automated retries, and writing deterministic artifacts to the file system.

## 2. Fulfillment of Phase V1-2 Requirements

| Requirement | Implementation Status | Evidence / Location |
| --- | --- | --- |
| **Manifest loading & dependency resolution** | **Implemented.** Runs the complete Workflow schema/semantic validator, extracts 12 stages, and asserts dependency completion. | `src/manifest-loader.mjs`, `src/runner.mjs` |
| **Run-state persistence & history** | **Implemented.** Persists run status/current stage plus append-only per-attempt history (`in-progress`, `interrupted`, `completed`, `failed`). | `src/state-manager.mjs` |
| **Retry and resume behavior** | **Implemented.** Preserves interrupted attempt artifacts, resumes at the next permitted attempt, and exhausts the fixed `0`, `1`, `2` series. | `src/runner.mjs` |
| **Artifact/evidence writers** | **Implemented.** Rejects path traversal and artifact overwrite; completion requires all declared outputs and required evidence. Contract manifests require caller-owned EvidenceManifest metadata and receive generated finding IDs. | `src/state-manager.mjs`, `src/runner.mjs` |
| **Deterministic tests & failure injection** | **Implemented.** Tests cover output/evidence gates, failure findings, append-only resume, traversal rejection, retry exhaustion, manifest rejection, and package exports. | `tests/`, `npm test` |
| **Headless Asset Extraction (Stage 2)** | **Implemented.** Scene/Prefab traversal, GUID lookup, transitive asset dependency resolution, dynamic C# code detection, and AssetManifest generation. | `src/asset-extractor.mjs`, `src/cli-asset-extractor.mjs`, `tests/asset-extractor.test.mjs` |
| **Execution State Chain (P0.1)** | **Implemented.** Enforces progressive transitions (`generated` -> `authored` -> `validated` -> `built` -> `packaged` -> `network-verified`) and rejects premature `network-verified`. | `src/runner.mjs`, `tests/runner.test.mjs` |
| **Self-Correction & Diff Boundary Validator (P0.3)** | **Implemented.** 3-attempt limit (`0`, `1`, `2`), 6-category error classifier, diff boundary parser (`AI_EDITABLE`), tampering detector (`tests/*`, configs), and structured repair executor. | `src/self-correction.mjs`, `tests/self-correction.test.mjs` |

## 3. Package Structure

```text
dist/v1/pipeline/
├── package.json
├── src/
│   ├── index.mjs                 # Unified public module export
│   ├── manifest-loader.mjs       # Parses turn-gated-conduit.stage-manifest.json
│   ├── state-manager.mjs         # Handles file system interactions & run-state
│   ├── runner.mjs                # Loops stages, checks dependencies, manages retries
│   ├── asset-extractor.mjs       # Headless Unity asset extractor core engine
│   ├── cli-asset-extractor.mjs   # CLI wrapper for asset extraction
│   └── self-correction.mjs       # P0.3 Self-Correction Loop & Diff Boundary Validator
└── tests/
    ├── manifest-loader.test.mjs
    ├── state-manager.test.mjs
    ├── runner.test.mjs           # Simulates a full run with a transient failure
    ├── asset-extractor.test.mjs  # Unit tests for Stage 2 asset extraction
    └── self-correction.test.mjs  # Unit tests covering TC-CORRECT-01 through 06
```

## 4. Verification Instructions for the Reviewing Agent

To review and evaluate this delivery, please perform the following steps:

1. **Navigate to the pipeline directory:**
   ```bash
   cd D:\Horus\Projects\Research_ToolPLA\dist\v1\pipeline
   ```

2. **Execute the test suite:**
   ```bash
   npm test
   ```
   **Expected Output:** All 6 tests pass. The logs show stage 1 retrying,
   stage 10 being skipped without authorization, missing handlers failing
   closed, and exhausted retry stopping after attempt `2`.

3. **Code Audit:**
   - Verify that `StateManager` correctly uses the `pathTemplate` mechanism without hardcoding semantic game logic.
   - Verify that `PipelineRunner` cleanly delegates file writing to `StateManager` and only focuses on control flow.

## 5. Known Limitations / Next Steps

- This MVP uses explicit in-memory handlers. Required stages without a handler
  fail; they are never simulated as successful.
- Local completion is recorded as `candidate`, not `verified`.
- Stage 10 requires explicit caller authorization. This skeleton does not
  perform portal/account actions or create official acceptance evidence.
- The runner emits a `ValidationFinding` for every failed attempt and appends
  those IDs to its run EvidenceManifest. Real callers still own the truthful
  `projectId`, `profileId`, source hashes, command evidence, and acceptance
  evidence supplied to that manifest.
- Resume works by `runId`; a user-facing CLI still needs to expose it.

## 6. Handoff Decision

The next agent should review the codebase and the test outputs. If accepted, implementation may proceed to **Phase V1-3 (TemplateProject frame)**.
