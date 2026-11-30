# v1-candidate Authorization and Contract Freeze

> Decision date: 2026-10-09  
> Authority: Project Manager / Human-delegated approval  
> Decision: `authorized`  
> Scope: `D:\Horus\Projects\Research_ToolPLA\dist\v1`

## Authorized scope

Implementation of `v1-candidate` may begin in this delivery folder for:

- Workflow v1 alignment and machine-readable stage manifest;
- Pipeline MVP skeleton, run state, retry/resume, findings, and evidence output;
- TemplateProject v1 candidate frame and its contract tests; and
- Turn-Gated Conduit foreign-shape proof.

This authorization is for candidate/proof work only. It does not authorize a
production framework, TemplateProject promotion, browser/network acceptance,
campaign delivery, or a release tag.

## Frozen contract input

- Contract package version: `0.1.0`
- JSON Schema dialect: Draft 2020-12
- Freeze fingerprint: `c2fd080a457e8bd1a76f7dd56da0fa6e9aac908b401445b6484ff51d323ff07f`
- Source repository HEAD at authorization: `6fd49132f5b6afb1f9ebbb27f9343580b8b45729`
- Source state: dirty; this decision deliberately uses the file hashes below,
  not a Git tag, as the immutable contract identity.

| Contract | Schema `$id` | SHA-256 |
| --- | --- | --- |
| ProjectEnvelope | `https://research-toolpla.local/contracts/project-envelope/0.1.0` | `74546e325cab85c44d64325d2754bb8136d9e4c50e8da229e7d730748312dfa8` |
| GameAdapter | `https://research-toolpla.local/contracts/game-adapter/0.1.0` | `e32f4f1f09b58c7f39c49c9b117ee9db8bc39dc855668a4cd6fefda7be00bdbb` |
| EditorExtension | `https://research-toolpla.local/contracts/editor-extension/0.1.0` | `fa41f712475c701b632ec17502ab12d0a40ca564a92220cb6a8fdf583c48ac07` |
| Simulation | `https://research-toolpla.local/contracts/simulation/0.1.0` | `bc899c859691b0b307839e996f76e65b4abe94c11d9e4222d2992ffa55b388c4` |
| AssetManifest | `https://research-toolpla.local/contracts/asset-manifest/0.1.0` | `08ad8dc1c4239862be23c622482e32ee6cfa3e1611ebaa0d5faf784e0ee7319f` |
| ExportJob | `https://research-toolpla.local/contracts/export-job/0.1.0` | `88dc9d7a9879790679f87cdf1cde771bab2b361752de419fca0bce871328e7a7` |
| ValidationFinding | `https://research-toolpla.local/contracts/validation-finding/0.1.0` | `ef85bc6fa38d52a4f7452083db9bee2af699b3c8b346f4f078c5e1b7398b0c7f` |
| EvidenceManifest | `https://research-toolpla.local/contracts/evidence-manifest/0.1.0` | `c72d9c2a830645d27073e4990210b6833d871d20f93e21b7ad23733ac15888f4` |

## Verification at freeze

- `node _Docs/Research/Contracts/run-schema-validation.mjs`: `17/17` pass.
- CP1-06 final independent review: `pass-with-conditions`.
- Contract behavior remains static/schema validated only. The A6 proof must
  establish runtime/determinism/visual evidence and must retain the distinction
  from network acceptance.

## Change control

Any change to a frozen schema, its `$id`, `schemaVersion`, or the behavior it
defines is outside this authorization. The implementer must record a
`ValidationFinding`, obtain an A3 decision record, issue a new contract
fingerprint, and request PM re-authorization before consuming the change.

The known P2 full-fast result (`62/77`) remains visible and non-blocking for
candidate work; it is not evidence of full-suite, browser, or network success.

## Governing evidence

- `_Docs/Research/AgentExecution/HandOff/CP1-06_Final_Review_2026-10-09.md`
- `_Docs/Research/Contracts/Contract_Test_Matrix.md`
- `_Docs/Research/Contracts/decisions/ADR-001-opaque-game-payload-and-version-policy.md`
- `_Docs/Research/Contracts/decisions/ADR-002-simulation-stepping-and-logical-assets.md`
