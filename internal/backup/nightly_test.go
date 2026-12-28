package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

var manila = mustZone("Asia/Manila")

func mustZone(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		panic(err)
	}
	return loc
}

func TestANightlyRunSkipsWhenTodaysNightlyExists(t *testing.T) {
	dir := t.TempDir()
	// 02:00 Manila on Nov 27 is 18:00 UTC on Nov 26.
	seed(t, dir, "coredb-nightly-20261126T180001Z-pg17.dump")
	later := time.Date(2026, 11, 27, 2, 5, 0, 0, manila)
	f := NewFolder(dir, fakeDump("new"), fixedMajor(17), clockAt(later))

	if _, err := f.StartNightly(context.Background()); !errors.Is(err, ErrNightlyTaken) {
		t.Errorf("StartNightly err = %v, want ErrNightlyTaken", err)
	}
	if got := len(dirNames(t, dir)); got != 1 {
		t.Errorf("folder has %d files, want 1", got)
	}
}

func TestANightlyRunGoesAheadWhenOnlyYesterdaysOrAManualExists(t *testing.T) {
	dir := t.TempDir()
	seed(t, dir,
		"coredb-nightly-20261125T180000Z-pg17.dump", // Nov 26 Manila: yesterday
		"coredb-manual-20261126T180500Z-pg17.dump",  // today, but manual
	)
	at := time.Date(2026, 11, 27, 2, 0, 0, 0, manila)
	f := NewFolder(dir, fakeDump("new"), fixedMajor(17), clockAt(at))

	done, err := f.StartNightly(context.Background())
	if err != nil {
		t.Fatalf("StartNightly: %v", err)
	}
	awaitBackup(t, done)
	if got := dirNames(t, dir); !slices.Contains(got, "coredb-nightly-20261126T180000Z-pg17.dump") {
		t.Errorf("no nightly for Nov 27 Manila in %v", got)
	}
}

func TestANightlyRunSkipsWhileAnotherBackupRuns(t *testing.T) {
	dir := t.TempDir()
	release := make(chan struct{})
	f := NewFolder(dir, blockingDump(release), fixedMajor(17), clockAt(time.Now()))
	done, err := f.Start(context.Background(), Manual)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.StartNightly(context.Background()); !errors.Is(err, ErrRunning) {
		t.Errorf("StartNightly err = %v, want ErrRunning", err)
	}
	close(release)
	awaitBackup(t, done)
}

// fakeTimer records each wait the loop asks for and lets the test fire it.
type fakeTimer struct {
	asked chan time.Duration
	fire  chan time.Time
}

func newFakeTimer() *fakeTimer {
	return &fakeTimer{asked: make(chan time.Duration), fire: make(chan time.Time)}
}

func (ft *fakeTimer) after(d time.Duration) <-chan time.Time {
	ft.asked <- d
	return ft.fire
}

func (ft *fakeTimer) nextWait(t *testing.T) time.Duration {
	t.Helper()
	select {
	case d := <-ft.asked:
		return d
	case <-time.After(5 * time.Second):
		t.Fatal("loop never asked to wait")
		return 0
	}
}

func TestTheNightlyLoopWaitsUntil0200ManilaAndTakesANightly(t *testing.T) {
	dir := t.TempDir()
	seed(t, dir, "coredb-nightly-20261125T180000Z-pg17.dump") // today's
	clock := &mutableClock{now: time.Date(2026, 11, 26, 20, 0, 0, 0, manila)}
	f := NewFolder(dir, fakeDump("new"), fixedMajor(17), clock.Now)
	timer := newFakeTimer()
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() { f.runNightly(ctx, timer.after); close(stopped) }()

	if d := timer.nextWait(t); d != 6*time.Hour {
		t.Fatalf("first wait = %v, want 6h (20:00 to 02:00 Manila)", d)
	}
	clock.Advance(6 * time.Hour)
	timer.fire <- clock.Now()

	// The loop asks for the next wait only once the nightly has finished.
	if d := timer.nextWait(t); d != 24*time.Hour {
		t.Errorf("next wait = %v, want 24h", d)
	}
	want := []string{"coredb-nightly-20261125T180000Z-pg17.dump", "coredb-nightly-20261126T180000Z-pg17.dump"}
	if got := dirNames(t, dir); !slices.Equal(got, want) {
		t.Errorf("folder = %v, want %v", got, want)
	}

	cancel()
	select {
	case <-stopped:
	case <-time.After(5 * time.Second):
		t.Fatal("loop did not stop on cancel")
	}
}

func TestTheNightlyLoopTriesAgainEachHourUntilNoon(t *testing.T) {
	clock := &mutableClock{now: time.Date(2026, 11, 27, 1, 59, 0, 0, manila)}
	tries := 0
	failing := func(context.Context, string) error { tries++; return errors.New("connection refused") }
	f := NewFolder(t.TempDir(), failing, fixedMajor(17), clock.Now)
	timer := newFakeTimer()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go f.runNightly(ctx, timer.after)

	if d := timer.nextWait(t); d != time.Minute {
		t.Fatalf("first wait = %v, want 1m", d)
	}
	clock.Advance(time.Minute)
	timer.fire <- clock.Now()
	for hour := 2; hour < 12; hour++ {
		if d := timer.nextWait(t); d != time.Hour {
			t.Fatalf("wait after the failed try at %d:00 = %v, want 1h", hour, d)
		}
		clock.Advance(time.Hour)
		timer.fire <- clock.Now()
	}
	if d := timer.nextWait(t); d != 14*time.Hour {
		t.Errorf("wait after the failed try at noon = %v, want 14h (02:00 tomorrow)", d)
	}
	if tries != 11 {
		t.Errorf("tries = %d, want 11 (02:00 to 12:00)", tries)
	}
}

// Another replica died mid-dump at 02:00 and left its lock (#275).
func TestTheNightlyLoopTakesTheDumpOnceADeadReplicasLockIsStale(t *testing.T) {
	dir := t.TempDir()
	clock := &mutableClock{now: time.Date(2026, 11, 27, 2, 0, 5, 0, manila)}
	lock := filepath.Join(dir, lockName)
	if err := os.WriteFile(lock, []byte("dead-replica"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(lock, clock.Now(), clock.Now()); err != nil {
		t.Fatal(err)
	}
	f := NewFolder(dir, fakeDump("new"), fixedMajor(17), clock.Now)
	timer := newFakeTimer()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go f.runNightly(ctx, timer.after)

	// Skipped at start and at 03:00, when the lock is not yet an hour old.
	for _, want := range []time.Duration{time.Hour - 5*time.Second, time.Hour} {
		d := timer.nextWait(t)
		if d != want {
			t.Fatalf("wait = %v, want %v", d, want)
		}
		clock.Advance(d)
		timer.fire <- clock.Now()
	}
	if d := timer.nextWait(t); d != 22*time.Hour {
		t.Errorf("wait after the dump at 04:00 = %v, want 22h", d)
	}
	want := []string{"coredb-nightly-20261126T200000Z-pg17.dump"}
	if got := dirNames(t, dir); !slices.Equal(got, want) {
		t.Errorf("folder = %v, want %v", got, want)
	}
}

func TestTheNightlyLoopMakesUpAMissedNightAtStart(t *testing.T) {
	cases := []struct {
		name  string
		start time.Time
		taken bool
		wait  time.Duration
	}{
		{"in the morning", time.Date(2026, 11, 27, 9, 30, 0, 0, manila), true, 16*time.Hour + 30*time.Minute},
		{"after noon", time.Date(2026, 11, 27, 15, 0, 0, 0, manila), true, 11 * time.Hour},
		{"before 02:00 nothing is due", time.Date(2026, 11, 27, 1, 0, 0, 0, manila), false, time.Hour},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			f := NewFolder(dir, fakeDump("new"), fixedMajor(17), clockAt(tc.start))
			timer := newFakeTimer()
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			go f.runNightly(ctx, timer.after)
			if d := timer.nextWait(t); d != tc.wait {
				t.Errorf("wait = %v, want %v", d, tc.wait)
			}
			if got := len(dirNames(t, dir)) == 1; got != tc.taken {
				t.Errorf("taken at start = %v, want %v", got, tc.taken)
			}
		})
	}
}
