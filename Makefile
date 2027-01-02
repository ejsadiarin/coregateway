# ==============================================================================
# Coregateway - Go Backend Makefile
# ==============================================================================
#
# Prerequisites:
# - Go 1.21+
# - sqlc: go install github.com/sqlc-dev/sqlc/cmd/sqlc@latest
# - goose: go install github.com/pressly/goose/v3/cmd/goose@latest
#
# Environment Variables:
# - DATABASE_URL (required): PostgreSQL connection string (runtime, role, pooler endpoint)
# - MIGRATION_URL (optional, defaults to DATABASE_URL): connection string for
#   goose migrations — must be the schema OWNER over the direct (non-pooler)
#   endpoint, with search_path set via the options form, e.g.:
#   postgresql://neondb_owner:...@<direct-host>/coredb?sslmode=require&channel_binding=require&options=-c%20search_path%3Dcoregateway
#   NOTE: a bare &search_path=... param does NOT work — libpq rejects unknown
#   URI params, so the session silently lands in public (goose then reads
#   public.goose_db_version). The options form is executed by the server at
#   session start. Pooler endpoints drop options, hence direct host required.
# - PORT (optional, default 8080): Server port
# - ENV (optional, default development): Environment
# - ALLOWED_ORIGINS (optional): CORS origin (ex. http://localhost:3000)
# - ADMIN_EMAIL (optional)
# - ADMIN_PASSWORD (optional)
#
# ==============================================================================

# Load .env when present so the migrate-* targets see DATABASE_URL and
# MIGRATION_URL. Not exported: GOOSE_DRIVER/GOOSE_MIGRATION_DIR below would
# then reach goose as env vars and change how it parses its arguments.
# Override on the command line: make migrate-up MIGRATION_URL=...
-include .env

# The recipes use bash's echo -e; Debian's sh prints the -e.
SHELL := bash

# Colors for output
RED = \033[0;31m
GREEN = \033[0;32m
YELLOW = \033[1;33m
BLUE = \033[0;34m
CYAN = \033[0;36m
NC = \033[0m # No Color

# Default environment
ENV ?= development
PORT ?= 8080

# Database configuration
# NOTE: change migrations dir as needed
GOOSE_DRIVER=postgres
GOOSE_MIGRATION_DIR=./internal/db/migrations
# Migrations run as the schema OWNER on the direct endpoint (goose takes
# session-level locks; Neon pooler/PgBouncer transaction mode breaks that
# and some DDL, and poolers drop the options param). Falls back to
# DATABASE_URL if not set. CI (prod) and local CLI (dev) both invoke the
# goose CLI directly through the migrate-* targets below.
MIGRATION_URL ?= $(DATABASE_URL)

# Build configuration
BINARY_NAME=coregateway
BUILD_DIR=./bin

# ==============================================================================
# Help
# ==============================================================================

help:
	@echo ""
	@echo -e "${BLUE}coregateway - Available Commands${NC}"
	@echo ""
	@echo -e "${GREEN}Production (the k3s cluster; S = coregateway, coreban, corefinance, coredraw)${NC}"
	@echo "  make deploy-check     What is live, what a deploy would change (S=<repos>, default all)"
	@echo "  make deploy           Deploy repos: S=\"corefinance coregateway\" WHY=\"what changed\""
	@echo "                        after a migration, add MIGRATED=corefinance"
	@echo "  make prod-migrate-status  Applied and pending migrations (orion; S=<repos>, default all)"
	@echo "  make prod-migrate-up  Ask, back up, and run S=<repos> migrations (orion, the owner)"
	@echo "  make prod-backup      Back up the cluster now (orion)"
	@echo "  make prod-status      Flux, versions, pods, database (APP=<app> for one)"
	@echo "  coregateway is the gateway, the web and coremcp. See docs/runbooks/core-on-k3s.md"
	@echo ""
	@echo -e "${GREEN}Development${NC}"
	@echo "  make run              Run in development mode"
	@echo "  make dev              Run with live reload (requires air)"
	@echo ""
	@echo -e "${GREEN}Local Stack (compose.local.yml: own Postgres + S3, every service)${NC}"
	@echo "  make local-up         Check submodules, build and start the whole stack"
	@echo "  make local-down       Stop the stack (keeps data)"
	@echo "  make local-reset      Stop the stack and delete its volumes"
	@echo "  make local-logs       Follow logs (S=<service> for one)"
	@echo "  make local-ps         List the stack's containers"
	@echo "  make local-migrate    Rerun schemas, roles and migrations"
	@echo "  make local-check      Only check submodules, Dockerfiles and compose file"
	@echo "  make local-smoke      Smoke-test the cron worker end to end (stack must be up)"
	@echo ""
	@echo -e "${GREEN}Stack (compose.yml: every service on the .env databases, bound to localhost + tailnet)${NC}"
	@echo "  make stack-up         Build and start the stack, bound to this host's tailnet IP"
	@echo "  make stack-down       Stop the stack"
	@echo "  make stack-logs       Follow logs (S=<service> for one)"
	@echo "  make stack-ps         List the stack's containers"
	@echo ""
	@echo -e "${GREEN}Git${NC}"
	@echo "  make pull             Pull this repo, then every submodule's latest main"
	@echo ""
	@echo -e "${GREEN}Building${NC}"
	@echo "  make build            Build binary to $(BUILD_DIR)/$(BINARY_NAME)"
	@echo "  make build-docker     Build Docker image"
	@echo ""
	@echo -e "${GREEN}Running${NC}"
	@echo "  make start            Run built binary"
	@echo "  make run-background   Run in background"
	@echo ""
	@echo -e "${GREEN}Database Migrations (this repo, on the database in .env; production is prod-migrate-*)${NC}"
	@echo "  make migrate-up       Run migrations"
	@echo "  make migrate-down     Rollback last migration"
	@echo "  make migrate-redo     Rollback and re-run last migration"
	@echo "  make migrate-status   Show migration status"
	@echo "  make migrate-create   Create new migration"
	@echo "  make migrate-baseline Baseline existing database"
	@echo "  make migrate-fix      Fix migration ordering issues"
	@echo ""
	@echo -e "${GREEN}Code Generation${NC}"
	@echo "  make sqlc             Generate Go code from SQL"
	@echo "  make sqlc-check       Check SQL generation (dry-run)"
	@echo "  make generate         Run all code generation"
	@echo ""
	@echo -e "${GREEN}Testing${NC}"
	@echo "  make test             Run all tests (unit + integration, needs Docker)"
	@echo "  make test-unit        Run unit tests only (no Docker needed)"
	@echo "  make test-integration Run integration tests only (needs Docker)"
	@echo "  make test-race        Run unit tests with race detector"
	@echo "  make test-coverage    Run tests with coverage"
	@echo "  make watch-test      Run tests with live reload"
	@echo ""
	@echo -e "${GREEN}Cross-Service (x- = composed stack, outside both modules' suites)${NC}"
	@echo "  make x-test-integration  Run live gateway+downstream checks (needs compose+Docker)"
	@echo "  make x-test-key-scopes   Check API key scopes on a running stack (ADMIN_EMAIL, ADMIN_PASSWORD)"
	@echo ""
	@echo -e "${GREEN}Browser Tests (a throwaway stack, never the databases in .env)${NC}"
	@echo "  make e2e-up           Start the stack (empty databases every time)"
	@echo "  make e2e              Run the browser tests (T=<spec> for some)"
	@echo "  make e2e-down         Stop the stack"
	@echo ""
	@echo -e "${GREEN}Code Quality${NC}"
	@echo "  make lint             Run linter (golangci-lint)"
	@echo "  make fmt              Format code"
	@echo "  make vet              Run go vet"
	@echo "  make staticcheck      Run static analysis"
	@echo "  make check-refs       Verify README/Makefile file & target references"
	@echo "  make check            Run all checks (fmt, vet, lint)"
	@echo ""
	@echo -e "${GREEN}Dependencies${NC}"
	@echo "  make install          Download dependencies"
	@echo "  make tidy             Clean up go.mod/go.sum"
	@echo "  make mod-download     Download modules"
	@echo "  make mod-verify       Verify modules"
	@echo ""
	@echo -e "${GREEN}Cleanup${NC}"
	@echo "  make clean            Remove build artifacts"
	@echo "  make prune            Clean up modules"
	@echo ""
	@echo -e "${GREEN}API Testing${NC}"
	@echo "  make api-health       Check API health"
	@echo ""
	@echo -e "${GREEN}Environment${NC}"
	@echo "  ENV=$(ENV)"
	@echo "  PORT=$(PORT)"
	@echo "  DATABASE_URL is $(if $(DATABASE_URL),set,not set)"
	@echo ""

# ==============================================================================
# Production (the k3s cluster; docs/runbooks/core-on-k3s.md)
# ==============================================================================
#
# The work is in scripts/ and core-infra's scripts. S, WHY, MIGRATED, APP and
# BACKUP come from the command line; the recipes read them from the environment,
# where they are put by make, so quotes in WHY reach the script as typed.

CORE_INFRA ?= $(abspath $(CURDIR)/../core-infra)
export CORE_INFRA

# Always the homelab cluster, whatever KUBECONFIG the shell has: a migration
# must not land on another one.
PROD_KUBECONFIG ?= $(HOME)/.kube/homelab.yaml
deploy deploy-check prod-migrate-status prod-migrate-up prod-backup prod-status: export KUBECONFIG = $(PROD_KUBECONFIG)

deploy-check:
	@./scripts/deploy.sh --check $$S

deploy:
	@if [ -z "$$S" ] || [ -z "$$WHY" ]; then \
		echo 'usage: make deploy S="corefinance coregateway" WHY="what changed" [MIGRATED=corefinance]'; exit 2; \
	fi; \
	flags=(); for r in $$MIGRATED; do flags+=(--migrated "$$r"); done; \
	./scripts/deploy.sh "$${flags[@]}" "$$WHY" $$S

prod-migrate-status:
	@./scripts/prod-migrate.sh status $$S

# The owner runs this one: it changes production's database.
prod-migrate-up:
	@if [ -z "$$S" ]; then echo 'usage: make prod-migrate-up S=corefinance [BACKUP=0]'; exit 2; fi; \
	./scripts/prod-migrate.sh up $$S

prod-backup:
	@"$$CORE_INFRA/scripts/,backup-now" --no-restic

prod-status:
	@"$$CORE_INFRA/scripts/,core-status" $$APP

# ==============================================================================
# Development
# ==============================================================================

run:
	@echo -e "${YELLOW}Starting coregateway in development mode...${NC}"
	@ENV=$(ENV) PORT=$(PORT) go run ./cmd/coregateway

dev:
	@echo -e "${YELLOW}Starting coregateway with live reload...${NC}"
	@if command -v air >/dev/null 2>&1; then \
		ENV=$(ENV) PORT=$(PORT) air; \
	else \
		echo -e "${RED}air not found. Run: go install github.com/air-verse/air@latest${NC}"; \
		ENV=$(ENV) PORT=$(PORT) go run ./cmd/coregateway; \
	fi

# ==============================================================================
# Local Stack (all services in Docker; see scripts/local.sh)
# ==============================================================================

local-up:
	@./scripts/local.sh up $(S)

local-down:
	@./scripts/local.sh down

local-reset:
	@./scripts/local.sh reset

local-logs:
	@./scripts/local.sh logs $(S)

local-ps:
	@./scripts/local.sh ps

local-migrate:
	@./scripts/local.sh migrate

local-check:
	@./scripts/local.sh check

local-smoke:
	@./scripts/local.sh smoke

# ==============================================================================
# Building
# ==============================================================================

build:
	@echo -e "${YELLOW}Building coregateway...${NC}"
	@mkdir -p $(BUILD_DIR)
	@go build -o $(BUILD_DIR)/$(BINARY_NAME) -ldflags="-s -w" ./cmd/coregateway
	@echo -e "${GREEN}Built successfully: $(BUILD_DIR)/$(BINARY_NAME)${NC}"

build-docker:
	@echo -e "${YELLOW}Building Docker image...${NC}"
	@docker build -t api-gateway:latest .

# ==============================================================================
# Running
# ==============================================================================

start:
	@echo -e "${YELLOW}Starting coregateway...${NC}"
	@ENV=$(ENV) PORT=$(PORT) ./$(BUILD_DIR)/$(BINARY_NAME)

run-background:
	@echo -e "${YELLOW}Starting coregateway in background...${NC}"
	@nohup ENV=$(ENV) PORT=$(PORT) ./$(BUILD_DIR)/$(BINARY_NAME) > api.log 2>&1 &
	@echo -e "${GREEN}coregateway started in background (PID: $$!)${NC}"

# ==============================================================================
# Database Migrations (Goose)
# ==============================================================================

migrate-up:
	@echo -e "${YELLOW}Running database migrations...${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" up

# Down undoes the last migration and drops what it made, with the data in it.
# Never on production: fix forward with a new migration.
CONFIRM_DOWN = @printf 'This can erase data in %s. Type "erase" to go on: ' "$$(printf '%s' "$(MIGRATION_URL)" | sed -E 's|^[^@]*@||; s|\?.*||')"; read -r a && [ "$$a" = erase ] || { echo "nothing was run"; exit 1; }

migrate-down:
	$(CONFIRM_DOWN)
	@echo -e "${YELLOW}Rolling back last migration...${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" down

migrate-redo:
	$(CONFIRM_DOWN)
	@echo -e "${YELLOW}Redo last migration...${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" redo

migrate-status:
	@echo -e "${YELLOW}Checking migration status...${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" status

migrate-create:
	@echo -e "${YELLOW}Creating new migration...${NC}"
	@if [ -z "$(name)" ]; then \
		read -p "Enter migration name: " name; \
	fi; \
	goose -dir $(GOOSE_MIGRATION_DIR) create $$name sql

migrate-baseline:
	@echo -e "${YELLOW}Baselining existing database...${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" version
	@echo -e "${YELLOW}Please manually mark migrations as applied if needed${NC}"

migrate-fix:
	@echo -e "${YELLOW}Fixing migration issues...${NC}"
	@echo -e "${YELLOW}Current version:${NC}"
	@goose -dir $(GOOSE_MIGRATION_DIR) $(GOOSE_DRIVER) "$(MIGRATION_URL)" version

# ==============================================================================
# Code Generation
# ==============================================================================

sqlc:
	@echo -e "${YELLOW}Generating Go code from SQL...${NC}"
	@sqlc generate
	@echo -e "${GREEN}SQL code generation complete${NC}"

sqlc-check:
	@echo -e "${YELLOW}Checking SQL code generation...${NC}"
	@sqlc diff

generate: sqlc
	@echo -e "${GREEN}All code generation complete${NC}"

# ==============================================================================
# Testing
# ==============================================================================

test:
	@echo -e "${YELLOW}Running all tests (unit + integration, needs Docker)...${NC}"
	@go test ./... -count=1 -timeout 10m

test-unit:
	@echo -e "${YELLOW}Running unit tests (skips Docker-backed integration)...${NC}"
	@go test ./... -short -count=1

test-integration:
	@echo -e "${YELLOW}Running integration tests (needs Docker)...${NC}"
	@go test ./... -run '_Integration' -count=1 -timeout 10m -v

test-race:
	@echo -e "${YELLOW}Running unit tests with race detector...${NC}"
	@go test ./... -short -race -count=1 -timeout 10m

test-coverage:
	@echo -e "${YELLOW}Running tests with coverage...${NC}"
	@go test ./... -coverprofile=coverage.out
	@go tool cover -html=coverage.out -o coverage.html
	@echo -e "${GREEN}Coverage report: coverage.html${NC}"
	@open coverage.html 2>/dev/null || echo -e "${YELLOW}Coverage report generated: coverage.html${NC}"

watch-test:
	@echo -e "${YELLOW}Running tests with live reload...${NC}"
	@if command -v gotestsum >/dev/null 2>&1; then \
		gotestsum --watch ./...; \
	else \
		echo -e "${RED}gotestsum not found. Run: go install gotest.tools/gotestsum@latest${NC}"; \
	fi

# ==============================================================================
# Stack (compose.yml)
# ==============================================================================
#
# compose.yml binds the web and gateway to localhost and to this host's
# tailnet IP, read from `tailscale ip -4` on every run so a changed IP needs
# no edit. Without tailscale, the second binding falls back to 127.0.0.2
# (loopback). It runs on the databases in .env and each service's .env.

STACK = TAILSCALE_IP=$$(tailscale ip -4 2>/dev/null | head -n1) docker compose -f compose.yml

stack-up:
	@if [ "$$(hostname)" = homelab ]; then \
		echo "STOP: on homelab this starts a second CORE on the old database. Production: make deploy"; exit 1; \
	fi
	@$(STACK) up -d --build
	@ip=$$(tailscale ip -4 2>/dev/null | head -n1); echo -e "${GREEN}Web: http://$${ip:-127.0.0.1}:3000${NC}"

stack-down:
	@$(STACK) down

stack-logs:
	@$(STACK) logs -f $(S)

stack-ps:
	@$(STACK) ps

# ==============================================================================
# Cross-Service (x-*)
# ==============================================================================
#
# NOTE: `x-` targets run against the COMPOSED system (compose.yml), never
# inside a Go module's test suite. Each repo's `test-*` targets cover exactly
# one module (`go test ./...` from here never reaches services/corefinance,
# and neither module imports the other). Cross-service checks — real gateway
# container minting, real downstream container verifying over a real JWKS
# fetch — live here instead. For now only test-related helpers exist
# (`x-test-*`); the prefix reserves room for future cross-service automation.
# The script never runs `compose down`: your dev stack is left running.
#

x-test-integration:
	@echo -e "${YELLOW}Running cross-service integration (compose stack)...${NC}"
	@./scripts/x-test-integration.sh

x-test-key-scopes:
	@./scripts/x-test-key-scopes.sh

# ==============================================================================
# Browser Tests (web/e2e, on a throwaway stack)
# ==============================================================================

e2e-up:
	@./scripts/e2e-up.sh

e2e:
	@cd web && pnpm e2e $$T

e2e-down:
	@./scripts/e2e-down.sh

# ==============================================================================
# Code Quality
# ==============================================================================

lint:
	@echo -e "${YELLOW}Running linter...${NC}"
	@if command -v golangci-lint >/dev/null 2>&1; then \
		golangci-lint run ./...; \
	else \
		echo -e "${RED}golangci-lint not found. Run: curl -sSf https://raw.githubusercontent.com/golangci/golangci-lint/master/install.sh | sh -s -- -b $(shell go env GOPATH)/bin v1.54${NC}"; \
	fi

fmt:
	@echo -e "${YELLOW}Formatting code...${NC}"
	@gofumpt -w .
	@gofmt -w .

vet:
	@echo -e "${YELLOW}Running go vet...${NC}"
	@go vet ./...

staticcheck:
	@echo -e "${YELLOW}Running static analysis...${NC}"
	@if command -v staticcheck >/dev/null 2>&1; then \
		staticcheck ./...; \
	else \
		echo -e "${RED}staticcheck not found. Run: go install honnef.co/go/tools/cmd/staticcheck@latest${NC}"; \
	fi

# web-audit fails on a known high or critical advisory in a dependency the
# web ships to the browser (pnpm audit; dev tooling is left out).
web-audit:
	@echo -e "${YELLOW}Auditing web dependencies...${NC}"
	@cd web && pnpm audit --prod --audit-level high

check: fmt vet lint staticcheck web-audit
	@echo -e "${GREEN}All checks passed!${NC}"

check-refs:
	@echo -e "${YELLOW}Checking README/Makefile references...${NC}"
	@./scripts/check-refs.sh

# ==============================================================================
# Git
# ==============================================================================

# A plain recursive pull only checks submodules out at the commits this repo
# records, which lag whenever a service is pushed without bumping its pointer
# here. This pulls this repo, then each submodule's own main.
pull:
	@echo -e "${YELLOW}Pulling coregateway...${NC}"
	@git pull
	@git submodule sync --recursive
	@git submodule update --init --recursive
	@git submodule foreach --quiet 'echo "-> $$name"; git checkout --quiet main && git pull --ff-only'
	@echo -e "${GREEN}Pulled. Submodule pointers that moved show in git status.${NC}"

# ==============================================================================
# Dependencies
# ==============================================================================

install:
	@echo -e "${YELLOW}Installing dependencies...${NC}"
	@go mod download

tidy:
	@echo -e "${YELLOW}Cleaning up go.mod/go.sum...${NC}"
	@go mod tidy

mod-download:
	@echo -e "${YELLOW}Downloading modules...${NC}"
	@go mod download

mod-verify:
	@echo -e "${YELLOW}Verifying modules...${NC}"
	@go mod verify

# ==============================================================================
# Cleanup
# ==============================================================================

clean:
	@echo -e "${YELLOW}Cleaning build artifacts...${NC}"
	@rm -rf $(BUILD_DIR)/
	@rm -f coverage.out coverage.html
	@go clean -cache -testcache
	@echo -e "${GREEN}Cleaned successfully${NC}"

prune:
	@echo -e "${YELLOW}Pruning modules...${NC}"
	@go mod tidy
	@go clean -modcache
	@echo -e "${GREEN}Pruned successfully${NC}"

# ==============================================================================
# API Testing
# ==============================================================================

api-health:
	@echo -e "${YELLOW}Checking API health...${NC}"
	@curl -s http://localhost:$(PORT)/health | head -c 500

# ==============================================================================
# Profiling
# ==============================================================================

profile-cpu:
	@echo -e "${YELLOW}CPU profiling...${NC}"
	@go test -cpuprofile=cpu.prof -timeout 30s ./...
	@echo -e "${YELLOW}Profile saved to cpu.prof${NC}"

profile-memory:
	@echo -e "${YELLOW}Memory profiling...${NC}"
	@go test -memprofile=mem.prof -timeout 30s ./...
	@echo -e "${YELLOW}Profile saved to mem.prof${NC}"

# ==============================================================================
# Environment
# ==============================================================================

env-check:
	@echo -e "${YELLOW}Environment configuration:${NC}"
	@echo "ENV=$(ENV)"
	@echo "PORT=$(PORT)"
	@echo "DATABASE_URL is $(if $(DATABASE_URL),set,not set)"
	@echo "GOPATH=$(shell go env GOPATH)"
	@echo "GOVERSION=$(shell go version)"

# Phony targets
.PHONY: deploy deploy-check prod-migrate-status prod-migrate-up prod-backup prod-status \
        e2e-up e2e e2e-down x-test-key-scopes \
        help pull run dev build build-docker start run-background web-audit \
        local-up local-down local-reset local-logs local-ps local-migrate local-check local-smoke \
        stack-up stack-down stack-logs stack-ps \
        migrate-up migrate-down migrate-redo migrate-status \
        migrate-create migrate-baseline migrate-fix \
        sqlc sqlc-check generate \
        test test-unit test-integration test-coverage test-race watch-test \
        x-test-integration \
        lint fmt vet staticcheck check check-refs \
        install tidy mod-download mod-verify \
        clean prune \
        api-health \
        profile-cpu profile-memory env-check
