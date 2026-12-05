Never use raw WebSearch and WebFetch without first trying another tool, such as:

- Exa via the Executor MCP
- Parallel via the Executor MCP
- Firecrawl via the Executor MCP
- Perplexity via the Executor MCP
- `nia` (for exploring GitHub repos)
- `markit` (for reading URLs as Markdown)

How we work:

- This is a toy prototype with no users. Delete code freely and choose the
  clean design over compatibility shims. Migrations are the exception: the live
  stage's D1 has applied them, and Alchemy refuses an edited history, so add a
  forward migration instead of editing an applied one.
- Ship straight to `main` in small, well-described commits; open a pull request
  only when asked.
- Write as little documentation as possible. Code explains itself; a README is
  a few lines mapping what lives where. Trim docs rather than extend them.
- In every Markdown file meant for people (READMEs, `docs/`, issues, release
  notes), keep the visible prose light and let Pele diagrams carry the
  explanation. Put text meant for agents inside a `<details>` element, and use
  GitHub admonitions (`> [!NOTE]`, `> [!WARNING]`) for the few points a reader
  must not miss.
- Stay current: the latest Node LTS (pinned in `mise.toml`) and the latest
  releases of our libraries. Prefer a library's built-in feature to our own
  code, and read its docs before deciding none exists.

Code style for agents:

- Decode external input once at the boundary, preferably with `effect/Schema`,
  then pass typed domain values inward. Do not normalize arbitrary data in app
  logic with helpers like `asRecord`, loose `typeof` checks, or string-key probing.
- Avoid `any`, `as`, `in`, `instanceof`, custom `is*` guards, `try/catch`,
  classic `for (...)` loops, `++`, bitwise operators and non-null assertions in
  normal application code. If a boundary truly requires one, isolate it to that
  adapter.
- At async interop boundaries, prefer `Effect.promise` or `Effect.callback`. Use
  `Effect.tryPromise` only to translate a rejection into a typed domain error.
- Prefer tagged unions, schema decoders, `Option`/`Result`, and Effect error
  channels over sentinel strings and defensive object spelunking.
- Lint lives in the root `.oxlintrc.json`, an overlay on the baseline kit in
  `tools/baseline/` (vendored byte-identical; never edit it). Scope rules with
  its `overrides` instead of adding per-workspace Oxlint configs.
- Big, deep modules are welcome. Do not split files or functions just to satisfy
  a tool; Fallow's "split" refactoring targets are advisory.
- Fallow owns architecture: zones and allowed imports live in `.fallowrc.jsonc`,
  side-effect bans in `packages/tooling/fallow/` (not `.fallow/`, which Fallow
  gitignores). Put every new file in a zone.
- Every lint suppression names its rule and gives a reason after `--`.
- Borrowed lint rules are tracked rule by rule in
  `packages/tooling/rule-sources.json`. Before adopting, updating or declining one,
  run `pnpm --dir packages/tooling rules:check` and record the decision there.
  Vendored copies stay byte-identical to upstream; refresh
  `tools/oxlint/anti-slop/` only by copying event-finder's again.
- When a preference here is deterministic, encode it as a type, lint rule,
  Fallow rule or test instead of more prose.

Design principles:

- Locality of behaviour comes first
  ([essay](https://htmx.org/essays/locality-of-behaviour/)): keep business rules
  in their aggregate folder, beside the command, view, policy or saga they
  govern. Make behaviour visible where it is invoked; hide only its
  implementation.
- Duplicate code, never a source of truth. Prefer a few repeated lines over a
  generic that only threads type parameters or saves lines. Facts such as
  env-var values, route prefixes and resource paths get exactly one definition.
- Keep shared code provider-neutral. Only host adapters (`src/adapters/`) and
  composition roots (the server's `src/hosts/`, and `infra/`) may import a
  provider or declare concrete infrastructure (databases, secret stores,
  buckets); the provider-neutral `no-restricted-imports` override in `.oxlintrc.json` enforces the list.
  In `src/hosts/`, `edge/` holds where requests are served, `model/` where the
  domain model runs, and each Worker beside them combines one of each. Shared
  code asks for capabilities (`SqlClient`, `Config`, a small Effect service),
  and its caller provides them as Layers.
- Declare a port where it is consumed, like `AuthStorage` in `CoffeeServer.ts`,
  never derived from one implementation's type. Add a port only when a second
  implementation exists or the code must stay host-neutral.
- Matching types do not mean matching behaviour. When code runs on several
  hosts, test transactions, ordering, retries and idempotency against each
  host's Layer.

Checks run locally in hk git hooks (`hk.pkl`), and the slower a check, the rarer
the operation that runs it: commit, then push (`pnpm check`), then release
(`pnpm check:full`). There is no GitHub CI; do not add a workflow that runs
checks. A `test` script must stay fast (milliseconds per test) on in-memory or
local adapters such as `Domain.InMemory`; a test that deploys a stack, needs
Docker or takes seconds is `test:integration` instead. Before building around
Turbo, Vitest or hk, check their docs (the `crawl-docs` skill) for a built-in
feature.

After a significant architecture or feature change lands on `main`, cut a
release with the `release` skill.

Configuration goes through Varlock `.env.schema` files, each importing
`config/varlock/.env.1password` (one 1Password Environment, read-only service
account token in each Mac's Keychain). Declare a secret as `KEY=` and add its
value to the Environment. Never add `.env`/`.env.local` files or `op://`
references, and wrap any script that runs `alchemy dev/deploy/destroy` in
`varlock run [--path ...] --`.

pnpm settings live in `pnpm-workspace.yaml`. Declare every import as a
dependency of the workspace that imports it; never hoist to paper over a
missing one. After upgrading a package patched in `patches/`, run
`pnpm run patches:check` and delete patches it reports as unneeded.

Draw every diagram with Pele; D2 is banned. Architecture diagrams render with
`node docs/architecture/render.mjs`. For PR bodies use the `github-pr-creator`
skill and for issues the `issue-visual-writing` skill; keep generated images
uncommitted unless a README embeds an SVG.
