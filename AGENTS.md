## Agent skills

### Issue tracker

Issues live as GitHub issues in `ejsadiarin/coregateway`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. Directories under `services/` are separate repos with their own `CONTEXT.md` and issues — read that repo's context before changing its code. See `docs/agents/domain.md`.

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

### Redeploy after every push: Flux, not Compose

CORE's production is the k3s cluster (`https://core.lab.ejsadiarin.com`), deployed by Flux from the `core-infra` repository (`~/personal/core-infra`, `apps/coregateway/`). To "redeploy" means to run new images there. A push to `main` only builds images tagged `sha-<commit>`; nothing in production changes until the tag does.

After each commit and push to `main` that changes what an image contains (docs-only pushes need no deploy), run `make deploy S="<repo>..." WHY="<why>"` (repos: `coregateway`, `coreban`, `corefinance`, `coredraw`; `make deploy-check` changes nothing; put your attribution line in `DEPLOY_TRAILER`). It does steps 1 to 4 below, services before the gateway and web. By hand, or when it stops: `docs/runbooks/core-on-k3s.md` section 3.

1. Wait for the repo's `image` workflow to pass.
2. **If any commit since the running version adds a goose migration, stop:** ask the user to run `make prod-migrate-up S=<repo>` on `orion` and wait until they have; then add `MIGRATED=<repo>`. Never run migrations against that database yourself.
3. Set the new tag on every image of that repo in `core-infra/apps/coregateway/`, commit, push.
4. Check that Flux applied the commit and every rollout finished (`,core-status` in `core-infra/scripts`), and report it. If a rollout fails, revert the tag commit and say so.

This works on `homelab` and on the laptop (`orion`): check `hostname`. `homelab` has read-only access to the cluster, enough to check a deploy, not to run `flux reconcile`: Flux applies a push within a minute or two. Migrations run on `orion` only, by the user. On any other machine, stop after step 1 and say so.

**Never run `make stack-up`, or `docker compose up` for this stack, on `homelab`:** it would start a second CORE on the old database. On `orion`, don't run `make stack-up` or start `compose.local.yml` unless the user asks.

To look at logs, events or pods: the runbook's section 6. Never print `coreban-journal`'s log, or lines about the journal from other logs: they can contain journal file names.
