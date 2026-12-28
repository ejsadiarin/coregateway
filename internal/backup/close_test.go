package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCloseWaitsForARunningBackupAndItsLock(t *testing.T) {
	dir := t.TempDir()
	release := make(chan struct{})
	f := NewFolder(dir, blockingDump(release), fixedMajor(18), clockAt(time.Now()))
	if _, err := f.Start(context.Background(), Manual); err != nil {
		t.Fatal(err)
	}
	closed := make(chan struct{})
	go func() { f.Close(context.Background()); close(closed) }()

	select {
	case <-closed:
		t.Fatal("Close returned with a backup still running")
	case <-time.After(100 * time.Millisecond):
	}
	close(release)
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("Close did not return after the backup ended")
	}
	if list, _ := f.List(); len(list) != 1 {
		t.Errorf("got %d backups, want the one that was running", len(list))
	}
	if _, err := os.Stat(filepath.Join(dir, lockName)); !os.IsNotExist(err) {
		t.Errorf("lock still there after Close (stat: %v)", err)
	}
}

func TestCloseCutsABackupThatOutlastsTheWait(t *testing.T) {
	dir := t.TempDir()
	untilCancelled := func(ctx context.Context, _ string) error { <-ctx.Done(); return ctx.Err() }
	f := NewFolder(dir, untilCancelled, fixedMajor(18), clockAt(time.Now()))
	if _, err := f.Start(context.Background(), Nightly); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	f.Close(ctx)

	if got := dirNames(t, dir); len(got) != 0 {
		t.Errorf("folder = %v, want no lock, partial file or failure left", got)
	}
}

func TestNoBackupStartsAfterClose(t *testing.T) {
	f := NewFolder(t.TempDir(), fakeDump("x"), fixedMajor(18), clockAt(time.Now()))
	f.Close(context.Background())
	if _, err := f.Start(context.Background(), Manual); !errors.Is(err, ErrClosed) {
		t.Errorf("Start err = %v, want ErrClosed", err)
	}
	if got, _ := f.LastFailure(); got != nil {
		t.Errorf("LastFailure = %+v, want none", got)
	}
}
