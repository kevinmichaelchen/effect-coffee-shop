# Effect Turbo cache

A private, single-team [Turborepo remote cache](https://turborepo.dev/docs/core-concepts/remote-caching):
the protocol service lives in `packages/turbo-cache`, and this workspace deploys it to a Cloudflare
Worker over R2 (default) or ECS Fargate over S3.

![Turbo clients send signed artifacts with a team token to a Cloudflare Worker over R2, or to ECS Fargate over S3](../../docs/architecture/cache-requests.svg)

```sh
pnpm run cache:test                  # local emulator, driven by the real Turbo CLI
pnpm run cache:env                   # validate deploy config, secrets redacted
pnpm run cache:deploy:cloudflare     # or cache:deploy:aws
pnpm run cache:run pnpm run lint     # run a command against the remote cache
```

> [!WARNING]
> Turbo signs artifacts on the client; every machine must share `TURBO_REMOTE_CACHE_SIGNATURE_KEY`,
> and rotating it invalidates every remote artifact. Deployments share one `prod` stage, so never
> deploy from two laptops at once.

<details>
<summary>Secrets and AWS</summary>

`CACHE_WRITE_TOKEN`, `CACHE_READ_TOKEN` and `TURBO_REMOTE_CACHE_SIGNATURE_KEY` are independent
random values of at least 32 bytes in the 1Password Environment. Trusted Macs send the write token as
`TURBO_TOKEN`; read-only clients send the read token. AWS needs `AWS_REGION` and a `CACHE_DOMAIN` in
a public Route 53 zone, uses the default VPC, and bills for the ALB and Fargate while deployed. The
AWS target has no live smoke test yet.

</details>
