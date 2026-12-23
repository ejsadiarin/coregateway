#!/usr/bin/env bash
# scripts/coredb-restore.sh — restore one gateway backup into the compose
# Postgres and prove it: every table's row count must match the dump.
#
#   scripts/coredb-restore.sh <backup.dump> <database> [--replace]
#
# <database> must not exist (it is created), unless --replace, which drops and
# recreates it first. Stop every service that writes to it before --replace
# (core-infra docs/archive/coredb-local-postgres.md).
#
# Restore drill, safe while the stack runs:
#   scripts/coredb-restore.sh coredb-nightly-...-pg17.dump coredb_drill
#   then: ... psql -c 'drop database coredb_drill'
#
# Connects as neondb_owner to 127.0.0.1:5433 (compose.yml `postgres`). The
# password comes from PGPASSWORD, or else from MIGRATION_URL in ./.env. It
# runs pg_restore 18 in a container (at least the gateway's pg_dump, which
# wrote the file), so the host's own client never matters.
# Roles are not in a backup: the target cluster needs neondb_owner and the four
# <service>_role roles already (they are cluster-wide, so a drill database in
# the same cluster has them).
set -euo pipefail

usage() { echo "usage: $0 <backup.dump> <database> [--replace]" >&2; exit 2; }
[ $# -ge 2 ] || usage
dump=$1 db=$2 replace=${3:-}
[ -z "$replace" ] || [ "$replace" = --replace ] || usage
[ -f "$dump" ] || { echo "no such file: $dump" >&2; exit 1; }
[[ "$db" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "bad database name: $db" >&2; exit 1; }

if [ -z "${PGPASSWORD:-}" ]; then
  url=$(sed -n 's/^MIGRATION_URL=//p' .env 2>/dev/null | tr -d "\"'")
  case $url in *@coredb:5433/*) ;; *) echo "set PGPASSWORD: ./.env MIGRATION_URL is not the compose Postgres" >&2; exit 1 ;; esac
  PGPASSWORD=$(printf '%s' "$url" | sed -E 's#^[^:]+://[^:]+:([^@]+)@.*#\1#')
fi
export PGPASSWORD

dir=$(cd "$(dirname "$dump")" && pwd) file=$(basename "$dump")
pg18() { docker run --rm -i --network host -v "$dir":/restore -w /restore \
  -e PGPASSWORD postgres:18-alpine "$@"; }
psql_owner() { pg18 psql -h 127.0.0.1 -p 5433 -U neondb_owner -v ON_ERROR_STOP=1 -X "$@"; }

echo "== $file"
pg18 pg_restore --list "$file" | grep -E '^;     (Dumped|Archive created)'

# Neon grants default privileges in `public` from its own cloud_admin role to
# neon_superuser. Neither exists outside Neon and nothing of ours uses them.
list=$(mktemp) && trap 'rm -f "$list"' EXIT
pg18 pg_restore --list "$file" | grep -v ' cloud_admin$' > "$list"

exists=$(psql_owner -d coredb -Atc "select 1 from pg_database where datname = '$db'")
if [ -n "$exists" ]; then
  [ -n "$replace" ] || { echo "database $db exists; pass --replace to drop it first" >&2; exit 1; }
  echo "== dropping $db"
  psql_owner -d postgres -qc "drop database $db with (force)"
fi
psql_owner -d postgres -qc "create database $db"

echo "== restoring into $db"
docker run --rm -i --network host -v "$dir":/restore -v "$list":/toc.list:ro -w /restore \
  -e PGPASSWORD postgres:18-alpine \
  pg_restore -h 127.0.0.1 -p 5433 -U neondb_owner -d "$db" --exit-on-error -L /toc.list "$file"

echo "== checking"
want=$(pg18 pg_restore -f - --data-only "$file" |
  awk '/^COPY /{t=$2;n=0;next} /^\\\.$/{print t, n; t=""; next} t!=""{n++}' | sort)
got=$(psql_owner -d "$db" -At -F' ' <<'SQL' | sort
select format('select %L || '' '' || count(*) from %I.%I;',
              table_schema || '.' || table_name, table_schema, table_name)
from information_schema.tables
where table_schema like 'core%' and table_type = 'BASE TABLE' \gexec
SQL
)
if [ "$want" != "$got" ]; then
  echo "ROW COUNTS DIFFER (dump vs $db):" >&2
  diff <(echo "$want") <(echo "$got") >&2 || true
  exit 1
fi
echo "rows match: $(echo "$got" | wc -l) tables, $(echo "$got" | awk '{s+=$2} END {print s}') rows"
psql_owner -d "$db" -At -F' ' -c "
  select s, has_schema_privilege(s || '_role', s, 'USAGE')
         and has_table_privilege(s || '_role', s || '.goose_db_version', 'SELECT')
  from unnest(array['coregateway','corefinance','coredraw','coreban']) s" |
  while read -r s ok; do
    [ "$ok" = t ] || { echo "$s: ${s}_role lacks its grants" >&2; exit 1; }
    echo "$s: ${s}_role grants ok"
  done
echo "== $db restored and verified"
