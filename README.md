# effect-coffee-shop

<p align="center">
  <img src="docs/architecture/overview.svg" width="720" alt="Architecture: browser and MCP clients reach the Website Worker, which forwards to the Coffee Worker; its REST, MCP, Effect RPC and Yielded Auth surfaces run over event-sourced Durable Objects and D1 on Cloudflare, deployed by Alchemy.">
</p>

An event-sourced coffee shop on Effect, Alchemy, Cloudflare and Yielded: one domain model served
over Effect RPC, REST and MCP, passkey sign-in, live order feeds, and an Effect UI app with an on-device
LFM3 assistant.

```bash
mise install && hk install --mise
pnpm install
pnpm run dev    # the whole stack on Alchemy's Cloudflare emulation
pnpm run check  # format, lint, typecheck, tests, build, Fallow
```

> [!NOTE]
> Varlock injects config into `dev` and every deploy script: secrets from the shared 1Password
> Environment, defaults from `.env.schema`. Once per Mac, store the read-only service-account token
> in the Keychain (no `.env` files needed):
>
> ```bash
> pbpaste | pnpm exec varlock keychain set OP_SERVICE_ACCOUNT_TOKEN --project effect-coffee-shop --profile op
> ```

<details>
<summary>What lives where</summary>

| Where                            | What                                        |
| -------------------------------- | ------------------------------------------- |
| `packages/coffee/domain`         | Aggregates, views, policy, Apis             |
| `packages/coffee/application`    | Menu, pricing and order reads for MCP       |
| `packages/coffee/presentation/*` | REST, MCP, and shared action contracts      |
| `packages/coffee/routes`         | Backend paths, defined once                 |
| `packages/coffee/auth`           | Yielded Auth passkeys, OAuth, D1 migrations |
| `packages/coffee/server`         | The Coffee Worker and the model's host      |
| `packages/ui-kit`, `apps/ui`     | Effect UI primitives and the browser app    |
| `apps/ui/src/features/assistant` | LFM3 and LFM3-Audio in a Web Worker         |
| `infra/alchemy`                  | Alchemy stack: Workers, D1, Secrets Store   |

How the layers fit: [package layers](./docs/architecture/package-layers.svg). How a request reaches
the Worker: [backend runtime surfaces](./docs/architecture/backend-runtime-surfaces.svg).

</details>
