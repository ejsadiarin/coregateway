package coremcp

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Version is reported to clients in the MCP handshake.
const Version = "1.0.0"

const instructions = `Read-only access to the owner's own Core data: Kanban boards and cards (coreban) and Budget records (corefinance). Dates are in the owner's timezone; money is in PHP unless a record says otherwise. Start with this_week or upcoming_due for questions about what to do, and spending_summary for questions about money; use list_boards to learn board names. Nothing here can change data.`

// readOnly marks a tool as one that only reads the owner's data.
var readOnly = &mcp.ToolAnnotations{ReadOnlyHint: true, OpenWorldHint: new(bool)}

// errNoKey is a tool call that somehow arrived without a key; the HTTP
// handler refuses those before they get this far.
var errNoKey = errors.New("no API key on the request")

// keyOf is the caller's API key, as the HTTP request carried it.
func keyOf(req *mcp.CallToolRequest) (string, error) {
	if req == nil || req.Extra == nil {
		return "", errNoKey
	}
	key := keyFromHeader(req.Extra.Header)
	if key == "" {
		return "", errNoKey
	}
	return key, nil
}

// tool binds a Gateway method to an MCP tool handler that passes the
// caller's key through.
func tool[In, Out any](fn func(ctx context.Context, key string, in In) (Out, error)) mcp.ToolHandlerFor[In, Out] {
	return func(ctx context.Context, req *mcp.CallToolRequest, in In) (*mcp.CallToolResult, Out, error) {
		var zero Out
		key, err := keyOf(req)
		if err != nil {
			return nil, zero, err
		}
		out, err := fn(ctx, key, in)
		if err != nil {
			return nil, zero, err
		}
		return nil, out, nil
	}
}

// NewServer builds the MCP server with every tool, reading through gw.
func NewServer(gw *Gateway, now func() time.Time) *mcp.Server {
	s := mcp.NewServer(&mcp.Implementation{Name: "coremcp", Title: "Core", Version: Version}, &mcp.ServerOptions{Instructions: instructions})

	mcp.AddTool(s, &mcp.Tool{
		Name:        "this_week",
		Title:       "This week",
		Description: "The current week of every weekly Kanban board: each board's week goal and the cards planned into this week, under the board's columns (To do, In progress, Done and the like). A subtask is listed once, nested under its parent with its own status and column; one whose parent isn't in this week stands in its column and names its parent. Use for 'what's my week', 'what's my goal this week', 'what's left this week'.",
		Annotations: readOnly,
	}, tool(func(ctx context.Context, key string, _ NoInput) (ThisWeekOutput, error) { return gw.ThisWeek(ctx, key) }))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "upcoming_due",
		Title:       "Upcoming deadlines",
		Description: "Open Kanban cards (not done, not archived) due in the next N days across every board, sorted by due date, with overdue cards first. A subtask with its own due date is listed as a card that names its parent. Use for 'what's due', 'which deadlines should I prioritize'.",
		Annotations: readOnly,
	}, tool(func(ctx context.Context, key string, in UpcomingDueInput) (UpcomingDueOutput, error) {
		return gw.UpcomingDue(ctx, key, in, now())
	}))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "week_review",
		Title:       "Week review",
		Description: "One week of one weekly board as it stands: its goal, the cards completed, slipped (unfinished when the week ended) or archived in it, what it still holds if it hasn't ended, and the owner's retro note. Defaults to the board's current week.",
		Annotations: readOnly,
	}, tool(gw.WeekReview))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "search_cards",
		Title:       "Search cards",
		Description: "Find Kanban cards whose title or description contains every word of the query, on every board or one. Open cards only unless asked for done or archived ones.",
		Annotations: readOnly,
	}, tool(gw.SearchCards))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "list_boards",
		Title:       "Boards",
		Description: "The owner's Kanban boards: name, whether work is planned weekly or continuously, the current week of a weekly board, and how many open cards each has by status.",
		Annotations: readOnly,
	}, tool(func(ctx context.Context, key string, _ NoInput) (BoardsOutput, error) { return gw.ListBoards(ctx, key) }))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "spending_summary",
		Title:       "Spending summary",
		Description: "Money over a date range: total expenses, incomes and reimbursements, expenses by category, and month by month. Use for 'what did I spend in the last 3 months', 'where did my money go'.",
		Annotations: readOnly,
	}, tool(gw.SpendingSummary))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "list_expenses",
		Title:       "Expenses",
		Description: "The expense records themselves over a date range, optionally one category or above an amount, newest or largest first, with their total. Each counts at what it cost the owner: what others have paid back for it is taken off, and what they still owe is not. Use to answer 'what were the big ones', 'what did I spend on food'.",
		Annotations: readOnly,
	}, tool(gw.ListExpenses))

	mcp.AddTool(s, &mcp.Tool{
		Name:        "budget_status",
		Title:       "Budget status",
		Description: "Where the budget stands now: money on hand and runway, this day's, week's or month's budget (funded, spent, bills still due, left, safe to spend per day) against the previous one, and the bills coming up.",
		Annotations: readOnly,
	}, tool(gw.BudgetStatus))

	return s
}

// Handler serves MCP over Streamable HTTP, stateless, so any replica can
// answer any request. A request without a bearer key is refused here with
// 401 before MCP sees it; a key that is present is judged by the gateway on
// each tool call.
func Handler(gw *Gateway, now func() time.Time) http.Handler {
	server := NewServer(gw, now)
	mcpHandler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless:    true,
		JSONResponse: true,
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if keyFromHeader(r.Header) == "" {
			w.Header().Set("WWW-Authenticate", `Bearer realm="coremcp"`)
			http.Error(w, "an API key is required: Authorization: Bearer cgw_live_...", http.StatusUnauthorized)
			return
		}
		mcpHandler.ServeHTTP(w, r)
	})
}
