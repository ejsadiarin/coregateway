---
date: 2026-9-26T14:24
title: Authentication & Internal JWT Identity
tags: 
    - coregateway
---
<!-- 2026-09-26-1424 (September 26, 2026 02:24:27 PM) -->

# Authentication & Internal JWT Identity

How auth works end-to-end in coregateway: sessions and API keys at the
edge, short-lived Ed25519 JWTs between services, and what each `JWT_*`
env var is for.

Related docs:

- `docs/runbooks/internal-jwt-identity.md` — rotation procedure and
  fail-closed posture.
- `docs/runbooks/new-downstream-service.md` — onboarding a new
  downstream service (copy-paste checklist).
- OpenSpec change `gateway-internal-jwt-identity` (archived) — proposal,
  design decisions, specs.

---

## The big picture

There are **two trust zones**:

1. **Outside (clients → gateway).** Browsers use an `HttpOnly`
   `session_token` cookie. Scripts and integrations use long-lived API
   keys (`cgw_live_...`). The gateway is the *only* component that
   validates these credentials.
2. **Inside (gateway → downstream services).** Downstream services
   (today: corefinance, coredraw, coreban) accept exactly one credential: a short-lived JWT
   minted by the gateway and verified against the gateway's JWKS. They
   never see API keys (the edge overwrites `Authorization` with the
   minted token), browser cookies (stripped on the proxy leg), or
   `X-User-ID` (stripped at the edge and again downstream, never read).
   User identity comes only from the verified JWT.

Rule of thumb: **authenticate once at the edge, propagate identity as a
signed token, authorize locally in each service.**

```
browser / script
  │  cookie (session_token)  or  Authorization: Bearer cgw_live_...
  ▼
gateway edge (:8080)
  │  validate credential → mint internal JWT (Ed25519, TTL from JWT_TTL_SECONDS, per request)
  │  Authorization: Bearer <internal-jwt>  (+ X-Request-ID)
  ▼
downstream (corefinance :6969 · coredraw :6971 · coreban :6972)
   JWKS at boot (fail-closed) → cached 5m, refresh on unknown kid
   → verify iss/aud/sig/exp → add to request context → authorize
```

---

## Flow 1 — Browser session

1. `POST /api/auth/login` with email + password (or `POST /api/auth/demo` for the demo user).
    - On success, the gateway sets the `session_token` cookie (HttpOnly, SameSite=Lax, Secure in prod, 24h / 30d with remember-me).
        - Cookie built by `internal/session/session.go` (`SetCookie`), invoked from `internal/auth/handler.go`.

2. Every request passes through the global `auth.AuthMiddleware`
   (`internal/auth/middleware.go`), which loads the session into the
   request context. It never rejects, it only populates.

3. On every proxied route (`/api/budget/*`, `/api/coredraw/*`, `/api/coreban/*`), `middleware.EdgeIdentity` (`internal/middleware/edge_identity.go`) runs:
   - valid session → mint an internal JWT with `sub` = user ID, `azp` = `session`, and `scope` = `admin` if the user's role is admin, `guest` for the demo guest (so a service can refuse it, e.g. coreban attachment uploads), and no scope for a normal user.
   - valid API key → `azp` = `api-key:<id>` and `scope` = the key's scopes. The edge looks up the key's owner: a key whose owner no longer exists is `401`, and a key owned by the demo guest also carries `guest`, so the restriction holds on both paths. A key never gains `admin` from its owner. The demo guest can't create keys at all (`403`).
    - no session and no key → `401 {"error":"Authentication required"}`.

4. The reverse proxy forwards the request downstream with
   `Authorization: Bearer <jwt>` and `X-Request-ID`. 
    - Any client-supplied `X-User-ID` is deleted at the edge, so a forged
      header can never ride the proxy. (The transitional
      `JWT_REEMIT_USER_ID` flag was removed once the cutover completed.)
      The downstream verifier strips `X-User-ID` again and never reads it.
    - The `Cookie` header is stripped alongside it — neither cookies nor
      user-ID headers travel downstream; only the minted JWT does
      (plus `X-Request-ID`).

5. corefinance's verifier (`services/corefinance/internal/auth/verifier.go`) - or any downstream service
    - checks the token (see ["What the downstream service checks"](what-the-downstream-service-checks)-), 
    - puts the user ID and scopes into the request context, 
    - and the handler authorizes locally (e.g. `HasScope("admin")` on admin
      maintenance endpoints, user-scoped SQL queries elsewhere).

**Takeaway**: the cookie authenticates the *browser to the gateway*; the
JWT authenticates the *gateway to the downstream on the user's behalf*.
The downstream never touches the session store.

---

## Flow 2 — API keys (scripts, integrations)

API keys live in the gateway database (schema-qualified
`coregateway.api_keys`, migration `003_api_keys_owned_only.sql`).
`owner_user_id` is `NOT NULL`: every key is owned. Only a
SHA-256 hash is stored — a leaked database dump yields no usable keys.

**Management** (`internal/auth/keys_handler.go`, admin-only via
`RequireAuth` + `RequireRole(admin)`; key-authed callers additionally
need the `admin` key scope to create/revoke):

- `POST /api/auth/keys` — create an **owned** key. Body: `{"label":
  "...", "scopes": ["..."], "expires_at": ...}` (`label` required;
  unknown fields are ignored). The
  owner is always the caller. Returns `201` with the plaintext in the `key` field
  **once** — it is never stored and can never be retrieved again.
  Scopes outside the vocabulary → `400`.
- `GET /api/auth/keys` — list metadata: `id`, `key_prefix`, `label`,
  `scopes`, `owner_user_id`, `expires_at`, `last_used_at`, `revoked_at`,
  `created_at`. Revoked keys are listed too. No secrets.
- `GET /api/auth/keys/scopes` — the scope catalog: each service a key
  may name, with its app label and the exact scopes for each level
  (read = `<svc>:read`; write = `<svc>:read` + `<svc>:write`, since write
  alone doesn't cover reads; admin = `<svc>:admin`), plus `admin`.
- `DELETE /api/auth/keys/{id}` — revoke (soft delete via `revoked_at`).

The web's **Admin → API keys** page (`/dashboard/admin/keys`,
coregateway#200) is built on these four: it offers only what the
catalog lists, shows the new key once, and revokes.

**Scope vocabulary** (enforced in `KeysService.CreateKey` via
`auth.ValidScope`): `admin`, or `<service>:read|write|admin` for a
service in `auth.ScopeServices` (`corefinance`, `coreban`, `coredraw`:
the services the gateway proxies). A well-formed scope for any other
name (`finance:read`) is refused, since no route would ever honour it. An admin key
is an owned key with `scopes=["admin"]` and no `expires_at` (never
expires), created by an admin session. Only admin sessions can create
keys at all, so admin issuance is admin-gated by construction.

**Use:** send the key as `Authorization: Bearer cgw_live_...` to the
gateway. The edge validates it (`KeysService.ValidateKey`), then mints
an internal JWT carrying `sub` = owner, `azp` = `api-key:<keyID>`,
`scope` = the key's scopes, and proxies as in Flow 1.
Invalid/expired/revoked keys get `401 {"error":"Authentication required"}`.

**Native routes accept keys too** (unified session-or-key identity,
`internal/auth/identity.go`): on `/api/users/*`, `/api/services/*`,
`/api/auth/keys/*`, and `/api/auth/me`, a valid Bearer key establishes
the owner's `UserContext` exactly as their session would (sessions win
if both are present; `login`/`register`/`demo` stay key-free — they issue
identity). Scope cover (`KeyCoversScope`: `admin` covers everything,
`<svc>:admin` covers that service's read+write, otherwise exact match)
gates key-authed callers on top of the route role gates — sessions are
fully exempt. The rules: self-profile reads and `/me` need identity only;
`GET /api/users` (list), `GET /api/auth/keys` (list), other-user
reads/updates, all writes (`POST`/`DELETE /api/users`,
`POST`/`DELETE /api/auth/keys`, all of `/api/services/*`) require
`admin` scope cover (403 otherwise, changes nothing). Key creation is
scope-down-only — a key may mint only scopes it holds, except an
`admin`-scoped key may mint anything.

**Self-service minting:** any authenticated session may `POST
/api/auth/keys` — owner is always the caller, so minting can never target
another user. Non-admin-role callers may mint any scope except `admin`
(403 + creates nothing); admin sessions may mint anything. Transitivity
is closed: a non-admin's keys can never hold `admin` (can't mint it,
can't receive it), so key-to-key minting can never launder it.
`GET` (global inventory) and `DELETE /api/auth/keys` stay admin-only —
non-admins have no API list/revoke in v1 (owner-scoped listing is a
follow-up; revocation path is delete-user or admin assist).

**Budget routes enforce service cover** (`RequireServiceKeyScope` after
the edge, before proxying): key-authed `GET`/`HEAD` needs
`corefinance:read` cover, other methods need `corefinance:write` cover;
uncovered keys get 403 and are never proxied. Sessions pass through to
the downstream checks. Run the matrix live with
`scripts/x-test-key-scopes.sh` (fill in `ADMIN_EMAIL`/`ADMIN_PASSWORD`
at the top, or point `ADMIN_JAR` at a live admin cookie jar).

**Coredraw routes enforce the same cover** (`RequireServiceKeyScope("coredraw")`,
`internal/server/routes.go`): key-authed `GET`/`HEAD` needs
`coredraw:read` cover, other methods need `coredraw:write` cover;
uncovered keys get 403 and are never proxied. Sessions pass through to
the downstream checks.

**Coreban routes enforce the same cover** (`RequireServiceKeyScope("coreban")`,
`internal/server/routes.go`): key-authed `GET`/`HEAD` needs
`coreban:read` cover, other methods need `coreban:write` cover;
uncovered keys get 403 and are never proxied. Sessions pass through to
the downstream checks. The minted token's audience is `coreban`, and
coreban honours `act_as` only on reads (boards, cards, labels,
reminders, settings); every write binds to `sub`.

Note: the downstream *can* distinguish session- from key-derived
requests — `azp` (`session` vs `api-key:<keyID>`) and `scope`
(role-derived vs key scopes) both arrive in the verified claims. What it
never sees is the raw API key itself.

**Why keys live in the gateway, not in each service:** one place to
issue, scope, rotate, and revoke; downstream services stay stateless
verifiers with no credential database to keep in sync.

## Targeted reads (`?user_id=` → signed `act_as`)

Admin tooling reads another user's data via `GET /api/budget/*?user_id=<uuid>`.
The raw param is user-controlled and unsigned, so it is validated exactly
once at the gateway edge (`internal/middleware/edge_identity.go`, GET/HEAD
only): malformed UUID → 400, non-admin targeting someone else → 403
(explicit, never silent fallback), unknown user → 404 (user authority
stays in the gateway — downstream never looks up users). Own ID is
accepted for any identity without a lookup. A valid admin target is minted
into the JWT as a signed `act_as` claim and the raw param is stripped.

Downstream (`helper.ResolveTargetUser`) resolves `act_as` when present
**with** `admin` scope, else `sub`; the raw `?user_id=` is never read for
identity, so direct-to-service callers forging it get `sub` data, and a
forged `act_as` fails signature verification. Writes stay `sub`-bound
(the edge strips the param on non-GET/HEAD without validating). Tag
routes are excluded (no user binding at all). By contract, targeted reads
go through the gateway; direct access has no targeting.

---

## Flow 3 — Rotation (no downtime, no redeploys)

`JWT_PREV_PRIVATE_KEY_PEM` / `JWT_PREV_KID` hold the *previous* signing
key. During rotation both keys are published in JWKS
(`/.well-known/jwks.json`); new tokens use the current `kid`, old tokens
still verify until they expire (minutes, given the 300s TTL) or the
prev vars are cleared. Downstream caches JWKS for 5 minutes and refreshes
on unknown `kid`, so a rotation propagates on its own. `compose.yml`
passes all `JWT_*` through (including `JWT_PREV_*`), so setting the PREV
pair locally publishes both kids in JWKS — local rotation parity.

### k3s deployment

Target state (the cluster is `docs/deploy/homelab-k3s.md`; templates in
`deploy/`; procedure in `docs/runbooks/jwt-key-rotation.md`):

- PEM material lives in `core-infra` as a sops + age encrypted Secret
  (`apps/coregateway/gateway-jwt-keys.sops.yaml`). Flux decrypts it into
  the `gateway-jwt-keys` Secret, mounted as a read-only file
  (`JWT_PRIVATE_KEY_FILE`), not injected as env. No plaintext key is
  committed, and the live Secret is never hand-edited.
- Rotation CronJobs open each phase as a pull request: a quarterly job
  generates the new key (phase-1 overlap), and a 15-minute sweeper opens
  the phase-2 retire PR once the drain window has passed and JWKS serves
  both kids. Merging is the human gate; Reloader restarts the gateway on
  each phase. Incident rotation is a manual Job from the suspended
  `sops-jwt-rotation-manual` template, never a hand edit.
- A CiliumNetworkPolicy restricts downstream ingress to the gateway
  identity; the JWT stays the user-delegation layer on top of it.
- The cluster age key is kept in Vaultwarden and on paper. Losing it
  stops rotations, not traffic.

---

## The JWT itself

Header: `{"alg":"EdDSA","typ":"JWT","kid":"2026-09-a"}`.
Claims (5 minutes lifetime):

```json
{
  "iss": "https://gateway.internal",
  "aud": "corefinance",
  "sub": "<user-uuid>",   // always present — sub-less tokens are rejected
  "azp": "session",       // "session" | "api-key:<keyID>"
  "scope": "admin",       // space-separated; absent if none
  "act_as": "<user-uuid>",// targeted reads only (see above)
  "tz": "Asia/Manila",    // IANA zone of the user the request is about
  "jti": "<uuid>",        // unique per mint; joins gateway and downstream logs
  "iat": 1758883200,
  "exp": 1758883500
}
```

`tz` is the timezone of the user the request is about (ADR-0005): the
target user in a targeted read (the `act_as` user), otherwise the caller.
It is always an IANA zone name and is `UTC` for a user who hasn't set one,
so a downstream never has to pick a default. The gateway looks it up per
mint; when the lookup fails the request is a `500` and is never proxied
with a guessed zone. A change reaches requests on the next mint (within
the token TTL).

A downstream with background work (corefinance's worker, coreban's
reminder dispatcher) keeps the zone it last saw in a request's `tz` for
that user and uses it there, since background work has no internal token.
Treat a token without `tz` (minted before this claim shipped) as "use the
last-seen zone", or UTC if none was ever seen. So a zone change reaches a
downstream's background work on the user's next request to it (ADR-0005,
amended).

### A user's timezone (`/api/users/{id}/timezone`)

The gateway stores each user's timezone (`coregateway.users.timezone`,
migration `004_user_timezone.sql`; `NULL` = not set = UTC). Handlers:
`internal/user/timezone.go`. Validation: an IANA zone that Go's
`time.LoadLocation` loads; `""`, `"Local"` and anything else are `400`.

| Call | Who | Result |
|---|---|---|
| `GET /api/users/{id}/timezone` | the user themself only (session or any of their keys) | `200` |
| `PUT /api/users/{id}/timezone` `{"timezone":"Asia/Manila"}` | the user themself only, and never the demo guest | `200`, same body as `GET` |

No one reads or sets another user's timezone, admins included.

Response body (both methods):

```json
{ "user_id": "<uuid>", "timezone": "Asia/Manila", "saved": true }
```

A user who hasn't set one is **not an error**: `200` with
`{"timezone":"UTC","saved":false}`. Every other outcome is a failed
lookup, with a JSON `{"error": "..."}` body:

| Status | Meaning |
|---|---|
| `400` | malformed `{id}`, or (PUT) a value that isn't an IANA zone |
| `401` | no credential, or an unknown/revoked/expired key |
| `403` | not the user; or (PUT) the demo guest, which is shared by every visitor and keeps UTC |
| `404` | no such user |
| `5xx` | the gateway couldn't read the store |

`jti` is informational: verifiers do not read it, but it makes one proxied
request greppable across the gateway log and every downstream log, where
`sub` cannot (the same caller gets a fresh token per request).

### What the downstream service checks

**In order, per request** (`services/corefinance/internal/auth/verifier.go`):

- strip `X-User-ID` unconditionally (before the public-path check, on
  every request including public ones)
- parse Bearer → look up `kid` in the cached key set
  (`keyFor`: cache hit only if the key is known **and** the cache is
  fresher than the TTL; otherwise exactly one JWKS refresh is attempted,
  then the lookup is retried against the new set)
- signature valid
- `iss` matches
- `aud` matches
- not expired (60s leeway for clock skew).
- Anything fails → `401`; valid token without the needed scope → `403`.

### JWKS fetching and failure modes

The verifier fetches the gateway's JWKS at **three distinct moments** -
not just once at boot:

1. **At boot - mandatory, blocking.** `NewVerifier` performs the initial
   fetch before serving traffic. If the gateway's JWKS endpoint is
   unreachable, the downstream **exits instead of starting**
   (`os.Exit(1)` in `cmd/api/main.go`). It never falls back to serving
   unverified.
2. **Lazily after cache expiry - 5-minute TTL.** There is no background
   ticker. On each verification, `keyFor` checks key age; the first
   request after the TTL expires triggers a single refresh fetch. So the
   key set is at most ~5 minutes stale, and steady state costs roughly
   one JWKS fetch per downstream every 5 minutes — not one per proxied
   request. Concurrent refresh-triggering requests are coalesced into one
   in-flight fetch (singleflight), and unknown `kid`s that survive a
   refresh are negatively cached for 30s — so forged kids cost one fetch
   per 30s, not one per request. (Fetch *failures* never write negative
   entries: the next request retries, preserving self-healing.)
3. **On demand - unknown `kid`.** A token signed with an unrecognized
   `kid` (e.g. right after gateway rotation) triggers an immediate
   refresh and a retry against the new key set, instead of a flat
   rejection. This is what lets rotation propagate on its own.

**Conditional GET.** The endpoint stamps a strong `ETag` derived from the
published key set and answers a matching `If-None-Match` with `304 Not
Modified` and an empty body. A verifier that echoes the previous response's
validator therefore transfers no key material while nothing rotates; a
stale validator still gets the full document, and `*` matches anything.

**Failure modes** (this is the part worth internalizing):

| Situation | Behavior |
|---|---|
| JWKS unreachable **at boot** | Process exits. Fail-closed; nothing is ever served unverified. |
| JWKS unreachable post-boot, cache **fresh** (< 5 min) | Almost no effect: no fetch is attempted for known `kid`s, so a brief outage is invisible. Exception: a token with an **unknown** `kid` still triggers a refresh attempt even on a fresh cache — if that fetch fails, the request gets `401`. |
| JWKS unreachable post-boot, cache **stale** (> 5 min) | Refresh fails → request gets `401`. There is **no stale-key fallback**: even a previously-known `kid` is rejected once the cache is stale and the refresh fails. Failed refreshes don't update the cache timestamp, so every subsequent request retries — the service self-heals the moment JWKS recovers. |
| Unknown `kid`, JWKS reachable | Refresh, retry against the new set; still unknown → `401` (likely a forged or mis-issued token). |
| Unknown `kid`, JWKS unreachable | Refresh fails → `401`. |

Why cache instead of fetching per request: per-request fetching would
double every downstream call into two network calls and make *every*
request depend on the gateway's availability — defeating the point of
self-contained JWTs. The cache gives zero extra network calls in normal
operation, bounded 5-minute staleness, and (via the PREV-key overlap)
no window where a valid token fails during rotation.

---

## Environment variables

Reference values (dev defaults from `.env.example`):

```env
JWT_PRIVATE_KEY_FILE=       # path to the PKCS#8 Ed25519 key (preferred)
JWT_PRIVATE_KEY_PEM=        # inline PEM fallback (single line, literal \n)
JWT_KID=2026-09-a           # key ID published in JWT header + JWKS (required)
JWT_PREV_PRIVATE_KEY_PEM=   # previous private key during rotation (optional)
JWT_PREV_KID=               # previous key ID (optional)
JWT_ISSUER=https://gateway.internal
JWT_AUDIENCE=corefinance,coredraw,coreban
JWT_TTL_SECONDS=300
```

| Variable | Required | Purpose |
|---|---|---|
| `JWT_PRIVATE_KEY_FILE` / `JWT_PRIVATE_KEY_PEM` | one of the two — gateway refuses to start without key material | The signing key. Generates `kid`-stamped signatures; the public half is published via JWKS. A file wins over inline PEM and is the preferred source: material in the process environment is readable via `docker inspect` and `/proc/<pid>/environ`. Generate with `openssl genpkey -algorithm ed25519`, never commit it. |
| `JWT_KID` | yes (non-empty) | Names *which* key signed a token, so verifiers can pick the right public key and old/new keys coexist during rotation. Date-letter scheme (`2026-09-a`) is convention only — any non-empty value passes, no format check — but it keeps rotations ordered and greppable. |
| `JWT_PREV_PRIVATE_KEY_PEM` / `JWT_PREV_KID` | only during rotation — and asymmetric: `JWT_PREV_KID` is required when `JWT_PREV_PRIVATE_KEY_PEM` is set (startup error otherwise), but `JWT_PREV_KID` alone without the PEM is silently ignored | Overlap window: the old key stays verifiable while the new one signs. Cleared after rotation. |
| `JWT_ISSUER` | no — defaults to `https://gateway.internal` when unset | `iss` claim: the single authorized signer. Rejects tokens minted by anyone else, even if correctly signed by some other key the verifier might know. Same value everywhere *by design* (decision: one issuer; environments are separated by network + secrets, not by issuer string). |
| `JWT_AUDIENCE` | no — defaults to `corefinance,coredraw,coreban` when unset | Allow-list of downstreams the gateway may mint for. Comma-separated (`corefinance,coredraw,coreban`). Every minted token carries exactly **one** audience — the downstream the request is proxied to — so a token captured at one service is rejected by its siblings. A route naming a downstream outside this list fails instead of minting. |
| `JWT_TTL_SECONDS` | no — defaults to `300` | Token lifetime. Short enough that a leaked token is nearly useless, long enough to cover any single proxied request with margin. Explicit `<=0` fails startup; a non-numeric value silently falls back to `300`. |

Downstream services need their own side of the handshake (see
`new-downstream-service.md`): `JWT_JWKS_URL` (where to fetch the
gateway's public keys), plus the expected `JWT_ISSUER` /
`JWT_AUDIENCE`. These also have working defaults
(`https://gateway.internal`, the service's own name,
`https://gateway.internal/.well-known/jwks.json`), so the downstream
refuses to start only when values are empty after fallback or — the
usual case — when the initial JWKS fetch itself fails. Never serves
unverified either way.

---

## Why a PEM private key, not just a signing secret?

"Just a secret" means **HS256**: one symmetric string shared by signer
*and every verifier*, used for both signing and checking.

- **Any verifier can mint.** With HS256, every downstream service holds
  the secret, so a compromised (or merely curious) downstream can forge
  tokens for any user, including admins. With Ed25519 the private key
  exists *only* on the gateway; downstreams hold public keys, which can
  verify but never sign. Forgery requires breaching the gateway itself.
- **Smaller blast radius.** A leaked JWKS/public key is harmless by
  construction — it's published over HTTP anyway. A leaked HS256 secret
  is total compromise of the whole mesh.
- **Standard, interoperable encoding.** PEM-wrapped PKCS#8 is what
  `openssl`, Go, Python, and secret managers all read and write. A raw
  "secret string" has no standard form: hex? base64? which curve? PEM
  answers that, and it works unchanged when a future service is written
  in another language.
- **Rotation-friendly.** Private key stays in one place (gateway env /
  secret store); rotation ships *public* keys over existing JWKS
  plumbing instead of re-distributing a shared secret to N services.

Cost: one env var holding a multi-line PEM instead of a short string.
That is the entire price of removing every downstream's ability to forge
identity.

---

## Why the separate JWT_* fields?

Each field defeats a specific attack or failure mode; none of them is
ceremony:

- **`KID` — "which key?"** Without it, verifiers guess, and rotation
  means synchronized redeploys of signer + all verifiers. With `kid` in
  the header and a multi-key JWKS, rotation is: publish new key →
  switch signer → wait out the TTL → drop the old key. No coordination,
  no downtime.
- **`ISSUER` — "who says so?"** A signature only proves *someone* with
  *some* key signed this. `iss` pins the one authority allowed to speak
  for user identity. If a second signer is ever introduced (or an
  attacker points a verifier at a rogue JWKS), tokens from the wrong
  `iss` are rejected even with valid signatures.
- **`AUDIENCE` — "who is this for?"** Without `aud`, a token legitimately
  minted for service A can be replayed against service B (both verify the
  same gateway signature). `aud` binds each token to one recipient, so
  adding a second downstream never widens the first one's exposure.
- **`TTL` — "how long is a leak dangerous?"** No expiry means a logged,
  cached, or stolen token works forever. 300 seconds bounds the damage
  to minutes, and per-request minting means nothing depends on a token
  living longer.

Together: `kid` selects the key, the signature proves the gateway minted
it, `iss` proves the gateway was *allowed* to mint it, `aud` proves it
was minted *for you*, and `exp` proves it is still *fresh*. Remove any
one and a real attack gets easier — that is why each has its own env
var instead of being hardcoded.
