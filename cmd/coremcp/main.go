// Command coremcp serves the owner's Core data to MCP clients such as a
// claude.ai custom connector (coregateway#201). See docs/coremcp.md.
package main

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // owners' timezones, in an image without zoneinfo

	"github.com/ejsadiarin/coregateway/internal/coremcp"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)

	port := cmp.Or(os.Getenv("PORT"), "8090")
	// The gateway's address inside the cluster or compose network. A bare
	// service name resolves in both (k3s adds the namespace's search domain).
	gatewayURL := cmp.Or(os.Getenv("GATEWAY_URL"), "http://coregateway-api:8080")

	mux := http.NewServeMux()
	mux.Handle("/mcp", coremcp.Handler(coremcp.NewGateway(gatewayURL, nil), time.Now))
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           logRequests(mux),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      90 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go func() {
		slog.Info("coremcp: listening", "port", port, "gateway", gatewayURL)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("coremcp: server failed", "error", err)
			os.Exit(1)
		}
	}()
	<-ctx.Done()
	// Finish calls under way, then exit (a rollout's SIGTERM).
	shutdown, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdown); err != nil {
		slog.Error("coremcp: shutdown", "error", err)
	}
}

// logRequests logs each request's method, path, status and time. Never the
// Authorization header.
func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		if r.URL.Path == "/health" {
			return
		}
		slog.Info("request", "method", r.Method, "path", r.URL.Path, "status", rec.status, "ms", time.Since(start).Milliseconds())
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

// Flush lets streamed MCP responses through the recorder.
func (s *statusRecorder) Flush() {
	if f, ok := s.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}
