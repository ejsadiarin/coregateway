package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"
	"time"

	"github.com/ejsadiarin/coregateway/internal/config"
	dbpkg "github.com/ejsadiarin/coregateway/internal/db"
	sqlc "github.com/ejsadiarin/coregateway/internal/db/sqlc"
	"github.com/ejsadiarin/coregateway/internal/logger"
	monitor "github.com/ejsadiarin/coregateway/internal/monitor"
	"github.com/ejsadiarin/coregateway/internal/server"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()

	logger.Setup()

	cfg := config.Load()

	if err := cfg.Validate(); err != nil {
		log.Fatalf("Invalid configuration: %v", err)
	}

	pool, err := dbpkg.NewPool(context.Background(), cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}
	defer pool.Close()
	if err := dbpkg.CheckVersion(context.Background(), pool); err != nil {
		log.Fatalf("Not starting: %v", err)
	}

	queries := sqlc.New(pool)

	if err := monitor.EnsureBuiltinServices(context.Background(), queries,
		monitor.DownstreamBuiltins(cfg.CorefinanceURL, cfg.CorebanURL, cfg.CoredrawURL)); err != nil {
		log.Fatalf("Failed to seed built-in services: %v", err)
	}

	statuses := monitor.NewStatuses()
	healthChecker := monitor.NewHealthChecker(queries, statuses)
	// Ends on SIGTERM (a rollout) or Ctrl+C; a second Ctrl+C then kills at once.
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	context.AfterFunc(ctx, func() {
		log.Println("shutting down gracefully, press Ctrl+C again to force")
		stop()
	})

	checkerDone := make(chan struct{})
	go func() {
		healthChecker.Run(ctx)
		close(checkerDone)
	}()

	srv, stopBackups, err := server.New(cfg, pool, queries, statuses)
	if err != nil {
		log.Fatalf("Failed to initialize server: %v", err)
	}

	go startSessionCleanup(queries)

	log.Println("Starting coregateway...")
	if err := server.Serve(ctx, srv, server.ShutdownGrace, stopBackups); err != nil {
		log.Fatalf("Server error: %v", err)
	}

	<-checkerDone
	log.Println("Graceful shutdown complete")
}

func startSessionCleanup(queries *sqlc.Queries) {
	ticker := time.NewTicker(1 * time.Hour)
	defer ticker.Stop()

	log.Println("Session cleanup scheduler started")

	for range ticker.C {
		if err := queries.DeleteExpiredSessions(context.Background()); err != nil {
			log.Printf("Failed to delete expired sessions: %v", err)
		}
	}
}
