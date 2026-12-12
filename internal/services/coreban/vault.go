package coreban

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ReleaseVault turns off the page vault (coreban#60) for a user, as that
// user: what the gateway does before an admin stops being one or is
// deleted, so coreban never keeps mirroring for an account that may not.
// sign mints the user's internal token for coreban. Turning it off for a
// user who doesn't hold the vault changes nothing.
func (c *Client) ReleaseVault(ctx context.Context, user uuid.UUID, sign func(uuid.UUID) (string, error)) error {
	return c.release(ctx, user, sign, "/api/coreban/vault", `{"mirror":false}`, "the vault", false)
}

// ReleaseJournal turns off the journal (coregateway#177) for a user, as
// that user, for the same reason. A coreban too old to have a journal
// answers 404: there is nothing to let go then.
func (c *Client) ReleaseJournal(ctx context.Context, user uuid.UUID, sign func(uuid.UUID) (string, error)) error {
	return c.release(ctx, user, sign, "/api/coreban/journal", `{"on":false}`, "the journal", true)
}

func (c *Client) release(ctx context.Context, user uuid.UUID, sign func(uuid.UUID) (string, error), path, body, what string, absentOK bool) error {
	tok, err := sign(user)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, c.target.JoinPath(path).String(), strings.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if absentOK && (res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusMethodNotAllowed) {
		return nil
	}
	if res.StatusCode/100 != 2 {
		return fmt.Errorf("coreban answered %s releasing %s", res.Status, what)
	}
	return nil
}
