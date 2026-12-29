# coredb: in-app backups and restore

The gateway backs up the whole shared database (`coredb`, every service's
schema) by running `pg_dump` against the owner connection, and keeps the
files in its backup folder ([ADR-0006](../adr/0006-gateway-runs-database-backups.md)).
This runbook covers where those files are, how to get them off, and how to
restore from one by hand. **The app never restores.**

- [1. What is taken, and where it lives](#1-what-is-taken-and-where-it-lives)
- [2. Copy a backup off](#2-copy-a-backup-off)
- [3. Pick a pg_restore](#3-pick-a-pg_restore)
- [4. Before any restore](#4-before-any-restore)
- [5. Restore everything](#5-restore-everything)
- [6. Restore one service's schema](#6-restore-one-services-schema)
- [7. Verify](#7-verify)

Since 2026-12-23 production's database is `coredb` in the k3s cluster, run by
CloudNativePG. **For a whole restore there, use CloudNativePG's own backups
first**: they reach any minute, and the steps are in
[`homelab-backup-restore.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-backup-restore.md).
The dumps on this page are the second way back, and the way to copy one
service's schema. `scripts/coredb-restore.sh` restores a whole dump and checks
it; how it ran against the cluster is in the
[build guide](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md) section 15.8. The Compose
Postgres it was written for is stopped
([its page](https://github.com/ejsadiarin/core-infra/blob/main/docs/archive/coredb-local-postgres.md)).

The restores below were also tested against the dev compose stack
(`scripts/local.sh up coregateway-api`) on 2026-11-26. There use port `25432`
and password `owner`.

---

## 1. What is taken, and where it lives

| | |
|---|---|
| Nightly | 02:00 Asia/Manila, by the gateway itself. If that fails or is cut short, again each hour until noon; if the gateway was down, when it starts |
| Manual | **Back up now** on the admin **Backups** page |
| Kept | The three newest successful backups, nightly and manual together; a failed run deletes nothing |
| Format | `pg_dump --format=custom`, one file per backup, mode `0600` |
| Name | `coredb-<nightly\|manual>-<UTC yyyymmddThhmmssZ>-pg<server major>.dump` |
| Not included | coreban's attachment files in R2 ([`coreban-attachments.md`](./coreban-attachments.md)) |

| Where the gateway runs | Folder |
|---|---|
| Compose (stopped 2026-12-23) | Host `~/services/coregateway/backups`, owned by UID 10001 |
| k3s ([`homelab-k3s.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md) 15.3) | PVC `coregateway-backups` (Longhorn, ReadWriteMany) at `/backups` in both gateway pods |

The folder also holds `.lock` while a backup runs and `last-failure.json`
after a failed one. Neither is a backup.

A gateway that stops lets a running backup finish, within the 20 seconds
requests get. A longer one is cut short: it leaves no file and no lock, and the
next try takes it again. A gateway killed mid-backup leaves its `.lock`, which
others take over once it is an hour old.

Every morning `backup-check` on `sirius` alerts when the newest dump is over 26
hours old
([core-infra `homelab-backup-restore.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-backup-restore.md)
2.3). A failure also shows on the **Backups** page.

The name's `pg<major>` is the **server's** major version when the backup was
taken. The files themselves are written by the gateway image's `pg_dump` 18
(17 before 2026-11-30).

## 2. Copy a backup off

Pick the newest file from the **Backups** page or the folder listing.

The local stack, from the container (its folder is a named volume):

```sh
docker cp <gateway container>:/backups/coredb-manual-20261126T154220Z-pg17.dump .
```

k3s, from the laptop:

```sh
POD=$(kubectl -n coregateway get pod -l app=coregateway-api -o name | head -1)
kubectl -n coregateway exec "$POD" -- ls -l /backups
kubectl -n coregateway cp "${POD#pod/}:/backups/coredb-nightly-20261126T180000Z-pg17.dump" \
  ./coredb-nightly-20261126T180000Z-pg17.dump
```

The Longhorn volume is also in the nightly Longhorn backup to B2
(`homelab-k3s.md` section 18), so a lost cluster still has an off-site copy:
restore the `coregateway-backups` volume first, then copy from it.
core-infra's `,backup-now` also sends the volume to B2, by hand. It takes the dumps that
are there and makes no new one: for a fresh one, press **Back up now** first.

## 3. Pick a pg_restore

`pg_restore` must be at least as new as the `pg_dump` that wrote the file.
That is the gateway image's client (`postgresql18-client` in
`Dockerfile.coregateway-api`), not the `pg<major>` in the name, which is the
server's. Read it from the listing's `Dumped by pg_dump version` line and use
that major's Postgres image instead of whatever the laptop has:

```sh
pg18() { docker run --rm -i --network host -v "$PWD":/restore -w /restore \
  -e PGPASSWORD -e PGPORT -e PGSSLMODE postgres:18-alpine "$@"; }
pg18 pg_restore --list coredb-nightly-20261126T180000Z-pg17.dump | head
```

The listing's header shows `Dumped from database version` (the server) and
`Dumped by pg_dump version`. Under zsh, keep `pg18` a function: a variable
holding the command is not split into words.

## 4. Before any restore

1. **Restore into a copy first when you can:** an empty database in the
   same cluster, such as `coredb_drill`. Roles are cluster-wide, so the
   runtime roles a backup grants to already exist. In a new cluster, create
   them first (roles are not in a backup;
   [`coredb-local-postgres.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/archive/coredb-local-postgres.md) section 5), or
   add `--no-owner --no-privileges`.
2. **Restoring over the live database:** stop everything that writes to it,
   or a restore races live writes.
   - The local stack: `docker compose stop` the APIs and the worker.
   - k3s, from `orion`. Suspend Flux first, or it starts them again within
     minutes:

     ```sh
     flux suspend kustomization apps
     kubectl -n coregateway scale deploy --all --replicas=0
     kubectl -n coregateway patch cronjob corefinance-worker -p '{"spec":{"suspend":true}}'
     ```

     Afterwards, `flux resume kustomization apps`: Flux puts the replica
     counts back. Check them with `,core-status`, and set the CronJob's
     `suspend` back to `false` yourself.
3. Connect as the owner over the **direct** host, the same connection as
   `MIGRATION_URL` (the pooler drops session settings `pg_restore` relies on).
   Pass the password through `PGPASSWORD`, never on the command line:

   ```sh
   export PGPASSWORD='<owner password>'
   export PGPORT=25432        # the dev stack
   OWNER_HOST=127.0.0.1
   # The cluster: PGPORT=5432, and OWNER_HOST is the address printed by
   #   kubectl -n coregateway get svc coredb-rw -o jsonpath='{.spec.clusterIP}'
   ```

   For the cluster, run `pg_restore` on `homelab`, which reaches that address.
   Don't go through `kubectl port-forward`: one reset closes the tunnel in the
   middle of a restore.

## 5. Restore everything

A backup taken on Neon carries two entries for Neon's own `cloud_admin` and
`neon_superuser` roles (default privileges in `public`). Outside Neon those
roles do not exist and `--exit-on-error` stops on them, so leave them out:

```sh
F=coredb-nightly-20261126T180000Z-pg17.dump
pg18 pg_restore --list "$F" | grep -v ' cloud_admin$' > all.list
```

Into an empty database (a fresh one, or a drill copy):

```sh
pg18 pg_restore -h "$OWNER_HOST" -U neondb_owner -d <empty database> \
  --exit-on-error -L all.list "$F"
```

Over the live database, replacing every object in the backup:

```sh
pg18 pg_restore -h "$OWNER_HOST" -U neondb_owner -d coredb \
  --exit-on-error --clean --if-exists -L all.list "$F"
```

`scripts/coredb-restore.sh <file> <database> [--replace]` does the empty-database
form (with `--replace`, it drops and recreates the database first), then
checks every table's row count against the dump.

Then start the services again.

## 6. Restore one service's schema

Use this when one service's data is wrong and the others must keep their
newer data. **Do not use `pg_restore -n <schema>`**: it restores the tables
but not the schema itself or its grants, so it fails on a dropped schema and
leaves the service's runtime role without access.

Filter the archive's table of contents to the schema instead. That keeps the
schema, its tables, data, sequences and every grant together:

```sh
F=coredb-nightly-20261126T180000Z-pg17.dump
pg18 pg_restore --list "$F" | grep -E ' corefinance( |$)' > corefinance.list
grep -E 'SCHEMA|ACL' corefinance.list | head    # schema and grants are in it
```

Schema gone (dropped, or a fresh database that already has the others):

```sh
pg18 pg_restore -h "$OWNER_HOST" -U neondb_owner -d coredb \
  --exit-on-error -L corefinance.list "$F"
```

Schema still there, rolled back to the backup:

```sh
pg18 pg_restore -h "$OWNER_HOST" -U neondb_owner -d coredb \
  --exit-on-error --clean --if-exists -L corefinance.list "$F"
```

Swap `corefinance` for `coregateway`, `coredraw` or `coreban` as needed.
Stop only the services that write to that schema. Each schema is
self-contained: corefinance's `uuid_generate_v7()` lives in `corefinance`
since its migration 00022. Backups from before that carry the `pg_uuidv7`
extension instead; see [`coredb-local-postgres.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/archive/coredb-local-postgres.md)
section 4 for restoring one.

Restoring `coregateway` alone also rolls back users, sessions and API keys:
sessions created since the backup stop working and everyone signs in again.

## 7. Verify

```sh
pg18 psql -h "$OWNER_HOST" -U neondb_owner -d coredb -Atc \
  "select table_schema, count(*) from information_schema.tables
   where table_schema like 'core%' group by 1 order by 1"
pg18 psql -h "$OWNER_HOST" -U neondb_owner -d coredb -Atc \
  "select has_table_privilege('corefinance_role', 'corefinance.expenses', 'INSERT')"
```

Then start the services, sign in, and open the page that owns the restored
data. Each service's `goose_db_version` table comes back with its schema, so
its migrations resume from the restored version.
