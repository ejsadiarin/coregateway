package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Saving a link outlasts the server's own timeouts (coregateway#289);
// anything else keeps them.
func TestSavingALinkOutlastsTheServersTimeouts(t *testing.T) {
	const timeout = 200 * time.Millisecond
	srv := httptest.NewUnstartedServer(saveLinkTime(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		select {
		case <-r.Context().Done():
		case <-time.After(3 * timeout):
			_, _ = io.WriteString(w, "saved")
		}
	})))
	srv.Config.ReadTimeout, srv.Config.WriteTimeout = timeout, timeout
	srv.Start()
	defer srv.Close()
	post := func(path string) string {
		res, err := http.Post(srv.URL+path, "application/json", strings.NewReader("{}"))
		if err != nil {
			return ""
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return string(b)
	}
	if got := post("/api/coreban/links/save"); got != "saved" {
		t.Errorf("a slow save was cut off: %q", got)
	}
	if got := post("/api/coreban/notes"); got != "" {
		t.Errorf("another slow request wasn't: %q", got)
	}
}
