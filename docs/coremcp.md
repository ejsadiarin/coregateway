# coremcp: Core over MCP

`coremcp` is an MCP server that lets Claude (a claude.ai custom connector,
Claude Code, any MCP client) read the owner's own Core data: Kanban boards
and cards from coreban, Budget records from corefinance (coregateway#201).

- [How it works](#how-it-works)
- [Environment](#environment)
- [Tools and what they return](#tools-and-what-they-return)
- [Connecting](#connecting)
- [k3s](#k3s)
- [Adding a tool](#adding-a-tool)

## How it works

```
Claude ──HTTPS──> edge (Traefik / Gateway) ──/mcp──> coremcp ──same API key──> coregateway-api ──> coreban / corefinance
          Authorization: Bearer cgw_live_...
```

- **A client of the gateway, not part of it.** coremcp checks no credential
  and holds none. A request without `Authorization: Bearer …` gets `401`
  before MCP sees it. On each tool call, coremcp sends the key as it arrived
  to the gateway's public routes (`/api/coreban/...`, `/api/budget/...`), and
  the gateway judges it like any other client's. So the key's scopes are the
  ceiling: a key with `coreban:read` and `corefinance:read` can read and
  never write, and revoking it on **Admin → API keys** stops coremcp at once.
- **Read-only.** Every tool only reads, and is marked `readOnlyHint`.
- **Never the journal.** `coreban:read` also covers `/api/coreban/journal`.
  coremcp has no tool for it, and its gateway client refuses any path outside
  the boards, the budget and the caller's own account (`allowedPath`,
  `internal/coremcp/gateway.go`); `TestNeverReadsTheJournal` holds that line.
- **Stateless.** MCP's Streamable HTTP in stateless mode with JSON responses:
  no sessions to keep, so any replica answers any request.
- **The owner's time.** "Today" and "overdue" are in the owner's timezone,
  read from the gateway (`/api/users/{id}/timezone`, ADR-0005).

Code: `cmd/coremcp` (the binary), `internal/coremcp` (tools, gateway client,
HTTP handler). Image: `Dockerfile.coremcp`.

## Environment

| Variable | Default | What |
|---|---|---|
| `PORT` | `8090` | Port to listen on. MCP is at `/mcp`, the liveness probe at `/health` |
| `GATEWAY_URL` | `http://coregateway-api:8080` | The gateway, inside the compose network or the cluster. The default works in both |

No secrets, no database. The key a client sends is the only credential, and
it is never logged.

## Tools and what they return

Every tool returns JSON (as MCP structured content, and the same JSON as
text). Dates are `YYYY-MM-DD`; money is in PHP, and corefinance writes
amounts as decimal strings (`"350"`), which the Budget tools pass on. The samples below are
made-up data, shaped as the tools return it (most from the fixtures in
`internal/coremcp/server_test.go`). Empty fields are left out.

### Kanban

**`this_week`** (no input): the current week of every weekly board.

```json
{
  "week": "2026-12-14",
  "boards": [
    {
      "name": "Work",
      "week_goal": "Ship coremcp",
      "columns": [
        {"name": "To do", "status": "todo", "cards": [
          {"title": "Write the docs", "status": "todo", "labels": ["docs"], "due": "2026-12-17"}
        ]},
        {"name": "Done", "status": "done", "cards": [
          {"title": "API keys page", "status": "done"}
        ]}
      ]
    }
  ]
}
```

A card can also carry `description` (cut at 600 characters), `start` (a span's
first day), `subtasks`, `parent` and `slipped_weeks`.

A subtask is a card of its own in coreban, but `this_week` lists it once,
nested under its parent at any depth, with its own `status`, `column`, `due`
and so on:

```json
{"title": "Launch", "status": "in_progress", "subtasks": [
  {"title": "Write copy", "status": "done", "column": "Done"},
  {"title": "Book venue", "status": "todo", "outside_week": true}
]}
```

`outside_week` marks a subtask not planned into this week. A subtask whose
parent isn't in this week stands in its own column, with `parent` giving the
parent's title.

The other card tools return flat lists, so there a subtask that matches is an
entry of its own with `parent`, and a card's `subtasks` carry only `title`,
`status` and their own `subtasks`.

**`upcoming_due`** (`days`, default 7, at most 90; `include_overdue`, default
true): open cards due from today to `until` on every board, overdue first.

```json
{
  "today": "2026-12-15",
  "until": "2026-12-22",
  "cards": [
    {"board": "Work", "title": "Old thing", "status": "in_progress", "due": "2026-12-10", "overdue": true},
    {"board": "Home", "title": "Pay rent", "status": "todo", "description": "before noon", "due": "2026-12-16T07:30:00+08:00"},
    {"board": "Work", "title": "Write the docs", "status": "todo", "due": "2026-12-17"}
  ]
}
```

**`week_review`** (`board` by name or id; `week`, a Monday, default the
board's current week): one week of a weekly board.

```json
{
  "board": "Work",
  "week": "2026-12-14",
  "week_goal": "Ship coremcp",
  "completed": [{"title": "API keys page", "status": "done"}],
  "slipped": [],
  "archived": [],
  "remaining": [{"title": "Write the docs", "status": "todo"}]
}
```

`retro_note` appears when the week has one.

**`search_cards`** (`query`; `board`, `include_done`, `include_archived`
optional): cards whose title or description holds every word, at most 50.

```json
{"cards": [{"board": "Home", "title": "Pay rent", "status": "todo", "description": "before noon", "due": "2026-12-16T07:30:00+08:00"}]}
```

`truncated: true` when more matched.

**`list_boards`** (no input):

```json
{
  "boards": [
    {"name": "Work", "cadence": "weekly", "current_week": "2026-12-14",
     "open_cards_by_status": {"todo": 2, "in_progress": 1, "done": 0}},
    {"name": "Home", "cadence": "continuous"}
  ]
}
```

### Budget

**`spending_summary`** (`start_date`, `end_date`): totals, by category, by
month. The three parts are corefinance's own answers
(`/api/budget/stats/summary`, `/category-breakdown`, `/trends`).

```json
{
  "currency": "PHP",
  "start_date": "2026-09-15",
  "end_date": "2026-12-15",
  "totals": {"total_expenses": "32000.5", "total_incomes": "50000", "total_reimbursements": "1200",
             "expense_count": 3, "income_count": 1},
  "by_category": [{"category": "food", "count": 2, "total": "2000.5"}],
  "by_month": [{"month": "2026-11", "total_expenses": "32000.5", "total_incomes": "50000", "total_reimbursements": "1200"}]
}
```

`by_category` lists only categories with spending in the range.

**`list_expenses`** (`start_date`, `end_date`; `category`, `min_amount`,
`sort_by` (`date` or `amount`), `limit` (default 50, at most 200) optional):

```json
{
  "matched": 3,
  "total": "2660.00",
  "truncated": true,
  "expenses": [
    {"date": "2026-11-03", "description": "Groceries", "amount": "1500.00", "category": "Food", "priority": "need", "status": "posted"},
    {"date": "2026-11-20", "description": "Book", "amount": "1160.00", "original_amount": "20.00 USD",
     "category": "Fun", "priority": "want", "status": "posted"}
  ]
}
```

`total` leaves out skipped records. An expense can also carry `notes` and
`still_owed` (what others still owe for it).

**`budget_status`** (`period`: `day`, `week` or `month` (default);
`week_start`: `monday` (default) or `sunday`): money on hand, this period's
budget, and the bills coming up. The three parts are corefinance's answers
(`/api/budget/current-total-money`, `/period-budget`, `/forecast/upcoming`).

```json
{
  "currency": "PHP",
  "money_on_hand": {"total_money": "20000", "committed": "5000", "average_daily_spend": "800", "runway_days": 25},
  "period": {"period": "month", "start_date": "2026-12-01", "end_date": "2026-12-31",
             "funded": "30000", "projected_income": "0", "spent": "12000", "bills_still_due": "1500",
             "left": "18000", "safe_to_spend_per_day": "1125",
             "previous_period_start": "2026-11-01", "previous_period_end": "2026-11-30",
             "previous_spent_to_point": "11000", "previous_spent_total": "32000.5"},
  "upcoming_bills": [{"description": "Internet", "amount": "1500", "next_date": "2026-12-20"}]
}
```

### Errors

A tool that fails returns an MCP tool error whose text says why, so Claude
can tell the owner: a revoked or expired key ("the gateway refused the API
key"), a key without the scope ("lacks the scope … Kanban needs
coreban:read"), an unknown board (with the list of board names), a bad date.

## Connecting

The key: **Admin → API keys → New key**, `coreban` **Read** and
`corefinance` **Read**, nothing else. It carries
`corefinance:read coreban:read`.

**claude.ai** (Settings → Connectors → Add custom connector) needs the
server on the public internet over HTTPS on port 443. That is the k3s
public Gateway behind the Cloudflare Tunnel; until then coremcp is
tailnet-only. Then:

- URL: `https://core.ejsadiarin.com/mcp`
- Sign-in: **API key**, sent as **Authorization: Bearer**, the key above

**Claude Code** on a tailnet machine works today, against Compose:

```sh
claude mcp add --transport http core https://core.local.ejsadiarin.com/mcp \
  --header "Authorization: Bearer cgw_live_..."
```

**Check by hand** (from the homelab):

```sh
curl -s localhost:8090/mcp -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"this_week","arguments":{}}}'
```

## k3s

coremcp joins the coregateway namespace as one more stateless workload
([homelab-k3s.md](./deploy/homelab-k3s.md) section 15). Nothing in it is
secret, and it needs no volume.

**Image** (section 15.1): add to the gateway repo's workflow matrix:

```yaml
          - {name: coremcp, context: ., file: Dockerfile.coremcp}
```

**Deployment and Service:**

```yaml
# apps/coregateway/coremcp.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: coremcp
  namespace: coregateway
spec:
  replicas: 2
  selector:
    matchLabels: {app: coremcp}
  template:
    metadata:
      labels: {app: coremcp}
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway   # stateless; one node is fine
          labelSelector:
            matchLabels: {app: coremcp}
      containers:
        - name: coremcp
          image: ghcr.io/ejsadiarin/coremcp:sha-<short>
          ports: [{containerPort: 8090}]
          env:
            - {name: PORT, value: "8090"}
            - {name: GATEWAY_URL, value: "http://coregateway-api:8080"}
          readinessProbe:
            httpGet: {path: /health, port: 8090}
            periodSeconds: 5
          livenessProbe:
            httpGet: {path: /health, port: 8090}
            periodSeconds: 10
          resources:
            requests: {cpu: 10m, memory: 32Mi}
            limits: {memory: 128Mi}
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: {drop: [ALL]}
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
---
apiVersion: v1
kind: Service
metadata:
  name: coremcp
  namespace: coregateway
spec:
  selector: {app: coremcp}
  ports: [{port: 8090, targetPort: 8090}]
```

**Route** (section 15.5): one more rule on the `core` HTTPRoute, before
`/`:

```yaml
    - matches:
        - path: {type: PathPrefix, value: /mcp}
      backendRefs: [{name: coremcp, port: 8090}]
      timeouts: {request: 90s}
```

**Network policy** (section 15.7): coremcp takes traffic from the edge only,
and talks only to the gateway (and DNS). The gateway's `edge-ingress` policy
already admits pods of the namespace on 8080.

```yaml
apiVersion: cilium.io/v2
kind: CiliumNetworkPolicy
metadata:
  name: coremcp
  namespace: coregateway
spec:
  endpointSelector:
    matchLabels: {app: coremcp}
  ingress:
    - fromEntities: [ingress]
      toPorts:
        - ports: [{port: "8090", protocol: TCP}]
  egress:
    - toEndpoints:
        - matchLabels: {app: coregateway-api}
      toPorts:
        - ports: [{port: "8080", protocol: TCP}]
    - toEndpoints:
        - matchLabels:
            k8s:io.kubernetes.pod.namespace: kube-system
            k8s:k8s-app: kube-dns
      toPorts:
        - ports: [{port: "53", protocol: ANY}]
```

**Verify:**

```sh
kubectl -n coregateway get pods -l app=coremcp        # 2 Running
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://core.ejsadiarin.com/mcp   # 401: no key
# then the curl from "Check by hand" against https://core.ejsadiarin.com/mcp
```

Cloudflare's rate-limit rule (section 14.6) can cover `/mcp` too; keys are
256-bit, so it is about load, not guessing.

## Adding a tool

1. A method on `Gateway` in `internal/coremcp` that reads through `g.get`
   (which enforces `allowedPath`; widen it only for a route that is safe to
   read with a read key, never the journal).
2. Typed input and output structs with `jsonschema` descriptions; the model
   reads them.
3. `mcp.AddTool` in `NewServer`, with `Annotations: readOnly`.
4. A case in `server_test.go`'s fake gateway and in `TestNeverReadsTheJournal`.
