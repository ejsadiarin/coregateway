#!/usr/bin/env bash
# scripts/e2e-up.sh — start a disposable local stack for browser e2e runs.
#
# Never touches the databases in .env: Postgres and ntfy run as throwaway
# Docker containers, and the gateway, coreban, corefinance, and the web run
# natively against them with fixed test credentials. Every run starts from
# an empty database. Stop it with scripts/e2e-down.sh.
#
#   Postgres  127.0.0.1:55432   (stock Postgres 18, as in compose.yml)
#   ntfy      127.0.0.1:18090   deny-all; coreban writes coreban-* only,
#                                user "owner" reads coreban-e2e
#   gateway   127.0.0.1:18080   COREBAN_URL -> :16972
#   coreban   127.0.0.1:16972   REMINDER_CAP=5 (low, so the cap is testable)
#   coreban-vault-worker         keeps .e2e/vault, the page vault (coreban#60)
#   coreban-journal 127.0.0.1:16973  reads .e2e/journal and .e2e/assets, the
#                                journal (coregateway#177); coreban forwards
#                                the journal to it, as on k3s (coreban#71)
#   corefinance 127.0.0.1:16969 (the Feed's expense and income notes)
#   coredraw  127.0.0.1:16971   (the Draw editor's board storage)
#   rates      127.0.0.1:16970   fake ECB and live rates for corefinance (its ADR-0003 and ADR-0006)
#   S3        127.0.0.1:19070   versitygw: coreban's attachment bucket,
#                                CORS open to the web's origins
#   web       http://localhost:3001  (VITE_API_URL -> :18080)
#
# These are the native-run offsets, so the stack can coexist with
# compose.yml (:3000/:8080/:6972). State, logs and PIDs live in .e2e/.
#
# Then: cd web && pnpm e2e
#
# To try it from a phone, set E2E_HOST to an address the phone can reach,
# e.g. E2E_HOST=$(tailscale ip -4). The web is then a production build
# (vite preview) bound to that host. The dev server would reload the page
# whenever the phone switches apps, because its HMR socket drops while the
# tab is suspended. The API URL, CORS origin and ntfy follow that host. The
# gateway and coreban bind every interface either way.
#
# Only a production build registers the service worker, so the dev server
# skips most of e2e/feed-share-files.spec.ts. To run it, set E2E_HOST as
# above, then: cd web && E2E_BASE_URL=http://$E2E_HOST:3001 pnpm e2e
set -euo pipefail

HOST=${E2E_HOST:-localhost}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
E2E="$ROOT/.e2e"
PG=cb-e2e-pg
NTFY=cb-e2e-ntfy
S3=cb-e2e-s3
S3_KEY=coreban-e2e
S3_SECRET=coreban-e2e-secret

ADMIN_EMAIL=admin@e2e.local
ADMIN_PASSWORD=e2e-admin-pass-123
OWNER_URL="postgresql://neondb_owner:owner@localhost:55432/coredb?sslmode=disable"

log() { printf '\033[0;36m[e2e]\033[0m %s\n' "$*"; }
die() { printf '\033[0;31m[e2e]\033[0m %s\n' "$*" >&2; exit 1; }

# wait_for <description> <seconds> <command...>
wait_for() {
  local what=$1 secs=$2; shift 2
  for _ in $(seq "$secs"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  die "timed out waiting for $what (logs: $E2E/*.log)"
}

for cmd in docker goose go pnpm curl openssl node; do
  command -v "$cmd" >/dev/null || die "missing $cmd"
done
[ -f "$E2E/pids" ] && die "a stack is already up; run scripts/e2e-down.sh first"
for port in 55432 18090 19070 18080 16972 16973 16969 16970 16971 3001; do
  ss -ltn "sport = :$port" | grep -q LISTEN && die "port $port is in use"
done

mkdir -p "$E2E/bin"
: > "$E2E/pids"

# An old checkout builds an old service, and its newer tests then fail for
# nothing (the rates tests did, with corefinance 6 commits behind).
for repo in coreban corefinance coredraw; do
  timeout 15 git -C "$ROOT/services/$repo" fetch -q origin main 2>/dev/null || true
  behind=$(git -C "$ROOT/services/$repo" rev-list --count HEAD..origin/main 2>/dev/null || echo 0)
  if [ "$behind" -gt 0 ]; then log "WARNING: services/$repo is $behind commits behind origin/main; tests of what is newer will fail"; fi
done

log "building gateway, coreban, corefinance, and coredraw"
(cd "$ROOT" && go build -o "$E2E/bin/coregateway" ./cmd/coregateway)
(cd "$ROOT/services/coreban" && go build -o "$E2E/bin/coreban" ./cmd/coreban)
(cd "$ROOT/services/coreban" && go build -o "$E2E/bin/s3setup" ./internal/tools/s3setup)
(cd "$ROOT/services/corefinance" && go build -o "$E2E/bin/corefinance" ./cmd/api)
(cd "$ROOT/services/coredraw" && go build -o "$E2E/bin/coredraw" ./cmd/api)

log "starting Postgres, ntfy and S3"
docker rm -f "$PG" "$NTFY" "$S3" >/dev/null 2>&1 || true
# The phone uploads attachments straight to the bucket, so S3 follows the
# host like ntfy does.
docker run -d --name "$S3" -p 127.0.0.1:19070:7070 ${E2E_HOST:+-p "$HOST:19070:7070"} \
  versity/versitygw:v1.0.17 --access "$S3_KEY" --secret "$S3_SECRET" --region us-east-1 posix /tmp >/dev/null
docker run -d --name "$PG" -e POSTGRES_USER=neondb_owner -e POSTGRES_PASSWORD=owner \
  -e POSTGRES_DB=coredb -p 127.0.0.1:55432:5432 postgres:18-alpine >/dev/null
cat > "$E2E/ntfy.yml" <<YAML
base-url: http://$HOST:18090
listen-http: ":80"
auth-file: /var/lib/ntfy/user.db
auth-default-access: deny-all
YAML
docker run -d --name "$NTFY" -v "$E2E/ntfy.yml:/etc/ntfy/server.yml:ro" --tmpfs /var/lib/ntfy \
  -p 127.0.0.1:18090:80 ${E2E_HOST:+-p "$HOST:18090:80"} binwiederhier/ntfy serve >/dev/null

# psql from the container itself, so the host needs no Postgres client.
psql() { docker exec -i "$PG" psql -U neondb_owner -d coredb "$@"; }
wait_for Postgres 60 psql -c 'select 1'
log "migrating"
psql -qc 'CREATE SCHEMA IF NOT EXISTS coregateway'
goose -dir "$ROOT/internal/db/migrations" postgres "$OWNER_URL&options=-c%20search_path%3Dcoregateway" up >/dev/null
sed 's/REPLACE_ME/gwpw/' "$ROOT/internal/db/bootstrap.sql" | psql -q
sed 's/REPLACE_ME/cbpw/' "$ROOT/services/coreban/internal/db/bootstrap.sql" | psql -q
MIGRATION_URL="$OWNER_URL&options=-c%20search_path%3Dcoreban" DATABASE_URL=unused JWT_JWKS_URL=unused \
  "$E2E/bin/coreban" migrate >/dev/null
# corefinance keeps its own goose version table, next to the gateway's.
psql -qc 'CREATE SCHEMA IF NOT EXISTS corefinance'
goose -table corefinance.goose_db_version -dir "$ROOT/services/corefinance/internal/db/migrations" postgres \
  "$OWNER_URL&options=-c%20search_path%3Dcorefinance" up >/dev/null
sed 's/REPLACE_ME/cfpw/' "$ROOT/services/corefinance/internal/db/bootstrap.sql" | psql -q
# Draw's board storage: its own schema and DML-only runtime role.
psql -qc 'CREATE SCHEMA IF NOT EXISTS coredraw'
goose -table coredraw.goose_db_version -dir "$ROOT/services/coredraw/internal/db/migrations" postgres \
  "$OWNER_URL&options=-c%20search_path%3Dcoredraw" up >/dev/null
sed 's/REPLACE_ME/cdpw/' "$ROOT/services/coredraw/internal/db/bootstrap.sql" | psql -q

wait_for ntfy 30 curl -sf http://localhost:18090/v1/health
docker exec -e NTFY_PASSWORD=corebanpw "$NTFY" ntfy user add coreban >/dev/null
docker exec "$NTFY" ntfy access coreban 'coreban-*' write-only >/dev/null
docker exec -e NTFY_PASSWORD=ownerpw "$NTFY" ntfy user add owner >/dev/null
docker exec "$NTFY" ntfy access owner coreban-e2e read-only >/dev/null
# ntfy prints the new token on stderr.
NTFY_TOKEN=$(docker exec "$NTFY" ntfy token add coreban 2>&1 | awk '{print $2}')
[ -n "$NTFY_TOKEN" ] || die "could not create the ntfy token for coreban"

# Retried until S3 answers: creating the bucket is the readiness check.
wait_for "the S3 bucket" 30 "$E2E/bin/s3setup" -endpoint http://localhost:19070 \
  -access "$S3_KEY" -secret "$S3_SECRET" -origins "http://localhost:3001${E2E_HOST:+,http://$HOST:3001}"

[ -f "$E2E/jwt.pem" ] || openssl genpkey -algorithm ed25519 -out "$E2E/jwt.pem"

log "starting fake exchange rates :16970"
PORT=16970 node "$ROOT/scripts/e2e-fake-rates.mjs" > "$E2E/rates.log" 2>&1 &
echo "rates $!" >> "$E2E/pids"
wait_for "fake exchange rates" 10 curl -sf http://localhost:16970/currencies

log "starting gateway :18080"
env -i PATH="$PATH" HOME="$HOME" \
  DATABASE_URL="postgresql://coregateway_role:gwpw@localhost:55432/coredb?sslmode=disable" \
  PORT=18080 ENV=development ALLOWED_ORIGINS="http://localhost:3001${E2E_HOST:+,http://$HOST:3001}" \
  COREBAN_URL=http://localhost:16972 COREFINANCE_URL=http://localhost:16969 COREDRAW_URL=http://localhost:16971 \
  ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  JWT_KID=e2e JWT_ISSUER=https://gateway.internal JWT_AUDIENCE=corefinance,coredraw,coreban \
  JWT_TTL_SECONDS=300 JWT_PRIVATE_KEY_FILE="$E2E/jwt.pem" \
  "$E2E/bin/coregateway" > "$E2E/gateway.log" 2>&1 &
echo "gateway $!" >> "$E2E/pids"
wait_for gateway 30 curl -sf http://localhost:18080/.well-known/jwks.json

log "starting coreban :16972"
cat > "$E2E/coreban.env" <<ENV
PORT=16972
DATABASE_URL=postgresql://coreban_role:cbpw@localhost:55432/coredb?sslmode=disable
JWT_ISSUER=https://gateway.internal
JWT_AUDIENCE=coreban
JWT_JWKS_URL=http://localhost:18080/.well-known/jwks.json
NTFY_URL=http://localhost:18090
NTFY_TOKEN=$NTFY_TOKEN
REMINDER_CAP=5
S3_ENDPOINT=http://localhost:19070
S3_PUBLIC_ENDPOINT=http://$HOST:19070
S3_BUCKET=coreban-attachments
S3_ACCESS_KEY_ID=$S3_KEY
S3_SECRET_ACCESS_KEY=$S3_SECRET
S3_REGION=us-east-1
ATTACHMENT_QUOTA=1GB
JOURNAL_DIR=$E2E/journal
JOURNAL_ASSETS_DIR=$E2E/assets
ENV
# The journal's folders (coregateway#177), as the homelab's
# ~/vault/Personal/Journal and ~/vault/assets would be: e2e specs fill them.
rm -rf "$E2E/journal" "$E2E/assets" && mkdir -p "$E2E/journal" "$E2E/assets"
# The journal service (coreban#71) alone reads them; coreban forwards to it.
env -i PATH="$PATH" HOME="$HOME" $(cat "$E2E/coreban.env") PORT=16973 "$E2E/bin/coreban" journal > "$E2E/coreban-journal.log" 2>&1 &
echo "coreban-journal $!" >> "$E2E/pids"
wait_for coreban-journal 30 curl -sf http://localhost:16973/health
env -i PATH="$PATH" HOME="$HOME" $(cat "$E2E/coreban.env") JOURNAL_URL=http://localhost:16973 "$E2E/bin/coreban" > "$E2E/coreban.log" 2>&1 &
echo "coreban $!" >> "$E2E/pids"

# The page vault worker (coreban#60), keeping .e2e/vault: e2e specs read
# and write that folder as the homelab's ~/vault/core would be.
rm -rf "$E2E/vault" && mkdir -p "$E2E/vault"
env -i PATH="$PATH" HOME="$HOME" $(cat "$E2E/coreban.env") VAULT_DIR="$E2E/vault" "$E2E/bin/coreban" vault > "$E2E/coreban-vault.log" 2>&1 &
echo "coreban-vault $!" >> "$E2E/pids"
wait_for coreban 30 curl -sf http://localhost:16972/health

log "starting corefinance :16969"
env -i PATH="$PATH" HOME="$HOME" PORT=16969 ENV=development \
  DATABASE_URL="postgresql://corefinance_role:cfpw@localhost:55432/coredb?sslmode=disable" \
  RATE_URL=http://localhost:16970 LIVE_RATE_URL=http://localhost:16970/live \
  JWT_ISSUER=https://gateway.internal JWT_AUDIENCE=corefinance \
  JWT_JWKS_URL=http://localhost:18080/.well-known/jwks.json \
  "$E2E/bin/corefinance" > "$E2E/corefinance.log" 2>&1 &
echo "corefinance $!" >> "$E2E/pids"
wait_for corefinance 30 curl -sf http://localhost:16969/health

log "starting coredraw :16971"
env -i PATH="$PATH" HOME="$HOME" PORT=16971 ENV=development \
  DATABASE_URL="postgresql://coredraw_role:cdpw@localhost:55432/coredb?sslmode=disable" \
  JWT_ISSUER=https://gateway.internal JWT_AUDIENCE=coredraw \
  JWT_JWKS_URL=http://localhost:18080/.well-known/jwks.json \
  "$E2E/bin/coredraw" > "$E2E/coredraw.log" 2>&1 &
echo "coredraw $!" >> "$E2E/pids"
wait_for coredraw 30 curl -sf http://localhost:16971/health

if [ -n "${E2E_HOST:-}" ]; then
  log "building web for $HOST"
  (cd "$ROOT/web" && VITE_API_URL="http://$HOST:18080" node_modules/.bin/vite build --outDir "$E2E/web" --emptyOutDir) \
    > "$E2E/web-build.log" 2>&1 || die "web build failed (log: $E2E/web-build.log)"
  log "starting web http://$HOST:3001"
  (cd "$ROOT/web" && exec node_modules/.bin/vite preview --outDir "$E2E/web" --host "$HOST" --port 3001 --strictPort) \
    > "$E2E/web.log" 2>&1 &
else
  log "starting web :3001"
  (cd "$ROOT/web" && VITE_API_URL=http://localhost:18080 exec node_modules/.bin/vite --port 3001 --strictPort) \
    > "$E2E/web.log" 2>&1 &
fi
echo "web $!" >> "$E2E/pids"
wait_for web 60 curl -sf "http://$HOST:3001/"

log "up at http://$HOST:3001. admin: $ADMIN_EMAIL / $ADMIN_PASSWORD; ntfy subscriber: owner / ownerpw on coreban-e2e"
log "run the browser suite: cd web && pnpm e2e    stop: scripts/e2e-down.sh"
