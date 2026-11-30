# Studio identity contract v1

`studio.config.json` is the source of truth for a Studio's identity. The
machine-readable contract is [contracts/studio-identity.schema.json](contracts/studio-identity.schema.json);
`tools/studio-identity.mjs` enforces it before an editor build writes output.

| Field | Rule |
|---|---|
| `identityVersion` | `1` |
| `kind` | `core`, `template`, or `product` |
| `id` | Unique, stable product ID in kebab-case; used by Saved Projects and Recorder folder storage |
| `flat` | Unique, stable lowercase storage prefix, allowing digits/underscores; used by UI preferences |
| `name` | Display name; renaming it does not change storage identity |
| `pascal` | Safe PascalCase branding/file token |
| `projectExtension` | Optional safe file-extension token |

Core reserves (`studio-core`, `studiocore`). The canonical Template reserves
(`template-project`, `templateproject`). A derived product must declare
`kind: product` and cannot use either reserved ID **or** prefix. For new
products the default `flat` replaces each hyphen in `id` with an underscore,
so IDs such as `foo-bar` and `fo-ob-ar` do not collapse to the same prefix.
IDs/prefixes must also be unique across the products your team distributes;
a local build cannot inspect every other repository or browser installation.

When a full Template wrapper exists, its `project.config.json` must declare
`projectKind` equal to `kind`. A product's pipeline `projectId` is a checked
projection of `studio.config.json.id`; the canonical Template keeps the legacy
pipeline alias `template-project-v1`. Changing only the pipeline ID is rejected.
Validate/pipeline and editor builds enforce this agreement.
The Studio's `package.json.name` is also a checked projection of the ID; the
initializer updates it without replacing dependency/scripts configuration.

## Create or initialize a product

New standalone Studio:

```powershell
node tools/new_game.mjs fair-shot "Fair Shot" --out ../fair-shot
```

Existing/manual clone (run before authoring or saving any project):

```powershell
node tools/configure_studio.mjs fair-shot "Fair Shot" --root ./studio
```

The Template wrapper also provides `npm run init:studio -- --id fair-shot
--name "Fair Shot"` from `template-project/`. Initialization assigns `kind:
product`, writes the authoritative config and pipeline projection, and re-keys
literal UI preference prefixes in source/test harnesses. It preserves game
logic, assets and unrelated project configuration. This command configures
identity; custom logos/titles remain game-owned.

Once `kind: product` is assigned, re-running initialization permits a display
rename with the same ID/prefix and refuses an identity change. Use `--flat` only
to preserve an existing unique product prefix during first-time adoption.
Changing identity intentionally requires a separate data migration plan.
No initialization command reads, moves or deletes browser projects or folders.
See [PROJECT_STORAGE.md](PROJECT_STORAGE.md) for explicit legacy-data recovery.

The canonical Template may be generated only with the explicit maintainer flag
`node tools/new_game.mjs template-project "Template Project" --template`.
Do not use `--template` or retain `kind: template` for a game. A byte-for-byte
manual clone still describes itself as the template; no local validator can
infer that the user intends a different product before it is initialized.
Initialization is a required project-creation step, not an optional rename.

## Compatibility and failures

Configurations without `identityVersion`/`kind` fail with
`STUDIO_IDENTITY_INVALID`: initialize them before adopting the new builder.
Reserved sample namespaces fail with `STUDIO_IDENTITY_RESERVED`; disagreement
with pipeline metadata fails with `STUDIO_IDENTITY_MISMATCH`; accidental
reconfiguration of an existing product fails with `STUDIO_IDENTITY_IMMUTABLE`.
Existing projects require deliberate configuration and rebuild; this contract
does not update other repositories automatically. The frozen gameplay/asset
contracts are unchanged.

Tests: `node tools/tests/studio_identity_test.mjs`.
