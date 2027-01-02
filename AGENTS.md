## Agent skills

### Issue tracker

Issues live as GitHub issues in `ejsadiarin/coregateway`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Finding things

`docs/MODULE_MAP.md` has a row for each area: where it is, and its rules. Search it with `grep`, don't read it whole, and change the row in the same commit as the code.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. Directories under `services/` are separate repos with their own `AGENTS.md`, `CONTEXT.md` and issues — read that repo's context before changing its code. See `docs/agents/domain.md`.

### Homelab vault: `~/vault/core`, and the journal's metadata only

The page vault (coreban's `coreban-vault-worker`) mirrors an admin's pages as Markdown files at `~/vault/core`, which Syncthing syncs to other devices. The vault lives on `sirius` (core-infra `docs/homelab-k3s.md` section 3.2). `homelab`'s copy is receive-only (since 2026-12-25), so read and write the vault on `sirius` only. Agents may read and write **only inside `~/vault/core`** (`/home/ejs/vault/core`).

The journal (coregateway#177) is the owner's personal Obsidian journal, which `coreban-journal` (coreban's image run with `journal`; `coreban-api` forwards to it) reads and writes in place: `~/vault/Personal/Journal` (entries) and `~/vault/assets` (attachments). It is sensitive. In those two folders agents may only run scripts that print totals (counts, sizes, extensions, ownership, whether names match a pattern): **never print a file's name, never open, read, copy, write, move or delete a file there**, and never send anything from them anywhere. Build and test against made-up entries (`.e2e/journal`, `.e2e/assets`). Anything more needs the owner's say-so first, each time.

Everything else under `~/vault` (`~/vault/Personal` beyond `Journal`, its other folders, Syncthing's `.stfolder`, `.stversions` and config) is strictly off-limits: don't list, read or write it. Don't change Syncthing's setup. The worker runs as uid:gid `1000:1000`, which owns that folder; on k3s it's a `hostPath` volume on `sirius`, with one replica and the `Recreate` strategy. How it works and when it syncs (every 5 s) are in `docs/deploy/coreban-vault.md`.

### Docs ship with the change

A change to what a service does, or to how it is set up, configured, deployed or connected to, is done when its docs are in the same push:

1. **`README.md`** (this repo): the short version. Every service has a row and a setup entry under "Setup by service", linking to the detail.
2. **`docs/`** (this repo): the detailed version (`docs/deploy/`, `docs/runbooks/`, or the service's own file such as `docs/coremcp.md`). Only what is about CORE: the cluster, backups and the other homelab services are in core-infra's `docs/`, which has its own `AGENTS.md`.
3. **`services/<service>/README.md`**: that service's setup, environment variables, API and features. It is a separate repo, so commit and push it there. A service built from this repo has no such folder (coremcp: `docs/coremcp.md` takes its place; the web app: `web/README.md`).

Explain a thing fully in one of them and link to it from the others. Run `make check-refs` after editing `README.md`.

### Where knowledge goes

What someone needs to know to work here is written in this repository, where any person or agent can read it. An agent's private memory is not used: when you learn something that lasts (a rule, a preference, a trap), write it in the same push.

| What | Where |
|---|---|
| How to work here and with the owner | this file |
| How a feature behaves, and how its owner wants it | `web/README.md`, or the service's README |
| Deploying, operating, fixing | `docs/deploy/`, `docs/runbooks/` |
| A decision and why | `docs/adr/` |
| What a word means | `CONTEXT.md` |
| Work to do | a GitHub issue |

This repository is **public**: no secrets, and nothing personal about the owner. Leave such a thing out and tell them.

### Working with the owner

- **Finish the job.** Once a requested change works and its tests pass, commit, push to `main` and deploy it without asking: the owner tries it on their own devices, in production. For a service, push its repo first, then this repo with the submodule moved to that commit.
- **The owner runs every production migration**, and anything else that writes to the production database. See "Production" below.
- **Leave the issue open** until the owner says the change works for them. Comment what was pushed and deployed.
- **Say plainly what they have to do**, with the exact command and the machine (`orion` or `homelab`), and what you didn't test. Their shell is zsh, so commands must work there.
- **Prefer designs without manual steps**: no new environment variable, key or runbook, and no fixed deploy order, unless there is no good way around it. If a design needs one, offer the one without it first.
- **Never read `.env` or credential files**, here or under `~/services`, and never print a secret. Ask for a value, or give the owner a command to run. `docker inspect` is fine without `Env`.
- **Keep diffs to the change.** Run `gofmt` only on files you changed that were formatted before, because several committed ones are not. Never run prettier in `web/`: its config doesn't match the code, so match the style by hand (`tsc -b` and eslint are the checks). Leave changes that aren't yours alone.

### Use `make`

Start from the Makefile: `make help` lists every target. The work itself is in bash scripts under `scripts/` that the Makefile calls. A new routine task gets a script, a target, a line in `make help` and an entry in `.PHONY`, not a block to paste from a document. Run `make check-refs` after editing the Makefile.

| To | Run | Agents |
|---|---|---|
| See what is live and what a deploy would change | `make deploy-check` | yes |
| Deploy | `make deploy S="<repo>..." WHY="<why>" [MIGRATED="<repo>"]` | yes |
| See versions, pods and the database | `make prod-status [APP=<app>]` | yes, but never `APP=coreban-journal` |
| See production's applied and pending migrations | `make prod-migrate-status` | on `orion` |
| **Run production's migrations** | `make prod-migrate-up S=<repo>` | **never: the owner, on `orion`** |
| Back up the cluster | `make prod-backup` | only when asked, on `orion` |
| Browser tests on a throwaway stack | `make e2e-up`, `make e2e T=<spec>`, `make e2e-down` | yes; if a stack is already up it may be another session's, so ask before stopping it |
| Go tests | `make test-unit`, `make test` (here and in each service) | yes |

The Makefile's own `migrate-…` targets work on the database in that repo's `.env`, never on production. Agents don't run those either unless asked: that `.env` can name a database that matters. Test migrations on a throwaway Postgres (`make e2e-up`, or the services' integration tests).

### Production: Flux, not Compose

CORE's production is the k3s cluster (`https://core.lab.ejsadiarin.com`), deployed by Flux from the `core-infra` repository (`~/personal/core-infra`, `apps/coregateway/`). A push to `main` only builds images tagged `sha-<commit>`; nothing in production changes until the tag does.

After a push that changes what an image contains (docs, scripts and tests need no deploy), run `make deploy`. `S` is one or more of `coregateway` (the gateway, the web and coremcp), `coreban`, `corefinance` and `coredraw`. Put your attribution line in `DEPLOY_TRAILER`. It waits for the images, sets the tags in `core-infra`, pushes, and watches Flux and every rollout, services before the gateway and web. Report what it says. If a rollout fails, run the command it prints to go back, and say so. By hand, or when it stops: `docs/runbooks/core-on-k3s.md` section 3.

**When there is a migration** (`make deploy-check` lists it, and `make deploy` stops):

1. Keep it backward compatible: old pods run on the new schema for a while, and going back doesn't undo it.
2. Push, and check that the image built. Don't deploy: a service whose migration hasn't run refuses to start.
3. Tell the owner what it changes, and give them this for `orion`:
   ```sh
   make pull
   make prod-migrate-up S=<repo>
   ```
   It shows what is pending, asks, backs up, runs it and checks the result.
4. Wait until they say it ran. Only then `make deploy S="<repo> ..." MIGRATED=<repo> WHY="<why>"`. Never pass `MIGRATED` on a guess. They may have deployed too: `make deploy-check` says.

Don't work around that script's checks (a fake terminal, calling goose, psql or `make migrate-up` with production's address).

**Machines** (check `hostname`): `homelab` reads the cluster and can deploy; Flux applies a push within a minute or two. `orion`, the laptop, is the cluster's admin and has the key for the secrets, so migrations and backups run there. On any other machine, stop after the push and say so.

**Never run `make stack-up`, or `docker compose up` for this stack, on `homelab`:** it would start a second CORE on the old database. On `orion`, don't run `make stack-up` or start `compose.local.yml` unless the user asks.

To look at logs, events or pods: the runbook's section 6. Never print `coreban-journal`'s log, or lines about the journal from other logs: they can contain journal file names. Add `| grep -vi journal`.
