package owner

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/ejsadiarin/coregateway/internal/auth"
)

func TestEraseAsksAsTheUser(t *testing.T) {
	user := uuid.New()
	var got string
	status := http.StatusNoContent
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r.Method + " " + r.URL.Path + " " + r.Header.Get("Authorization")
		w.WriteHeader(status)
	}))
	defer srv.Close()
	sign := func(id uuid.UUID) (string, error) { return "token-of-" + id.String(), nil }

	if err := Erase(context.Background(), srv.URL+"/api/coredraw/owner", user, sign); err != nil {
		t.Fatal(err)
	}
	if want := "DELETE /api/coredraw/owner Bearer token-of-" + user.String(); got != want {
		t.Errorf("asked %q, want %q", got, want)
	}
	// 404 is a service too old to erase: not done, so try again later.
	for _, status = range []int{http.StatusOK, http.StatusForbidden, http.StatusNotFound, http.StatusInternalServerError} {
		if err := Erase(context.Background(), srv.URL, user, sign); err == nil {
			t.Errorf("a %d counts as erased", status)
		}
	}
}

func TestNoAPIKeyCanHoldTheScope(t *testing.T) {
	if auth.ValidScope(Scope) {
		t.Errorf("%s can be given to an API key", Scope)
	}
}
