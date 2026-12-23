## Agent skills

### Issue tracker

Issues live as GitHub issues in `ejsadiarin/coregateway`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. Directories under `services/` are separate repos with their own `CONTEXT.md` and issues — read that repo's context before changing its code. See `docs/agents/domain.md`.

### Homelab vault: `~/vault/core`, and the journal's metadata only

The page vault (coreban's `coreban-vault-worker`) mirrors an admin's pages as Markdown files at `~/vault/core`, which Syncthing syncs to other devices. `~/vault` lives on `homelab` until it moves to `sirius` (`docs/deploy/homelab-k3s.md` section 3.2); after that, `homelab` holds a receive-only Syncthing copy, so read and write the vault on `sirius` only. Agents may read and write **only inside `~/vault/core`** (`/home/ejs/vault/core`).

The journal (coregateway#177) is the owner's personal Obsidian journal, which `coreban-journal` (coreban's image run with `journal`; `coreban-api` forwards to it) reads and writes in place: `~/vault/Personal/Journal` (entries) and `~/vault/assets` (attachments). It is sensitive. In those two folders agents may only run scripts that print totals (counts, sizes, extensions, ownership, whether names match a pattern): **never print a file's name, never open, read, copy, write, move or delete a file there**, and never send anything from them anywhere. Build and test against made-up entries (`.e2e/journal`, `.e2e/assets`). Anything more needs the owner's say-so first, each time.

Everything else under `~/vault` (`~/vault/Personal` beyond `Journal`, its other folders, Syncthing's `.stfolder`, `.stversions` and config) is strictly off-limits: don't list, read or write it. Don't change Syncthing's setup. The worker runs as uid:gid `1000:1000`, which owns that folder; in compose it's a bind mount to `/vault`, and in k3s a `hostPath` volume on `sirius`, with one replica and the `Recreate` strategy. How it works, when it syncs (every 5 s) and how to move it are in `docs/deploy/coreban-vault.md`.

### Docs ship with the change

A change to what a service does, or to how it is set up, configured, deployed or connected to, is done when its docs are in the same push:

1. **`README.md`** (this repo): the short version. Every service has a row and a setup entry under "Setup by service", linking to the detail.
2. **`docs/`** (this repo): the detailed version, covering Compose and k3s (`docs/deploy/`, `docs/runbooks/`, or the service's own file such as `docs/coremcp.md`).
3. **`services/<service>/README.md`**: that service's setup, environment variables, API and features. It is a separate repo, so commit and push it there. A service built from this repo has no such folder (coremcp: `docs/coremcp.md` takes its place; the web app: `web/README.md`).

Explain a thing fully in one of them and link to it from the others. Run `make check-refs` after editing `README.md`.

### CORE runs on k3s: never run `make stack-up` on `homelab`

CORE is moving from Compose on `homelab` to the k3s cluster (from 2026-12-23, `docs/deploy/homelab-k3s.md` sections 15 and 15.8). **Never run `make stack-up`, or `docker compose up` for this stack, on `homelab`**, during the move or after it: it would start a second CORE that writes to the old database. The one exception is the rollback in section 15.8 step 6, which is the owner's to run. On the laptop (`orion`), don't run `make stack-up` or start `compose.local.yml` unless the user asks.

A push to `main` deploys nothing by itself: it builds images tagged `sha-<commit>` on ghcr.io (section 15.1). The cluster runs a new image once its tag is changed in `core-infra` under `apps/coregateway/`, which the owner approves. If a pushed commit adds a goose migration, say so and give the user the `make migrate-up` step, which comes before the tag change (section 15.6); don't run migrations against that database yourself.
