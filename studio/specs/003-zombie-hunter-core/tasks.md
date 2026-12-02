# 003 ZOMBIE HUNTER CORE - TASKS
Status legend: [x] done, [~] in progress, [ ] not started. Commit after each task.

- [x] T0 bootstrap from the template, identity zombie-hunter, core drift guard (commit 60c6cd7)
- [~] T1 spike gridless FPS on the Core, docs/CONTRACTS.md, this spec set
- [ ] T2a asset graph per prefab (extractor wrapper plus controller, clip, material, importer readers), manifest with source project and sha256
- [ ] T3 asset conversion: original, production, lite tiers with evidence against Unity
- [ ] T2b gameplay data: WWZ protobuf and PLA YAML to data/gameplay with oracles
- [ ] T5 deterministic event-queue sim, every mechanic a toggle off by default
- [ ] T4 environment (subway) and lighting
- [ ] T6 shared runtime and HUD as a studio-ui/1 document
- [ ] T7 Vietnamese studio shell and roles
- [ ] T8 scenario variants, camera, FX rules, tutorial, end card, flow
- [ ] T9 Model, Texture and Audio Labs with budget measured by real export
- [ ] T10 export of 15 networks, CLI byte parity with Budget numbers
- [ ] T11 scenarios S0 to S3 built, balanced with a human-speed bot, screenshots opened
- [ ] T12 single-file studio and preview page for file://
- [ ] T13 release gate (README and NOTES in the studio folder), full tests, Vietnamese manual, skill updates if the user agrees

Parallelism: T2b and T5 can run together after T2a and T3; at most two agents run browser or export jobs at a time.
