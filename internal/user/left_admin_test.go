package user

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/ejsadiarin/coregateway/internal/auth"
	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
)

// An admin who stops being one, or is deleted, first lets go of what only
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
	deleted := false
	q := adminStore(auth.RoleAdmin, &updated)
	q.deleteUserFn = func(context.Context, uuid.UUID) error { deleted = true; return nil }
	s = NewService(q)
	s.LeftAdmin = func(context.Context, uuid.UUID) error { return errors.New("coreban is down") }
	if err := s.DeleteUser(context.Background(), uuid.New(), uuid.New(), auth.RoleAdmin); !errors.Is(err, ErrAdminRelease) || deleted {
		t.Fatalf("delete: err %v, deleted %v", err, deleted)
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
