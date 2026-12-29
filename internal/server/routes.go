package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/ejsadiarin/coregateway/internal/auth"
	"github.com/ejsadiarin/coregateway/internal/config"
	"github.com/ejsadiarin/coregateway/internal/export"
	"github.com/ejsadiarin/coregateway/internal/helper"
	"github.com/ejsadiarin/coregateway/internal/middleware"
	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Server) RegisterRoutes(cfg *config.Config) http.Handler {
	r := chi.NewRouter()

	r.Use(chiMiddleware.RequestID)
	r.Use(middleware.RequestIDResponseHeader)
	r.Use(middleware.SlogMiddleware)
	r.Use(auth.AuthMiddleware(s.AuthService))
	r.Use(corsMiddleware(cfg.AllowedOrigins))

	// ops
	r.Get("/.well-known/jwks.json", s.ServeJWKS)
	r.Get("/health", healthCheck)

	// auth
	r.Post("/api/auth/register", s.AuthHandler.Register)
	r.Post("/api/auth/login", s.AuthHandler.Login)
	r.Post("/api/auth/logout", s.AuthHandler.Logout)
	r.Post("/api/auth/demo", s.AuthHandler.LoginAsDemo)
	r.With(auth.RequireIdentity(s.AuthService, s.KeysService)).Get("/api/auth/me", s.AuthHandler.Me)

	// API key management (coregateway#200): admins only, all of it. An
	// admin session, or a key holding the `admin` scope; the owner of a
	// new key is always the caller. Plaintext appears in the create
	// response exactly once.
	r.Route("/api/auth/keys", func(r chi.Router) {
		r.Use(auth.RequireIdentity(s.AuthService, s.KeysService))
		r.Use(auth.RequireAuth(), auth.RequireRole(auth.RoleAdmin))
		r.Use(auth.RequireKeyScope("admin"))
		r.Post("/", s.KeysHandler.Create)
		r.Get("/", s.KeysHandler.List)
		r.Get("/scopes", s.KeysHandler.Scopes)
		r.Delete("/{id}", s.KeysHandler.Revoke)
	})

	// users — list/create/delete are admin-only. Get/Update stay ungated
	// at route level; their handlers enforce admin-or-self. Key-authed
	// callers need the admin scope for list/create/delete; self-reads
	// need identity only.
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireIdentity(s.AuthService, s.KeysService))
		r.Use(auth.RequireAuth(), auth.RequireRole(auth.RoleAdmin))
		r.With(auth.RequireKeyScope("admin")).Get("/api/users", s.UserHandler.ListUsers)
		r.With(auth.RequireKeyScope("admin")).Post("/api/users", s.UserHandler.CreateUser)
		r.With(auth.RequireKeyScope("admin")).Delete("/api/users/{id}", s.UserHandler.DeleteUser)
		r.With(auth.RequireKeyScope("admin")).Post("/api/users/{id}/keep", s.UserHandler.KeepUser)
	})
	r.With(auth.RequireIdentity(s.AuthService, s.KeysService)).Get("/api/users/{id}", s.UserHandler.GetUser)
	r.With(auth.RequireIdentity(s.AuthService, s.KeysService)).Put("/api/users/{id}", s.UserHandler.UpdateUser)

	// A user's timezone (ADR-0005). The user reads and sets their own; a
	// downstream background job reads anyone's with an admin-owned key
	// holding `admin` or a `<downstream>:admin` scope. The handler
	// enforces both; contract in docs/auth-flow.md.
	r.With(auth.RequireIdentity(s.AuthService, s.KeysService)).Get("/api/users/{id}/timezone", s.UserHandler.GetTimezone)
	r.With(auth.RequireIdentity(s.AuthService, s.KeysService)).Put("/api/users/{id}/timezone", s.UserHandler.SetTimezone)

	// services (monitor) — admin-only; key callers need the admin scope.
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireIdentity(s.AuthService, s.KeysService))
		r.Use(auth.RequireAuth(), auth.RequireRole(auth.RoleAdmin))
		r.Use(auth.RequireKeyScope("admin"))
		r.Post("/api/services", s.ServiceHandler.CreateService)
		r.Get("/api/services/list", s.ServiceHandler.ListServices)
		r.Get("/api/services/{id}", s.ServiceHandler.GetService)
		r.Put("/api/services/{id}", s.ServiceHandler.UpdateService)
		r.Delete("/api/services/{id}", s.ServiceHandler.DeleteService)
	})

	// backups (ADR-0006) — admin-only; key callers need the admin scope.
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireIdentity(s.AuthService, s.KeysService))
		r.Use(auth.RequireAuth(), auth.RequireRole(auth.RoleAdmin))
		r.Use(auth.RequireKeyScope("admin"))
		r.Get("/api/admin/backups", s.BackupHandler.List)
		r.Post("/api/admin/backups", s.BackupHandler.Trigger)
	})

	// The official export and import (ADR-0008): one file with a part per
	// service. Each part is asked for through the part's own route below,
	// as the caller, so scopes, targeting and minting are the proxies' own.
	exports := export.NewHandler(export.Parts, func(ctx context.Context, id uuid.UUID) string {
		user, err := s.AuthService.LookupUser(ctx, id)
		if err != nil {
			return ""
		}
		return user.Timezone
	})
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireIdentity(s.AuthService, s.KeysService))
		r.Use(auth.RequireAuth())
		r.Get("/api/export", exports.Export)
		// The same export with a passphrase (encrypting it, with secrets)
		// and the device's preferences in its body.
		r.Post("/api/export", exports.Export)
		r.Post("/api/import", exports.Import)
		r.Get("/api/account/export", export.AccountExport(func(ctx context.Context, id uuid.UUID) (export.AccountData, bool, error) {
			user, err := s.AuthService.GetUser(ctx, id)
			if errors.Is(err, pgx.ErrNoRows) {
				return export.AccountData{}, false, nil
			}
			if err != nil {
				return export.AccountData{}, false, err
			}
			rec, err := s.AuthService.LookupUser(ctx, id)
			if err != nil {
				return export.AccountData{}, false, err
			}
			return export.AccountData{ID: id, Email: user.Email, Role: user.Role, Timezone: rec.Timezone, CreatedAt: user.CreatedAt}, true, nil
		}, time.Now))
	})

	// A user's role, timezone and existence, for ?user_id= targeting, for
	// the restrictions a key carries from its owner, and for the token's tz
	// claim (user authority stays in the gateway; downstream never looks up
	// users). Shared by every proxy.
	userLookup := func(ctx context.Context, id uuid.UUID) (middleware.UserRecord, bool, error) {
		user, err := s.AuthService.LookupUser(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return middleware.UserRecord{}, false, nil
		}
		return user, err == nil, err
	}

	// budget — authenticated at the edge, streamed to corefinance-api.
	// The internal JWT (not X-User-ID) is the only identity downstream.
	// chi prefers the static /admin segment over the /* catch-all, so
	// admin calls pass the scope gate before proxying.
	r.Route("/api/budget", func(r chi.Router) {
		r.Use(middleware.EdgeIdentity("corefinance", s.TokenIssuer, s.KeysService, userLookup))
		// Key-authed callers need service cover (read for GET/HEAD, write
		// otherwise); sessions pass through to downstream role checks.
		r.Use(auth.RequireServiceKeyScope("corefinance"))
		r.Use(middleware.ForwardHeaders())
		// Failed proxied requests mark the built-in degraded (passive
		// health checking; health checks only probe liveness).
		corefinance := s.Statuses.Observe("corefinance", s.CorefinanceClient.Proxy())
		r.Route("/admin", func(r chi.Router) {
			r.Use(middleware.RequireScope("admin"))
			r.Handle("/*", corefinance)
		})
		r.Handle("/*", corefinance)
	})

	// boards — authenticated at the edge, streamed to coredraw-api.
	// Same proxy contract as budget: internal JWT downstream, per-service
	// key scopes at the edge (coredraw:read for GET/HEAD, coredraw:write
	// otherwise), sessions pass through to downstream checks.
	r.Route("/api/coredraw", func(r chi.Router) {
		r.Use(middleware.EdgeIdentity("coredraw", s.TokenIssuer, s.KeysService, userLookup))
		r.Use(auth.RequireServiceKeyScope("coredraw"))
		r.Use(middleware.ForwardHeaders())
		r.Handle("/*", s.Statuses.Observe("coredraw", s.CoredrawClient.Proxy()))
	})

	// coreban — same proxy contract as coredraw: internal token downstream
	// (audience coreban), coreban:read for GET/HEAD and coreban:write
	// otherwise for key callers; sessions pass through to downstream checks.
	r.Route("/api/coreban", func(r chi.Router) {
		r.Use(middleware.EdgeIdentity("coreban", s.TokenIssuer, s.KeysService, userLookup))
		r.Use(auth.RequireServiceKeyScope("coreban"))
		r.Use(middleware.ForwardHeaders())
		r.Use(journalAssetTime)
		r.Use(saveLinkTime)
		r.Handle("/*", s.Statuses.Observe("coreban", s.CorebanClient.Proxy()))
	})

	exports.Mount(r)
	return r
}

// How long a journal upload may go without a byte arriving, and how long a
// video may take to stream back.
const (
	uploadIdle   = 2 * time.Minute
	downloadTime = 12 * time.Hour
)

// journalAssetTime lifts the server's read and write timeouts for a journal
// attachment (coregateway#177), which may be up to 100 MB (coregateway#258): an
// upload goes on for as long as bytes keep arriving, and a long video has
// hours to stream back.
func journalAssetTime(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/coreban/journal/assets") {
			rc := http.NewResponseController(w)
			if r.Method == http.MethodPost {
				r.Body = &movingBody{ReadCloser: r.Body, rc: rc, idle: uploadIdle}
			} else {
				// No body to wait for; a read deadline passing would
				// cancel the request while it streams.
				_ = rc.SetReadDeadline(time.Time{})
				_ = rc.SetWriteDeadline(time.Now().Add(downloadTime))
			}
		}
		next.ServeHTTP(w, r)
	})
}

// savingLink is how long saving a link may take (coregateway#289): coreban
// answers within 50 seconds, and the route to CORE waits 60.
const savingLink = 58 * time.Second

// saveLinkTime gives saving a link longer than the server's timeouts, since
// coreban copies the page's images and videos before it answers. The read
// deadline goes too: passing it cancels the request.
func saveLinkTime(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/coreban/links/save" {
			rc := http.NewResponseController(w)
			until := time.Now().Add(savingLink)
			_ = rc.SetReadDeadline(until)
			_ = rc.SetWriteDeadline(until)
		}
		next.ServeHTTP(w, r)
	})
}

// movingBody moves the connection's deadlines on with every read, so only an
// upload that has stalled is cut off.
type movingBody struct {
	io.ReadCloser
	rc   *http.ResponseController
	idle time.Duration
}

func (b *movingBody) Read(p []byte) (int, error) {
	now := time.Now()
	_ = b.rc.SetReadDeadline(now.Add(b.idle))
	// The answer comes after the last byte, once the file is on the disk.
	_ = b.rc.SetWriteDeadline(now.Add(2 * b.idle))
	return b.ReadCloser.Read(p)
}

func healthCheck(w http.ResponseWriter, r *http.Request) {
	helper.RespondJSON(w, http.StatusOK, map[string]string{
		"status": "healthy",
		"time":   time.Now().Format(time.RFC3339),
	})
}

// corsMiddleware lets the dashboard call the API cross-origin in dev
// (`pnpm dev` talks to the gateway directly; production is same-origin
// behind nginx). allowedOriginsCSV (ALLOWED_ORIGINS) extends the local
// defaults, so the API stays reachable from extra hosts (e.g. a tailscale
// IP) when its port is bound to them. Empty entries are skipped.
//
// AllowedMethods must cover every method the dashboard sends to any
// proxied service — coreban edits with PATCH — or the preflight fails and
// the browser reports only "Failed to fetch".
func corsMiddleware(allowedOriginsCSV string) func(http.Handler) http.Handler {
	allowedOrigins := []string{"http://localhost:3000", "http://localhost:3001"}
	for _, o := range strings.Split(allowedOriginsCSV, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			allowedOrigins = append(allowedOrigins, trimmed)
		}
	}
	return cors.Handler(cors.Options{
		AllowedOrigins: allowedOrigins,
		AllowedMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Origin", "Content-Type", "Accept", "Authorization", "X-Request-ID", "X-User-ID", export.PassphraseHeader},
		// An export names its file; cross-origin the browser hides that
		// header unless it is exposed.
		ExposedHeaders:   []string{"Content-Disposition"},
		AllowCredentials: true,
	})
}
