# Setting up CORE's parts, and where the homelab guides went

Deploying a change to production: [`../runbooks/core-on-k3s.md`](../runbooks/core-on-k3s.md).
Here: what CORE's parts need to be set up.

| Page | About |
|---|---|
| [`gateway-signing-key.md`](./gateway-signing-key.md) | The gateway's signing key: file permissions |
| [`coreban-attachments.md`](./coreban-attachments.md) | Images and videos: the R2 bucket |
| [`coreban-vault.md`](./coreban-vault.md) | The page vault, its worker, and the journal |
| [`coredb-backup-restore.md`](./coredb-backup-restore.md) | The gateway's own database dumps |

Everything about the cluster and the homelab moved to
[core-infra](https://github.com/ejsadiarin/core-infra) on 2026-12-24. Section
numbers did not change. The history up to `4b058d8` stays in this repository.

| Was here | Now in core-infra |
|---|---|
| `docs/deploy/homelab-k3s.md` | [`docs/homelab-k3s.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-k3s.md) |
| `docs/deploy/homelab-backup-restore.md` | [`docs/homelab-backup-restore.md`](https://github.com/ejsadiarin/core-infra/blob/main/docs/homelab-backup-restore.md) |
| `docs/deploy/immich-*.md` | [`docs/`](https://github.com/ejsadiarin/core-infra/tree/main/docs), same names |
| `docs/deploy/coredb-local-postgres.md` | [`docs/archive/`](https://github.com/ejsadiarin/core-infra/blob/main/docs/archive/coredb-local-postgres.md): that database is stopped |
| `deploy/`: key rotation jobs, `examples/` | [`docs/templates/`](https://github.com/ejsadiarin/core-infra/blob/main/docs/templates/README.md) |
| `deploy/coreban-vault-worker.yaml`, `deploy/gateway-deployment-patch.yaml` | Applied: [`apps/coregateway/`](https://github.com/ejsadiarin/core-infra/tree/main/apps/coregateway) |
| `deploy/cilium-networkpolicy.yaml` | Replaced: [`apps/coregateway/network-policies/`](https://github.com/ejsadiarin/core-infra/tree/main/apps/coregateway/network-policies) |
