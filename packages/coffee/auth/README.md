# Coffee Auth

Yielded Auth passkeys and sessions, the MCP OAuth server, and the D1 schema
(`migrations/0000_auth.sql`). Staff membership and every authorization decision stay server-side.

```bash
pnpm --dir packages/coffee/auth test   # real ES256 passkeys against D1 in Miniflare
```

<details>
<summary>Configuration</summary>

- `APP_ORIGIN`: the exact public UI origin; HTTPS, or HTTP on literal localhost.
- `AUTH_SECRET`: at least 32 characters. Unset, the stack generates one in Secrets Store; if the
  Worker cannot read it, auth routes return 503 and requests are anonymous.
- `MCP_SIGNING_KEY`: at least 32 random bytes, base64url.
- `MCP_CLIENTS`: JSON registry of OAuth clients (`clientId`, `name`, `redirectUris`). Empty disables
  `/mcp` with 503. Clients use authorization code + S256 PKCE, scope `coffee:access`, resource
  `<APP_ORIGIN>/mcp`, and MCP `2026-07-28`.
- `COFFEE_STAFF_USER_IDS`: comma-separated user IDs (from `/api/me` after registering a passkey).
  OAuth scope and session claims never grant staff.

</details>
