// Package coremcp is an MCP server over the owner's own Core data
// (coregateway#201). It is a client of the gateway like any other: each tool
// call sends the caller's API key, as it arrived, to the gateway's public
// routes, so the gateway alone checks it and the key's scopes cap what a tool
// can read. coremcp holds no credential of its own.
package coremcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// maxResponseBytes caps what one gateway answer may be, so a huge board or a
// year of expenses can't exhaust the pod.
const maxResponseBytes = 8 << 20

// Gateway calls coregateway's public API with a caller's key.
type Gateway struct {
	base   string
	client *http.Client
}

// NewGateway builds a Gateway for the gateway at base, e.g.
// http://coregateway-api:8080.
func NewGateway(base string, client *http.Client) *Gateway {
	if client == nil {
		client = &http.Client{Timeout: 20 * time.Second}
	}
	return &Gateway{base: strings.TrimRight(base, "/"), client: client}
}

// ErrForbiddenPath is a request for a path coremcp never reads.
var ErrForbiddenPath = errors.New("coremcp does not read this path")

// allowedPath reports whether coremcp may read path. Only the budget and
// kanban routes and the caller's own account are in reach, and never the
// journal: coreban:read covers /api/coreban/journal too, and the journal is
// off-limits (coregateway#177).
func allowedPath(path string) bool {
	clean := strings.ToLower(path)
	if strings.Contains(clean, "..") || strings.Contains(clean, "/journal") {
		return false
	}
	if strings.HasPrefix(clean, "/api/users/") {
		// Only the caller's own timezone; the gateway refuses anyone else's.
		return strings.HasSuffix(clean, "/timezone")
	}
	for _, prefix := range []string{"/api/budget/", "/api/coreban/boards", "/api/auth/me"} {
		if strings.HasPrefix(clean, prefix) {
			return true
		}
	}
	return false
}

// keyFromHeader returns the bearer credential in an Authorization header,
// or "" when there is none.
func keyFromHeader(h http.Header) string {
	scheme, key, ok := strings.Cut(h.Get("Authorization"), " ")
	if !ok || !strings.EqualFold(scheme, "bearer") {
		return ""
	}
	return strings.TrimSpace(key)
}

// get reads path (with query) from the gateway as key's owner and decodes
// the JSON answer into out. A refusal comes back as an error the model can
// relay to the owner.
func (g *Gateway) get(ctx context.Context, key, path string, query url.Values, out any) error {
	if !allowedPath(path) {
		return fmt.Errorf("%w: %s", ErrForbiddenPath, path)
	}
	target := g.base + path
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+key)
	req.Header.Set("Accept", "application/json")
	res, err := g.client.Do(req)
	if err != nil {
		return fmt.Errorf("the gateway did not answer: %w", err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, maxResponseBytes))
	if err != nil {
		return fmt.Errorf("reading the gateway's answer: %w", err)
	}
	switch {
	case res.StatusCode == http.StatusUnauthorized:
		return errors.New("the gateway refused the API key: it may have been revoked or have expired")
	case res.StatusCode == http.StatusForbidden:
		return fmt.Errorf("the API key lacks the scope for %s (Kanban needs coreban:read, Budget corefinance:read)", path)
	case res.StatusCode == http.StatusNotFound:
		return fmt.Errorf("not found: %s", gatewayMessage(body, path))
	case res.StatusCode >= 400:
		return fmt.Errorf("the gateway answered %d: %s", res.StatusCode, gatewayMessage(body, "no detail"))
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("decoding %s: %w", path, err)
	}
	return nil
}

// gatewayMessage is the `error` field of an error body, or fallback.
func gatewayMessage(body []byte, fallback string) string {
	var e struct {
		Error string `json:"error"`
	}
	if json.Unmarshal(body, &e) == nil && e.Error != "" {
		return e.Error
	}
	return fallback
}

// Location is the caller's timezone as the gateway keeps it (ADR-0005), so
// "today" and "this week" are the owner's, not the pod's.
func (g *Gateway) Location(ctx context.Context, key string) (*time.Location, error) {
	var me struct {
		ID string `json:"id"`
	}
	if err := g.get(ctx, key, "/api/auth/me", nil, &me); err != nil {
		return nil, err
	}
	var tz struct {
		Timezone string `json:"timezone"`
	}
	if err := g.get(ctx, key, "/api/users/"+url.PathEscape(me.ID)+"/timezone", nil, &tz); err != nil {
		return nil, err
	}
	loc, err := time.LoadLocation(tz.Timezone)
	if err != nil {
		return time.UTC, nil
	}
	return loc, nil
}
