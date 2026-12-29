# Runbook: internal JWT identity (`gateway-internal-jwt-identity`)

## The rule for future services (6.5)

Authenticate once at the edge, propagate signed identity internally,
authorize locally:

1. **Never accept `X-User-ID` from the wire.** It is not identity, only a
   spoofable hint. Every service strips it in its verification middleware.
2. **Never emit `X-User-ID` either.** Propagate identity by forwarding the
   inbound JWT unchanged (`Authorization: Bearer`). Go request context
   cannot cross the network — the JWT in the header is the network-level
   carrier.
3. **Verify locally.** Fetch the gateway JWKS, cache 5–10 min, refresh on
   unknown `kid`. Check signature, `iss`, `aud`, `exp` (±60s leeway).
   Fail closed when the JWKS is unreachable at startup.
4. **Service-originated work uses no token.** Workers hit the database
   directly with their own role (the corefinance worker pattern).
   Service-to-service HTTP, when it arrives, will be async; there is no
   sync service credential and no `/internal/*` route family.
5. **The gateway holds all credential material** (users, sessions,
   `api_keys`). Downstream services hold public keys only.

## Trust values (all environments)

- `iss`: `https://gateway.internal`
- `aud`: downstream service name (`corefinance`, …)
- JWKS: `https://gateway.internal/.well-known/jwks.json` (override per
  environment, e.g. compose dev uses
  `http://coregateway-api:8080/.well-known/jwks.json`)
- TTL 300s. Signing key from a file (`JWT_PRIVATE_KEY_FILE`) in every
  environment including dev — inline PEM is the fallback. The gateway
  refuses to start without key material.

## Key rotation

See [`jwt-key-rotation.md`](jwt-key-rotation.md) — policy, the two-phase
invariant (publish both, drain 15 min, retire the old), manual run, and
the sops + age automation in k3s. Summary: new key becomes current,
old key moves to `JWT_PREV_*`, redeploy, wait, clear `PREV`, redeploy.

## Rollback

- Gateway: the legacy `X-User-ID` re-emit path was removed
  (`auth-hardening-vault-k3s`); rollback is reverting the commit(s) — no
  flag exists anymore.
- Migration: `make migrate-down` drops `coregateway.api_keys`.
- **Warning: rolling back re-opens header trust.** Any downstream still
  accepting `X-User-ID` becomes spoofable again. Treat rollback as a
  temporary bridge, not a resting state.

## Verified live (2026-09-24, local binaries against dev DBs)

- `GET /.well-known/jwks.json` serves the signing key.
- Register → login → cookie → `GET /api/budget/remaining` returns real
  budget data through the full chain (session → JWT → verify → proxy).
- No credentials via gateway → 401, never proxied.
- Direct `:6969` with `X-User-ID` (spoof) → 401; anonymous → 401.
- Direct `:6969` `/api/budget/priority-groups` → 200 (public preserved).
- Corefinance fail-closed at boot when the gateway/JWKS is unreachable.
- Intentional: the gateway edge-gates even downstream-public paths
  (anonymous `/api/budget/priority-groups` via gateway → 401). The edge
  authenticates everything it proxies; downstream-public exists for
  direct callers. No anonymous gateway use case exists today.

## Still to do by operator

> Written while the database was on Neon. It moved into the cluster on 2026-12-23, and
> migrations now go straight to the primary ([`core-on-k3s.md`](core-on-k3s.md)
> section 4), so the first point no longer applies.

- **Neon `MIGRATION_URL` targets the pooler host** with `options=` +
  `channel_binding=require`, which hangs goose. Point it at the direct
  host per the Makefile docs, then run `make migrate-up` (migration
  `003_api_keys_owned_only.sql`). Key flows are integration-tested
  but have not run against Neon yet.
- **Rotate `neondb_owner`** — the password appeared in plaintext in a
  tool traceback during this implementation.
- Key-flow live check post-migration: as admin, `POST /api/auth/keys`
  with `scopes=["admin"]` → key 200s `POST /api/budget/admin/backfill?dry_run=true`
  via the gateway; `POST /api/auth/token` and `GET :6969/internal/*` → 404.

## Accepted posture

- Corefinance `/`, `/health`, `/websocket` intentionally sit outside the
  JWT verifier (pre-existing unauthenticated posture, out of scope for
  this change).
- `/api/budget/priority-groups` intentionally stays public via the
  verifier's `PublicPaths` bypass (reference data, no user scope).
- Everything else under `/api/budget` requires a gateway-minted JWT;
  admin routes additionally enforce scope (`RequireScope("admin")` at the
  gateway edge, `HasScope("admin")` downstream defense-in-depth).
