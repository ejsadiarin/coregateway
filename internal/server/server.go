package server

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/ejsadiarin/coregateway/internal/auth"
	"github.com/ejsadiarin/coregateway/internal/backup"
	"github.com/ejsadiarin/coregateway/internal/config"
	monitor "github.com/ejsadiarin/coregateway/internal/monitor"
	"github.com/ejsadiarin/coregateway/internal/services/coreban"
	"github.com/ejsadiarin/coregateway/internal/services/coredraw"
	"github.com/ejsadiarin/coregateway/internal/services/corefinance"
	"github.com/ejsadiarin/coregateway/internal/services/owner"
	"github.com/ejsadiarin/coregateway/internal/token"
	"github.com/ejsadiarin/coregateway/internal/user"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	db "github.com/ejsadiarin/coregateway/internal/db/sqlc"
)

type Server struct {
	port              int
	AuthHandler       *auth.Handler
	KeysHandler       *auth.KeysHandler
	KeysService       *auth.KeysService
	UserHandler       *user.Handler
	ServiceHandler    *monitor.Handler
	Statuses          *monitor.Statuses
	BackupHandler     *backup.Handler
	AuthService       *auth.Service
	CorefinanceClient *corefinance.Client
	CoredrawClient    *coredraw.Client
	CorebanClient     *coreban.Client
	TokenIssuer       *token.Issuer
	Queries           *db.Queries
	Pool              *pgxpool.Pool
}

// New builds the server. It fails closed when internal JWT identity cannot
// be established: without key material the gateway refuses to start rather
// than run unable to create tokens. stop ends the backups: pass it to Serve.
func New(cfg *config.Config, pool *pgxpool.Pool, queries *db.Queries, statuses *monitor.Statuses) (srv *http.Server, stop func(context.Context), err error) {
	issuer, err := token.NewIssuerFromPEM(
		cfg.JWTPrivateKeyPEM,
		cfg.JWTKID,
		cfg.JWTPrevPrivateKeyPEM,
		cfg.JWTPrevKID,
		cfg.JWTIssuer,
		cfg.JWTAudience,
		time.Duration(cfg.JWTTTLSeconds)*time.Second,
	)
	if err != nil {
		return nil, nil, fmt.Errorf("internal JWT identity: %w", err)
	}
	slog.Info("internal JWT identity ready", "kid", cfg.JWTKID, "issuer", cfg.JWTIssuer, "key_source", cfg.JWTKeySource)

	// SeedUsers is idempotent: existing demo/admin rows are left alone.
	// Failure is fatal — a gateway that cannot read/write users cannot serve.
	if err := auth.SeedUsers(context.Background(), queries, cfg.AdminEmail, cfg.AdminPass); err != nil {
		return nil, nil, fmt.Errorf("seed users: %w", err)
	}

	s := &Server{
		port:    cfg.Port,
		Pool:    pool,
		Queries: queries,
	}

	s.AuthService = auth.NewService(queries)
	s.AuthHandler = auth.NewHandler(s.AuthService)
	s.KeysService = auth.NewKeysService(queries)
	s.KeysHandler = auth.NewKeysHandler(s.KeysService)
	s.CorebanClient = coreban.New(cfg.CorebanURL)
	users := user.NewService(queries)
	// An admin who stops being one first lets go of the page vault (coreban#60) and the journal (#177), as themselves.
	users.LeftAdmin = func(ctx context.Context, id uuid.UUID) error {
		sign := func(id uuid.UUID) (string, error) {
			return issuer.CreateUserToken(id, "gateway", nil, "coreban")
		}
		if err := s.CorebanClient.ReleaseVault(ctx, id, sign); err != nil {
			return err
		}
		if err := s.CorebanClient.ReleaseJournal(ctx, id, sign); err != nil {
			return fmt.Errorf("%w (%w)", user.ErrHalfReleased, err)
		}
		return nil
	}
	s.UserHandler = user.NewHandler(users)
	s.Statuses = statuses
	s.ServiceHandler = monitor.NewHandler(monitor.NewService(queries, statuses))
	folder := backupFolder(cfg, pool)
	s.BackupHandler = backup.NewHandler(folder)
	s.CorefinanceClient = corefinance.New(cfg.CorefinanceURL)
	s.CoredrawClient = coredraw.New(cfg.CoredrawURL)
	s.TokenIssuer = issuer

	srv = &http.Server{
		Addr:         fmt.Sprintf(":%d", cfg.Port),
		Handler:      s.RegisterRoutes(cfg),
		IdleTimeout:  time.Minute,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 30 * time.Second,
	}
	background, stopBackground := context.WithCancel(context.Background())
	stop = func(context.Context) { stopBackground() }
	go eraser(cfg, queries, issuer).Run(background)
	if folder != nil {
		stop = func(ctx context.Context) {
			stopBackground()
			folder.Close(ctx)
		}
		go folder.RunNightly(background)
		slog.Info("nightly database backup scheduled", "hour", backup.NightlyHour, "zone", backup.NightlyZone)
	}
	return srv, stop, nil
}

// eraser erases deleted users from every service that holds users' data
// (coregateway#279). A new downstream service joins the list.
func eraser(cfg *config.Config, queries *db.Queries, issuer *token.Issuer) *user.Eraser {
	from := func(name, service, base, path string) user.ErasingService {
		sign := func(id uuid.UUID) (string, error) {
			return issuer.CreateUserToken(id, "gateway", []string{owner.Scope}, service)
		}
		return user.ErasingService{Name: name, Erase: func(ctx context.Context, id uuid.UUID) error {
			return owner.Erase(ctx, strings.TrimSuffix(base, "/")+path, id, sign)
		}}
	}
	return &user.Eraser{DB: queries, Now: time.Now, Services: []user.ErasingService{
		from("Kanban and Feed", "coreban", cfg.CorebanURL, "/api/coreban/owner"),
		from("Money", "corefinance", cfg.CorefinanceURL, "/api/budget/owner"),
		from("Draw", "coredraw", cfg.CoredrawURL, "/api/coredraw/owner"),
	}}
}

// backupFolder is nil, turning backups off, unless the owner connection
// (MIGRATION_URL) is set. Per ADR-0006 the owner URL goes only to pg_dump;
// the server version is read over the runtime pool.
func backupFolder(cfg *config.Config, pool *pgxpool.Pool) *backup.Folder {
	if cfg.MigrationURL == "" {
		slog.Info("database backups off: MIGRATION_URL is not set")
		return nil
	}
	slog.Info("database backups on", "dir", backup.Dir)
	return backup.NewFolder(backup.Dir, backup.PGDump(cfg.MigrationURL), backup.ServerMajor(pool), time.Now)
}
