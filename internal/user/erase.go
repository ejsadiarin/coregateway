package user

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
)

const (
	// DeleteWait is how long a deleted user can still be kept.
	DeleteWait = 7 * 24 * time.Hour
	// eraseEvery is how often due users are erased, and failed ones retried.
	eraseEvery = 10 * time.Minute
	// eraseAgain is the least time between the pass that first erased a user
	// everywhere and the one after which their row goes. The second pass
	// catches what background work was writing for them during the first.
	eraseAgain = 5 * time.Minute
)

// ErasingService is a service that holds users' data. Name is what the Users
// page calls it.
type ErasingService struct {
	Name  string
	Erase func(ctx context.Context, user uuid.UUID) error
}

// Eraser erases users whose wait is over: from every service, twice, and then
// the user. A service that fails is tried again at the next pass, and the user
// stays "being erased" meanwhile. Several gateways may run it at once: every
// step is safe to repeat.
type Eraser struct {
	DB       sqlc.Querier
	Services []ErasingService
	Now      func() time.Time
}

// Run makes a pass now and then every eraseEvery, until ctx is done.
func (e *Eraser) Run(ctx context.Context) {
	tick := time.NewTicker(eraseEvery)
	defer tick.Stop()
	for {
		if err := e.Pass(ctx); err != nil && ctx.Err() == nil {
			slog.Error("user.Eraser: pass failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// Pass starts what is due and goes on with everything started.
func (e *Eraser) Pass(ctx context.Context) error {
	now := e.Now()
	if err := e.DB.StartDueErasures(ctx, stamp(now)); err != nil {
		return err
	}
	users, err := e.DB.ListErasing(ctx)
	if err != nil {
		return err
	}
	for _, u := range users {
		if err := e.one(ctx, u, now); err != nil {
			slog.Error("user.Eraser: failed", "error", err, "id", u.ID)
		}
	}
	return ctx.Err()
}

func (e *Eraser) one(ctx context.Context, u sqlc.CoregatewayUser, now time.Time) error {
	var waiting []string
	for _, s := range e.Services {
		if err := s.Erase(ctx, u.ID); err != nil {
			slog.Warn("user.Eraser: a service hasn't erased the user yet", "service", s.Name, "error", err, "id", u.ID)
			waiting = append(waiting, s.Name)
		}
	}
	if ctx.Err() != nil {
		return ctx.Err() // stopping: what failed says nothing about the services
	}
	if len(waiting) > 0 || !u.ErasedAt.Valid || now.Sub(u.ErasedAt.Time) < eraseAgain {
		return e.DB.RecordErasePass(ctx, sqlc.RecordErasePassParams{ID: u.ID, WaitingFor: strings.Join(waiting, ", "),
			ErasedAt: pgtype.Timestamptz{Time: now, Valid: len(waiting) == 0}})
	}
	// Keys have no foreign key to their owner, so they go by themselves;
	// sessions go with the user.
	if err := e.DB.DeleteUserApiKeys(ctx, u.ID); err != nil {
		return err
	}
	n, err := e.DB.DeleteErasedUser(ctx, u.ID)
	if err == nil && n > 0 {
		slog.Info("user.Eraser: user deleted with everything of theirs", "id", u.ID)
	}
	return err
}

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }
