# coredb: the local Postgres

Since 2026-11-30 the shared database `coredb` (every service's schema) runs
in the compose stack's own `postgres` service on the homelab instead of on
Neon ([ADR-0010](../adr/0010-shared-database-runs-on-the-homelab.md)). This
runbook covers how it is set up, how to rebuild it from nothing, how to
check that a backup restores, and how to go back to Neon.

Taking and restoring backups is in
[`coredb-backup-restore.md`](./coredb-backup-restore.md); the gateway's
nightly backup did not change.

- [1. What runs, and where](#1-what-runs-and-where)
- [2. Connecting](#2-connecting)
- [3. Migrations](#3-migrations)
- [4. Restore drill: is last night's backup restorable?](#4-restore-drill-is-last-nights-backup-restorable)
- [5. Rebuild from nothing](#5-rebuild-from-nothing)
- [6. Going back to Neon](#6-going-back-to-neon)
- [7. The cutover, 2026-11-30](#7-the-cutover-2026-11-30)

---

## 1. What runs, and where

| | |
|---|---|
| Service | `postgres` in `compose.yml` |
| Image | `ghcr.io/fboulnois/pg_uuidv7:1.6.0`: Postgres 17 with the `pg_uuidv7` extension the gateway's first migration creates |
| Data | `~/services/coregateway/postgres` (owned by UID 999, the image's `postgres`) |
| Port | `5433`, in the container and on `127.0.0.1` (the host's own Debian Postgres 15 keeps `5432`) |
| Name | `coredb` on the compose network (an alias of the service) |
| Owner | `neondb_owner`, a superuser, kept from Neon so the dumps and every repo's `bootstrap.sql` work unchanged |
| Runtime roles | `coregateway_role`, `corefinance_role`, `coredraw_role`, `coreban_role`, each DML-only on its schema with `search_path` set on the role |
| Backups | The gateway's own, unchanged: `~/services/coregateway/backups` ([`coredb-backup-restore.md`](./coredb-backup-restore.md)) |

The passwords are only in the `.env` files: the owner's in each
`MIGRATION_URL`, each role's in its repo's `DATABASE_URL`. `compose.yml`
carries none. The image reads `POSTGRES_PASSWORD` only when it creates a
cluster in an empty folder, which happens once (section 5).

The data folder is the live cluster. A file-level copy of it taken while it
runs (by restic, say) is not a consistent backup. The gateway's dumps are the
backups.

## 2. Connecting

Every URL has the same shape and works from the containers:

```text
DATABASE_URL=postgresql://<service>_role:<password>@coredb:5433/coredb?sslmode=disable
MIGRATION_URL=postgresql://neondb_owner:<password>@coredb:5433/coredb?options=-c%20search_path%3D<service>&sslmode=disable
```

To use the same URLs from the homelab itself (`make migrate-*`, `psql
"$MIGRATION_URL"`), the host has to resolve `coredb` to itself. Once per
host:

```sh
echo '127.0.0.1 coredb' | sudo tee -a /etc/hosts
getent hosts coredb     # 127.0.0.1  coredb
```

Without that line, use a shell in the container instead:

```sh
docker compose exec postgres psql -p 5433 -U neondb_owner -d coredb
```

There is no pooler. The Neon-era notes about `-pooler` hosts and PgBouncer
transaction mode no longer apply; the role-level `search_path` still does.

## 3. Migrations

Unchanged: `make migrate-up` in the repo being released, before its new
image goes out. It needs the `/etc/hosts` line from section 2 to run on the
homelab. Without it, give the host-side URL on the command line:

```sh
make migrate-up MIGRATION_URL="$(sed -n 's/^MIGRATION_URL=//p' .env | sed 's/@coredb:/@127.0.0.1:/')"
```

## 4. Restore drill: is last night's backup restorable?

`scripts/coredb-restore.sh` restores one backup into a database, then checks
that every table's row count matches the dump and that each runtime role has
its grants. Into a scratch database, it is safe while the stack runs:

```sh
cd ~/personal/coregateway
F=$(ls ~/services/coregateway/backups | grep '^coredb-nightly-' | tail -1)
docker compose cp coregateway-api:/backups/"$F" /tmp/"$F"   # the files are 0600 for UID 10001
scripts/coredb-restore.sh /tmp/"$F" coredb_drill
docker compose exec postgres psql -p 5433 -U neondb_owner -d postgres -c 'drop database coredb_drill'
rm /tmp/"$F"
```

It reads the owner password from `MIGRATION_URL` in `./.env`, or from
`PGPASSWORD`. A passing run ends with:

```text
rows match: 29 tables, 1945 rows
coregateway: coregateway_role grants ok
...
== coredb_drill restored and verified
```

On 2026-11-30, the nightly `coredb-nightly-20261129T180000Z-pg17.dump` and
the manual `coredb-manual-20261130T055252Z-pg17.dump` both passed this drill.

The script leaves out two entries every Neon dump has: default privileges in
`public` from Neon's `cloud_admin` role to `neon_superuser`. Neither role
exists outside Neon and nothing of ours uses them, and `--exit-on-error`
would stop on them.

## 5. Rebuild from nothing

Use this on a new host, or when the data folder is lost. You need the newest
backup file (section 2 of [`coredb-backup-restore.md`](./coredb-backup-restore.md))
and the passwords from the `.env` files.

1. **Create the cluster** in an empty folder. The image's entrypoint runs
   `initdb`, creates `neondb_owner` and `coredb`, and stops:

   ```sh
   mkdir -p ~/services/coregateway/postgres
   OWNER_PW=$(sed -n 's/^MIGRATION_URL=//p' .env | sed -E 's#^[^:]+://[^:]+:([^@]+)@.*#\1#')
   docker run -d --name coredb-init -e POSTGRES_USER=neondb_owner -e POSTGRES_DB=coredb \
     -e POSTGRES_PASSWORD="$OWNER_PW" \
     -v ~/services/coregateway/postgres:/var/lib/postgresql/data ghcr.io/fboulnois/pg_uuidv7:1.6.0
   docker logs -f coredb-init    # wait for "init process complete", then Ctrl-C
   docker rm -f coredb-init; unset OWNER_PW
   docker compose up -d postgres
   ```

2. **Create the runtime roles.** Roles are not in a backup. Each password is
   the one in that repo's `DATABASE_URL`:

   ```sh
   pw() { sed -n 's/^DATABASE_URL=//p' "$1" | sed -E 's#^[^:]+://[^:]+:([^@]+)@.*#\1#'; }
   docker compose exec -T postgres psql -p 5433 -U neondb_owner -d coredb -v ON_ERROR_STOP=1 \
     -v gw="$(pw .env)" -v cf="$(pw services/corefinance/.env)" \
     -v cd="$(pw services/coredraw/.env)" -v cb="$(pw services/coreban/.env)" <<'SQL'
   CREATE ROLE coregateway_role LOGIN PASSWORD :'gw';
   CREATE ROLE corefinance_role LOGIN PASSWORD :'cf';
   CREATE ROLE coredraw_role   LOGIN PASSWORD :'cd';
   CREATE ROLE coreban_role    LOGIN PASSWORD :'cb';
   ALTER ROLE coregateway_role SET search_path = coregateway;
   ALTER ROLE corefinance_role SET search_path = corefinance;
   ALTER ROLE coredraw_role   SET search_path = coredraw;
   ALTER ROLE coreban_role    SET search_path = coreban;
   SQL
   ```

3. **Restore the backup** over the empty `coredb`, with every service
   stopped:

   ```sh
   docker compose stop web coregateway-api corefinance-api coredraw-api coreban-api corefinance-cron-worker
   scripts/coredb-restore.sh /path/to/coredb-nightly-...-pg17.dump coredb --replace
   docker compose up -d
   ```

   Grants, default privileges and each schema's `goose_db_version` come back
   from the backup, so migrations resume where the backup left off.

With no backup at all (a brand-new install), follow the schema and
migration steps in the README's [Setting up the database](../../README.md#setting-up-the-database).

## 6. Going back to Neon

The cutover kept the Neon-era `.env` files and Neon's last backup in
`~/services/coregateway/neon-final/` (mode `0700`). Neon itself still holds
everything up to the cutover, and nothing has written to it since.

1. Take a manual backup (**Back up now** on the **Backups** page). This is now
   a backup of the local database.
2. Stop everything that writes, then restore that backup into Neon with
   section 5 of [`coredb-backup-restore.md`](./coredb-backup-restore.md)
   (`--clean --if-exists` over the live Neon database). That carries every
   change made since the cutover.
3. Put the Neon `.env` files back and recreate the containers:

   ```sh
   K=~/services/coregateway/neon-final/env
   cp "$K/.env" .env
   for s in corefinance coredraw coreban; do cp "$K/services_${s}_.env" "services/$s/.env"; done
   docker compose up -d
   ```

Step 2 is the one that matters. Skip it and you lose every write made since
the cutover.

## 7. The cutover, 2026-11-30

On 2026-11-30 Neon emailed that the month's compute allowance (100
compute-hours on the Free plan) was used up, so the compute would be
suspended until the next month (ADR-0007). The move went like this:

1. Created the cluster and the four runtime roles (section 5, steps 1 and 2)
   with new passwords.
2. Restore drill (section 4) on the newest nightly and manual backups.
3. Stopped `web`, the three downstreams and the worker. The gateway took a
   final manual backup of Neon.
4. Stopped the gateway, restored that backup into `coredb`
   (`scripts/coredb-restore.sh ... coredb --replace`), and checked it.
5. Copied the Neon `.env` files to `neon-final/env`. Then rewrote every
   `DATABASE_URL` and `MIGRATION_URL` to `coredb:5433`, keeping each
   `options=` (`search_path`) and dropping Neon's `sslmode`/`channel_binding`.
6. `docker compose up -d`, then a manual backup of the local database,
   restored into `coredb_drill` and checked, so the nightly path is proven
   end to end.
