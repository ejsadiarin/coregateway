package auth

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/ejsadiarin/coregateway/internal/helper"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

// KeysHandler serves session-authenticated, admin-gated API key management
// under /api/auth/keys. Keys are always owned: the owner is the caller.
type KeysHandler struct {
	keys *KeysService
}

// NewKeysHandler builds a KeysHandler over a KeysService.
func NewKeysHandler(keys *KeysService) *KeysHandler {
	return &KeysHandler{keys: keys}
}

type createKeyHTTPRequest struct {
	Label     string     `json:"label"`
	Scopes    []string   `json:"scopes"`
	ExpiresAt *time.Time `json:"expires_at"`
}

type keyHTTPResponse struct {
	ID        uuid.UUID  `json:"id"`
	Key       string     `json:"key,omitempty"`
	KeyPrefix string     `json:"key_prefix"`
	Label     string     `json:"label"`
	Scopes    []string   `json:"scopes"`
	ExpiresAt *time.Time `json:"expires_at,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
	// The list fills these in; the create response leaves them out.
	OwnerUserID *uuid.UUID `json:"owner_user_id,omitempty"`
	LastUsedAt  *time.Time `json:"last_used_at,omitempty"`
	RevokedAt   *time.Time `json:"revoked_at,omitempty"`
}

// scopeLevel is one step of access to a service and the scopes that give
// it: read is `<svc>:read`; write is read and `<svc>:write`, since write
// alone does not cover reads; admin is `<svc>:admin`, which covers both.
type scopeLevel struct {
	Level  string   `json:"level"`
	Scopes []string `json:"scopes"`
}

type scopeCatalogService struct {
	ScopeService
	Levels []scopeLevel `json:"levels"`
}

type scopeCatalogResponse struct {
	Services []scopeCatalogService `json:"services"`
	// Admin is the scope that covers everything, the gateway's own
	// management routes included.
	Admin string `json:"admin"`
}

// Scopes returns the scopes a key may carry, per service, so a client
// offers only what Create accepts.
func (h *KeysHandler) Scopes(w http.ResponseWriter, r *http.Request) {
	out := scopeCatalogResponse{Admin: "admin", Services: make([]scopeCatalogService, 0, len(ScopeServices))}
	for _, svc := range ScopeServices {
		out.Services = append(out.Services, scopeCatalogService{
			ScopeService: svc,
			Levels: []scopeLevel{
				{Level: "read", Scopes: []string{svc.Name + ":read"}},
				{Level: "write", Scopes: []string{svc.Name + ":read", svc.Name + ":write"}},
				{Level: "admin", Scopes: []string{svc.Name + ":admin"}},
			},
		})
	}
	helper.RespondJSON(w, http.StatusOK, out)
}

// Create issues a key. The plaintext appears in this response only.
func (h *KeysHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createKeyHTTPRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		helper.RespondErrorJSON(w, http.StatusBadRequest, "invalid request body")
		return
	}
	caller := GetUserFromContext(r)
	// The demo guest is shared by anyone who can reach the login page; a
	// key would outlive its session and dodge nothing it can't already do.
	if caller != nil && caller.Role == RoleGuest {
		helper.RespondErrorJSON(w, http.StatusForbidden, "demo accounts can't create API keys")
		return
	}
	if strings.TrimSpace(req.Label) == "" {
		helper.RespondErrorJSON(w, http.StatusBadRequest, "label is required")
		return
	}
	// Key-authed callers can only mint scopes they hold (scope-down, never
	// up), with one exception: a presenter holding the `admin` scope may
	// mint any scope.
	if presenterScopes, ok := KeyScopesFromContext(r); ok && !KeyHasScope(r, "admin") {
		for _, s := range req.Scopes {
			held := false
			for _, p := range presenterScopes {
				if p == s {
					held = true
					break
				}
			}
			if !held {
				helper.RespondErrorJSON(w, http.StatusForbidden, "Insufficient permissions")
				return
			}
		}
	}
	// The `admin` scope is mintable only by admin-role callers, on every
	// presenter path. (Key presenters are already covered by the subset
	// rule above; this closes the session path now that POST is open.)
	for _, s := range req.Scopes {
		if s == "admin" && caller.Role != RoleAdmin {
			helper.RespondErrorJSON(w, http.StatusForbidden, "Insufficient permissions")
			return
		}
	}
	plaintext, row, err := h.keys.CreateKey(r.Context(), CreateKeyRequest{
		Label:     req.Label,
		OwnerID:   &caller.ID,
		Scopes:    req.Scopes,
		ExpiresAt: req.ExpiresAt,
	})
	if err != nil {
		if errors.Is(err, ErrInvalidScope) {
			helper.RespondErrorJSON(w, http.StatusBadRequest, err.Error())
			return
		}
		slog.Error("keys.Create: failed", "error", err)
		helper.RespondErrorJSON(w, http.StatusInternalServerError, "Failed to create API key")
		return
	}
	resp := keyHTTPResponse{
		ID:        row.ID,
		Key:       plaintext,
		KeyPrefix: row.KeyPrefix,
		Label:     row.Label,
		Scopes:    row.Scopes,
		CreatedAt: row.CreatedAt.Time,
	}
	if row.ExpiresAt.Valid {
		resp.ExpiresAt = &row.ExpiresAt.Time
	}
	helper.RespondJSON(w, http.StatusCreated, resp)
}

// List returns key metadata. Hashes and plaintext never appear here.
func (h *KeysHandler) List(w http.ResponseWriter, r *http.Request) {
	rows, err := h.keys.ListKeys(r.Context())
	if err != nil {
		slog.Error("keys.List: failed", "error", err)
		helper.RespondErrorJSON(w, http.StatusInternalServerError, "Failed to list API keys")
		return
	}
	out := make([]keyHTTPResponse, 0, len(rows))
	for _, row := range rows {
		owner := row.OwnerUserID
		resp := keyHTTPResponse{
			ID:          row.ID,
			KeyPrefix:   row.KeyPrefix,
			Label:       row.Label,
			Scopes:      row.Scopes,
			CreatedAt:   row.CreatedAt.Time,
			OwnerUserID: &owner,
			ExpiresAt:   timePtr(row.ExpiresAt),
			LastUsedAt:  timePtr(row.LastUsedAt),
			RevokedAt:   timePtr(row.RevokedAt),
		}
		out = append(out, resp)
	}
	helper.RespondJSON(w, http.StatusOK, out)
}

// Revoke marks a key revoked with immediate effect.
func (h *KeysHandler) Revoke(w http.ResponseWriter, r *http.Request) {
	id, ok := helper.ParseUUID(w, r, "id")
	if !ok {
		return
	}
	if err := h.keys.RevokeKey(r.Context(), id); err != nil {
		if err == ErrKeyNotFound {
			helper.RespondErrorJSON(w, http.StatusNotFound, "API key not found")
			return
		}
		slog.Error("keys.Revoke: failed", "error", err)
		helper.RespondErrorJSON(w, http.StatusInternalServerError, "Failed to revoke API key")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// timePtr is a nullable timestamp as an optional JSON time.
func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time
	return &v
}
