package backup

import (
	"context"
	"errors"
	"log/slog"
	"time"
	_ "time/tzdata" // the gateway image has no system zoneinfo
)

// NightlyZone and NightlyHour place the nightly backup: 02:00 in Manila. If
// it isn't taken then, it is tried again each hour up to lastTryHour. Fixed in
// code, so there is nothing to configure.
const (
	NightlyZone = "Asia/Manila"
	NightlyHour = 2
	lastTryHour = 12
)

var nightlyLoc = func() *time.Location {
	loc, err := time.LoadLocation(NightlyZone)
	if err != nil {
		panic(err) // embedded by time/tzdata, so never in practice
	}
	return loc
}()

// ErrNightlyTaken means today's nightly backup already exists, typically
// taken by another replica sharing the folder.
var ErrNightlyTaken = errors.New("today's nightly backup already exists")

// StartNightly begins today's nightly backup unless one already exists for
// today's Manila date (ErrNightlyTaken) or another backup holds the lock
// (ErrRunning). With two replicas waking at 02:00, one runs and the other
// skips, whether it wakes during the run or after it.
func (f *Folder) StartNightly(ctx context.Context) (<-chan error, error) {
	return f.start(ctx, Nightly, func() error {
		backups, err := f.List()
		if err != nil {
			return err
		}
		today := manilaDate(f.now())
		for _, b := range backups {
			if b.Kind == Nightly && manilaDate(b.TakenAt) == today {
				return ErrNightlyTaken
			}
		}
		return nil
	})
}

func manilaDate(t time.Time) string { return t.In(nightlyLoc).Format("2006-01-02") }

// RunNightly takes a nightly backup at 02:00 Manila every day until ctx is
// done. A night that failed, or whose replica died mid-dump, is tried again
// each hour until noon; one missed while the gateway was down is made up when
// it starts. A backup already running is Close's to end, not ctx's.
func (f *Folder) RunNightly(ctx context.Context) { f.runNightly(ctx, time.After) }

func (f *Folder) runNightly(ctx context.Context, after func(time.Duration) <-chan time.Time) {
	// Before 02:00 nothing is due yet, so there is nothing to make up.
	have := f.now().In(nightlyLoc).Hour() < NightlyHour || f.takeNightly(ctx)
	for {
		now := f.now()
		select {
		case <-ctx.Done():
			return
		case <-after(nextTry(now, have).Sub(now)):
		}
		have = f.takeNightly(ctx)
	}
}

// takeNightly runs one nightly backup to the end, logging the outcome, and
// reports whether today's now exists.
func (f *Folder) takeNightly(ctx context.Context) bool {
	done, err := f.StartNightly(context.WithoutCancel(ctx))
	switch {
	case isSkip(err):
		slog.Info("backup: nightly skipped", "reason", err)
		return errors.Is(err, ErrNightlyTaken)
	case err != nil:
		slog.Error("backup: nightly failed to start", "error", err)
		return false
	}
	if err := <-done; err != nil {
		slog.Error("backup: nightly failed", "error", err)
		return false
	}
	slog.Info("backup: nightly finished")
	return true
}

// nextTry is when to try next: the next full hour up to noon while today's
// nightly is missing, otherwise the next 02:00.
func nextTry(now time.Time, have bool) time.Time {
	if h := now.In(nightlyLoc).Hour(); !have && h >= NightlyHour && h < lastTryHour {
		return now.Truncate(time.Hour).Add(time.Hour)
	}
	return nextNightly(now)
}

// nextNightly is the first 02:00 Manila strictly after now.
func nextNightly(now time.Time) time.Time {
	local := now.In(nightlyLoc)
	next := time.Date(local.Year(), local.Month(), local.Day(), NightlyHour, 0, 0, 0, nightlyLoc)
	if !next.After(local) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}
