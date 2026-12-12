package coreban

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestReleaseVaultTurnsItOffAsTheUser(t *testing.T) {
	var method, path, auth, body string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		method, path, auth = r.Method, r.URL.Path, r.Header.Get("Authorization")
		b, _ := io.ReadAll(r.Body)
		body = string(b)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()
	id := uuid.New()
	err := New(srv.URL).ReleaseVault(context.Background(), id, func(u uuid.UUID) (string, error) { return "tok-" + u.String(), nil })
	if err != nil {
		t.Fatal(err)
	}
	if method != "PUT" || path != "/api/coreban/vault" || auth != "Bearer tok-"+id.String() || body != `{"mirror":false}` {
		t.Fatalf("sent %s %s %q %s", method, path, auth, body)
	}
}

func TestReleaseVaultReportsARefusal(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	err := New(srv.URL).ReleaseVault(context.Background(), uuid.New(), func(uuid.UUID) (string, error) { return "t", nil })
	if err == nil {
		t.Fatal("a refusal passed as a release")
	}
}

func TestReleaseJournalTurnsItOffAndPassesAnOldCoreban(t *testing.T) {
	var path, body string
	status := http.StatusNoContent
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		b, _ := io.ReadAll(r.Body)
		body = string(b)
		w.WriteHeader(status)
	}))
	defer srv.Close()
	sign := func(uuid.UUID) (string, error) { return "t", nil }
	if err := New(srv.URL).ReleaseJournal(context.Background(), uuid.New(), sign); err != nil {
		t.Fatal(err)
	}
	if path != "/api/coreban/journal" || body != `{"on":false}` {
		t.Fatalf("sent %s %s", path, body)
	}
	status = http.StatusNotFound
	if err := New(srv.URL).ReleaseJournal(context.Background(), uuid.New(), sign); err != nil {
		t.Errorf("a coreban without a journal refused: %v", err)
	}
	status = http.StatusServiceUnavailable
	if err := New(srv.URL).ReleaseJournal(context.Background(), uuid.New(), sign); err == nil {
		t.Error("a refusal passed as a release")
	}
}
