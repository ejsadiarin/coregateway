package coremcp

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const testKey = "cgw_live_test"

// fakeGateway answers the routes coremcp reads with canned data, records
// every path asked for and the key that came with it, and refuses keys
// other than testKey as the real gateway would.
type fakeGateway struct {
	mu    sync.Mutex
	paths []string
	keys  []string
	// forbid answers 403 for paths with this prefix (a key lacking scope).
	forbid string
}

func (f *fakeGateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.paths = append(f.paths, r.URL.Path)
	f.keys = append(f.keys, r.Header.Get("Authorization"))
	f.mu.Unlock()
	if r.Header.Get("Authorization") != "Bearer "+testKey {
		http.Error(w, `{"error":"Authentication required"}`, http.StatusUnauthorized)
		return
	}
	if f.forbid != "" && strings.HasPrefix(r.URL.Path, f.forbid) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"error":"Insufficient permissions"}`))
		return
	}
	body, ok := fakeRoutes[r.URL.Path]
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"no such route"}`))
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(body))
}

var fakeRoutes = map[string]string{
	"/api/auth/me":           `{"id":"u1","email":"owner@example.com","role":"admin"}`,
	"/api/users/u1/timezone": `{"user_id":"u1","timezone":"Asia/Manila","saved":true}`,
	"/api/coreban/boards":    `[{"id":"b1","name":"Work","cadence":"weekly","progress":{"todo":2,"in_progress":1,"done":0}},{"id":"b2","name":"Home","cadence":"continuous"}]`,
	"/api/coreban/boards/b1": `{"id":"b1","name":"Work","cadence":"weekly","week":"2026-12-14","columns":[]}`,
	"/api/coreban/boards/this-week": `{"week":"2026-12-14","boards":[{"id":"b1","name":"Work","cadence":"weekly","goal":"Ship coremcp","columns":[
		{"name":"To do","status":"todo","cards":[{"id":"c1","title":"Write the docs","status":"todo","labels":[{"name":"docs"}],"due":{"date":"2026-12-17"}}]},
		{"name":"Done","status":"done","cards":[{"id":"c2","title":"API keys page","status":"done"}]}]}]}`,
	"/api/coreban/boards/b1/cards": `[
		{"id":"c1","title":"Write the docs","status":"todo","due":{"date":"2026-12-17"}},
		{"id":"c3","title":"Old thing","status":"in_progress","due":{"date":"2026-12-10"}},
		{"id":"c4","title":"Far away","status":"todo","due":{"date":"2027-03-01"}},
		{"id":"c5","title":"Finished","status":"done","due":{"date":"2026-12-16"}},
		{"id":"c6","title":"Gone","status":"todo","archived_at":"2026-12-01T00:00:00Z","due":{"date":"2026-12-16"}}]`,
	"/api/coreban/boards/b2/cards": `[
		{"id":"c7","title":"Pay rent","parent":{"title":"Bills"},"description":"before noon","status":"todo","due":{"at":"2026-12-15T23:30:00Z"}},
		{"id":"c8","title":"Write a letter","status":"todo"}]`,
	"/api/coreban/boards/b1/weeks/2026-12-14/review": `{"week":"2026-12-14","goal":"Ship coremcp","retro":null,"completed":[{"id":"c2","title":"API keys page","status":"done"}],"slipped":[],"archived":[],"remaining":[{"id":"c1","title":"Write the docs","status":"todo"}]}`,
	"/api/budget/stats/summary":                      `{"total_incomes":50000,"total_reimbursements":1200,"total_expenses":"32000.50","expense_count":3,"income_count":1}`,
	"/api/budget/stats/category-breakdown":           `[{"category_id":"k1","category_name":"Food","expense_count":2,"total_amount":2000.5}]`,
	"/api/budget/stats/trends":                       `[{"month":"2026-11","total_expenses":32000.5,"total_incomes":50000,"total_reimbursements":1200}]`,
	"/api/budget/expenses": `[
		{"description":"Groceries","amount":"1500.00","currency":"PHP","amount_php":"1500.00","expense_date":"2026-11-03","category_name":"Food","priority":"need","status":"posted"},
		{"description":"Book","amount":"20.00","currency":"USD","amount_php":"1160.00","expense_date":"2026-11-20","category_name":"Fun","priority":"want","status":"posted"},
		{"description":"Gym","amount":"500","currency":"PHP","amount_php":"500","expense_date":"2026-11-25","category_name":"Health","priority":"need","status":"skipped"},
		{"description":"Dinner","amount":"40.00","currency":"USD","amount_php":"2320.00","expense_date":"2026-11-28","category_name":"Food","priority":"want","status":"posted","paid_back":"20.00","still_owed":"10.00"}]`,
	"/api/budget/current-total-money": `{"total_money":20000,"committed":5000,"average_daily_spend":800,"runway_days":25}`,
	"/api/budget/period-budget":       `{"period":"month","start_date":"2026-12-01","end_date":"2026-12-31","funded":30000,"spent":12000,"left":18000}`,
	"/api/budget/forecast/upcoming":   `[{"description":"Internet","amount":1500,"next_date":"2026-12-20"}]`,
}

// connect serves coremcp in front of a fake gateway and connects an MCP
// client that sends key.
func connect(t *testing.T, fake *fakeGateway, key string) *mcp.ClientSession {
	t.Helper()
	gw := httptest.NewServer(fake)
	t.Cleanup(gw.Close)
	now := func() time.Time { return time.Date(2026, 12, 15, 4, 0, 0, 0, time.UTC) } // Dec 15 noon in Manila
	srv := httptest.NewServer(Handler(NewGateway(gw.URL, nil), now))
	t.Cleanup(srv.Close)
	hc := &http.Client{Transport: bearer{key: key, next: http.DefaultTransport}}
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	cs, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: srv.URL, HTTPClient: hc}, nil)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs
}

type bearer struct {
	key  string
	next http.RoundTripper
}

func (b bearer) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.key)
	return b.next.RoundTrip(r)
}

// call runs a tool and decodes its structured result into out, failing on
// a tool error.
func call(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any, out any) {
	t.Helper()
	res := callRaw(t, cs, name, args)
	if res.IsError {
		t.Fatalf("%s: tool error: %s", name, text(res))
	}
	raw, err := json.Marshal(res.StructuredContent)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, out); err != nil {
		t.Fatalf("%s: decode %s: %v", name, raw, err)
	}
}

func callRaw(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	if args == nil {
		args = map[string]any{}
	}
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return res
}

func text(res *mcp.CallToolResult) string {
	var b strings.Builder
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			b.WriteString(tc.Text)
		}
	}
	return b.String()
}

func TestRefusesRequestsWithoutAKey(t *testing.T) {
	srv := httptest.NewServer(Handler(NewGateway("http://127.0.0.1:1", nil), time.Now))
	defer srv.Close()
	res, err := http.Post(srv.URL, "application/json", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", res.StatusCode)
	}
}

func TestListsTheReadOnlyTools(t *testing.T) {
	cs := connect(t, &fakeGateway{}, testKey)
	res, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"this_week": true, "upcoming_due": true, "week_review": true, "search_cards": true, "list_boards": true, "spending_summary": true, "list_expenses": true, "budget_status": true}
	if len(res.Tools) != len(want) {
		t.Errorf("tools = %d, want %d", len(res.Tools), len(want))
	}
	for _, tool := range res.Tools {
		if !want[tool.Name] {
			t.Errorf("unexpected tool %q", tool.Name)
		}
		if tool.Annotations == nil || !tool.Annotations.ReadOnlyHint {
			t.Errorf("%s is not marked read-only", tool.Name)
		}
	}
}

func TestThisWeek(t *testing.T) {
	fake := &fakeGateway{}
	cs := connect(t, fake, testKey)
	var out ThisWeekOutput
	call(t, cs, "this_week", nil, &out)
	if out.Week != "2026-12-14" || len(out.Boards) != 1 || out.Boards[0].Goal != "Ship coremcp" {
		t.Fatalf("out = %+v", out)
	}
	todo := out.Boards[0].Columns[0]
	if todo.Name != "To do" || len(todo.Cards) != 1 || todo.Cards[0].Title != "Write the docs" || todo.Cards[0].Labels[0] != "docs" {
		t.Errorf("to do = %+v", todo)
	}
	// The caller's key went to the gateway unchanged.
	for _, k := range fake.keys {
		if k != "Bearer "+testKey {
			t.Errorf("gateway got Authorization %q", k)
		}
	}
}

// A subtask is a card on the board too: this_week lists it once, under its
// parent when the week shows the parent.
func TestThisWeekNestsSubtasks(t *testing.T) {
	const path = "/api/coreban/boards/this-week"
	old := fakeRoutes[path]
	t.Cleanup(func() { fakeRoutes[path] = old })
	fakeRoutes[path] = `{"week":"2026-12-14","boards":[{"id":"b1","name":"Work","columns":[
		{"name":"To do","status":"todo","cards":[
			{"id":"leaf","title":"Leaf","status":"todo","parent":{"title":"Mid"}},
			{"id":"orphan","title":"Orphan","status":"todo","parent":{"title":"Last month"}},
			{"id":"same","title":"Mid","status":"todo"}]},
		{"name":"Doing","status":"in_progress","cards":[
			{"id":"root","title":"Root","status":"in_progress","subtasks":[
				{"id":"mid","title":"Mid","status":"done","subtasks":[{"id":"leaf","title":"Leaf","status":"todo"}]},
				{"id":"later","title":"Later","status":"todo"}]}]},
		{"name":"Done","status":"done","cards":[
			{"id":"mid","title":"Mid","status":"done","due":{"date":"2026-12-15"},"parent":{"title":"Root"},
				"subtasks":[{"id":"leaf","title":"Leaf","status":"todo"}]}]}]}]}`
	var out ThisWeekOutput
	call(t, connect(t, &fakeGateway{}, testKey), "this_week", nil, &out)
	got, err := json.Marshal(out.Boards[0].Columns)
	if err != nil {
		t.Fatal(err)
	}
	want := `[{"name":"To do","status":"todo","cards":[` +
		`{"title":"Orphan","status":"todo","parent":"Last month"},{"title":"Mid","status":"todo"}]},` +
		`{"name":"Doing","status":"in_progress","cards":[{"title":"Root","status":"in_progress","subtasks":[` +
		`{"title":"Mid","status":"done","column":"Done","due":"2026-12-15","subtasks":[{"column":"To do","status":"todo","title":"Leaf"}]},` +
		`{"title":"Later","status":"todo","outside_week":true}]}]},` +
		`{"name":"Done","status":"done","cards":[]}]`
	if string(got) != want {
		t.Errorf("columns =\n%s\nwant\n%s", got, want)
	}
}

func TestUpcomingDue(t *testing.T) {
	cs := connect(t, &fakeGateway{}, testKey)
	var out UpcomingDueOutput
	call(t, cs, "upcoming_due", map[string]any{"days": 7}, &out)
	if out.Today != "2026-12-15" || out.Until != "2026-12-22" {
		t.Errorf("window = %s..%s, want 2026-12-15..2026-12-22", out.Today, out.Until)
	}
	var titles []string
	for _, c := range out.Cards {
		titles = append(titles, c.Title)
	}
	// Overdue first; done, archived, undated and far-off cards left out. The
	// 23:30Z due is Dec 16 in Manila.
	want := []string{"Old thing", "Pay rent", "Write the docs"}
	if strings.Join(titles, "|") != strings.Join(want, "|") {
		t.Errorf("cards = %v, want %v", titles, want)
	}
	if !out.Cards[0].Overdue || out.Cards[1].Overdue {
		t.Errorf("overdue flags wrong: %+v", out.Cards)
	}
	if out.Cards[1].Parent != "Bills" {
		t.Errorf("parent = %q, want Bills", out.Cards[1].Parent)
	}
	if out.Cards[1].Board != "Home" {
		t.Errorf("board = %q, want Home", out.Cards[1].Board)
	}

	call(t, cs, "upcoming_due", map[string]any{"days": 7, "include_overdue": false}, &out)
	if len(out.Cards) != 2 || out.Cards[0].Title != "Pay rent" {
		t.Errorf("without overdue = %+v", out.Cards)
	}
}

// A due with a time is overdue once it passes, as the board marks it; a
// whole-day one only the day after. It is noon in Manila here.
func TestUpcomingDueKnowsATimeThatPassedToday(t *testing.T) {
	const path = "/api/coreban/boards/b2/cards"
	old := fakeRoutes[path]
	t.Cleanup(func() { fakeRoutes[path] = old })
	fakeRoutes[path] = `[
		{"id":"d1","title":"All day","status":"todo","due":{"date":"2026-12-15"}},
		{"id":"d2","title":"At three","status":"todo","due":{"at":"2026-12-15T07:00:00Z"}},
		{"id":"d3","title":"At nine","status":"todo","due":{"at":"2026-12-15T01:00:00Z"}}]`
	var out UpcomingDueOutput
	call(t, connect(t, &fakeGateway{}, testKey), "upcoming_due", map[string]any{"days": 0}, &out)
	var got []string
	for _, c := range out.Cards {
		if c.Board == "Home" {
			got = append(got, fmt.Sprintf("%s %v", c.Title, c.Overdue))
		}
	}
	if want := "At nine true|All day false|At three false"; strings.Join(got, "|") != want {
		t.Errorf("cards = %v, want %s", got, want)
	}
}

// A total missing the oldest records would be wrong without saying so.
func TestListExpensesRefusesMoreThanItReads(t *testing.T) {
	const path = "/api/budget/expenses"
	old := fakeRoutes[path]
	t.Cleanup(func() { fakeRoutes[path] = old })
	one := `{"description":"x","amount":"1","currency":"PHP","amount_php":"1","expense_date":"2026-11-03","status":"posted"}`
	fakeRoutes[path] = "[" + strings.Repeat(one+",", 199) + one + "]" // every page is full
	res := callRaw(t, connect(t, &fakeGateway{}, testKey), "list_expenses", map[string]any{"start_date": "2026-01-01", "end_date": "2026-12-31"})
	if !res.IsError || !strings.Contains(text(res), "shorter range") {
		t.Errorf("result = %s", text(res))
	}
}

func TestWeekReviewAndSearch(t *testing.T) {
	cs := connect(t, &fakeGateway{}, testKey)
	var review WeekReviewOutput
	call(t, cs, "week_review", map[string]any{"board": "work"}, &review)
	if review.Board != "Work" || review.Week != "2026-12-14" || len(review.Completed) != 1 || len(review.Remaining) != 1 {
		t.Errorf("review = %+v", review)
	}
	res := callRaw(t, cs, "week_review", map[string]any{"board": "Home"})
	if !res.IsError || !strings.Contains(text(res), "continuous") {
		t.Errorf("continuous board: %s", text(res))
	}
	res = callRaw(t, cs, "week_review", map[string]any{"board": "Nope"})
	if !res.IsError || !strings.Contains(text(res), "Work, Home") {
		t.Errorf("unknown board: %s", text(res))
	}

	var boards BoardsOutput
	call(t, cs, "list_boards", nil, &boards)
	if boards.Boards[0].Week != "2026-12-14" || boards.Boards[1].Week != "" {
		t.Errorf("boards = %+v, want the weekly board's current week only", boards.Boards)
	}

	var found SearchCardsOutput
	call(t, cs, "search_cards", map[string]any{"query": "RENT noon"}, &found)
	if len(found.Cards) != 1 || found.Cards[0].Title != "Pay rent" {
		t.Errorf("search = %+v", found)
	}
	call(t, cs, "search_cards", map[string]any{"query": "finished"}, &found)
	if len(found.Cards) != 0 {
		t.Errorf("done card found without include_done: %+v", found)
	}
	call(t, cs, "search_cards", map[string]any{"query": "finished", "include_done": true}, &found)
	if len(found.Cards) != 1 {
		t.Errorf("include_done: %+v", found)
	}
}

func TestFinance(t *testing.T) {
	cs := connect(t, &fakeGateway{}, testKey)
	var sum SpendingSummaryOutput
	call(t, cs, "spending_summary", map[string]any{"start_date": "2026-09-15", "end_date": "2026-12-15"}, &sum)
	if sum.Currency != "PHP" || sum.ByCategory == nil || sum.ByMonth == nil || sum.Totals == nil {
		t.Errorf("summary = %+v", sum)
	}
	res := callRaw(t, cs, "spending_summary", map[string]any{"start_date": "2026-12-15", "end_date": "2026-09-15"})
	if !res.IsError {
		t.Error("a backwards range was accepted")
	}

	var ex ListExpensesOutput
	call(t, cs, "list_expenses", map[string]any{"start_date": "2026-11-01", "end_date": "2026-11-30", "sort_by": "amount"}, &ex)
	// Dinner was 40 USD (2320 PHP); 20 USD came back and 10 USD is still
	// owed, so it cost the owner 1160 PHP until the rest is paid.
	if ex.Matched != 4 || ex.Total != "3820.00" || ex.PaidBack != "1160.00" {
		t.Errorf("matched %d total %s paid back %s, want 4, 3820.00 and 1160.00 (skipped left out, paid back taken off)", ex.Matched, ex.Total, ex.PaidBack)
	}
	if ex.Expenses[0].Description != "Groceries" || ex.Expenses[1].Original != "20.00 USD" {
		t.Errorf("expenses = %+v", ex.Expenses)
	}
	dinner := ex.Expenses[2]
	if dinner.Description != "Dinner" || dinner.Amount != "1160.00" || dinner.FullAmount != "2320.00" || dinner.PaidBack != "1160.00" || dinner.StillOwed != "580.00" {
		t.Errorf("dinner = %+v", dinner)
	}
	call(t, cs, "list_expenses", map[string]any{"start_date": "2026-11-01", "end_date": "2026-11-30", "category": "food"}, &ex)
	if ex.Matched != 2 {
		t.Errorf("category filter matched %d, want 2", ex.Matched)
	}
	call(t, cs, "list_expenses", map[string]any{"start_date": "2026-11-01", "end_date": "2026-11-30", "min_amount": 1200}, &ex)
	if ex.Matched != 1 || ex.Expenses[0].Description != "Groceries" {
		t.Errorf("min_amount went by the whole bill: %+v", ex.Expenses)
	}

	var st BudgetStatusOutput
	call(t, cs, "budget_status", nil, &st)
	if st.MoneyOnHand == nil || st.Period == nil || st.UpcomingBills == nil {
		t.Errorf("status = %+v", st)
	}
}

func TestRefusalsReachTheModel(t *testing.T) {
	cs := connect(t, &fakeGateway{forbid: "/api/budget"}, testKey)
	res := callRaw(t, cs, "budget_status", nil)
	if !res.IsError || !strings.Contains(text(res), "corefinance:read") {
		t.Errorf("403: %s", text(res))
	}
	cs = connect(t, &fakeGateway{}, "cgw_live_revoked")
	res = callRaw(t, cs, "list_boards", nil)
	if !res.IsError || !strings.Contains(text(res), "revoked") {
		t.Errorf("401: %s", text(res))
	}
}

// No tool ever reads the journal (coregateway#177), and the client refuses
// to even if one tried.
func TestNeverReadsTheJournal(t *testing.T) {
	fake := &fakeGateway{}
	cs := connect(t, fake, testKey)
	for name, args := range map[string]map[string]any{
		"this_week":        nil,
		"upcoming_due":     {"days": 90},
		"week_review":      {"board": "Work"},
		"search_cards":     {"query": "a", "include_done": true, "include_archived": true},
		"list_boards":      nil,
		"spending_summary": {"start_date": "2026-01-01", "end_date": "2026-12-31"},
		"list_expenses":    {"start_date": "2026-01-01", "end_date": "2026-12-31"},
		"budget_status":    nil,
	} {
		callRaw(t, cs, name, args)
	}
	for _, p := range fake.paths {
		if strings.Contains(strings.ToLower(p), "journal") {
			t.Errorf("a tool read %s", p)
		}
	}
	for _, p := range []string{"/api/coreban/journal", "/api/coreban/journal/entries", "/api/coreban/boards/../journal", "/API/COREBAN/JOURNAL/x", "/api/coreban/notes", "/api/users/other", "/api/auth/keys"} {
		if allowedPath(p) {
			t.Errorf("allowedPath(%q) = true", p)
		}
	}
	for _, p := range []string{"/api/coreban/boards", "/api/budget/expenses", "/api/auth/me", "/api/users/u1/timezone"} {
		if !allowedPath(p) {
			t.Errorf("allowedPath(%q) = false", p)
		}
	}
}
