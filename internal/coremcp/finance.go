package coremcp

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Amounts pass through as corefinance writes them (a number or a decimal
// string); totals are in the reporting currency, PHP (corefinance ADR-0003).

type DateRangeInput struct {
	StartDate string `json:"start_date" jsonschema:"first day, YYYY-MM-DD"`
	EndDate   string `json:"end_date" jsonschema:"last day, YYYY-MM-DD, inclusive"`
}

func (in DateRangeInput) check() error {
	start, err := time.Parse(time.DateOnly, in.StartDate)
	if err != nil {
		return fmt.Errorf("start_date must be YYYY-MM-DD")
	}
	end, err := time.Parse(time.DateOnly, in.EndDate)
	if err != nil {
		return fmt.Errorf("end_date must be YYYY-MM-DD")
	}
	if end.Before(start) {
		return fmt.Errorf("end_date is before start_date")
	}
	return nil
}

func (in DateRangeInput) query() url.Values {
	return url.Values{"start_date": {in.StartDate}, "end_date": {in.EndDate}}
}

type SpendingSummaryOutput struct {
	Currency   string `json:"currency"`
	StartDate  string `json:"start_date"`
	EndDate    string `json:"end_date"`
	Totals     any    `json:"totals" jsonschema:"total_expenses, total_incomes, total_reimbursements (money paid back to the owner), and record counts"`
	ByCategory any    `json:"by_category" jsonschema:"expenses per category with any in the range: name, count, total"`
	ByMonth    any    `json:"by_month" jsonschema:"expenses, incomes and reimbursements per month"`
}

func (g *Gateway) SpendingSummary(ctx context.Context, key string, in DateRangeInput) (SpendingSummaryOutput, error) {
	if err := in.check(); err != nil {
		return SpendingSummaryOutput{}, err
	}
	out := SpendingSummaryOutput{Currency: "PHP", StartDate: in.StartDate, EndDate: in.EndDate}
	if err := g.get(ctx, key, "/api/budget/stats/summary", in.query(), &out.Totals); err != nil {
		return out, err
	}
	var cats []struct {
		Name  string `json:"category_name"`
		Count int    `json:"expense_count"`
		Total any    `json:"total_amount"`
	}
	if err := g.get(ctx, key, "/api/budget/stats/category-breakdown", in.query(), &cats); err != nil {
		return out, err
	}
	byCat := make([]map[string]any, 0, len(cats))
	for _, c := range cats {
		if c.Count == 0 {
			continue // every category is listed, spent in or not
		}
		byCat = append(byCat, map[string]any{"category": c.Name, "count": c.Count, "total": c.Total})
	}
	out.ByCategory = byCat
	if err := g.get(ctx, key, "/api/budget/stats/trends", in.query(), &out.ByMonth); err != nil {
		return out, err
	}
	return out, nil
}

type ListExpensesInput struct {
	DateRangeInput
	Category  string  `json:"category,omitempty" jsonschema:"only this category, by name"`
	MinAmount float64 `json:"min_amount,omitempty" jsonschema:"only expenses that cost the owner at least this much, in PHP"`
	SortBy    string  `json:"sort_by,omitempty" jsonschema:"date (newest first, the default) or amount (largest first)"`
	Limit     int     `json:"limit,omitempty" jsonschema:"how many to list; default 50, at most 200"`
}

// Expense is one expense as list_expenses reports it.
type Expense struct {
	Date        string `json:"date"`
	Description string `json:"description"`
	Amount      string `json:"amount" jsonschema:"what it cost the owner, in PHP: the bill less what others have paid back for it"`
	FullAmount  string `json:"full_amount,omitempty" jsonschema:"the whole bill in PHP, when others have paid some of it back"`
	PaidBack    string `json:"paid_back,omitempty" jsonschema:"what others have paid back for it, in PHP"`
	Original    string `json:"original_amount,omitempty" jsonschema:"the whole bill in the currency it was paid in, when not PHP"`
	Category    string `json:"category,omitempty"`
	Priority    string `json:"priority,omitempty" jsonschema:"need, want or savings"`
	Status      string `json:"status,omitempty" jsonschema:"posted, pending (it was dated ahead when it was saved; go by its date) or skipped"`
	Notes       string `json:"notes,omitempty"`
	StillOwed   string `json:"still_owed,omitempty" jsonschema:"what others still owe the owner for it, in PHP; counted in amount until it is paid"`
}

type ListExpensesOutput struct {
	Matched   int       `json:"matched"`
	Total     string    `json:"total" jsonschema:"what the matched expenses cost the owner, in PHP: paid-back shares taken off, skipped records left out"`
	PaidBack  string    `json:"paid_back" jsonschema:"what others paid back for the matched expenses, in PHP, already taken off total"`
	Expenses  []Expense `json:"expenses"`
	Truncated bool      `json:"truncated,omitempty"`
}

type cfExpense struct {
	Description string  `json:"description"`
	Amount      any     `json:"amount"`
	Currency    string  `json:"currency"`
	AmountPHP   any     `json:"amount_php"`
	Date        string  `json:"expense_date"`
	Category    *string `json:"category_name"`
	Priority    string  `json:"priority"`
	Status      string  `json:"status"`
	Notes       *string `json:"notes"`
	StillOwed   any     `json:"still_owed"`
	PaidBack    any     `json:"paid_back"`
}

// number reads an amount corefinance sent as a number or a decimal string.
func number(v any) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case string:
		f, _ := strconv.ParseFloat(n, 64)
		return f
	case json.Number:
		f, _ := n.Float64()
		return f
	}
	return 0
}

func money(f float64) string { return strconv.FormatFloat(f, 'f', 2, 64) }

// expensePages is how many pages of 200 list_expenses reads at most.
const expensePages = 10

func (g *Gateway) ListExpenses(ctx context.Context, key string, in ListExpensesInput) (ListExpensesOutput, error) {
	if err := in.check(); err != nil {
		return ListExpensesOutput{}, err
	}
	limit := cmp.Or(in.Limit, 50)
	limit = min(max(limit, 1), 200)
	var all []cfExpense
	for page := 1; ; page++ {
		q := in.query()
		q.Set("page", strconv.Itoa(page))
		q.Set("page_size", "200")
		var batch []cfExpense
		if err := g.get(ctx, key, "/api/budget/expenses", q, &batch); err != nil {
			return ListExpensesOutput{}, err
		}
		// A total that leaves some out would be wrong without saying so.
		if page > expensePages && len(batch) > 0 {
			return ListExpensesOutput{}, fmt.Errorf("more than %d expenses between these dates: ask for a shorter range, or use spending_summary for totals", expensePages*200)
		}
		all = append(all, batch...)
		if len(batch) < 200 {
			break
		}
	}
	type row struct {
		php float64
		e   Expense
	}
	var rows []row
	var total, paidBack float64
	for _, e := range all {
		cat := ""
		if e.Category != nil {
			cat = *e.Category
		}
		if in.Category != "" && !strings.EqualFold(cat, strings.TrimSpace(in.Category)) {
			continue
		}
		full := number(e.AmountPHP)
		if e.AmountPHP == nil {
			full = number(e.Amount)
		}
		// Shares are in the expense's currency; its own rate turns them
		// into PHP.
		rate := 1.0
		if a := number(e.Amount); a > 0 {
			rate = full / a
		}
		back := min(number(e.PaidBack)*rate, full)
		php := full - back
		if php < in.MinAmount {
			continue
		}
		out := Expense{
			Date: e.Date, Description: e.Description, Amount: money(php),
			Category: cat, Priority: e.Priority, Status: e.Status,
		}
		if back > 0 {
			out.FullAmount = money(full)
			out.PaidBack = money(back)
		}
		if e.Currency != "" && !strings.EqualFold(e.Currency, "PHP") {
			out.Original = money(number(e.Amount)) + " " + e.Currency
		}
		if e.Notes != nil {
			out.Notes = truncate(*e.Notes, 300)
		}
		if owed := number(e.StillOwed) * rate; owed > 0 {
			out.StillOwed = money(owed)
		}
		if e.Status != "skipped" {
			total += php
			paidBack += back
		}
		rows = append(rows, row{php, out})
	}
	if in.SortBy == "amount" {
		slices.SortStableFunc(rows, func(a, b row) int { return cmp.Compare(b.php, a.php) })
	} else {
		slices.SortStableFunc(rows, func(a, b row) int { return strings.Compare(b.e.Date, a.e.Date) })
	}
	out := ListExpensesOutput{Matched: len(rows), Total: money(total), PaidBack: money(paidBack), Expenses: []Expense{}}
	for i, r := range rows {
		if i == limit {
			out.Truncated = true
			break
		}
		out.Expenses = append(out.Expenses, r.e)
	}
	return out, nil
}

type BudgetStatusInput struct {
	Period    string `json:"period,omitempty" jsonschema:"day, week or month (the default)"`
	WeekStart string `json:"week_start,omitempty" jsonschema:"monday (the default) or sunday, for a week period"`
}

type BudgetStatusOutput struct {
	Currency      string `json:"currency"`
	MoneyOnHand   any    `json:"money_on_hand" jsonschema:"total_money, committed (set aside for bills), average_daily_spend, runway_days"`
	Period        any    `json:"period" jsonschema:"this period's funded amount, projected income, spent, bills still due, what's left and safe to spend per day, with the previous period for comparison"`
	UpcomingBills any    `json:"upcoming_bills" jsonschema:"recurring expenses coming up"`
}

func (g *Gateway) BudgetStatus(ctx context.Context, key string, in BudgetStatusInput) (BudgetStatusOutput, error) {
	period := cmp.Or(in.Period, "month")
	if period != "day" && period != "week" && period != "month" {
		return BudgetStatusOutput{}, fmt.Errorf("period must be day, week or month")
	}
	weekStart := cmp.Or(in.WeekStart, "monday")
	if weekStart != "monday" && weekStart != "sunday" {
		return BudgetStatusOutput{}, fmt.Errorf("week_start must be monday or sunday")
	}
	out := BudgetStatusOutput{Currency: "PHP"}
	if err := g.get(ctx, key, "/api/budget/current-total-money", nil, &out.MoneyOnHand); err != nil {
		return out, err
	}
	q := url.Values{"period": {period}, "week_start": {weekStart}}
	if err := g.get(ctx, key, "/api/budget/period-budget", q, &out.Period); err != nil {
		return out, err
	}
	if err := g.get(ctx, key, "/api/budget/forecast/upcoming", nil, &out.UpcomingBills); err != nil {
		return out, err
	}
	return out, nil
}
