#!/usr/bin/env bash
# Deploy CORE to production: docs/runbooks/core-on-k3s.md section 3, as one
# command. Run it after your change is on main. From make: make deploy-check, and
# make deploy S="<repos>" WHY="<why>" [MIGRATED="<repos>"].
#
#   scripts/deploy.sh --check                      what is live, what would change; changes nothing
#   scripts/deploy.sh "<why>" coreban coregateway  these repos (coregateway, coreban, corefinance, coredraw)
#   scripts/deploy.sh --migrated coreban "<why>" coreban
#                                                  the owner has run coreban's new migration (section 4)
#
# It waits for the images, stops when a migration has not been run, sets the
# tags in core-infra, pushes, and watches Flux and every rollout. Services go
# first and coregateway (gateway, web, coremcp) last, once they have finished.
# It never migrates and never goes back by itself: it prints how.
#
# Needs: git with push access to core-infra, gh signed in, and core-infra beside
# this repository (or CORE_INFRA=<folder>). With a kubeconfig it also watches the
# cluster. With an admin's it checks the manifests first and doesn't wait for Flux.
# DEPLOY_TRAILER is added to the commit message (agents: their attribution line).
set -uo pipefail
root=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
infra=${CORE_INFRA:-$root/../core-infra}
export KUBECONFIG=${KUBECONFIG:-$HOME/.kube/homelab.yaml}
stop() { echo "STOP: $*"; exit 1; }
usage() { sed -n '2,/^set /p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 2; }

check=0 migrated=" "
while [ $# -gt 0 ]; do case $1 in
  --check) check=1; shift ;;
  --migrated) [ -n "${2:-}" ] || usage; migrated+="$2 "; shift 2 ;;
  -*) usage ;;
  *) break ;;
esac; done
if [ $check = 1 ]; then why=""; [ $# -gt 0 ] || set -- coreban corefinance coredraw coregateway
else [ $# -ge 2 ] || usage; why=$1; shift; fi
services=() last=()
for r in "$@"; do case $r in
  coregateway) last=(coregateway) ;;
  coreban|corefinance|coredraw) services+=("$r") ;;
  *) stop "no such repo: $r" ;;
esac; done

for c in git gh; do command -v $c >/dev/null || stop "$c is not installed"; done
[ -d "$infra/apps/coregateway" ] || stop "no core-infra at $infra: clone it there, or set CORE_INFRA"
git -C "$infra" fetch -q origin || stop "could not fetch core-infra"
if [ $check = 0 ]; then
  [ -z "$(git -C "$infra" status --porcelain)" ] || stop "core-infra has uncommitted changes"
  [ "$(git -C "$infra" branch --show-current)" = main ] || stop "core-infra is not on main"
  git -C "$infra" merge -q --ff-only origin/main || stop "core-infra cannot be brought up to origin/main"
  [ "$(git -C "$infra" rev-parse HEAD)" = "$(git -C "$infra" rev-parse origin/main)" ] || stop "core-infra has commits that are not pushed"
fi
cluster=0 admin=0
if command -v kubectl >/dev/null && [ -r "$KUBECONFIG" ] && kubectl --request-timeout=15s -n coregateway get deploy web >/dev/null 2>&1; then
  cluster=1; [ "$(kubectl auth can-i patch deployments -n coregateway 2>/dev/null)" != yes ] || ! command -v flux >/dev/null || admin=1
fi

dir_of() { [ "$1" = coregateway ] && echo "$root" || echo "$root/services/$1"; }
live_of() { git -C "$infra" grep -hoE "ejsadiarin/$1-api:sha-[0-9a-f]+" origin/main -- apps/coregateway | head -1 | sed 's/.*sha-//'; }
images_of() { [ "$1" = coregateway ] && echo 'coregateway-api|coregateway-web|coremcp' || echo "$1-[a-z-]+"; }

# look <repo>: what is live, what is on main, and whether a migration is in between.
# 0: something to deploy, 1: stop, 3: already live
look() {
  local r=$1 d live new files m
  d=$(dir_of "$r"); [ -e "$d/.git" ] || { echo "STOP  $r: no checkout at $d (git submodule update --init)"; return 1; }
  git -C "$d" fetch -q origin || { echo "STOP  $r: could not fetch"; return 1; }
  live=$(live_of "$r"); new=$(git -C "$d" rev-parse --short=7 origin/main)
  [ -n "$live" ] || { echo "STOP  $r: no running version found in core-infra"; return 1; }
  if [ "$(git -C "$d" rev-parse "$live^{commit}" 2>/dev/null)" = "$(git -C "$d" rev-parse origin/main)" ]; then echo "live  $r: $new is running already"; return 3; fi
  files=$(git -C "$d" diff --name-only "$live" origin/main) || { echo "STOP  $r: could not compare $live with main"; return 1; }
  [ "$(git -C "$d" rev-parse HEAD)" = "$(git -C "$d" rev-parse origin/main)" ] || echo "note  $r: this checkout is not at origin/main; origin/main is what gets deployed"
  echo "new   $r: $live -> $new, $(git -C "$d" rev-list --count "$live..origin/main") commits, $(wc -l <<<"$files") files"
  grep -qvE '\.md$|^docs/|^services/|^\.github/|^scripts/|(^|/)e2e/' <<<"$files" || echo "      only docs, scripts or tests changed: nothing to deploy for it"
  m=$(grep -E '(^|/)migrations?/' <<<"$files")
  if [ -n "$m" ]; then
    sed 's/^/      migration: /' <<<"$m"
    [[ $migrated == *" $r "* ]] || { echo "STOP  $r: the owner runs these first, on orion: make prod-migrate-up S=$r. Then deploy with MIGRATED=$r"; return 1; }
  fi
}

image() { # waits for the build of that repo's newest commit
  local sha run=""
  sha=$(git -C "$(dir_of "$1")" rev-parse origin/main)
  for _ in $(seq 20); do
    run=$(gh run list -R "ejsadiarin/$1" -w image -c "$sha" -L 1 --json databaseId --jq '.[0].databaseId'); [ -z "$run" ] || break; sleep 4
  done
  [ -n "$run" ] || { echo "STOP  $1: no image build for ${sha:0:7}"; return 1; }
  gh run watch -R "ejsadiarin/$1" "$run" --exit-status >/dev/null 2>&1 || { echo "STOP  $1: its image build failed: gh run view -R ejsadiarin/$1 $run --log-failed"; return 1; }
  echo "built $1: sha-${sha:0:7}"
}

step() { # step <repo>...: one commit in core-infra, watched to its end
  local r p=() bad=0 tags="" f sha d
  for r in "$@"; do image "$r" & p+=($!); done
  for r in "${p[@]}"; do wait "$r" || bad=1; done; [ $bad = 0 ] || return 1
  cd "$infra" || return 1
  for r in "$@"; do
    sha=$(git -C "$(dir_of "$r")" rev-parse --short=7 origin/main); tags+=", $r sha-$sha"
    sed -i -E "s#(ghcr\.io/ejsadiarin/($(images_of "$r"))):sha-[0-9a-f]+#\1:sha-$sha#" apps/coregateway/*.yaml
  done
  git diff -U0 | grep -E '^\+ '
  if [ $admin = 1 ]; then
    for f in $(git diff --name-only -- apps); do
      kubectl apply --dry-run=server -f "$f" >/dev/null 2>/tmp/deploy-check.$$ || { cat /tmp/deploy-check.$$; bad=1; }
    done; rm -f /tmp/deploy-check.$$
    [ $bad = 0 ] || { git checkout -q -- apps; echo "STOP  the cluster refuses a manifest: nothing pushed"; return 1; }
  fi
  git commit -qam "deploy(${tags#, }): $why${DEPLOY_TRAILER:+

$DEPLOY_TRAILER}" && git push -q || { echo "STOP  could not push core-infra: look at git status there"; return 1; }
  sha=$(git rev-parse HEAD); echo "pushed core-infra ${sha:0:7}"
  back="to go back:  cd $infra && git revert --no-edit ${sha:0:7} && git push"
  [ $cluster = 1 ] || { echo "no access to the cluster from here: check on orion or homelab with core-infra/scripts/,core-status"; return 0; }
  [ $admin = 0 ] || timeout 150 flux reconcile kustomization apps --with-source >/dev/null 2>&1
  for _ in $(seq 100); do
    [[ $(kubectl -n flux-system get kustomizations.kustomize.toolkit.fluxcd.io apps -o jsonpath='{.status.lastAppliedRevision}' 2>/dev/null) == *"$sha" ]] && break; sleep 3
  done
  [[ $(kubectl -n flux-system get kustomizations.kustomize.toolkit.fluxcd.io apps -o jsonpath='{.status.lastAppliedRevision}') == *"$sha" ]] ||
    { echo "FAIL  Flux has not applied it after 5 minutes: flux get kustomizations"; echo "$back"; return 1; }
  echo "applied by Flux"
  p=(); for d in $(kubectl -n coregateway get deploy -o name | grep -v pooler); do kubectl -n coregateway rollout status "$d" --timeout=3m >/dev/null 2>&1 & p+=("$!:$d"); done
  for d in "${p[@]}"; do wait "${d%%:*}" || { echo "FAIL  ${d#*:} did not finish: runbook section 7"; bad=1; }; done
  [ $bad = 0 ] || { echo "$back"; return 1; }
  echo "every rollout finished"
}

todo_s=() todo_l=() bad=0
for r in "${services[@]}" "${last[@]}"; do
  look "$r"; case $? in
    0) if [ "$r" = coregateway ]; then todo_l=("$r"); else todo_s+=("$r"); fi ;;
    1) bad=1 ;;
  esac
done
if [ $check = 1 ]; then
  [ $cluster = 1 ] && echo "cluster: reachable, $([ $admin = 1 ] && echo admin || echo "read-only")" || echo "cluster: not reachable from here"
  exit $bad
fi
[ $bad = 0 ] || exit 1
[ $(( ${#todo_s[@]} + ${#todo_l[@]} )) -gt 0 ] || { echo "nothing to deploy"; exit 0; }
if [ ${#todo_s[@]} -gt 0 ]; then step "${todo_s[@]}" || exit 1; fi
if [ ${#todo_l[@]} -gt 0 ]; then step "${todo_l[@]}" || exit 1; fi
if [ $cluster = 1 ] && [ -x "$infra/scripts/,core-status" ]; then "$infra/scripts/,core-status" 2>&1 | grep -vi journal | sed -n '/== versions/,/== database/p;/== addresses/,$p'; fi
echo "DEPLOYED. Now try the change at https://core.lab.ejsadiarin.com"
