# 003 ZOMBIE HUNTER CORE - CONVERGE
Status: open, last updated 2026-11-30 after T0. Each line becomes PASS or FAIL with the command that proves it. Nothing here is claimed yet unless marked.

| # | Acceptance check | State |
|---|---|---|
| A1 | Two production builds of the studio are byte identical | PASS at T0 (same sha256, dist/ZombieHunter.html) |
| A2 | Shell test on the production file | PASS 22/22 at T0 |
| A3 | Core drift guard reports unexplained 0 | PASS at T0; two recorded deviations are title text only |
| A4 | A gridless first-person game runs on the Core without core edits | OPEN, T1 spike |
| A5 | Every asset has original, production and lite tiers with source-to-target hashes | OPEN |
| A6 | Each Unity comparison states the copy (PLA or WWZ) with numbers and images or video | OPEN |
| A7 | Sim digests are unchanged when all mechanics are off | OPEN |
| A8 | Four scenarios saved as variants of one base and reloaded identically | OPEN |
| A9 | All 15 profiles export, each under its limit, from file:// with zero external requests except official SDKs | OPEN |
| A10 | CLI export bytes equal the studio Budget numbers | OPEN |
| A11 | Studio is a single HTML opened from file://; save, reload, playtest, export all work | OPEN |
| A12 | Exported screenshots and videos were opened and compared with the reference HUD | OPEN |
| A13 | Vietnamese manual with real screenshots; strings test has no missing keys | OPEN |
| A14 | Release gate passes with README and NOTES in the studio folder | OPEN; fails today on the pristine template as well |

Known template failures that are not ours: 7 template tests need hash-matched upstream files (docs/CORE_BASELINE.md). They stay red and unedited.
