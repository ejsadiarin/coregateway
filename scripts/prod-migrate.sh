#!/usr/bin/env bash
# scripts/prod-migrate.sh — production's database migrations, through a tunnel to
# the cluster. Use it as make prod-migrate-status and make prod-migrate-up.
#
#   scripts/prod-migrate.sh status [service...]   applied and pending (default: all four)
#   scripts/prod-migrate.sh up <service>...       show, ask, back up, run what is pending
#
# Services: coregateway corefinance coredraw coreban.
# `up` is the owner's: it needs a terminal and the service's name typed in.
# BACKUP=0 skips the backup, which otherwise runs once, when something is pending.
#
# Needs kubectl with the admin kubeconfig, sops with the key, goose, and core-infra
# beside this repository (or CORE_INFRA=<folder>): that is orion. It connects as the
# database owner straight to the primary, never the pooler (goose holds a lock for
# its whole session). Runbook: docs/runbooks/core-on-k3s.md section 4.
set -uo pipefail
root=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
infra=${CORE_INFRA:-$root/../core-infra}
port=${PROD_DB_PORT:-5434}
# Not the shell's own KUBECONFIG: that can be another cluster.
export KUBECONFIG=${PROD_KUBECONFIG:-$HOME/.kube/homelab.yaml} PATH=$PATH:$HOME/go/bin
# Called from make: its flags and variables are not for the services' Makefiles.
unset MAKEFLAGS MFLAGS MAKEOVERRIDES MAKELEVEL
all=(coregateway corefinance coredraw coreban)
stop() { echo "STOP  $*" >&2; exit 1; }
usage() { sed -n '2,/^set /p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 2; }
dir_of() { [ "$1" = coregateway ] && echo "$root" || echo "$root/services/$1"; }

cmd=${1:-}; [ $# -eq 0 ] || shift
case $cmd in
  status) [ $# -gt 0 ] || set -- "${all[@]}" ;;
  up) [ $# -gt 0 ] || usage
      [ -t 0 ] || stop "the owner runs migrations, in a terminal" ;;
  *) usage ;;
esac
for s in "$@"; do [[ " ${all[*]} " == *" $s "* ]] || stop "no such service: $s (${all[*]})"; done
for c in git make kubectl sops goose; do command -v $c >/dev/null || stop "$c is not installed: run this on orion"; done
secret=$infra/apps/coregateway/coregateway-api.sops.yaml
[ -f "$secret" ] || stop "no core-infra at $infra: clone it there, or set CORE_INFRA"

# A checkout behind main would show a new migration as nothing pending.
for s in "$@"; do
  d=$(dir_of "$s"); [ -e "$d/.git" ] || stop "$s: no checkout at $d (git submodule update --init)"
  git -C "$d" fetch -q origin || stop "$s: could not fetch"
  [ "$(git -C "$d" rev-parse HEAD)" = "$(git -C "$d" rev-parse origin/main)" ] || stop "$s is not at the newest main: make pull"
  [ -z "$(git -C "$d" status --porcelain -- internal/db/migrations)" ] || stop "$s has migrations that are not committed"
done

url=$(sops -d --extract '["stringData"]["MIGRATION_URL"]' "$secret") || stop "could not read the database address: the sops key is on orion"
url=$(printf '%s' "$url" | sed "s#@[^/]*/#@127.0.0.1:$port/#; s#?.*##")

listening() { (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; }
! listening || stop "port $port is in use: another tunnel? (PROD_DB_PORT=<port> picks another)"
tunnel=$(mktemp); pf=
trap '[ -z "$pf" ] || kill "$pf" 2>/dev/null; rm -f "$tunnel"' EXIT
kubectl -n coregateway port-forward svc/coredb-rw "$port:5432" >"$tunnel" 2>&1 & pf=$!
for _ in $(seq 60); do
  listening && break
  kill -0 "$pf" 2>/dev/null || { cat "$tunnel" >&2; stop "no tunnel to the database"; }
  sleep 0.25
done
listening || stop "the tunnel to the database did not open in 15 seconds"

# run <service> <target>: that service's own make target, on production, with the
# password masked. Fails when it does. A migration waits for a lock for 10 seconds
# at most: a pg_dump can hold one, and every query on the table queues behind it.
run() {
  make --no-print-directory -C "$(dir_of "$1")" "$2" MIGRATION_URL="$url?options=-c%20search_path%3D$1%20-c%20lock_timeout%3D10s" 2>&1 | sed -E 's#://[^@]*@#://***@#g'
}
pending() { grep -E '(^|[[:space:]])Pending[[:space:]]+--' <<<"$1" | sed -E 's/.*--[[:space:]]*//'; }

if [ "$cmd" = status ]; then
  bad=0
  for s in "$@"; do
    out=$(run "$s" migrate-status) || { printf '%s\n' "$out"; echo "FAIL  $s: could not read its migrations"; bad=1; continue; }
    p=$(pending "$out")
    if [ -z "$p" ]; then echo "ok    $s: nothing pending, newest is $(grep -oE '[0-9]+_[A-Za-z0-9_.-]+\.(sql|go)' <<<"$out" | tail -n 1)"
    else echo "TO DO $s:"; sed 's/^/        /' <<<"$p"; echo "      run: make prod-migrate-up S=$s"; fi
  done
  exit $bad
fi

todo=()
for s in "$@"; do
  out=$(run "$s" migrate-status) || { printf '%s\n' "$out"; stop "$s: could not read its migrations"; }
  p=$(pending "$out")
  if [ -z "$p" ]; then echo "ok    $s: nothing pending"; continue; fi
  echo "TO DO $s:"; sed 's/^/        /' <<<"$p"; todo+=("$s")
done
[ ${#todo[@]} -gt 0 ] || exit 0

read -rp "Run these on PRODUCTION? Type ${todo[*]} to go on: " answer || answer=
[ "$answer" = "${todo[*]}" ] || stop "nothing was run"
if [ "${BACKUP:-1}" != 0 ]; then
  echo "backing up first (a few minutes; BACKUP=0 skips it)"
  "$infra/scripts/,backup-now" --no-restic || stop "the backup failed: nothing was migrated"
fi
# A tunnel can drop during the backup.
kill -0 "$pf" 2>/dev/null && listening || stop "the tunnel to the database closed: nothing was migrated. Run it again with BACKUP=0"
for s in "${todo[@]}"; do
  run "$s" migrate-up || stop "$s: a migration failed. See what applied: make prod-migrate-status S=$s"
  out=$(run "$s" migrate-status) || stop "$s: ran, but its status could not be read: make prod-migrate-status S=$s"
  [ -z "$(pending "$out")" ] || stop "$s still has pending migrations: $(pending "$out" | tr '\n' ' ')"
  echo "done  $s"
done
echo "MIGRATED. Next: make deploy MIGRATED=\"${todo[*]}\" S=\"${todo[*]}\" WHY=\"what changed\""
