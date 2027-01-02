package user

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/ejsadiarin/coregateway/internal/auth"
	"github.com/ejsadiarin/coregateway/internal/crypto"
	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
	usertypes "github.com/ejsadiarin/coregateway/internal/user/v1"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type UpdateParams struct {
	Email    *string
	Password *string
	Role     *string
}

type Service struct {
	db sqlc.Querier
	// LeftAdmin lets go of what only an admin may hold, before an admin's
	// role changes: coreban's page vault (coreban#60) and the journal. If it
	// fails, the change doesn't happen. nil: nothing.
	LeftAdmin func(ctx context.Context, id uuid.UUID) error
}

// ErrAdminRelease is returned when what an admin holds couldn't be let go
// of, so their role change didn't happen.
var ErrAdminRelease = errors.New("couldn't release what this admin holds (the page vault or the journal); try again")

// ErrHalfReleased is the same, once the page vault was let go of and the
// journal wasn't. LeftAdmin returns it, so the answer says what changed.
var ErrHalfReleased = fmt.Errorf("their page vault is off now, if it was on, but the journal couldn't be released: %w, or turn the vault on again in Settings", ErrAdminRelease)

// leaveAdmin runs LeftAdmin for an admin about to stop being one.
func (s *Service) leaveAdmin(ctx context.Context, id uuid.UUID) error {
	if s.LeftAdmin == nil {
		return nil
	}
	if err := s.LeftAdmin(ctx, id); err != nil {
		slog.Error("user.Service: releasing what an admin holds failed", "error", err, "id", id)
		if errors.Is(err, ErrHalfReleased) {
			return ErrHalfReleased
		}
		return ErrAdminRelease
	}
	return nil
}

func NewService(db sqlc.Querier) *Service {
	return &Service{db: db}
}

// Listed is a user as the Users page shows them. The three fields are there
// only for one being deleted.
type Listed struct {
	*usertypes.User
	// DeleteAfter is when their data starts to be erased.
	DeleteAfter string `json:"delete_after,omitempty"`
	// Erasing: that has started, and they can't be kept any more.
	Erasing bool `json:"erasing,omitempty"`
	// WaitingFor names the services that haven't erased them yet.
	WaitingFor string `json:"waiting_for,omitempty"`
}

func (s *Service) ListUsers(ctx context.Context) ([]Listed, error) {
	slog.Debug("user.Service.ListUsers")
	users, err := s.db.ListUsers(ctx)
	if err != nil {
		return nil, err
	}

	res := make([]Listed, len(users))
	for i, u := range users {
		res[i] = Listed{Erasing: u.EraseStartedAt.Valid, WaitingFor: u.EraseWaitingFor, User: &usertypes.User{
			Id:        u.ID.String(),
			Email:     u.Email,
			Role:      u.Role,
			CreatedAt: u.CreatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
			UpdatedAt: u.UpdatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
		}}
		if u.DeleteAfter.Valid {
			res[i].DeleteAfter = u.DeleteAfter.Time.Format(time.RFC3339)
		}
	}
	return res, nil
}

func (s *Service) CreateUser(ctx context.Context, email, password, role string) (*usertypes.User, error) {
	slog.Debug("user.Service.CreateUser", "email", email, "role", role)
	email = strings.ToLower(strings.TrimSpace(email))

	_, err := s.db.GetUserByEmail(ctx, email)
	if err == nil {
		return nil, errors.New("user with this email already exists")
	}

	hashedPassword, err := crypto.HashPassword(password)
	if err != nil {
		return nil, err
	}

	user, err := s.db.CreateUser(ctx, sqlc.CreateUserParams{
		Email:        email,
		PasswordHash: pgtype.Text{String: hashedPassword, Valid: true},
		Role:         role,
	})
	if err != nil {
		return nil, err
	}

	slog.Info("user.Service.CreateUser: user created", "email", email, "role", role)
	return &usertypes.User{
		Id:        user.ID.String(),
		Email:     user.Email,
		Role:      user.Role,
		CreatedAt: user.CreatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: user.UpdatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
	}, nil
}

func (s *Service) GetUser(ctx context.Context, id uuid.UUID) (*usertypes.User, error) {
	slog.Debug("user.Service.GetUser", "id", id)
	user, err := s.db.GetUser(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("user not found")
		}
		return nil, err
	}
	return &usertypes.User{
		Id:        user.ID.String(),
		Email:     user.Email,
		Role:      user.Role,
		CreatedAt: user.CreatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: user.UpdatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
	}, nil
}

func (s *Service) UpdateUser(ctx context.Context, id uuid.UUID, params UpdateParams, callerIsAdmin bool) (*usertypes.User, error) {
	slog.Debug("user.Service.UpdateUser", "id", id)
	if params.Role != nil && !callerIsAdmin {
		return nil, errors.New("only administrators can change user roles")
	}

	current, err := s.db.GetUser(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("user not found")
		}
		return nil, err
	}
	if current.DeleteAfter.Valid {
		return nil, ErrBeingDeleted
	}
	if params.Role != nil && current.Role == auth.RoleAdmin && *params.Role != auth.RoleAdmin {
		if err := s.leaveAdmin(ctx, id); err != nil {
			return nil, err
		}
	}

	updateParams := sqlc.UpdateUserParams{ID: id}

	if params.Email != nil {
		updateParams.Email = pgtype.Text{String: strings.ToLower(strings.TrimSpace(*params.Email)), Valid: true}
	}

	if params.Password != nil {
		hashedPassword, err := crypto.HashPassword(*params.Password)
		if err != nil {
			return nil, err
		}
		updateParams.PasswordHash = pgtype.Text{String: hashedPassword, Valid: true}
	}

	if params.Role != nil {
		updateParams.Role = pgtype.Text{String: *params.Role, Valid: true}
	}

	user, err := s.db.UpdateUser(ctx, updateParams)
	if err != nil {
		return nil, err
	}

	slog.Info("user.Service.UpdateUser: user updated", "id", id)
	return &usertypes.User{
		Id:        user.ID.String(),
		Email:     user.Email,
		Role:      user.Role,
		CreatedAt: user.CreatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: user.UpdatedAt.Time.Format("2006-01-02T15:04:05Z07:00"),
	}, nil
}

// Why a user can't be deleted, kept or changed.
var (
	ErrDeleteAdmin  = errors.New("an admin can't be deleted: change their role first")
	ErrBeingDeleted = errors.New("this user is being deleted: keep them first")
	ErrErasing      = errors.New("too late: their data is already being erased")
	ErrNotDeleting  = errors.New("this user isn't being deleted")
)

// DeleteUser locks a user out at once and marks them for erasing after
// DeleteWait (coregateway#279); until then KeepUser undoes it. The Eraser does
// the rest. It returns when their data goes. Deleting one twice changes
// nothing: the first date stands.
func (s *Service) DeleteUser(ctx context.Context, id, callerID uuid.UUID) (time.Time, error) {
	slog.Debug("user.Service.DeleteUser", "id", id)
	if callerID == id {
		return time.Time{}, errors.New("cannot delete your own account")
	}

	user, err := s.db.GetUser(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return time.Time{}, errors.New("user not found")
		}
		return time.Time{}, err
	}
	switch {
	case user.Email == auth.DemoUserEmail:
		return time.Time{}, errors.New("cannot delete demo user")
	case user.Role == auth.RoleAdmin:
		return time.Time{}, ErrDeleteAdmin
	case user.DeleteAfter.Valid:
		return user.DeleteAfter.Time, nil
	}

	after := time.Now().Add(DeleteWait)
	n, err := s.db.MarkUserForDeletion(ctx, sqlc.MarkUserForDeletionParams{ID: id, DeleteAfter: stamp(after)})
	if err != nil {
		return time.Time{}, err
	}
	if n == 0 {
		return time.Time{}, errors.New("the user changed meanwhile; look again")
	}
	// The mark alone ends them; the rows needn't wait.
	if err := s.db.DeleteUserSessions(ctx, id); err != nil {
		slog.Warn("user.Service.DeleteUser: failed to delete user sessions", "error", err, "id", id)
	}
	slog.Info("user.Service.DeleteUser: user marked for deletion", "id", id, "delete_after", after)
	return after, nil
}

// KeepUser undoes DeleteUser while the wait lasts. They sign in again with
// their password; their API keys work again.
func (s *Service) KeepUser(ctx context.Context, id uuid.UUID) error {
	n, err := s.db.KeepUser(ctx, id)
	if err != nil {
		return err
	}
	if n > 0 {
		slog.Info("user.Service.KeepUser: user kept", "id", id)
		return nil
	}
	user, err := s.db.GetUser(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return errors.New("user not found")
	case err != nil:
		return err
	case user.EraseStartedAt.Valid:
		return ErrErasing
	}
	return ErrNotDeleting
}
