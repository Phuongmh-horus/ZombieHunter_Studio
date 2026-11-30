# Validation Matrix v1

> Applies to Workflow v1 and its machine-readable stage manifest.
> This matrix is a test plan and evidence contract; no row claims an executed
> gameplay, browser, visual, preview, or network result.

| ID | Subject | Check | Required evidence | Pass condition | Consumer |
| --- | --- | --- | --- | --- | --- |
| `WF-SCHEMA-001` | Stage manifest | Draft 2020-12 schema validation | validator command output | Manifest conforms to `workflow-stage-manifest/0.1.0`. | Pipeline runner |
| `WF-FREEZE-002` | Contract binding | Version, fingerprint, and referenced contracts | `contract-freeze.json`, validator output | Exactly matches frozen `0.1.0` set. | A3/A5, runner |
| `WF-GRAPH-003` | Artifact flow | IDs, producer/input linkage, required dependency, named consumer | validator output | All 12 stages are unique; graph linkage is bidirectionally consistent. | Runner, A7 |
| `WF-RETRY-004` | Retry/resume | Attempts and persistence templates | manifest inspection, validator output | Attempts are 0–2 and evidence remains append-only by stage and attempt. | Runner |
| `WF-STATUS-005` | Evidence boundary | Mock versus official status authority | validator output | Stage 9 has at most `mock-pass`; stage 10 alone may set official status. | Package, Network Proof |
| `WF-HP-006` | Happy path | Documented planned trace | [Workflow v1](Workflow_v1.md) | One end-to-end planned trace identifies outputs, gates, and evidence boundaries. | A7 |
| `WF-FP-007` | Failure handling | Missing authority, exhausted retry, profile failure, rejection | [Workflow v1](Workflow_v1.md) | Each trace identifies finding prefix, retained evidence, owner, and escalation. | A2, A7 |
| `WF-CROSSREF-008` | Documentation | Links and local references | Markdown-link audit | Linked files exist and commands identify their working directory. | Consumers |
| `WF-DELIVERY-009` | Output-TemplateProject | StudioCore baseline, integration plan, and four-skill companion package | manifest plus generated inventories | Baseline remains post-G3 target; all required skills are present and traceable. | TemplateProject implementer, A7 |
| `WF-PROMOTION-010` | Production promotion | Foreign-shape proof and G3 approval | proof evidence plus Human decision | Neither skill checks nor local candidate execution can promote production. | A6, A7, Human/PM |
| `WF-OPTIONAL-011` | Network Proof | Explicit stage-10 authorization | run state and authority evidence | Unauthorized runs record stage 10 as skipped; no official status is emitted. | Runner, Human network operator |
| `WF-VERIFY-012` | Verified status | Hashed verification evidence | `verificationEvidence` entries | Empty evidence cannot accompany `verified`. | A7, Human/PM |
| `STAGE-02-EXTRACT` | Asset Extractor | Headless scene/prefab dependency extraction & GUID resolution | `asset-manifest.json`, `extraction-report.json` | Passes `AssetManifest.schema.json`; emits `UNRESOLVED_DEPENDENCY` on missing assets; flags dynamic code. | Runner, Stage 3 |
| `STAGE-03-WEBP` | WebP Normalization | WebP batch conversion, alpha retention, budget threshold | `webp-conversion-report.json` | WebP generated; alpha channel intact; budget $\le 5120\text{ KB}$ per file (not binding) or emits `NORMALIZE_ASSET_OVER_BUDGET`; final playable build $< 5\text{ MB}$ (`BUDGET_EXCEEDED` otherwise). | Runner, Stage 4/7 |
| `WF-BOUND-013` | Stage 7–10 boundary | Stage 7 local validation vs Stage 8–10 publication authority | validator output, runner test | Stage 7 cannot claim release or publication; network authority is exclusive to Stage 10. | Runner, Quality/Release |
| `WF-STATE-014` | Execution State Chain | Progressive states `generated` -> `authored` -> `validated` -> `built` -> `packaged` -> `network-verified` | run state, runner test | Each stage satisfies prerequisite completion state before proceeding. | Runner, StateManager |
| `STAGE-01-ANALYSIS` | Game Analysis Contract | `game-analysis-pack.schema.json` conformance and provenance | `game-analysis-pack.json`, validator output | Schema valid; assumptions or confidence $< 0.8$ enforce `humanReviewRequired: true`. | Runner, Stage 4/5, Human Review |
| `STAGE-05-ADAPTER` | GameAdapter Template | Boilerplate implementation, contract methods, AI boundary tokens | contract test output (`GameAdapterTemplate.contract.test.mjs`) | Passes 4 contract tests; implements required methods; boundary tokens balanced. | Runner, Code Generation Agent |
| `STAGE-06-3D-BENCH` | 3D Asset & Procedural Anim | GLB/Draco compression, procedural gait IK, foot skating threshold | `3d-asset-benchmark-report.json`, benchmark test | Storage reduction $\ge 60\%$ (measured $>80\%$), foot skating $< 0.25\text{ u/s}$, FPS $\ge 59$. | Runner, Stage 7 |
| `STAGE-07-GAMEPLAY` | Gameplay Simulation Runner | Headless execution of 6 core gameplay scenarios | `simulation-evidence.json`, `simulation-trace.jsonl` | 6/6 scenarios PASS (BOOT, INTERACTION, PROGRESSION, WIN_CONDITION, LOSE_CONDITION, CTA_TRIGGER); verdict PASS. | Runner, Stage 8, Quality/Human Review |
| `VAL-PIPE-DIFF-BOUNDARY` | Diff Boundary & Tamper Guard | Edits restricted to `AI_EDITABLE` blocks; test/config tampering blocked | patch diff verification, validator output | Frozen code unchanged byte-for-byte; file tampering (tests/config/schemas) blocked closed. | Self-Correction Agent, Runner |
| `VAL-PIPE-SELF-CORRECTION` | Self-Correction Loop | Strict 3-attempt limit (0, 1, 2) and 6 error classification classes | `self-correction-report.json`, run state attempt history | Auto-remediates SYNTAX, CONTRACT, SIM_NONDET; escalates BUDGET and POLICY immediately; fails closed after attempt 2. | Runner, Self-Correction Agent, Human Review |

## Required commands

Run these from the repository root:

```powershell
node dist/v1/workflow/validate-stage-manifest.mjs
node dist/v1/workflow/tests/run-tests.mjs
npm --prefix dist/v1/pipeline test
node --test dist/v1/template-project/tests/GameAdapterTemplate.contract.test.mjs
node --test dist/v1/template-project/tests/gameplay-verification.test.mjs
node dist/v1/template-project/studio/tools/verify-gameplay.mjs --adapter dist/v1/template-project/studio/src/shared/GameAdapterTemplate.mjs --analysis dist/v1/workflow/game-analysis-pack.sample.json --outDir dist/v1/template-project/build/pipeline-runs/runs/sample-gameplay/stages/07-validate/attempts/0
git diff --check -- dist/v1/workflow
```

The focused test suite includes one positive plan and negative cases for graph
linkage, frozen contracts, misplaced mock/official authority, empty verified
evidence, and an incomplete required skill package.

## Evidence status after this delivery

| Area | Status | Evidence boundary |
| --- | --- | --- |
| Manifest schema and semantic rules | locally verified | Validator plus focused tests only |
| Turn-Gated Conduit plan | planned | Structurally valid input, not executed |
| Pipeline state/retry implementation | locally verified candidate behavior | Runner tests cover strict handlers, three attempts, optional Network Proof, and non-verified completion |
| Output-TemplateProject delivery policy | locally verified | Schema/manifest require StudioCore target, four skills, foreign-shape proof, and G3 approval |
| Execution State Chain & Stage Boundaries | locally verified | Manifest and Runner enforce progressive states (`generated` -> `authored` -> `validated` -> `built` -> `packaged` -> `network-verified`) |
| Game Analysis Contract & Template Boilerplate | locally verified | `game-analysis-pack.schema.json` validated; `GameAdapterTemplate.mjs` passes 100% contract tests |
| Self-Correction & Diff Boundary Validator | locally verified | `self-correction.mjs` passes 6/6 test cases covering 6 error classes, diff boundaries, tampering guard, and 3-attempt limit |
| Gameplay Verification Runner (Stage 7) | locally verified | `verify-gameplay.mjs` passes 6/6 unit tests and generates compliant `simulation-evidence.json` and `simulation-trace.jsonl` |
| Runtime/determinism/visual | locally verified (simulation) | Deterministic headless simulation verified; visual rendering requires foreign-shape proof execution |
| Browser/network preview/acceptance | not tested | Requires authorized official route |
