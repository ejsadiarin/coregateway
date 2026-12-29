package user

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/ejsadiarin/coregateway/internal/auth"
	"github.com/ejsadiarin/coregateway/internal/crypto"
	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
)

// world is a gateway database with an admin and a user, and three made-up
// services that hold data for both.
type world struct {
	pool        *pgxpool.Pool
	q           *sqlc.Queries
	users       *Service
	auth        *auth.Service
	keys        *auth.KeysService
	eraser      *Eraser
	now         time.Time
	admin, ana  uuid.UUID
	session     string
	key         string
	data        map[string][]uuid.UUID // service: whose data it holds
	down        map[string]bool
	asked       int
	allServices []string
}

const anaPassword = "ana-pass-123"

func newWorld(t *testing.T) *world {
	t.Helper()
	if testing.Short() {
		t.Skip("short mode: integration test needs Docker (run `make test-integration`)")
	}
	ctx := context.Background()
	ctr, err := postgres.Run(ctx, "postgres:18-alpine",
		postgres.WithDatabase("coregateway_test"), postgres.WithUsername("test"), postgres.WithPassword("test"),
		testcontainers.WithWaitStrategy(wait.ForLog("database system is ready to accept connections").
			WithOccurrence(2).WithStartupTimeout(60*time.Second)))
	must(t, err)
	t.Cleanup(func() { _ = ctr.Terminate(ctx) })
	url, err := ctr.ConnectionString(ctx, "sslmode=disable")
	must(t, err)
	pool, err := pgxpool.New(ctx, url)
	must(t, err)
	t.Cleanup(pool.Close)
	_, err = pool.Exec(ctx, "CREATE SCHEMA IF NOT EXISTS coregateway; CREATE EXTENSION IF NOT EXISTS pgcrypto")
	must(t, err)
	files, err := filepath.Glob("../db/migrations/*.sql")
	must(t, err)
	for _, f := range files {
		body, err := os.ReadFile(f)
		must(t, err)
		up, _, _ := strings.Cut(string(body), "-- +goose Down")
		if _, err := pool.Exec(ctx, up); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}

	w := &world{pool: pool, q: sqlc.New(pool), now: time.Now(), down: map[string]bool{},
		allServices: []string{"Draw", "Kanban and Feed", "Money"}}
	w.users, w.auth, w.keys = NewService(w.q), auth.NewService(w.q), auth.NewKeysService(w.q)
	w.admin, w.ana = w.user(t, "owner@x.test", auth.RoleAdmin), w.user(t, "ana@x.test", "user")
	w.session, err = w.auth.CreateSession(ctx, w.ana, true)
	must(t, err)
	w.key = "cgk_test_ana"
	_, err = w.q.CreateApiKey(ctx, sqlc.CreateApiKeyParams{KeyPrefix: "cgk_test", KeyHash: auth.HashAPIKey(w.key), Label: "l", OwnerUserID: w.ana, Scopes: []string{}})
	must(t, err)

	w.data = map[string][]uuid.UUID{}
	w.eraser = &Eraser{DB: w.q, Now: func() time.Time { return w.now }}
	for _, name := range w.allServices {
		w.data[name] = []uuid.UUID{w.admin, w.ana}
		w.eraser.Services = append(w.eraser.Services, ErasingService{Name: name, Erase: func(_ context.Context, id uuid.UUID) error {
			w.asked++
			if w.down[name] {
				return errors.New("connection refused")
			}
			w.data[name] = slices.DeleteFunc(w.data[name], func(o uuid.UUID) bool { return o == id })
			return nil
		}})
	}
	return w
}

func (w *world) user(t *testing.T, email, role string) uuid.UUID {
	t.Helper()
	hash, err := crypto.HashPassword(anaPassword)
	must(t, err)
	u, err := w.q.CreateUser(context.Background(), sqlc.CreateUserParams{Email: email, PasswordHash: pgtype.Text{String: hash, Valid: true}, Role: role})
	must(t, err)
	return u.ID
}

func (w *world) pass(t *testing.T, later time.Duration) {
	t.Helper()
	w.now = w.now.Add(later)
	must(t, w.eraser.Pass(context.Background()))
}

// listed is ana as the Users page shows them, or nil once they are gone.
func (w *world) listed(t *testing.T) *Listed {
	t.Helper()
	all, err := w.users.ListUsers(context.Background())
	must(t, err)
	for _, u := range all {
		if u.Id == w.ana.String() {
			return &u
		}
	}
	return nil
}

func (w *world) canGetIn(t *testing.T) (session, key, password bool) {
	t.Helper()
	ctx := context.Background()
	_, _, err := w.auth.GetSessionUser(ctx, w.session)
	session = err == nil
	_, _, _, err = w.keys.ValidateKey(ctx, w.key)
	key = err == nil
	_, err = w.auth.Login(ctx, "ana@x.test", anaPassword)
	return session, key, err == nil
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func TestADeletedUserIsErasedOnceEveryServiceIsBack_Integration(t *testing.T) {
	w, ctx := newWorld(t), context.Background()
	if s, k, p := w.canGetIn(t); !s || !k || !p {
		t.Fatalf("before: session %v, key %v, password %v", s, k, p)
	}
	_, err := w.users.DeleteUser(ctx, w.ana, w.admin)
	must(t, err)

	// Locked out at once, and nothing erased for a week.
	if s, k, p := w.canGetIn(t); s || k || p {
		t.Errorf("deleted, yet: session %v, key %v, password %v", s, k, p)
	}
	if _, err := w.auth.Login(ctx, "ana@x.test", anaPassword); !errors.Is(err, auth.ErrBeingDeleted) {
		t.Errorf("sign-in says %v, want that the account is being deleted", err)
	}
	if _, err := w.auth.LookupUser(ctx, w.ana); err != nil {
		t.Errorf("an admin can't read their data while they wait: %v", err)
	}
	w.pass(t, DeleteWait-time.Minute)
	if u := w.listed(t); w.asked != 0 || u == nil || u.DeleteAfter == "" || u.Erasing {
		t.Fatalf("a minute before the week is over: %d services asked, listed %+v", w.asked, u)
	}

	// Due, with one service down.
	w.down["Money"] = true
	for range 3 {
		w.pass(t, 10*time.Minute)
		if u := w.listed(t); u == nil || !u.Erasing || u.WaitingFor != "Money" {
			t.Fatalf("with Money down: %+v, want them still being erased, waiting for Money", u)
		}
	}
	if _, err := w.auth.LookupUser(ctx, w.ana); err == nil {
		t.Error("their data can still be read while it is being erased")
	}
	if err := w.users.KeepUser(ctx, w.ana); !errors.Is(err, ErrErasing) {
		t.Errorf("keeping them now: %v, want too late", err)
	}

	// Back: a first full pass, then a second one catches what was written
	// meanwhile, and they go.
	w.down["Money"] = false
	w.pass(t, 10*time.Minute)
	if u := w.listed(t); u == nil || u.WaitingFor != "" {
		t.Fatalf("after the first full pass: %+v, want them listed, waiting for nothing", u)
	}
	w.data["Money"] = append(w.data["Money"], w.ana) // a job that was running
	w.pass(t, time.Minute)
	if w.listed(t) == nil {
		t.Fatal("gone a minute after the first pass, too soon for a second")
	}
	w.data["Money"] = append(w.data["Money"], w.ana)
	w.pass(t, 10*time.Minute)
	if u := w.listed(t); u != nil {
		t.Fatalf("still listed: %+v", u)
	}
	for name, owners := range w.data {
		if !slices.Equal(owners, []uuid.UUID{w.admin}) {
			t.Errorf("%s holds data of %v, want the admin's only", name, owners)
		}
	}
	for _, table := range []string{"sessions WHERE user_id", "api_keys WHERE owner_user_id"} {
		var n int
		must(t, w.pool.QueryRow(ctx, "SELECT count(*) FROM coregateway."+table+" = $1", w.ana).Scan(&n))
		if n != 0 {
			t.Errorf("%d left in %s", n, table)
		}
	}
}

func TestADeletedUserCanBeKeptForAWeek_Integration(t *testing.T) {
	w, ctx := newWorld(t), context.Background()
	first, err := w.users.DeleteUser(ctx, w.ana, w.admin)
	must(t, err)
	if again, err := w.users.DeleteUser(ctx, w.ana, w.admin); err != nil || again.Sub(first).Abs() > time.Second {
		t.Errorf("deleting twice: %v, %v; want the first date, %v", again, err, first)
	}
	role := "guest"
	if _, err := w.users.UpdateUser(ctx, w.ana, UpdateParams{Role: &role}, true); !errors.Is(err, ErrBeingDeleted) {
		t.Errorf("changing a user being deleted: %v", err)
	}
	must(t, w.users.KeepUser(ctx, w.ana))
	if s, k, p := w.canGetIn(t); s || !k || !p {
		t.Errorf("kept: session %v (ended for good), key %v, password %v", s, k, p)
	}
	w.pass(t, 2*DeleteWait)
	if u := w.listed(t); w.asked != 0 || u == nil || u.DeleteAfter != "" {
		t.Errorf("kept, yet %d services asked, listed %+v", w.asked, u)
	}
	if err := w.users.KeepUser(ctx, w.ana); !errors.Is(err, ErrNotDeleting) {
		t.Errorf("keeping someone who isn't being deleted: %v", err)
	}
}

// The owner's own account is an admin. Nothing may delete one: not the page,
// not the eraser, and not the database if either had a bug.
func TestAnAdminIsNeverDeleted_Integration(t *testing.T) {
	w, ctx := newWorld(t), context.Background()
	other := w.user(t, "second@x.test", auth.RoleAdmin)
	if _, err := w.users.DeleteUser(ctx, w.admin, other); !errors.Is(err, ErrDeleteAdmin) {
		t.Errorf("another admin deleting them: %v", err)
	}
	if n, err := w.q.MarkUserForDeletion(ctx, sqlc.MarkUserForDeletionParams{ID: w.admin, DeleteAfter: stamp(w.now)}); n != 0 || err != nil {
		t.Errorf("the query marked %d admins (%v)", n, err)
	}
	if _, err := w.pool.Exec(ctx, "UPDATE coregateway.users SET delete_after = now() WHERE id = $1", w.admin); err == nil {
		t.Error("the database let an admin be marked")
	}
	_, err := w.users.DeleteUser(ctx, w.ana, w.admin)
	must(t, err)
	if _, err := w.pool.Exec(ctx, "UPDATE coregateway.users SET role = 'admin' WHERE id = $1", w.ana); err == nil {
		t.Error("the database let a user being deleted become an admin")
	}
	// With nobody marked but ana, only ana goes.
	w.pass(t, 2*DeleteWait)
	w.pass(t, time.Hour)
	all, err := w.users.ListUsers(ctx)
	must(t, err)
	if len(all) != 2 {
		t.Errorf("%d users left, want both admins", len(all))
	}
}
