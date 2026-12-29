// Package owner asks a downstream service to erase a deleted user
// (coregateway#279).
package owner

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
)

// Scope is what the services ask of the token: only the gateway mints it, for
// this call alone. No API key can hold it (auth.ValidScope).
const Scope = "gateway:erase"

// eraseTime is how long one service may take over one user.
const eraseTime = 25 * time.Second

// Erase tells the service at url to delete everything of user's. sign mints
// the user's own token with Scope, so the service can erase nobody else.
// Anything but a 204 is an error, a service too old to have the route too.
func Erase(ctx context.Context, url string, user uuid.UUID, sign func(uuid.UUID) (string, error)) error {
	tok, err := sign(user)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, eraseTime)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNoContent {
		return fmt.Errorf("answered %s", res.Status)
	}
	return nil
}
