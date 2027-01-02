@AGENTS.md

# Claude Code only

Every rule for working in this repository is in `AGENTS.md`, for any agent. Put new ones there; this file is only for what Claude Code alone needs.

- **Auto mode and permission settings don't allow migrations.** `make prod-migrate-up` is the owner's even when nothing would ask or block it.
- **Attribution:** pass the session's commit attribution line to a deploy: `DEPLOY_TRAILER="<that line>" make deploy ...`.
- **Memory:** a rule that any agent should follow goes in `AGENTS.md`, not only in Claude's memory.
