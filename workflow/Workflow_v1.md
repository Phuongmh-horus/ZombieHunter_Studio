# Workflow v1 — Contract-Aligned Candidate Specification

> Status: `candidate specification`
> Contract input: frozen package `0.1.0`
> Manifest interface: `workflow-stage-manifest/0.1.0`

## Purpose and boundary

Workflow v1 governs a run from authorized game inputs through feedback and
regression. Its source of executable truth is the machine-readable
[stage manifest](turn-gated-conduit.stage-manifest.json), which validates
against [its schema](workflow-stage-manifest.schema.json).

The sample manifest is a planned run for Turn-Gated Conduit. It proves only
that the plan is structurally valid. It makes no claim about implementation,
determinism, visual quality, browser smoke, official preview, or acceptance.

The workflow consumes only the frozen contracts recorded in
[contract-freeze.json](../contract-freeze.json): `ProjectEnvelope`,
`GameAdapter`, `EditorExtension`, `Simulation`, `AssetManifest`, `ExportJob`,
`ValidationFinding`, and `EvidenceManifest`. Game-owned authoring data,
gameplay rules, graph data, HUD, tutorial, and asset interpretation remain
opaque or capability-owned under the frozen contract boundary.

The manifest also carries the `Output-TemplateProject` delivery policy.
`OtherProject/StudioCore_source` is the target baseline only after G3 Human
approval. `OtherProject/SKILLs/SKILL_ToolPLA` is a required companion deliverable with
four named skills. Neither the baseline decision nor the skill package is a
frozen gameplay contract or evidence that a runtime, visual, browser, or
network gate passed.

## Run invariants

1. Each run binds to the exact package version and fingerprint in the manifest.
   A contract mismatch creates a finding; it cannot be silently patched.
2. Every stage output has a named consumer. Every input produced by a prior
   stage must name that producer and be declared as one of its consumers.
3. Evidence is append-only under
   `runs/{runId}/stages/{stageId}/attempts/{attempt}`. Resume starts from the
   last completed stage and never overwrites a prior attempt.
4. Automatic remediation uses attempt numbers `0`, `1`, and `2` only. A third
   failure, non-determinism, missing authority, gameplay/creative change,
   policy change, or contract change is escalated to a Human owner.
5. Every failure or waiver is represented by a frozen-package
   `ValidationFinding`; every run records its commands, artifacts, hashes,
   sources, tools, gaps, and status in an `EvidenceManifest`.
6. Only stage 9 may set `mock-pass`; only stage 10 may set
   `preview-pass`, `accepted`, or `rejected`, and only from official evidence.
   A mock or local profile result is never network acceptance.
7. A manifest may use `verified` only when it names hashed verification
   evidence. Pipeline completion without those records remains `candidate`.
8. Stage 10 is authorized-optional. Without explicit Human/network authority
   it is recorded as `skipped`; Feedback may continue without
   `acceptance-evidence`. Production promotion still requires both the
   foreign-shape proof and G3 Human approval.

## Stage contract

| ID | Stage | Principal outputs | Main consumers | Gate |
| --- | --- | --- | --- | --- |
| 0 | Intake | `intake-manifest` | Analyze, Extract | All authorized sources classified; provenance or finding retained. |
| 1 | Analyze | `game-analysis-pack` | Map, Human gameplay review | Conclusions have evidence or a labelled assumption. |
| 2 | Extract | `raw-extraction-pack`, `raw-asset-manifest` | Normalize | Every item extracted, excluded, or blocked. |
| 3 | Normalize | `normalized-game-pack`, `normalized-asset-manifest`, `webp-conversion-report`, `3d-asset-benchmark-report` | Map, Generate, Validate, Build | Conversion/provenance validation passes; loss requires approval. |
| 4 | Map | `mapping-manifest`, `template-integration-plan` | Generate, contract/template review | Inherited, extended, game-owned, and unsupported capabilities are classified. |
| 5 | Generate / Migrate | `generated-project-envelope`, `game-capability-package`, `skill-package-manifest` | Author, Validate, Output-TemplateProject delivery | Static and selected frozen-contract checks pass; all four required skills are inventoried. |
| 6 | Author | `authored-project-envelope`, `authoring-change-set` | Validate, Build | Save/load and traceability checks pass. |
| 7 | Validate | `validation-report`, `simulation-evidence` | Build, Feedback, Human quality review | No blocker; skill package and extension boundaries are checked; waivers are time-bounded Human decisions. |
| 8 | Build / Optimize | `export-job`, `playable-js` | Package | Deterministic build passes selected profile thresholds. |
| 9 | Package / Profile | `network-package`, `profile-check-report` | Network Proof, Feedback | Profile/mock result can reach at most `mock-pass`. |
| 10 | Network Proof | `acceptance-evidence` | Feedback, Human release decision | Authorized-optional; official evidence bound to the package hash sets official status. |
| 11 | Feedback / Regression | `regression-decision`, `contract-change-request`, `kpi-baseline-report` | Future runs, A3 review, Management KPI review | Closed issue has regression proof or an approved exception. |

Each detailed owner, input, dependency, contract reference, path template,
validation level, evidence type, retry prefix, and escalation trigger lives in
the manifest rather than being duplicated here.

### Boundary Clarification: Stage 7 (Validate) vs Stages 8–10 (Build, Package, Network Proof)
Passing Stage 7 (`validated`) verifies only local static, visual, and gameplay simulation correctness against the declared analysis pack. **Under no circumstances does Stage 7 constitute "publishing", "release", or "network acceptance".**
- **Stage 7 (`validated`):** Local validation only. Generates `validation-report.json` and `simulation-evidence.json`. Prohibits any publication claims.
- **Stage 8 (`built`):** Deterministic profile build into bundle files (`export-job.json`, `playable.js`).
- **Stage 9 (`packaged`):** Container packaging (MRAID/CSP conformance), permitted to emit at most `mock-pass`.
- **Stage 10 (`network-verified`):** Official network acceptance on target portal/device. Only Stage 10 may emit `network-verified`, `preview-pass`, or `accepted` status.

### Execution State Chain
All pipeline runs and manifest definitions must strictly adhere to the progressive execution state chain:
$$\text{generated} \longrightarrow \text{authored} \longrightarrow \text{validated} \longrightarrow \text{built} \longrightarrow \text{packaged} \longrightarrow \text{network-verified}$$

| State | Achieved at | Gate Condition | Mandatory Evidence |
| :--- | :--- | :--- | :--- |
| `generated` | Stage 5 | Project Envelope and Capability package generated according to frozen schemas. | Static schema validation report (`attempt-0/1/2`). |
| `authored` | Stage 6 | Custom gameplay logic authored, save/load and change tracking verified. | `authoring-change-set.json`. |
| `validated` | Stage 7 | Local static checks, visual smoke, and gameplay simulation pass. | `validation-report.json`, `simulation-evidence.json`. |
| `built` | Stage 8 | Bundle JavaScript built deterministically to selected network profile. | `export-job.json`, `playable.js` bundle. |
| `packaged` | Stage 9 | Size budget, CSP compliance, and MRAID conformance verified (at most `mock-pass`). | `profile-check-report.json`, `network-package.zip` / HTML. |
| `network-verified` | Stage 10 | Submitted to official portal/device receiving `preview-pass` or `accepted`. | `acceptance-evidence.json` bound to package hash. |

### Artifact Lifecycle States
All artifacts, specifications, tools, and code modules are classified into 5 standardized lifecycle states:
- `proposed`: Specification or feature exists only as design proposal without implementation.
- `implemented`: Concrete source code exists in the repository.
- `tested`: Verified by automated local unit tests and contract tests.
- `verified`: Documented with hashed verification evidence satisfying quality criteria.
- `production-ready`: Verified across target ad networks and granted G3 Human approval.

## Evidence and responsibility model

Automation may perform approved deterministic extraction, conversion,
generation, validation, build, packaging, and evidence collection. Human
responsibilities are explicit per stage in the manifest. They include source
authority, licensing, unresolved gameplay intent, lossy-quality trade-offs,
creative intent, policy/campaign data, portal/account actions, and exceptions.

### Automated Tooling in First Stages
- **Stage 1 (Analyze):** Governed by `game-analysis-pack.schema.json`. Mandates structured provenance classification (`observed`, `inferred`, `assumption`, `unknown`) and enforces `humanReviewRequired: true` whenever confidence $< 0.8$ or assumptions are present.
- **Stage 2 (Extract):** Automated via Headless Asset Extractor (`pipeline/src/cli-asset-extractor.mjs`). Scans Unity scenes and prefabs, tracks GUIDs in `.meta` files, resolves transitive dependencies, routes assets to target categories (`sprites/`, `models/`, `audio/`), detects dynamic C# code loads (`Resources.Load`), and generates `AssetManifest` and `extraction-report.json`.
- **Stage 3 (Normalize):** Automated via WebP Conversion CLI (`template-project/studio/tools/convert-webp.mjs`). Converts and scales texture assets, preserves transparency (`alphaQuality: 100`), checks budgets (default $\le 5120\text{ KB}$ per file, not binding; the gate is the final build $< 5\text{ MB}$), flags `NORMALIZE_ASSET_OVER_BUDGET` without destructive compression, and writes `webp-conversion-report.json`.
- **Stage 5 (Generate / Migrate):** Accelerated by `GameAdapterTemplate.mjs` boilerplate. Enforces 4 frozen contract methods (`compileLevel`, `createSim`, `createRenderer`, `assetManifest`) and confines AI edits strictly to boundary tokens (`// >>> AI_EDITABLE_START` / `// <<< AI_EDITABLE_END`). Governed by Diff Boundary Validator and Tamper Guard (`pipeline/src/self-correction.mjs`).
- **Stage 6 & 7 (3D Asset & Procedural Animation):** Governed by companion skill `threejs-procedural-character-anim` and verified by `3d-asset-benchmark-report.json`. Mandates 100% GLB/GLTF conversion with Draco/WebP. Strips heavy baked animation clips for rigged actors in favor of procedural IK (`BipedLegsIK`, `AimTurnFade`, `AlternatingTetrapodGait`), achieving 78.31%–85.64% verified storage reduction with runtime foot skating < 0.25 u/s.
- **Stage 7 (Validate - Gameplay Simulation):** Automated via Headless Gameplay Verification Runner (`template-project/studio/tools/verify-gameplay.mjs`). Verifies actual gameplay behavior beyond static schemas by running 6 core scenarios: `BOOT` (clean init), `INTERACTION` (deterministic reaction), `PROGRESSION` (monotonic progression), `WIN_CONDITION` (gameplay completion), `LOSE_CONDITION` (timer/fail branch), and `CTA_TRIGGER` (store redirect fired post-game). Emits `simulation-evidence.json` and step-by-step `simulation-trace.jsonl`.
- **Cross-Stage Self-Correction Loop:** Managed by `pipeline/src/self-correction.mjs`. Enforces a strict 3-attempt limit (`0`, `1`, `2`) and classifies failures into 6 categories: `SYNTAX`, `CONTRACT`, `SIM_NONDET` (auto-remediated within editable blocks), `GAMEPLAY` (auto-remediated if no spec contradiction, else escalated), `BUDGET` and `POLICY` (immediately escalated to Human review). Tampering guard blocks modifications to tests, schemas, or configs.
- **Stage 11 & Cross-Pipeline KPI Engine:** Governed by `pipeline/src/measure-kpi.mjs`. Analyzes run logs, execution attempts, findings, and artifact bundles to quantify 4 core baseline indicators: AutomationRatio (target 80%–90%), FirstPassCompileRate ($\ge 85\%$), AssetBudgetCompliance (100% $\le 5120\text{ KB}$ per asset; final build gate $< 5\text{ MB}$), and E2E Duration ($T_{\text{Stage 6 end}} - T_{\text{Stage 0 start}}$), persisting `kpi-baseline-report.json`.

The evidence levels are intentionally separate:

| Level | Produced principally by | What it can establish |
| --- | --- | --- |
| Static | stages 0–7 | schema/contract/configuration state only |
| Build | stage 8 | reproducible bundle for a selected profile |
| Runtime / flow | stages 6–7 | declared scenario and trace result |
| Visual | stage 7 | viewport screenshots and review state |
| Profile / mock | stage 9 | compatibility profile result, at most `mock-pass` |
| Network proof | stage 10 | official preview/acceptance/rejection only |

The companion skills guide generation, testing, export, and procedural
animation work. Their presence and checks can support a stage gate, but cannot
satisfy runtime/flow, visual, foreign-shape, browser, or official network
evidence on their own.

## Happy-path trace — planned, not executed

`WF-HP-001` uses the Turn-Gated Conduit plan.

1. Intake receives authorized source and design inputs, records classified
   provenance, and publishes `intake-manifest`.
2. Analyze and Extract run from that manifest; Normalize produces canonical
   data and the contract-valid asset manifest.
3. Map produces a capability mapping and TemplateProject integration plan that
   distinguish StudioCore inheritance, reviewed extensions, game-owned data,
   and unsupported items. Generate creates the project envelope, capability
   package, and four-skill inventory without inspecting opaque game payloads.
4. Author produces an auditable change set; Validate records static,
   runtime/flow, visual, and regression evidence with no unresolved blocker.
5. Build produces a deterministic `ExportJob` and bundle against a selected
   profile. Package records profile/mock evidence and may report `mock-pass`.
6. If an authorized Human runs an official route, Network Proof binds official
   evidence to the package hash. Feedback adds regressions or decision records
   without deleting any attempt evidence.

This trace is a required run shape, not a statement that these steps have run.

## Failure and escalation traces

### `WF-FP-001` — missing authority at Intake

Stage 0 discovers source material with no confirmed access or license. It
emits an `INTAKE_*` `ValidationFinding` with provenance and available evidence,
does not retry automatically, and escalates to the Project Manager/Human. No
downstream stage may consume the unavailable input as though it were present.

### `WF-FP-002` — deterministic generation failure exhausts retries and Self-Correction mechanics

Stage 5 (or any generation stage) fails a contract check or runtime test. It records a structured finding (`GENERATE_*` or `VALIDATE_*`) and attempt-0 command/artifact evidence. Automation engages the **Self-Correction Loop** (`pipeline/src/self-correction.mjs`) adhering strictly to:
1. **Attempt Bound:** Maximum 3 attempts (`0`, `1`, `2`). Any failure after attempt `2` is irrevocably marked `escalated: true` and halted.
2. **Error Classification:**
   - `SYNTAX`, `CONTRACT`, `SIM_NONDET`: Auto-remediated locally within editable blocks.
   - `GAMEPLAY`: Auto-remediated if divergence has no spec contradiction; escalated if caused by ambiguous assumptions.
   - `BUDGET`, `POLICY`: Immediately escalated to Human without wasting attempts.
3. **Diff Boundary & Tamper Guard:** Patches must only touch content between `// >>> AI_EDITABLE_START` and `// <<< AI_EDITABLE_END`. Edits modifying frozen wrapper code or attempting to edit tests/configs (`tests/*`, `package.json`, `studio.config.json`, `*.schema.json`) fail closed with `DIFF_BOUNDARY_VIOLATION` or `TAMPERING_DETECTED`.
Each attempt is stored immutably in its own attempt directory. If the scope fails after attempt `2`, a Human decides whether to change scope, mapping, or contract. Failed artifacts remain available to the reviewer.

### `WF-FP-003` — build cannot meet the selected profile

Stage 8 records measured size/performance evidence and a `BUILD_*` finding.
It may apply only profile-authorized optimization. If none meets the profile,
it escalates the quality/size trade-off rather than weakening the profile or
marking a failed artifact as packaged.

### `WF-FP-004` — official preview rejects the package

Stage 10 records the portal decision and exact package hash as
`AcceptanceEvidence`, creates a `NETWORK_*` finding, and sets the official
status to `rejected`. Feedback turns the issue into a regression or policy
decision. Neither a prior `mock-pass` nor a later local build can overwrite the
rejection evidence.

### `WF-FP-005` — Empirical Feedback Loop to upstream StudioCore

When live `HTML_ToolPLA` production exposes network discrepancies or optimizations
(e.g., CSP headers, MRAID implementations, bundle constraints), fixes are **never
applied solely to derived product instances**. In accordance with ADR-003, all
network adaptations are fed back and developed directly in `OtherProject/StudioCore_source`,
tested at the root, and propagated downstream to maintain single-source-of-truth integrity.

## Consumer contract for Pipeline v1

The Pipeline runner must reject a manifest that fails schema validation or
these semantic rules:

- stage IDs are exactly `0` through `11`, with no duplicate producer;
- every stage-produced input is linked to its producer and its producer names
  the consuming stage;
- every required stage input names its producer as a dependency, and every
  declared stage consumer actually consumes that artifact;
- every contract reference is in the frozen set;
- retries use the fixed three-attempt series and append-only evidence layout;
- stages 8–10 require a versioned profile; and
- mock authority is exclusive to stage 9 and official network authority is
  exclusive to stage 10;
- `verified` includes hashed verification evidence; and
- the StudioCore baseline, four-skill package, foreign-shape proof, and G3
  promotion boundary remain explicit.

The candidate runner lives under `../pipeline/`. It validates the manifest,
requires real handlers for required stages, limits automated attempts to
`0`, `1`, and `2`, skips stage 10 without explicit authorization, and finishes
local execution as `candidate`. The workflow manifest and runner remain
candidate/proof artifacts, not production or network-acceptance evidence.
