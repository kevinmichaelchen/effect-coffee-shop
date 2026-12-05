# Baseline kit

Shared config for Kevin's six repos. event-finder holds the canonical copy; every other
repo vendors `tools/baseline/` byte-identical, like `tools/oxlint/anti-slop/`. Never edit a
vendored copy: change it here, then run `tools/baseline/sync.sh <repo-path>` per repo.

| kit file | root overlay | how it builds on the kit |
| --- | --- | --- |
| `hk.pkl` | `hk.pkl` | imports it; `hooks = baseline.hooks((baseline.commit) { …repo steps })` |
| `oxlintrc.json` | `.oxlintrc.json` | `extends`; repeat the kit's `ignorePatterns` first (not inherited) |
| `tsconfig.json` | `tsconfig.json` | `extends` |
| `fallow.jsonc` | `.fallowrc.jsonc` | `extends`; arrays replace, so an overlay array repeats the kit's |
| `oxfmt.ts` | `oxfmt.config.ts` | spreads it, appending to `ignorePatterns` |
| `*.head.*` | `mise.toml`, `turbo.json`, `pnpm-workspace.yaml` | the file starts with the head verbatim |

Overlay rule: an overlay adds only what is truly repo-specific, after the kit's part.
`node tools/baseline/check.ts` (run by `pnpm check`) fails when an overlay stops building
on the kit. In `turbo.json`, `"remoteCache": { "enabled": false }` follows the head
everywhere except effect-coffee-shop's self-hosted cache.
