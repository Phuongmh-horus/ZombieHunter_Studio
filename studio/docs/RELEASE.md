> Carried over from the reference build (Gold Grinder Studio). The mechanisms described here are generic; numbers and examples that mention stages, machines or the sim come from that reference game.

# Release - Template Project

Owner: D1 (feature 012, `specs/012-qa-release/`). Code: `tools/release.mjs`; test: `tools/tests/release_test.mjs`. Written 2026-10-05.
This file says how a release is cut, what each step proves, and which statements about verification must travel with it. Every number below comes from a command that was run on this tree that day.

## 1. What a release is

`node tools/release.mjs all` builds the folder `release/`, which mirrors the delivery folder `D:\Projects\GoldGrinder\Tools\TemplateProject\`:

```
release/
  TemplateProject.html        the tool (copy of the verified production build)
  README.md                     the Vietnamese manual (repo README.md)
  MANIFEST.json                 every file: bytes, sha256; tool versions; date; which checks ran
  docs/                         every doc of docs/ (not docs/briefs/) + docs/img/
  samples/
    stage_01_generic.html ...   stages 1 5 10 20 30 40 50 60 70 75 on the generic profile
    networks_stage1.zip         stage 1 on the 15 profiles (one folder each; zip profiles carry the network's own zip) + README.txt + SIZES.md
    SIZES.md                    measured size table, facebook_html levers
  source/TemplateProject_source.zip   deterministic source package
```

Limits the tool enforces (`LIMITS` in `tools/release.mjs`): tool <= 8,000,000 B; every file <= 20,000,000 B (the delivery bridge takes 20 MB per file); samples <= 60,000,000 B in total; a zip that would pass 17,000,000 B is split in parts.
The transfer to the Windows machine is not done by the script (`device_stage_files` / `device_commit_files` of the session, `expectedMtimeMs` set); after it, compare `sha256sum` of the files on the device with `MANIFEST.json`.

## 2. Commands

| command | what it does | proves |
|---|---|---|
| `node tools/release.mjs check [--strict] [--json]` | scans the tree that would ship; prints files and bytes by directory, the largest files, "specs complete n/m" and the board mismatches; exit 1 on a violation (`--strict`: warnings count too) | AC6 |
| `node tools/release.mjs build [--no-install]` | two production builds (`build/build.mjs`), sha256 equal, size <= 8 MB; installs `dist/TemplateProject.html` (atomic rename; `--no-install` leaves it in `scratch/release/build_a/`) | AC1, AC3 |
| `node tools/release.mjs stage` | copies the HTML, `README.md`, `docs/` into `release/` | |
| `node tools/release.mjs samples [--stages 1,5,..]` | exports through the real exporter functions: generic profile for the 10 stages (each `report.ok`), stage 1 on 15 profiles into `networks_stage1.zip`, exports stage 1 twice and compares, writes `SIZES.md` (with the exporter's own size loop on, as in the Publish dialog; the lever table of `facebook_html` is measured with `options.fit = 'off'` so that each row is exactly the levers it names); checks the totals | AC2, AC3 |
| `node tools/release.mjs source` | deterministic source zip, built twice and compared, <= 20 MB | AC7 |
| `node tools/release.mjs proof [--reuse-node-modules] [--keep] [--dist file]` | unzips the source zip into a fresh directory, `npm ci`, builds, compares sha256 with `dist/TemplateProject.html` | AC7 |
| `node tools/release.mjs manifest` | writes `release/MANIFEST.json` (and fails when a required file is missing or a file is over 20 MB) | |
| `node tools/release.mjs all [--strict] [--no-install] [--reuse-node-modules] [--skip proof,samples]` | check, build, stage, samples, source, proof, manifest in this order; stops at the first failure; prints the time of every step | |

`--out <dir>` redirects `release/` (debug runs: `--out scratch/release/out_dbg --no-install` never touches `dist/` or `release/`). Records of the last run of each step are written to `scratch/release/{build,source,proof,samples}.json` (not shipped) and summarised in `MANIFEST.json`, section `verification`.

Run the heavy steps through the box's queue: `tools/heavy.sh node tools/release.mjs all` (the samples step runs the exporter on 25 files, about 30 s of CPU; `proof` runs `npm ci`).

## 3. What the tree check enforces (`check`, shared with `source`)

- **Allow-list**: only `build data docs pipeline specs src tools` and `package.json package-lock.json README.md NOTES.md` ship. `node_modules dist scratch release` are ignored at the top level; anything else at the top level is a violation ("outside-layout").
- **Excluded from the zip**, never a violation: `docs/briefs/` (instructions of the build agents) and `tools/test_runtime/bundle.js` (a generated test bundle, 1.8 MB), and any directory called `node_modules`, `.cache`, `.git`, `.studio`.
- **Forbidden anywhere in the shipping tree** (violation): `*.jks`, `*.keystore`, `google-services.json`, `GoogleService-Info.plist`, `.env*`, key material (`*.p12 *.pfx *.pem *.key`, ssh keys), `*.log`, temp / backup files (`*.tmp *.bak *.orig *.rej *.swp *.pid`, names ending in `~`), OS metadata (`.DS_Store`, `Thumbs.db`); symbolic links; file names that are not portable to Windows (forbidden characters, trailing dot or space, > 200 characters, names that differ only by case); a file over 20 MB.
- **Warnings**: features without `spec / plan / tasks / converge` (feature 004 has `*_models` and `*_media` variants and counts as complete when both exist), board rows missing from `specs/README.md`, and **generated data that depends on the sim and was not regenerated** (`generated-data`): `data/adpreset.json` that is a placeholder or older than the newest file of `src/shared/sim` (W1, `docs/AD_PACING.md` section 6), `data/analysis/corpus.json` flagged `provisional` or older than the sim (AN, `docs/ANALYSIS.md` section 6). `--strict` turns every warning into a violation: use it for the delivery.

## 4. How bytes stay identical

- **Zip**: names sorted, DOS mtime fixed to 2000-01-01 00:00:00, one deflate level (fflate level 9), media (png, webp, mp3, zip, ...) stored, no extra fields, no zip comment: the zip is a pure function of the file contents. The test builds it twice and compares.
- **Tool**: `build/build.mjs` is deterministic (no timestamps, no absolute paths): two builds give the same sha256. Node and the dependencies are pinned by `package-lock.json` (`npm ci`); the manifest records Node, npm and every dependency version.
- **Samples**: the exporter is deterministic for fixed options; the name is an option, so the sample names are fixed (`template-project_stage01` ...). Stage 1 is exported twice and compared in the `samples` step.
- **Dates**: only `MANIFEST.json` and `samples/SIZES.md` carry a date (`SOURCE_DATE_EPOCH` overrides it).
- **A shared tree**: the build agents and people edit the same tree. `build` and `source` take a fingerprint of the tree (path, size, mtime of every shipped file) before and after; when two outputs differ **and** the tree changed while they were built, the step says "NOT PROVEN" and tries again (up to 4 times); it says "NOT deterministic" only when the tree stayed unchanged. Do the final release when nobody edits.
- What is NOT promised: the same zip bytes on another machine with another Node or another fflate (the deflate output depends on the library); the proof compares the **HTML** built from the zip, which does not depend on it.

## 5. The rebuild proof (AC7)

`proof` unzips `source/TemplateProject_source.zip` into `scratch/release/proof/p-xxxx`, runs `npm ci --no-audit --no-fund` there (a real clean install through the registry proxy; the log is `scratch/release/proof_npm.log`), builds with `node build/build.mjs --quiet --out out/TemplateProject.html` and compares the sha256 of the result with `dist/TemplateProject.html`. `--reuse-node-modules` links the repo's `node_modules` instead of installing: weaker (it proves the sources, not the install), the manifest records the mode. If `npm ci` fails the step prints the error and the fallback; it never reports a pass without a rebuild.

## 6. Statements that travel with every release

These are written in `README.md` (sections 5.1, 8, 9, 10), in `MANIFEST.json` (`notes`) and in `samples/SIZES.md`; keep them true.

| statement | evidence / where |
|---|---|
| The 15 network profiles were verified against **mocks only** (tier 1 static rules, tier 2 adapters vs mocks, tier 3 real export end to end under mocks); acceptance by a real network is **not proven** | `docs/PUBLISH.md` sections 1 and 7, `docs/NETWORKS.md`; `tools/export_real_e2e.mjs` |
| Low-confidence profiles: **ironsource, mintegral_zip, facebook, facebook_html** | `confidence` in `src/export/networks.js`; `docs/NETWORKS.md` |
| Preview tools to run per network: AppLovin Playable Preview, Unity Ad Testing app, Liftoff Creative Verifier (profile `vungle`), Mindworks / Mintegral preview, Google Ads asset upload dialog, TikTok Ads Manager preview, Meta Ads Manager playable preview (Kayzen Ad Viewer for the `mraid` reference; none known for liftoff, moloco, inmobi, generic) | `docs/PUBLISH.md` section 6 |
| Open questions for the account managers: Liftoff size allowance and `START_MUTED`; InMobi `mraid.js` (and the `INMOBI_DSPMACROS` object); ironSource DAPI vs MRAID and autoplay; Mintegral zip layout; TikTok SDK URL per region; Meta single HTML vs zip and 2 vs 5 MB | `README.md` section 8, `docs/NETWORKS.md` |
| Profiles were written from public documents dated 2026-10-02; the build is dated 2026-10-05 | `SPEC_DATE` in `src/export/networks.js` |
| The iOS store link is a **placeholder** (`.../id0000000000`) until a real one is pasted in the Ad tab; every sample carries the warning `AD_IOS_PLACEHOLDER` | `docs/PUBLISH.md` section 10 |
| Physics is **planck.js (Box2D)**, not PhysX; the default chip model is a calibration to design targets, not a measurement from Unity (flows are not bit-exact); shredder strength 0.373 dps and ~40 machine details are ASSUMPTIONS | `docs/SIM.md`, `docs/RULES.md`, `docs/MACHINES.md` |
| Edited stages are **not written back** into the Unity project; an unedited stage exports byte-identical to its source JSON | `README.md` section 5.1 |
| Tests ran in **Chromium only** (headless, software GL); touch is emulated, not tried on a device | `README.md` section 10 |

## 7. Cutting a release (checklist for whoever runs it)

1. Nobody edits the tree (the fingerprint guard only retries; it does not make a moving tree reproducible). The sim is final and the data that depends on it is regenerated: `node tools/release.mjs check` prints no `generated-data` warning (otherwise run the commands it names, the ad table (25-30 min on an idle box, 1.5-2 h at the load of round 3) and the analysis corpus (about 10 min), independent of each other, both after the last edit of `src/shared/sim`; `NOTES.md` section 4 lists every regeneration command).
2. `tools/heavy.sh node tools/test_all.mjs` (full suites; the full run is slow: the `--fast` run of the production tree took 409 s on 2026-10-05 at 08:09Z) and `node tools/studio_shell_test.mjs dist/TemplateProject.html` on the production file.
3. `tools/heavy.sh node tools/release.mjs all` (the heavy part is `samples` and `proof`; the duration of the last run is in section 8).
4. Read `release/MANIFEST.json`: `missing` is empty, `verification.build.equal`, `verification.source.equal`, `verification.proof.ok` are true, `verification.proof.mode` is `npm ci`, and `notes` has no line starting with `OPEN:` (generated data that was not regenerated after the sim changed: the ad table, the corpus).
5. Open `release/samples/stage_01_generic.html` in a browser (it plays; the iOS warning is expected) and `release/TemplateProject.html` (the studio opens stage 1).
6. Transfer every file of `release/` to the delivery folder, same relative paths; compare `sha256sum` on the device with `MANIFEST.json`. Stage the tree under `/mnt/user-data/outputs/<name>/` and commit it in batches of at most 50 files (`device_commit_files`, `stagedPath` + `devicePath`; the 78 files of the 2026-10-05 delivery went in three calls: tool + manual + manifest + source zip + docs (30 files), `docs/img` (36), `samples` (12)). **The bridge adds a metadata chunk (C2PA, +5,770 B) to every PNG it writes**, so the PNGs of `docs/img/` do not match `MANIFEST.json` after the commit; the zip, html, md and json files do. Fix on the device, without a second transfer: rewrite the PNGs from `source/TemplateProject_source.zip` (a zip is opaque to the bridge; `python3 -c` with `zipfile`, only members whose sha256 equals the manifest's), then check all files again.

## 8. Measured on this box (2026-10-05)

Box: 2 cores, other agents running; Node v22.22.0, npm 10.9.4. Times include waiting for CPU.

| step | result and time | what it does |
|---|---|---|
| check | ok 0.0 s | scan of the shipping tree (file list, forbidden patterns, sizes, specs) |
| build | ok 15.3 s | two production builds (7.4 s + 7.5 s) and a sha256 compare |
| stage | ok 0.2 s | copy of the HTML, README.md and docs/ into the release folder |
| samples | ok 42.8 s | 10 generic exports + 15 network exports + the exporter-determinism pair + the lever table (42.7 s of the step is export work) |
| source | ok 5.1 s | the deterministic source zip, built twice |
| proof | ok 11.5 s | unzip into a clean directory, `npm ci` (4.1 s, warm npm cache), build, sha256 compare |
| manifest | ok 0.7 s | sha256 of every shipped file |

Total 75.6 s for `node tools/release.mjs all --no-install --out scratch/release/out_dbg` (the same steps as the real run; `--no-install` only leaves `dist/` alone). Measured at 10:04Z with the box at a load average of 14 to 16 (other agents running audits and suites), so these are slow-box numbers: on 2026-10-05 at an earlier, quieter moment the same steps took 52 s in total. The size of the tool grew from 6,823,844 B (08:50Z) to 6,837,894 B (09:52Z) to 7,115,409 B (10:04Z) as the other agents landed changes (the last jump follows the rebuilt lite textures in `data/`); the limit is 8,000,000 B.

A second complete run at 10:13Z (load average 8): 75.3 s in total (build 11.9 s, samples 44.2 s, source 5.9 s, proof 11.9 s), tool 7,115,425 B, the clean-directory rebuild identical again: the export work of `samples` dominates, so about 75 s is the realistic figure on this box.

Final run of the lead (2026-10-05, about 12:20Z, a quiet box at load 1-2, warm npm cache): `tools/heavy.sh node tools/release.mjs all` = **17.3 s** in total (check 0.0 s, build 3.0 s for two builds, stage 0.0 s, samples 8.7 s, source 1.7 s, proof 3.5 s with `npm ci`, manifest 0.3 s); tool 7,158,460 B, source zip 14,616,618 B, samples 12 files 36.71 MB (largest 16.02 MB), manifest 77 files. After the transfer: sha256 and size of all 77 files verified on the device (`python3` over `MANIFEST.json`), 0 mismatches.

Plan for the real run: about 1 to 2 minutes of work when the box is idle (the numbers above were taken while other agents were running, so they are an upper-ish estimate for the work itself); `tools/heavy.sh` may add minutes of waiting for a free slot. A tool call of the agent environment dies after about 2 minutes, so start it with `nohup tools/heavy.sh node tools/release.mjs all > scratch/logs/release_all.log 2>&1 &` and poll the log.

## 9. Known gaps of the release process

- `npm ci` needs the npm registry once (here it goes through the agent proxy); without it only `proof --reuse-node-modules` is possible, which the manifest marks as weaker.
- Samples are exported with the iOS placeholder on purpose; a campaign build needs the real link set in the Ad tab (or `--ios` in `build/export-cli.mjs`).
- The release is checked on Linux. The file-name rules protect against the usual Windows problems, but nobody ran the tool chain on Windows.
- The shipped `docs/img/` also holds the picture sheets of the earlier rounds (about 8 MB); only the `ui_*.png` screenshots of the manual follow the 200 KB rule.
