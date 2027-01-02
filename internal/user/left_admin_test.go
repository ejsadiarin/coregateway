package user

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/ejsadiarin/coregateway/internal/auth"
	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
)

// An admin who stops being one first lets go of what only
// an admin may hold: coreban's page vault (coreban#60).

func adminStore(role string, updated *bool) *mockQuerier {
	return &mockQuerier{
		getUserFn: func(_ context.Context, id uuid.UUID) (sqlc.CoregatewayUser, error) {
			return sqlc.CoregatewayUser{ID: id, Email: "a@x.test", Role: role}, nil
		},
		updateUserFn: func(_ context.Context, arg sqlc.UpdateUserParams) (sqlc.CoregatewayUser, error) {
			*updated = true
			return sqlc.CoregatewayUser{ID: arg.ID, Role: arg.Role.String}, nil
		},
	}
}

func TestAnAdminDemotedLetsGoFirst(t *testing.T) {
	var updated bool
	var released []uuid.UUID
	s := NewService(adminStore(auth.RoleAdmin, &updated))
	s.LeftAdmin = func(_ context.Context, id uuid.UUID) error { released = append(released, id); return nil }
	id := uuid.New()
	user := "user"
	if _, err := s.UpdateUser(context.Background(), id, UpdateParams{Role: &user}, true); err != nil {
		t.Fatal(err)
	}
	if len(released) != 1 || released[0] != id || !updated {
		t.Fatalf("released %v, updated %v", released, updated)
	}
}

func TestARoleChangeWaitsForTheRelease(t *testing.T) {
	var updated bool
	s := NewService(adminStore(auth.RoleAdmin, &updated))
	s.LeftAdmin = func(context.Context, uuid.UUID) error { return errors.New("coreban is down") }
	user := "user"
	_, err := s.UpdateUser(context.Background(), uuid.New(), UpdateParams{Role: &user}, true)
	if !errors.Is(err, ErrAdminRelease) || updated {
		t.Fatalf("err %v, updated %v", err, updated)
	}
}

// The vault goes first: when the journal then fails, the admin is told that
// their vault is off though they are still an admin (#283, H12).
func TestAHalfReleaseSaysTheVaultIsOff(t *testing.T) {
	var updated bool
	s := NewService(adminStore(auth.RoleAdmin, &updated))
	s.LeftAdmin = func(context.Context, uuid.UUID) error {
		return fmt.Errorf("%w (%w)", ErrHalfReleased, errors.New("timeout"))
	}
	role := "user"
	_, err := s.UpdateUser(context.Background(), uuid.New(), UpdateParams{Role: &role}, true)
	if !errors.Is(err, ErrAdminRelease) || updated {
		t.Fatalf("err %v, updated %v", err, updated)
	}
	if msg := err.Error(); !strings.Contains(msg, "vault is off now") || strings.Contains(msg, "timeout") {
		t.Errorf("message = %q", msg)
	}
}

func TestOnlyLeavingAdminReleases(t *testing.T) {
	var updated bool
	calls := 0
	for _, c := range []struct{ from, to string }{{auth.RoleAdmin, auth.RoleAdmin}, {"user", auth.RoleAdmin}, {"user", "user"}} {
		s := NewService(adminStore(c.from, &updated))
		s.LeftAdmin = func(context.Context, uuid.UUID) error { calls++; return nil }
		to := c.to
		if _, err := s.UpdateUser(context.Background(), uuid.New(), UpdateParams{Role: &to}, true); err != nil {
			t.Fatal(err)
		}
	}
	if calls != 0 {
		t.Fatalf("released %d times for changes that keep or grant admin", calls)
	}
}
