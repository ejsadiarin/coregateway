package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// A journal attachment outlasts the server's own timeouts, up and down
// (coregateway#258); anything else keeps them.
func TestJournalAttachmentsOutlastTheServersTimeouts(t *testing.T) {
	const timeout = 300 * time.Millisecond
	handler := journalAssetTime(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			n, err := io.Copy(io.Discard, r.Body)
			if err != nil || n != 6 {
				http.Error(w, "cut short", http.StatusBadRequest)
			}
			return
		}
		for range 6 {
			select {
			case <-r.Context().Done():
				return
			case <-time.After(timeout / 3):
			}
			_, _ = io.WriteString(w, "x")
			_ = http.NewResponseController(w).Flush()
		}
	}))
	srv := httptest.NewUnstartedServer(handler)
	srv.Config.ReadTimeout, srv.Config.WriteTimeout = timeout, timeout
	srv.Start()
	defer srv.Close()

	upload := func(path string) bool {
		pr, pw := io.Pipe()
		go func() {
			for range 6 {
				time.Sleep(timeout / 3)
				_, _ = pw.Write([]byte("x"))
			}
			_ = pw.Close()
		}()
		res, err := http.Post(srv.URL+path, "video/mp4", pr)
		if err != nil {
			return false
		}
		defer res.Body.Close()
		return res.StatusCode == http.StatusOK
	}
	if !upload("/api/coreban/journal/assets?entry=x&ext=mp4") {
		t.Error("a slow upload to the journal was cut off")
	}
	if upload("/api/coreban/notes") {
		t.Error("another slow upload was not cut off")
	}

	res, err := http.Get(srv.URL + "/api/coreban/journal/assets/x.mp4")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if b, err := io.ReadAll(res.Body); err != nil || string(b) != strings.Repeat("x", 6) {
		t.Errorf("a slow download was cut off: %q %v", b, err)
	}
}
