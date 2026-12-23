# coremcp: Core over MCP

`coremcp` is an MCP server that lets any AI agent that speaks MCP (Claude,
Codex, OpenCode, Cursor, your own) read the owner's own Core data: Kanban boards
and cards from coreban, Budget records from corefinance (coregateway#201).

- [How it works](#how-it-works)
- [Set it up](#set-it-up)
- [Connect an agent](#connect-an-agent)
- [Environment](#environment)
- [Tools and what they return](#tools-and-what-they-return)
- [k3s](#k3s)
- [Adding a tool](#adding-a-tool)

## How it works

```
Agent ───HTTPS──> edge (Traefik / Gateway) ──/mcp──> coremcp ──same API key──> coregateway-api ──> coreban / corefinance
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

## Set it up

Three steps: run coremcp, create a key, [connect the agent](#connect-an-agent).

### 1. Run it

| Where | How | Address |
|---|---|---|
| **Compose** (today) | `make stack-up` starts it with the rest of the stack (`S=coremcp` for it alone) | `https://core.local.ejsadiarin.com/mcp` on the tailnet, `http://localhost:8090/mcp` on the homelab itself |
| **k3s** | [k3s](#k3s) below | `https://core.lab.ejsadiarin.com/mcp` on the tailnet |
| **Local stack** (`make local-up`, which doesn't include it) | `GATEWAY_URL=http://localhost:28080 PORT=18090 go run ./cmd/coremcp` | `http://localhost:18090/mcp` |

It needs no `.env`, database or secret, only a gateway at `GATEWAY_URL`.

### 2. Create a key

1. On the dashboard, as an admin: **Admin → API keys → New key**.
2. Set `coreban` to **Read** and `corefinance` to **Read**, and leave the
   rest at **None**. For an agent that should see only one of them, set only
   that one; the other's tools then answer with a scope error.
3. Copy the key (`cgw_live_...`). It is shown once.

Make **one key per agent**, labelled with the agent's name, so one can be
revoked without cutting off the others.

The examples below read the key from `CORE_MCP_KEY`, which keeps it out of
config files. Set it in the environment the agent starts from; an app opened
from a desktop menu may not see what your shell exports.

### 3. Check it

```sh
URL=https://core.local.ejsadiarin.com/mcp
curl -s "$URL" -H "Authorization: Bearer $CORE_MCP_KEY" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_boards","arguments":{}}}'
```

Your boards come back as JSON. Call a tool, as here, rather than only listing
them: coremcp lists its tools to any key, even a wrong one, because the
gateway judges the key on a tool call. An agent showing "connected" has the
same blind spot.

## Connect an agent

Any MCP client works if it can do these three things:

| Setting | Value |
|---|---|
| Transport | **Streamable HTTP** (often just "HTTP"). Not SSE, not stdio |
| URL | The address from [step 1](#1-run-it), ending in `/mcp` |
| Header | `Authorization: Bearer cgw_live_...`. There is no OAuth, so turn it off if the client tries it |

**Where the agent runs decides which address it can use.** An agent on a
tailnet machine can use the Compose address today, and the k3s one after the
move. One that connects from its vendor's cloud (claude.ai, Claude Desktop's
connectors, the Claude and OpenAI APIs) needs a public address, and coremcp has
none: CORE is tailnet-only, on k3s too (decided 2026-12-23).

| Agent | Connects from | Works |
|---|---|---|
| [Claude Code](#claude-code), [Codex](#codex), [OpenCode](#opencode), [Gemini CLI](#gemini-cli), [Cursor](#cursor), [VS Code and Copilot CLI](#vs-code-and-copilot-cli) | Your machine | Yes, on the tailnet |
| [Claude Desktop, over a bridge](#claude-desktop-and-other-stdio-only-clients) | Your machine | Yes, on the tailnet |
| [Your own agent](#your-own-agent) with an MCP SDK | Wherever it runs | Yes, on the tailnet |
| [claude.ai](#claudeai) connector (web, desktop, mobile) | Anthropic's cloud | No, needs a public address |
| [Claude API and OpenAI API](#hosted-apis) | The vendor's cloud | No, needs a public address |
| ChatGPT apps | OpenAI's cloud | No: their sign-in is OAuth, which coremcp doesn't have |

Formats below follow each client's documentation as of 2026-12-16. When one
stops working, check its docs for how it spells the three settings above.

### Claude Code

```sh
claude mcp add --scope user --transport http core https://core.local.ejsadiarin.com/mcp \
  --header "Authorization: Bearer $CORE_MCP_KEY"
```

This stores the key itself in your user config. To share the entry through a
project's `.mcp.json`, refer to the variable instead:

```json
{
  "mcpServers": {
    "core": {
      "type": "http",
      "url": "https://core.local.ejsadiarin.com/mcp",
      "headers": {"Authorization": "Bearer ${CORE_MCP_KEY}"}
    }
  }
}
```

`type` is required; without it Claude Code takes the entry for a stdio server.
Check with `/mcp`. The
[Agent SDK](https://code.claude.com/docs/en/agent-sdk/mcp) takes the same
entry in its MCP servers option, plus `mcp__core__*` in the allowed tools.

### Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.core]
url = "https://core.local.ejsadiarin.com/mcp"
bearer_token_env_var = "CORE_MCP_KEY"
```

### OpenCode

`~/.config/opencode/opencode.jsonc`, or `opencode.jsonc` in a project (this is
the V2 format; V1 has no `servers` level):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "core": {
        "type": "remote",
        "url": "https://core.local.ejsadiarin.com/mcp",
        "oauth": false,
        "headers": {"Authorization": "Bearer {env:CORE_MCP_KEY}"}
      }
    }
  }
}
```

### Gemini CLI

```sh
gemini mcp add --scope user --transport http \
  --header "Authorization: Bearer $CORE_MCP_KEY" core https://core.local.ejsadiarin.com/mcp
```

By hand, in `~/.gemini/settings.json`, the address goes in `httpUrl`; `url`
there means SSE, which coremcp doesn't serve. The key is stored in the file.

### Cursor

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "core": {
      "url": "https://core.local.ejsadiarin.com/mcp",
      "headers": {"Authorization": "Bearer ${env:CORE_MCP_KEY}"}
    }
  }
}
```

Cursor's cloud agents don't read this file, and can't reach the tailnet.

### VS Code and Copilot CLI

`~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "core": {
      "type": "http",
      "url": "https://core.local.ejsadiarin.com/mcp",
      "headers": {"Authorization": "Bearer ${CORE_MCP_KEY}"},
      "tools": ["*"]
    }
  }
}
```

### Claude Desktop, and other stdio-only clients

A client that can only start a local command reaches coremcp through
[`mcp-remote`](https://github.com/geelen/mcp-remote) (Node 18+), which bridges
stdio to HTTP from your own machine. Put the header in a file only you can
read (`chmod 600`):

```
Authorization: Bearer cgw_live_...
```

Then, in `claude_desktop_config.json` (Settings → Developer → Edit Config) or
the client's own equivalent:

```json
{
  "mcpServers": {
    "core": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://core.local.ejsadiarin.com/mcp",
               "--header-file", "/absolute/path/to/core-mcp-headers.txt"]
    }
  }
}
```

### claude.ai

**Doesn't work today:** Anthropic's cloud makes the connection, for the web,
desktop and mobile apps alike, and only to a public server on port 443. CORE is
tailnet-only. If it is ever published
([homelab-k3s.md](./deploy/homelab-k3s.md) section 14.8), with `<public host>`
its name:

1. [Customize → Connectors](https://claude.ai/customize/connectors) → **Add** →
   **Add custom connector**. (On a Team or Enterprise plan an owner adds it, and
   every member who uses it would read with your key.)
2. URL: `https://<public host>/mcp`.
3. Sign-in method: **API key**, sent as **Authorization: Bearer**. Paste the key
   without `Bearer`.
4. Add it, press **Connect**, and turn it on in a chat under **+ → Connectors**.

### Hosted APIs

Both need a public address too, so neither works today.

**Claude API** (Messages API, beta header `mcp-client-2025-11-20`):

```json
{
  "mcp_servers": [{"type": "url", "name": "core", "url": "https://<public host>/mcp",
                   "authorization_token": "cgw_live_..."}],
  "tools": [{"type": "mcp_toolset", "mcp_server_name": "core"}]
}
```

**OpenAI** (Responses API):

```json
{
  "tools": [{"type": "mcp", "server_label": "core", "server_url": "https://<public host>/mcp",
             "authorization": "cgw_live_...", "require_approval": "never"}]
}
```

`authorization` is the bare key, without `Bearer`. Never asking for approval is
reasonable here because every tool only reads.

### Your own agent

Any [MCP SDK](https://modelcontextprotocol.io/docs/sdk) has a Streamable HTTP
client. In Python (`mcp` 2.x):

```python
import asyncio, os

import httpx2
from mcp import Client
from mcp.client.streamable_http import streamable_http_client


async def main() -> None:
    async with httpx2.AsyncClient(
        headers={"Authorization": f"Bearer {os.environ['CORE_MCP_KEY']}"},
        timeout=httpx2.Timeout(30, read=90),
    ) as http:
        transport = streamable_http_client("https://core.local.ejsadiarin.com/mcp", http_client=http)
        async with Client(transport) as client:
            print(await client.call_tool("this_week", {}))


asyncio.run(main())
```

With the OpenAI Agents SDK, pass the same URL and header as
`MCPServerStreamableHttp(params={"url": ..., "headers": {...}})`.

An agent with no MCP support can send the `curl` from [Check it](#3-check-it):
coremcp is stateless, so a tool call needs no `initialize` first. Or it can
call the gateway's own API (`/api/coreban/...`, `/api/budget/...`) with the
same key.

### When it doesn't connect

| What you see | Why | Fix |
|---|---|---|
| `401` from `/mcp` | No `Authorization: Bearer` header arrived | Check the header's spelling, and that `CORE_MCP_KEY` is set where the agent starts |
| The client opens a browser or asks to sign in | It got that `401` and tried OAuth | The same; also turn OAuth off for this server |
| "the gateway refused the API key" | Wrong, revoked or expired key, or an unexpanded `${CORE_MCP_KEY}` | Check the key on **Admin → API keys** |
| "the API key lacks the scope" | The key doesn't cover that service | Make a key with `coreban` or `corefinance` **Read** |
| "the gateway did not answer" | coremcp is up, the gateway isn't reachable from it | `make stack-ps`; check `GATEWAY_URL` |
| `405` on `GET /mcp` | Expected: coremcp keeps no event stream | Nothing, if tool calls work. If the client insists on SSE, switch it to Streamable HTTP |
| The name doesn't resolve, or a timeout | Not on the tailnet, or a cloud agent using the tailnet address | Connect Tailscale, or use the k3s address |
| `403` with a Cloudflare page (k3s) | Cloudflare took the agent for a bot | [k3s](#k3s) step 6 |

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
  "matched": 4,
  "total": "3820.00",
  "paid_back": "1160.00",
  "truncated": true,
  "expenses": [
    {"date": "2026-11-03", "description": "Groceries", "amount": "1500.00", "category": "Food", "priority": "need", "status": "posted"},
    {"date": "2026-11-28", "description": "Dinner", "amount": "1160.00", "full_amount": "2320.00", "paid_back": "1160.00",
     "still_owed": "580.00", "original_amount": "40.00 USD", "category": "Food", "priority": "want", "status": "posted"}
  ]
}
```

Every amount is what the expense cost the owner, in PHP: the bill less the
shares others have paid back (corefinance's `paid_back`, the linked
reimbursements). A share still owed counts until it is paid, so `still_owed`
is part of `amount`. An expense with money paid back also carries
`full_amount`, the whole bill, and `paid_back`; `original_amount` is the whole
bill in the currency it was paid in. `total` is the sum of the `amount`s and
leaves out skipped records; the top-level `paid_back` is what was taken off
it. `min_amount` and `sort_by: amount` go by `amount` too. An expense can also
carry `notes`. A reimbursement not linked to a share is in no expense: it is
in `spending_summary`'s `total_reimbursements`.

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

A tool that fails returns an MCP tool error whose text says why, so the agent
can tell the owner: a revoked or expired key ("the gateway refused the API
key"), a key without the scope ("lacks the scope … Kanban needs
coreban:read"), an unknown board (with the list of board names), a bad date.

## k3s

coremcp joins the coregateway namespace as one more stateless workload. It has
no secret, volume or migration. Section numbers below are
[homelab-k3s.md](./deploy/homelab-k3s.md)'s.

**Before:** the gateway runs in the cluster as the Service `coregateway-api`
(15.3), and `https://core.lab.ejsadiarin.com` answers on the tailnet through
the internal Gateway (12, 13, 15.5). The manifests go in `core-infra`,
under `apps/coregateway/`, where Flux applies what is pushed (section 8).

**1. Image** (section 15.1): the gateway repo's workflow matrix needs this line.
If the package is private, the pod also needs `imagePullSecrets`.

```yaml
          - {name: coremcp, context: ., file: Dockerfile.coremcp}
```

**2. Deployment and Service.** Set the image to the tag the workflow pushed:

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

**3. Route** (section 15.5): one more rule on the `core` HTTPRoute, before
`/`. Without it `/mcp` falls through to the web pod and answers with HTML:

```yaml
    - matches:
        - path: {type: PathPrefix, value: /mcp}
      backendRefs: [{name: coremcp, port: 8090}]
      timeouts: {request: 90s}
```

**4. Push and verify:**

```sh
flux reconcile kustomization apps --with-source
kubectl -n coregateway rollout status deploy/coremcp
kubectl -n coregateway get pods -l app=coremcp        # 2 Running
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://core.lab.ejsadiarin.com/mcp   # 401: no key
# then "Check it" above with URL=https://core.lab.ejsadiarin.com/mcp, from a tailnet device
```

**5. Network policy** (section 15.7), once step 4's checks pass; then run them
again. coremcp takes traffic from the edge only,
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

**6. Move the agents over.** `core.local.ejsadiarin.com` is Compose's address
and goes away with it, so change each agent's URL to
`https://core.lab.ejsadiarin.com/mcp`. Their keys keep working: they live in
`coredb`, which moves with its data (section 15.8).

**If `/mcp` is ever published:** section 14.5 has **Bot Fight Mode** on, which
[may challenge API traffic](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)
such as an agent's calls, and a WAF rule can't exempt a path from it. If a call
that works with `curl` fails from an agent, look for a challenge on `/mcp` in
Cloudflare's Security Analytics. The choices are to turn Bot Fight Mode off for
the zone, or a paid plan's Super Bot Fight Mode with a Skip rule. Section
14.6's rate limit can cover `/mcp` too; keys are 256-bit, so it is about load,
not guessing.

## Adding a tool

1. A method on `Gateway` in `internal/coremcp` that reads through `g.get`
   (which enforces `allowedPath`; widen it only for a route that is safe to
   read with a read key, never the journal).
2. Typed input and output structs with `jsonschema` descriptions; the model
   reads them.
3. `mcp.AddTool` in `NewServer`, with `Annotations: readOnly`.
4. A case in `server_test.go`'s fake gateway and in `TestNeverReadsTheJournal`.
