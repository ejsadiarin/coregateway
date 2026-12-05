## Agent skills

### Issue tracker

Issues live as GitHub issues in `ejsadiarin/coregateway`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. Directories under `services/` are separate repos with their own `CONTEXT.md` and issues — read that repo's context before changing its code. See `docs/agents/domain.md`.

### Redeploy after every push

After each commit and push to `main` here, run `make stack-up` from the repo root. It rebuilds and restarts the compose stack, which serves as the homelab's production, so it runs the latest commit. Report whether it came up. If a pushed commit adds a goose migration, say so and give the user the `make migrate-up` step; don't run migrations against that database yourself.
