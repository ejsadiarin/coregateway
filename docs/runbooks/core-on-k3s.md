# Runbook: CORE on k3s — deploy, watch, fix

CORE runs on the homelab k3s cluster since 2026-12-23, at
`https://core.lab.ejsadiarin.com` (tailnet only). Flux deploys it from the
`core-infra` repository, `apps/coregateway/`. This page is for daily work on
CORE; the platform itself is in
[`homelab-k3s.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md).

**In short:** push the code to `main` of its repo, then

```sh
make deploy-check                                         # what is live, what would change. Changes nothing
make prod-migrate-up S=corefinance                        # only with a new migration: the owner, on orion (section 4)
make deploy S="corefinance coregateway" WHY="<why>"       # coregateway, coreban, corefinance, coredraw
make prod-status                                          # Flux, versions, pods, database (APP=<app> for one)
```

Run them in this repository. After a migration, `make deploy` also needs
`MIGRATED=corefinance`. They use `~/.kube/homelab.yaml` whatever `KUBECONFIG` the shell has
(`PROD_KUBECONFIG=<file>` picks another). `make help` lists the rest. Section 3 has what a deploy does.

Two machines are set up for it, each with `core-infra` in
`~/personal/core-infra`:

| | `homelab` (daily development) | `orion` (the laptop) |
|---|---|---|
| Access | `core-dev`: reads CORE's pods, logs and database status, and Flux's status. No Secrets, no changes | Admin, and the key for the secrets |
| Deploy, check, go back (3, 5, 6) | Yes, without `flux reconcile`: wait a minute or two instead | Yes |
| Migrations, secrets, SQL, restarts, `,backup-now` (4, 8, part of 6) | No | Yes |

On `homelab`, never use `~/services` for this: it is an old clone of the same
repository, and the live Compose folder. Its token for `core-dev` expires on
2027-12-23; the account is `core-infra/apps/coregateway/core-dev.yaml`.

**Another machine** can deploy with only what is in the first three rows; the owner
decides which machines do (`AGENTS.md`):

| Needs | For |
|---|---|
| This repository with its submodules (`git clone --recurse-submodules`), each on `main` | Pushing code |
| `core-infra` cloned beside it, with push access | Changing the tag |
| `gh`, signed in (`gh auth status`) | Waiting for the image |
| Tailscale, `kubectl`, and `~/.kube/homelab.yaml` for the `core-dev` account | Watching it land. Without them, look from `orion` or `homelab` |
| Go, `goose`, `sqlc`, Node, `pnpm`, Docker | Building and testing, not deploying |

```sh
export KUBECONFIG=~/.kube/homelab.yaml
alias kc='kubectl -n coregateway'        # used below
```

## 1. Before and now

| | Compose (until 2026-12-23) | k3s |
|---|---|---|
| Deploy | `make stack-up` on `homelab`: builds there, restarts | Push code, GitHub builds the image, change its tag in `core-infra`, push: Flux applies it |
| What is running | Whatever was checked out | The `sha-` tags in `core-infra`'s `main` |
| A push to `main` of a CORE repo | Nothing, until `make stack-up` | Builds an image. **Production does not change** until the tag does |
| Downtime | A restart | None for the gateway, web, coreban-api, the journal and coremcp (two pods each); usually none for corefinance-api and coredraw-api (the new pod is ready first); seconds for the vault worker |
| Go back | Check out the old commit, build again | `git revert` in `core-infra` |
| Settings | `.env` files | `env:` in the manifests; secrets in `*.sops.yaml` |
| Logs | `make stack-logs S=…` | `,core-status <app>` or `kubectl logs` |

`make stack-up` must never run on `homelab` again (`AGENTS.md`).

## 2. What is what

| App (`-l app=…`) | Repo | Image | Manifest |
|---|---|---|---|
| `coregateway-api`, `web`, `coremcp` | coregateway | `coregateway-api`, `coregateway-web`, `coremcp` | One file each |
| `corefinance-api`, `corefinance-worker` (hourly at :05) | corefinance | `corefinance-api`, `corefinance-cron-worker` | One file each |
| `coredraw-api` | coredraw | `coredraw-api` | `coredraw-api.yaml` |
| `coreban-api`, `coreban-journal`, `coreban-vault-worker` | coreban | `coreban-api`, all three | Three files, **always the same tag** |
| `coredb`, `coredb-pooler-rw` | – | CloudNativePG | `coredb.yaml`, `coredb-pooler.yaml` |

## 3. Deploy a change

`make deploy S="<repos>" WHY="<why>"` (`scripts/deploy.sh`) does steps 2 to 6 for you, with the services
first and coregateway last. It stops, and says why, when an image did not build,
when a migration has not been run, or when `core-infra` has uncommitted changes. If
a rollout fails it prints the command to go back, and changes nothing more. On
`orion` it also has the cluster check the manifests before the push; on `homelab` it
waits for Flux instead. After the owner has run a migration:
`make deploy S=coreban WHY="<why>" MIGRATED=coreban`.

The same by hand, and what each step is for:

**1. Test, commit and push the code** to `main` of its repo. For a service,
also push coregateway with the submodule moved to that commit. A change to
docs only needs no deploy.

**2. Wait for the image.**

```sh
repo=coreban        # or coregateway, corefinance, coredraw
sha=$(git ls-remote https://github.com/ejsadiarin/$repo refs/heads/main | cut -f1)
run=$(gh run list -R ejsadiarin/$repo -w image -c "$sha" -L 1 --json databaseId --jq '.[0].databaseId')
echo "run: $run"        # empty: not registered yet, try again in a few seconds
gh run watch -R ejsadiarin/$repo "$run" --exit-status
```

Ask for the commit's own run (`-c`): right after a push, the newest run can
still be the previous build.

**3. Migrations first, if there are any** (section 4). The owner runs them.
Look at every commit since the version that is running, not only your own:
earlier pushes may never have been deployed.

```sh
(
  repo=coreban
  case $repo in coregateway) dir=~/personal/coregateway;; *) dir=~/personal/coregateway/services/$repo;; esac
  stop() { echo "STOP, nothing was checked: $1"; exit 1; }
  git -C ~/personal/core-infra fetch -q origin || stop "could not fetch core-infra"
  git -C "$dir" fetch -q origin || stop "could not fetch $repo"
  live=$(git -C ~/personal/core-infra grep -hoE "ejsadiarin/$repo-api:sha-[0-9a-f]+" origin/main -- apps/coregateway | head -1 | sed 's/.*sha-//')
  [ -n "$live" ] || stop "no running version of $repo found in core-infra"
  files=$(git -C "$dir" diff --name-only "$live" origin/main) || stop "could not compare $live with main"
  if echo "$files" | grep -E '\.sql$|(^|/)migrations?/'; then
    echo "SQL changed since $live (listed above): for a migration, section 4 before the tag"
  else
    echo "no migrations since $live"
  fi
)
```

Go on when the last line starts with "no migrations", when the files listed are
only queries (`internal/db/queries/`), or after section 4.
On "STOP", fix what it names and run it again: it doesn't mean there are none.

**The order, when a service and the web both changed:** deploy the service,
wait until its rollout has finished (step 6), then deploy the web. Never both in one
commit when the web sends something new. An older service ignores a field it
doesn't know and still answers "saved", so the app drops its copy and what was
typed is lost (coregateway#272). The same goes for two services, when one sends the other
something new: the one that receives it goes first.

**4. Change the tag in `core-infra`.** This moves every image of that repo to
its newest commit on `main`:

```sh
repo=coreban
sha=$(git ls-remote https://github.com/ejsadiarin/$repo refs/heads/main | cut -c1-7)
case $repo in coregateway) images='coregateway-api|coregateway-web|coremcp';; *) images="$repo-[a-z-]+";; esac
cd ~/personal/core-infra && git pull --ff-only
sed -i -E "s#(ghcr\.io/ejsadiarin/($images)):sha-[0-9a-f]+#\1:sha-$sha#" apps/coregateway/*.yaml
git diff
```

**5. Push it.** Flux applies it within a minute or two; `reconcile` only saves
the wait, and works on `orion` only:

```sh
git commit -am "deploy($repo): sha-$sha" && git push
flux reconcile kustomization apps --with-source      # orion only
```

**6. Watch it land, then check the feature in the browser.** First see your
commit under "Flux" in `,core-status`: before that, `rollout status` reports the
old pods as fine.

```sh
for d in $(kc get deploy -o name | grep -v pooler); do kc rollout status "$d" --timeout=3m; done
~/personal/core-infra/scripts/,core-status
```

A pod being replaced stops taking requests on SIGTERM and lets those under way
finish, for up to 20 seconds (25 for coremcp, 5 for corefinance). The gateway
gives a running database backup the same 20 seconds.
Kubernetes kills the pod after 30 (`terminationGracePeriodSeconds`), so keep the
wait below that. A request that needs longer, such as a large upload or
export, can still be cut by a deploy: do it again.

After deploying corefinance, look again once the clock has passed five past the
hour: `corefinance-worker` is a CronJob, so the rollouts above don't cover it.
Its "last run" in `,core-status` must be from this hour, with the new tag. A
run that can't start is ended after 15 minutes, and the next hour tries again.

A bad image does not take CORE down where two pods run, or one is replaced
only once the new one is ready: the old pods keep serving and `rollout
status` times out. Go to section 5 or 7.

## 4. Migrations

Nothing migrates by itself. Run them **before** the tag changes, and keep them
backward compatible: the old pods still run on the new schema for a while.
The owner runs them, on `orion`:

```sh
make pull                                  # this repository and every service, at the newest main
make prod-migrate-status                   # applied and pending, every service (S=<service> for one)
make prod-migrate-up S=corefinance         # coregateway, corefinance, coredraw or coreban
```

`prod-migrate-up` (`scripts/prod-migrate.sh`) shows what is pending and asks for the
service's name. Then it takes a backup (`make prod-backup`), runs the migrations and
checks that nothing is pending. `BACKUP=0` skips the backup, when there is a fresh one.
With nothing pending it does nothing.

It runs as the database owner, through a tunnel straight to the primary (never the
pooler: goose holds a lock for its whole session). It stops when the checkout isn't at
the newest `main`, where a missing migration would show as nothing pending. If it shows
"lost connection to pod", run `make prod-migrate-status` before anything else.

A migration waits for a lock for 10 seconds at most, then fails cleanly and can be run
again. The nightly `pg_dump` can hold one, and every query on that table would queue
behind the wait.

**Removing something takes two releases.** A column, table or constraint that code
still uses can't go in the release that stops using it: the old pods break during the
rollout, and going back breaks for good.

1. Ship and deploy the code that no longer reads or writes it.
2. In a later release, once that is live, ship the migration that drops it. Start the
   file with `-- contract: needs <sha> live`, the commit of step 1.

A rename is the same: add the new one, move the code and the data, drop the old one
later. In one release, a new `NOT NULL` column needs a default, and a new `CHECK` must
hold for the rows the old code writes: otherwise add it a release later.

`make migrate-up`, here or in a service's repository, is for the database in that
`.env`, not for production.

A service whose newest migration has not run refuses to start, so a deploy that
got ahead of its migration stops at the first new pod: it shows
`CrashLoopBackOff`, its log names the migration, and the old pods keep serving.
Run `make prod-migrate-up` and the pod starts by itself within a few minutes. Two are
not covered by an old pod meanwhile: `coreban-vault-worker`, which has one pod
and stops before the new one starts, and `corefinance-worker`, whose hourly run
fails. Both catch up afterwards. A database that is ahead, as after section 5,
is fine.

## 5. Go back

Never run a migration's Down on production (`make migrate-down`, `migrate-redo`): it
drops tables with what is in them. Fix forward with a new migration. The targets ask for
a typed "erase" first.

```sh
cd ~/personal/core-infra && git log --oneline -5 -- apps/coregateway
git revert --no-edit <the deploy commit> && git push
flux reconcile kustomization apps --with-source      # orion only
```

Go back in the opposite order of the deploy: the web first, and once its rollout
has finished, the service (section 3, "The order"). Open tabs keep the newer
web until they are reloaded, so don't add anything meanwhile.

This does not undo a migration, which is why they stay backward compatible.
`kubectl rollout undo` works for a minute at most: Flux puts Git's version back.
To restore data: [`coredb-backup-restore.md`](../deploy/coredb-backup-restore.md)
for a dump, [`homelab-backup-restore.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-backup-restore.md)
for the database at a given time.

## 6. Watch it

Start with this; it only reads (`core-infra/scripts/,core-status`):

```sh
make prod-status                     # everything
make prod-status APP=coreban-api     # one app: pods, events, errors, log
```

By hand:

| Question | Command |
|---|---|
| Did Flux apply my push? | `flux get kustomizations` (the revision is `core-infra`'s commit) |
| Why did Flux not? | `flux events --for Kustomization/apps`; `flux logs --kind=Kustomization --name=apps --since=1h` |
| Are the pods fine? | `kc get pods -o wide` (READY, RESTARTS, the node) |
| Why is a pod not starting? | `kc describe pod <pod>`: the Events at the end |
| What happened lately? | `kc get events --sort-by=.lastTimestamp \| tail -20` |
| Follow a log, both pods | `kc logs -f -l app=coregateway-api --prefix --tail=50` |
| Why did it crash? | `kc logs <pod> --previous` |
| One request across services | Take its `request_id` from the gateway's log: `kc logs -l 'app in (coregateway-api,coreban-api,corefinance-api,coredraw-api)' --prefix --since=1h --tail=-1 \| grep <id>` |
| CPU and memory | `kc top pods`; `kubectl top nodes` |
| Is traffic blocked? | `https://hubble.lab.ejsadiarin.com`, namespace `coregateway` |
| The database | `kubectl cnpg status coredb -n coregateway` |
| A SQL prompt | `kubectl cnpg psql coredb -n coregateway -- -d coredb` (as the superuser: read only, unless you mean it) |
| The last recurring-entries job | `,core-status corefinance-worker` |
| Restart one app | `kc rollout restart deploy/<app>` |

**Agents:** `coreban-journal`'s log, and any line about the journal in other
logs, can contain journal file names. Add `| grep -vi journal`, and don't print
`coreban-journal`'s log at all.

Backups: the check on `sirius` alerts the phone at 06:00 if one is missing;
`,backup-now --check` shows their age now.

Dashboards and stored logs: `https://grafana.lab.ejsadiarin.com` (since 2026-12-29;
[build guide](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md)
section 17, which also has the state of the alerts). Of CORE it stores only the logs of `coredraw-api`,
`corefinance-api`, `corefinance-worker`, `coremcp` and the database pooler: the others
can contain journal file names. A deleted pod of those is gone with its log.

## 7. When something is wrong

| You see | Likely cause | Do |
|---|---|---|
| `ImagePullBackOff` | The tag does not exist: the build failed or is still running, or a typo | `gh run list -R ejsadiarin/<repo> -w image`; fix the tag |
| `CrashLoopBackOff` right after a deploy | A bad setting, or a migration that has not run (the log says which) | `kc logs <pod> --previous`; section 4 or 5 |
| Services restart two or three times when everything starts at once | They wait for the gateway's keys | Nothing: it settles in a minute |
| A pod stays `Pending` | No node can take it: one pod per node is a rule for some, and the journal and vault worker need `sirius` | `kc describe pod <pod>`; `kubectl get nodes` |
| `flux get kustomization apps` is not Ready | A manifest does not validate, or another Kustomization is still working | Its message; `flux events --for Kustomization/apps` |
| My `kubectl edit` disappeared | Flux put Git's version back | Change it in `core-infra` |
| 404 or no answer from `core.lab` | Tailscale is off, or the route is missing | `tailscale status`; `kc get httproute core` |
| 503 on the journal only | `coreban-journal` is down | `kc get pods -l app=coreban-journal` |
| One service can't reach another, or an outside address, and times out | A network policy doesn't allow it: new calls need a rule in core-infra's `apps/coregateway/network-policies/` | On `orion`, the `hubble observe` command in the [build guide](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md) section 15.7 |
| Uploads fail in the browser | The address is not in the bucket's CORS policy | [`coreban-attachments.md`](../deploy/coreban-attachments.md) section 3 |

## 8. Change a setting or a secret

A plain setting is an `env:` entry in the manifest: edit, push, done. For a
secret, `sops apps/coregateway/<app>.sops.yaml` opens it decrypted in your
editor and encrypts it again on save. After the push, Reloader restarts the
gateway, corefinance-api, coredraw-api and coreban-api by itself. The journal
and the vault worker read coreban's secret too, and need
`kc rollout restart deploy/coreban-journal deploy/coreban-vault-worker`.

A **new** variable needs both: the code that reads it and the manifest that
sets it. Push the manifest with the new tag, in one commit.

## 9. Developing

Develop as before, against a throwaway stack and never against production's
database: `make local-up` (own Postgres and S3) or `make e2e-up`
([README](../../README.md)). Production is only ever the cluster.
A new service: [`adding-a-service.md`](../adding-a-service.md) for the code,
then a manifest in `core-infra/apps/coregateway` shaped like
`coredraw-api.yaml`, its own role and secret, and its image workflow.
