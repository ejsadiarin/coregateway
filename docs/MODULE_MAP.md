# Module map

Where things are in this repository, a row for each area. Search it (`grep -i reminder docs/MODULE_MAP.md`) instead of reading it whole, then open the file: nearly every one starts with a comment that says what it is for. When you add, move or remove an area, change its row in the same commit.

How a feature behaves is in `web/README.md`; words are in `CONTEXT.md`; decisions are in `docs/adr/`. The services under `services/` are separate repositories with their own `README.md` and `AGENTS.md`.

## Gateway (Go)

| Path | For | Rules |
|---|---|---|
| `cmd/coregateway/` | The gateway's entry point | |
| `internal/server/` | HTTP server: every route, the proxy to each service, JWKS, shutdown | Routes and the scope each needs are in `internal/server/routes.go`. Each service has a scope test beside it (`coreban_scope_test.go`) |
| `internal/auth/` | Login, register, sessions, API keys (admin) | Keys are the gateway's alone (ADR-0004) |
| `internal/token/` | Short-lived internal JWTs for the services | Services verify them over JWKS and fail closed (ADR-0001, ADR-0002) |
| `internal/middleware/` | Request id, logging, who is calling, key scopes, headers passed on | The edge strips identity headers a client sends |
| `internal/user/`, `internal/timezone/` | Users, their timezone, deleting one | The timezone is the gateway's (ADR-0005). Deleting waits a week, then erases everywhere (ADR-0011) |
| `internal/services/` | Clients of corefinance, coreban and coredraw; erasing a user's data there | |
| `internal/monitor/` | The Services page: health checks, traffic, built-in services | Checks are kept in memory, not in the database |
| `internal/export/` | Export and import: one bundle, a part for each service | A new part goes in `Parts` here and `EXPORT_PARTS` in `web/src/lib/export.ts`. Parts are versioned and keep ids (ADR-0008) |
| `internal/backup/` | Nightly database backups | ADR-0006 |
| `internal/coremcp/`, `cmd/coremcp/` | The read-only MCP server for AI agents | Docs in `docs/coremcp.md`. Never the journal |
| `internal/db/` | Pool, `migrations/`, `queries/` and the generated `sqlc/` | Edit `queries/`, then `make sqlc`; never edit `sqlc/`. `old-migrations/` is history: add nothing there |
| `internal/config/`, `internal/helper/`, `internal/logger/`, `internal/crypto/`, `internal/session/` | Environment variables, JSON answers, logging, password hashing, cookies | |
| `proto/`, `schemas/` | Protobuf types; JSON schemas of the export and the gateway's own parts | |

## Web: pages

Routes are in `web/src/App.tsx`. A page is loaded with `lazyPage` (`web/src/lib/lazy-page.tsx`), whose path must be the route's. Read `web/DESIGN.md` before changing how anything looks.

| Path | For | Rules |
|---|---|---|
| `web/src/pages/dashboard/page.tsx`, `web/src/components/home/` | Home: tiles, coming up, quests, the drawn sky | Sky: `sky-*`, `village-*`, `story-*`, with `web/src/lib/sky.ts` and `web/src/lib/sky-colors.ts`. Add scenes, never drop one without asking |
| `web/src/pages/dashboard/kanban/` | Boards, cards, calendar, This week, reminders, templates | Plain logic is in the `*-logic.ts` files; writes go through `kanban-outbox.ts` and `reminders-outbox.ts` |
| `web/src/pages/dashboard/feed/` | The Feed, pages (notes as documents), the journal, attachments, PDF viewer | The journal is sensitive: see `AGENTS.md` |
| `web/src/pages/dashboard/budget/`, `web/src/components/budget/` | Money: overview, plan, phone view | |
| `web/src/components/budget/ledger/` | Expenses and Incomes: list, entry form, recurring rules, shares | The form is `entry-sheet.tsx`, for entries and rules both |
| `web/src/pages/dashboard/exchange.tsx`, `web/src/components/exchange/` | Exchange rates | |
| `web/src/pages/dashboard/draw/` | Draw: boards, the Excalidraw editor, saving and merging | Raise `SNAPSHOT_VERSION` when the saved shape changes. `icon-sprite.generated.ts` comes from `pnpm icons:gen` |
| `web/src/pages/dashboard/status/`, `web/src/components/status/`, `web/src/components/messages/` | Status: the 30-day constellation; Core's messages | |
| `web/src/components/quests/` | Daily quests, speaking games, Reflect | |
| `web/src/pages/dashboard/services.tsx`, `web/src/components/dashboard/` | The Services page | |
| `web/src/pages/dashboard/settings.tsx` | The one Settings page | Its sections are listed in `web/src/lib/settings-sections.ts` |
| `web/src/pages/dashboard/admin/` | Users, backups, API keys | Admins only |
| `web/src/pages/share/` | What another app shares into CORE | |

## Web: shared parts

| Path | For | Rules |
|---|---|---|
| `web/src/components/layout/` | Sidebar, phone navigation, header, command palette, quick add, bell | |
| `web/src/components/ui/` | Buttons, dialogs, sheets, toasts and other basics | Look here before making a new one |
| `web/src/components/markdown/` | Showing and editing markdown | |
| `web/src/hooks/` | Data and behaviour for components (`use-ledger`, `use-budget`, `use-reach`) | |
| `web/src/lib/` | Plain logic, no components, tests beside each file | Put new logic here, so it can be tested without a browser |
| `web/src/lib/api.ts`, `web/src/types/` | Calls to the gateway; the shapes of its answers | |
| `web/src/lib/outbox.ts`, `web/src/lib/outbox-*.ts`, `web/src/contexts/outbox-context.tsx` | The queue every write goes through, offline or not | ADR-0009. `web/public/sw.js` follows the same rules: change both |
| `web/src/lib/last-seen.ts`, `web/src/contexts/last-seen-provider.tsx` | What pages show without a connection | Raise `LAST_SEEN_VERSION` when a kept shape changes, or old copies break pages |
| `web/public/sw.js` | Service worker: offline app, background sending, push | |
| `web/src/lib/user-timezone.ts`, `web/src/hooks/use-today.ts` | The user's timezone and today in it | Use these for "today", not the device's date |
| `web/src/lib/format.ts`, `web/src/lib/ledger.ts`, `web/src/lib/exchange.ts`, `web/src/lib/own-rate.ts` | Money: showing it, entries, rates, the owner's own rate | Totals count pesos |
| `web/src/lib/preferences.ts` | Settings kept on this device | A new stored key goes in its list, or in the test's list of those left out of an export |
| `web/src/lib/owner-day.ts`, `web/src/hooks/use-today.ts` | Today, in the owner's saved timezone | Never the device's own date (`new Date()` formatted): services date by the owner's zone (ADR-0005) |
| `web/e2e/` | Browser tests; helpers in `web/e2e/fixtures.ts` | `make e2e-up`, `make e2e T=<spec>`, `make e2e-down` |

## Operations

| Path | For | Rules |
|---|---|---|
| `Makefile`, `scripts/` | Every command, and the bash behind it | `make help`. Who may run what is in `AGENTS.md` |
| `docs/deploy/`, `docs/runbooks/` | Setting things up; running and fixing them | Production: `docs/runbooks/core-on-k3s.md` |
| `.github/workflows/` | Builds the images on a push to `main` | Deploys nothing |
| `compose.local.yml`, `compose.yml` | A local stack of its own; the old Compose stack | Never `compose.yml` on `homelab` |
| `planning-docs/`, `logs/`, `ops/`, `.scratch/` | Old plans and notes | Not maintained: don't rely on them |
