package coremcp

import (
	"cmp"
	"context"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"
)

// The shapes coreban answers with, cut down to what the tools pass on.

type cbLabel struct {
	Name string `json:"name"`
}

type cbDue struct {
	Date  string `json:"date,omitempty"`
	At    string `json:"at,omitempty"`
	Start string `json:"start,omitempty"`
}

type cbSubtask struct {
	ID       string      `json:"id"`
	Title    string      `json:"title"`
	Status   string      `json:"status"`
	Subtasks []cbSubtask `json:"subtasks,omitempty"`
}

// cbRef names another card: a subtask's parent.
type cbRef struct {
	Title string `json:"title"`
}

type cbCard struct {
	ID          string      `json:"id"`
	BoardID     string      `json:"board_id"`
	Status      string      `json:"status"`
	Title       string      `json:"title"`
	Description string      `json:"description"`
	Labels      []cbLabel   `json:"labels"`
	Due         *cbDue      `json:"due"`
	ArchivedAt  *string     `json:"archived_at"`
	Week        *string     `json:"week"`
	Slipped     []string    `json:"slipped"`
	Parent      *cbRef      `json:"parent"`
	Subtasks    []cbSubtask `json:"subtasks"`
}

type cbColumn struct {
	Name   string   `json:"name"`
	Status string   `json:"status"`
	Cards  []cbCard `json:"cards"`
}

type cbBoard struct {
	ID       string         `json:"id"`
	Name     string         `json:"name"`
	Cadence  string         `json:"cadence"`
	Week     string         `json:"week"`
	Default  bool           `json:"default"`
	Progress map[string]int `json:"progress"`
	Goal     *string        `json:"goal"`
	Columns  []cbColumn     `json:"columns"`
}

// Card is a card as the tools report it.
type Card struct {
	Title       string    `json:"title"`
	Board       string    `json:"board,omitempty"`
	Status      string    `json:"status" jsonschema:"todo, in_progress or done"`
	Description string    `json:"description,omitempty"`
	Labels      []string  `json:"labels,omitempty"`
	Due         string    `json:"due,omitempty" jsonschema:"a date (YYYY-MM-DD) or a date and time, in the owner's timezone"`
	Start       string    `json:"start,omitempty" jsonschema:"the day the card runs from, when it spans days"`
	Overdue     bool      `json:"overdue,omitempty"`
	Parent      string    `json:"parent,omitempty" jsonschema:"the title of the card this one is a subtask of, when it isn't nested under it"`
	Subtasks    []Subtask `json:"subtasks,omitempty" jsonschema:"the card's open and done subtasks"`
	Slipped     []string  `json:"slipped_weeks,omitempty" jsonschema:"weeks (by Monday) the card slipped out of unfinished"`
}

// Subtask is a card nested under the card it is part of. Every tool gives its
// title and status; this_week also gives the rest, as it lists a nested
// subtask nowhere else.
type Subtask struct {
	Title       string   `json:"title"`
	Status      string   `json:"status" jsonschema:"todo, in_progress or done"`
	Column      string   `json:"column,omitempty" jsonschema:"this_week only: the board column the subtask is in"`
	OutsideWeek bool     `json:"outside_week,omitempty" jsonschema:"this_week only: true when the subtask is not planned into this week"`
	Description string   `json:"description,omitempty"`
	Labels      []string `json:"labels,omitempty"`
	Due         string   `json:"due,omitempty" jsonschema:"a date (YYYY-MM-DD) or a date and time, in the owner's timezone"`
	Start       string   `json:"start,omitempty" jsonschema:"the day the subtask runs from, when it spans days"`
	Slipped     []string `json:"slipped_weeks,omitempty" jsonschema:"weeks (by Monday) the subtask slipped out of unfinished"`
	// Subtasks holds Subtask values. It is []any because the SDK can't infer
	// a schema for a type that contains itself.
	Subtasks []any `json:"subtasks,omitempty" jsonschema:"its own subtasks, each shaped like this one"`
}

// maxDescription keeps a long card description from filling the context.
const maxDescription = 600

func truncate(s string, n int) string {
	s = strings.TrimSpace(s)
	if len([]rune(s)) <= n {
		return s
	}
	return string([]rune(s)[:n]) + "…"
}

// toSubtasks nests subs under their card; fill makes each one, without its
// own subtasks.
func toSubtasks(subs []cbSubtask, fill func(cbSubtask) Subtask) []Subtask {
	var out []Subtask
	for _, s := range subs {
		sub := fill(s)
		for _, child := range toSubtasks(s.Subtasks, fill) {
			sub.Subtasks = append(sub.Subtasks, child)
		}
		out = append(out, sub)
	}
	return out
}

// briefSubtask is a subtask by title and status.
func briefSubtask(s cbSubtask) Subtask {
	return Subtask{Title: s.Title, Status: s.Status}
}

// addSubtaskIDs adds the id of every subtask in subs, at any depth, to ids.
func addSubtaskIDs(ids map[string]bool, subs []cbSubtask) {
	for _, s := range subs {
		ids[s.ID] = true
		addSubtaskIDs(ids, s.Subtasks)
	}
}

func toCard(c cbCard, board string) Card {
	out := Card{
		Title:       c.Title,
		Board:       board,
		Status:      c.Status,
		Description: truncate(c.Description, maxDescription),
		Subtasks:    toSubtasks(c.Subtasks, briefSubtask),
		Slipped:     c.Slipped,
	}
	if c.Parent != nil {
		out.Parent = c.Parent.Title
	}
	for _, l := range c.Labels {
		out.Labels = append(out.Labels, l.Name)
	}
	if c.Due != nil {
		out.Due = cmp.Or(c.Due.Date, c.Due.At)
		out.Start = c.Due.Start
	}
	return out
}

// dueDay is the calendar day a card is due, in loc.
func dueDay(d *cbDue, loc *time.Location) (time.Time, bool) {
	if d == nil {
		return time.Time{}, false
	}
	if d.Date != "" {
		t, err := time.ParseInLocation(time.DateOnly, d.Date, loc)
		return t, err == nil
	}
	t, err := time.Parse(time.RFC3339, d.At)
	if err != nil {
		return time.Time{}, false
	}
	t = t.In(loc)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, loc), true
}

// passed is whether a due with a time of day is over, as the board marks it.
func passed(d *cbDue, now time.Time) bool {
	if d == nil || d.Date != "" {
		return false
	}
	at, err := time.Parse(time.RFC3339, d.At)
	return err == nil && at.Before(now)
}

func (g *Gateway) boards(ctx context.Context, key string) ([]cbBoard, error) {
	var boards []cbBoard
	err := g.get(ctx, key, "/api/coreban/boards", nil, &boards)
	return boards, err
}

func (g *Gateway) cards(ctx context.Context, key, boardID string) ([]cbCard, error) {
	var cards []cbCard
	err := g.get(ctx, key, "/api/coreban/boards/"+url.PathEscape(boardID)+"/cards", nil, &cards)
	return cards, err
}

// findBoard matches a board by id or by name, ignoring case.
func findBoard(boards []cbBoard, want string) (cbBoard, error) {
	want = strings.TrimSpace(want)
	for _, b := range boards {
		if b.ID == want || strings.EqualFold(b.Name, want) {
			return b, nil
		}
	}
	names := make([]string, len(boards))
	for i, b := range boards {
		names[i] = b.Name
	}
	return cbBoard{}, fmt.Errorf("no board named %q; the boards are: %s", want, strings.Join(names, ", "))
}

// BoardSummary is one board in list_boards.
type BoardSummary struct {
	Name     string         `json:"name"`
	Cadence  string         `json:"cadence" jsonschema:"weekly (work planned week by week) or continuous"`
	Week     string         `json:"current_week,omitempty" jsonschema:"a weekly board's current week, by its Monday"`
	Default  bool           `json:"default,omitempty"`
	Progress map[string]int `json:"open_cards_by_status,omitempty"`
}

type NoInput struct{}

type BoardsOutput struct {
	Boards []BoardSummary `json:"boards"`
}

func (g *Gateway) ListBoards(ctx context.Context, key string) (BoardsOutput, error) {
	boards, err := g.boards(ctx, key)
	if err != nil {
		return BoardsOutput{}, err
	}
	// Lists don't carry a weekly board's week; This week does, and it is
	// the same Monday for every board.
	week := ""
	if slices.ContainsFunc(boards, func(b cbBoard) bool { return b.Cadence == "weekly" }) {
		var t struct {
			Week string `json:"week"`
		}
		if err := g.get(ctx, key, "/api/coreban/boards/this-week", nil, &t); err != nil {
			return BoardsOutput{}, err
		}
		week = t.Week
	}
	out := BoardsOutput{Boards: []BoardSummary{}}
	for _, b := range boards {
		s := BoardSummary{Name: b.Name, Cadence: b.Cadence, Default: b.Default, Progress: b.Progress}
		if b.Cadence == "weekly" {
			s.Week = week
		}
		out.Boards = append(out.Boards, s)
	}
	return out, nil
}

// ThisWeekColumn is one column of a board in this_week.
type ThisWeekColumn struct {
	Name   string `json:"name"`
	Status string `json:"status"`
	Cards  []Card `json:"cards"`
}

type ThisWeekBoard struct {
	Name    string           `json:"name"`
	Goal    string           `json:"week_goal,omitempty"`
	Columns []ThisWeekColumn `json:"columns"`
}

type ThisWeekOutput struct {
	Week   string          `json:"week" jsonschema:"this week, by its Monday"`
	Boards []ThisWeekBoard `json:"boards"`
}

func (g *Gateway) ThisWeek(ctx context.Context, key string) (ThisWeekOutput, error) {
	var t struct {
		Week   string    `json:"week"`
		Boards []cbBoard `json:"boards"`
	}
	if err := g.get(ctx, key, "/api/coreban/boards/this-week", nil, &t); err != nil {
		return ThisWeekOutput{}, err
	}
	out := ThisWeekOutput{Week: t.Week, Boards: []ThisWeekBoard{}}
	for _, b := range t.Boards {
		tb := ThisWeekBoard{Name: b.Name, Columns: []ThisWeekColumn{}}
		if b.Goal != nil {
			tb.Goal = *b.Goal
		}
		// A subtask is a card of its own on the board. List it once: under
		// its parent when the week shows the parent, else in its column.
		type placed struct {
			card   cbCard
			column string
		}
		inWeek := map[string]placed{}
		nested := map[string]bool{}
		for _, col := range b.Columns {
			for _, c := range col.Cards {
				if c.ArchivedAt == nil {
					inWeek[c.ID] = placed{c, col.Name}
					addSubtaskIDs(nested, c.Subtasks)
				}
			}
		}
		fill := func(s cbSubtask) Subtask {
			p, ok := inWeek[s.ID]
			if !ok {
				sub := briefSubtask(s)
				sub.OutsideWeek = true
				return sub
			}
			c := toCard(p.card, "")
			return Subtask{Title: c.Title, Status: c.Status, Column: p.column, Description: c.Description,
				Labels: c.Labels, Due: c.Due, Start: c.Start, Slipped: c.Slipped}
		}
		for _, col := range b.Columns {
			tc := ThisWeekColumn{Name: col.Name, Status: col.Status, Cards: []Card{}}
			for _, c := range col.Cards {
				if c.ArchivedAt != nil || nested[c.ID] {
					continue
				}
				card := toCard(c, "")
				card.Subtasks = toSubtasks(c.Subtasks, fill)
				tc.Cards = append(tc.Cards, card)
			}
			tb.Columns = append(tb.Columns, tc)
		}
		out.Boards = append(out.Boards, tb)
	}
	return out, nil
}

type UpcomingDueInput struct {
	Days           int   `json:"days,omitempty" jsonschema:"how many days ahead to look, from today; default 7, at most 90"`
	IncludeOverdue *bool `json:"include_overdue,omitempty" jsonschema:"also list open cards already past their due date; default true"`
}

type UpcomingDueOutput struct {
	Today string `json:"today" jsonschema:"today in the owner's timezone"`
	Until string `json:"until"`
	Cards []Card `json:"cards" jsonschema:"open cards (not done, not archived) by due date, overdue first"`
}

func (g *Gateway) UpcomingDue(ctx context.Context, key string, in UpcomingDueInput, now time.Time) (UpcomingDueOutput, error) {
	days := in.Days
	if days <= 0 {
		days = 7
	}
	days = min(days, 90)
	overdue := in.IncludeOverdue == nil || *in.IncludeOverdue
	loc, err := g.Location(ctx, key)
	if err != nil {
		return UpcomingDueOutput{}, err
	}
	n := now.In(loc)
	today := time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, loc)
	until := today.AddDate(0, 0, days)
	boards, err := g.boards(ctx, key)
	if err != nil {
		return UpcomingDueOutput{}, err
	}
	type dated struct {
		day  time.Time
		card Card
	}
	var found []dated
	for _, b := range boards {
		cards, err := g.cards(ctx, key, b.ID)
		if err != nil {
			return UpcomingDueOutput{}, err
		}
		for _, c := range cards {
			if c.ArchivedAt != nil || c.Status == "done" {
				continue
			}
			day, ok := dueDay(c.Due, loc)
			if !ok || day.After(until) || (!overdue && day.Before(today)) {
				continue
			}
			card := toCard(c, b.Name)
			card.Overdue = day.Before(today) || passed(c.Due, now)
			found = append(found, dated{day, card})
		}
	}
	slices.SortStableFunc(found, func(a, b dated) int {
		if d := a.day.Compare(b.day); d != 0 || a.card.Overdue == b.card.Overdue {
			return d
		}
		if a.card.Overdue {
			return -1
		}
		return 1
	})
	out := UpcomingDueOutput{Today: today.Format(time.DateOnly), Until: until.Format(time.DateOnly), Cards: []Card{}}
	for _, d := range found {
		out.Cards = append(out.Cards, d.card)
	}
	return out, nil
}

type WeekReviewInput struct {
	Board string `json:"board" jsonschema:"the weekly board's name (or id)"`
	Week  string `json:"week,omitempty" jsonschema:"the week's Monday as YYYY-MM-DD; default the board's current week"`
}

type WeekReviewOutput struct {
	Board     string `json:"board"`
	Week      string `json:"week"`
	Goal      string `json:"week_goal,omitempty"`
	Retro     string `json:"retro_note,omitempty"`
	Completed []Card `json:"completed"`
	Slipped   []Card `json:"slipped" jsonschema:"cards the week ended without finishing"`
	Archived  []Card `json:"archived"`
	Remaining []Card `json:"remaining" jsonschema:"cards a week not yet ended still holds unfinished"`
}

func (g *Gateway) WeekReview(ctx context.Context, key string, in WeekReviewInput) (WeekReviewOutput, error) {
	boards, err := g.boards(ctx, key)
	if err != nil {
		return WeekReviewOutput{}, err
	}
	b, err := findBoard(boards, in.Board)
	if err != nil {
		return WeekReviewOutput{}, err
	}
	if b.Cadence != "weekly" {
		return WeekReviewOutput{}, fmt.Errorf("%q is a continuous board: only weekly boards have weeks", b.Name)
	}
	week := strings.TrimSpace(in.Week)
	if week == "" {
		// A single board carries its current week; a list doesn't.
		var full cbBoard
		if err := g.get(ctx, key, "/api/coreban/boards/"+url.PathEscape(b.ID), nil, &full); err != nil {
			return WeekReviewOutput{}, err
		}
		week = full.Week
	}
	var r struct {
		Week      string   `json:"week"`
		Goal      *string  `json:"goal"`
		Retro     *string  `json:"retro"`
		Completed []cbCard `json:"completed"`
		Slipped   []cbCard `json:"slipped"`
		Archived  []cbCard `json:"archived"`
		Remaining []cbCard `json:"remaining"`
	}
	path := "/api/coreban/boards/" + url.PathEscape(b.ID) + "/weeks/" + url.PathEscape(week) + "/review"
	if err := g.get(ctx, key, path, nil, &r); err != nil {
		return WeekReviewOutput{}, err
	}
	conv := func(cs []cbCard) []Card {
		out := []Card{}
		for _, c := range cs {
			out = append(out, toCard(c, ""))
		}
		return out
	}
	out := WeekReviewOutput{
		Board: b.Name, Week: cmp.Or(r.Week, week),
		Completed: conv(r.Completed), Slipped: conv(r.Slipped), Archived: conv(r.Archived), Remaining: conv(r.Remaining),
	}
	if r.Goal != nil {
		out.Goal = *r.Goal
	}
	if r.Retro != nil {
		out.Retro = truncate(*r.Retro, 4000)
	}
	return out, nil
}

type SearchCardsInput struct {
	Query           string `json:"query" jsonschema:"words to find in card titles and descriptions, ignoring case"`
	Board           string `json:"board,omitempty" jsonschema:"only this board (name or id)"`
	IncludeDone     bool   `json:"include_done,omitempty" jsonschema:"also cards in Done columns"`
	IncludeArchived bool   `json:"include_archived,omitempty"`
}

type SearchCardsOutput struct {
	Cards     []Card `json:"cards"`
	Truncated bool   `json:"truncated,omitempty" jsonschema:"true when more cards matched than are listed"`
}

const maxSearchResults = 50

func (g *Gateway) SearchCards(ctx context.Context, key string, in SearchCardsInput) (SearchCardsOutput, error) {
	words := strings.Fields(strings.ToLower(in.Query))
	if len(words) == 0 {
		return SearchCardsOutput{}, fmt.Errorf("query is empty")
	}
	boards, err := g.boards(ctx, key)
	if err != nil {
		return SearchCardsOutput{}, err
	}
	if in.Board != "" {
		b, err := findBoard(boards, in.Board)
		if err != nil {
			return SearchCardsOutput{}, err
		}
		boards = []cbBoard{b}
	}
	out := SearchCardsOutput{Cards: []Card{}}
	for _, b := range boards {
		cards, err := g.cards(ctx, key, b.ID)
		if err != nil {
			return SearchCardsOutput{}, err
		}
		for _, c := range cards {
			if (c.ArchivedAt != nil && !in.IncludeArchived) || (c.Status == "done" && !in.IncludeDone) {
				continue
			}
			text := strings.ToLower(c.Title + "\n" + c.Description)
			if !containsAll(text, words) {
				continue
			}
			if len(out.Cards) == maxSearchResults {
				out.Truncated = true
				return out, nil
			}
			out.Cards = append(out.Cards, toCard(c, b.Name))
		}
	}
	return out, nil
}

func containsAll(text string, words []string) bool {
	for _, w := range words {
		if !strings.Contains(text, w) {
			return false
		}
	}
	return true
}
