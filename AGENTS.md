## Agent skills

### Issue tracker

Issues live as GitHub issues in `ejsadiarin/coregateway`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. Directories under `services/` are separate repos with their own `CONTEXT.md` and issues — read that repo's context before changing its code. See `docs/agents/domain.md`.

### Homelab vault: `~/vault/core` only

The page vault (coreban's `coreban-vault-worker`) mirrors an admin's pages as Markdown files on the homelab disk at `~/vault/core`, which Syncthing already syncs to other devices. Agents may read and write **only inside `~/vault/core`** (`/home/ejs/vault/core`). Everything else under `~/vault` (its other folders, Syncthing's `.stfolder`, `.stversions` and config) is strictly off-limits: don't list, read or write it. Don't change Syncthing's setup. The worker runs as uid:gid `1000:1000`, which owns that folder; in compose it's a bind mount to `/vault`, and in k3s a `hostPath` volume on the node holding the folder, with one replica and the `Recreate` strategy. How it works, when it syncs (every 5 s) and how to move it are in `docs/deploy/coreban-vault.md`.

### Redeploy after every push

After each commit and push to `main` here, run `make stack-up` from the repo root. It rebuilds and restarts the compose stack, which serves as the homelab's production, so it runs the latest commit. Report whether it came up. If a pushed commit adds a goose migration, say so and give the user the `make migrate-up` step; don't run migrations against that database yourself.
