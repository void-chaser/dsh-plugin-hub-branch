#!/usr/bin/env bash
# Root-only cleanup for DSH Plugin Hub Linux validation batch r8l-20261220-0229.
# DRAFT — only removes this batch's compose project resources and dedicated image tag.
# Never prunes, never touches r6l, never deletes work/, reports/, or attempts/.
set -Eeuo pipefail
umask 022

readonly BATCH_ID="r8l-20261220-0229"
readonly EXPECTED_ROOT="/vol1/1000/Projects/dsh-plugin-hub/linux-ci/${BATCH_ID}"
readonly PROJECT="dshhub-linux-ci-${BATCH_ID}"
readonly TEST_IMAGE="dshhub-linux-ci:${BATCH_ID}"
readonly NETWORK="dshhub-linux-ci-${BATCH_ID}-net"
readonly PREPARE_NAME="dshhub-linux-ci-${BATCH_ID}-prepare"
readonly RUNNER_NAME="dshhub-linux-ci-${BATCH_ID}-runner"

if [ "$(id -u)" -ne 0 ]; then
  echo "[cleanup] must run as root (use sudo); current uid=$(id -u)" >&2
  exit 77
fi
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "[cleanup] docker CLI or compose plugin unavailable" >&2
  exit 78
fi

readonly SCRIPT_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly BATCH_ROOT="$(realpath -e -- "$SCRIPT_DIR/..")"
if [ "$BATCH_ROOT" != "$EXPECTED_ROOT" ] || [ "$SCRIPT_DIR" != "$EXPECTED_ROOT/control" ]; then
  echo "[cleanup] refusing unexpected path: script=$SCRIPT_DIR resolved=$BATCH_ROOT" >&2
  exit 66
fi
readonly WORK_DIR="$BATCH_ROOT/work"
readonly REPORTS="$BATCH_ROOT/reports"
readonly QUEUE="$WORK_DIR/queue"
for p in "$SCRIPT_DIR" "$SCRIPT_DIR/compose.yml" "$SCRIPT_DIR/cleanup.sh" "$WORK_DIR" "$REPORTS"; do
  if [ -L "$p" ]; then echo "[cleanup] refusing symlink at $p" >&2; exit 66; fi
done
for d in "$WORK_DIR" "$REPORTS"; do
  if [ ! -d "$d" ]; then echo "[cleanup] missing directory $d" >&2; exit 66; fi
done

readonly LOG="$REPORTS/cleanup.log"
touch "$LOG"
exec 3>&1
exec >>"$LOG" 2>&1

finish() {
  local rc=$?
  trap - EXIT
  echo "[cleanup] finish rc=$rc at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  chown -R 1000:1001 "$REPORTS" 2>/dev/null || true
  if [ "$rc" -ne 0 ]; then printf '[cleanup] FAILED rc=%s; inspect %s\n' "$rc" "$LOG" >&3; fi
  exit "$rc"
}
trap finish EXIT
trap 'echo "[cleanup] ERR line $LINENO exit $?" >&2' ERR
note() { echo "[cleanup] $*"; echo "[cleanup] $*" >&3; }

cd "$SCRIPT_DIR"
readonly -a COMPOSE=(docker compose -p "$PROJECT" -f "$SCRIPT_DIR/compose.yml")

if [ "${DSHHUB_CLEANUP_FORCE:-0}" != "1" ]; then
  active="$(find "$QUEUE/running" -maxdepth 1 -type f -name '*.sh' -print -quit 2>/dev/null || true)"
  if [ -n "$active" ]; then
    echo "[cleanup] refusing: job still running: $active"
    exit 3
  fi
  pending_count="$(find "$QUEUE/pending" -maxdepth 1 -type f -name '*.sh' -print 2>/dev/null | wc -l)"
  if [ "${pending_count:-0}" -ne 0 ]; then
    echo "[cleanup] refusing: $pending_count pending job(s) remain"
    exit 3
  fi
fi

capture_host_state() {
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
}
capture_host_state > "$REPORTS/host-state-before-cleanup.txt"

runner_running="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=runner")"
if [ -n "$runner_running" ]; then
  touch "$QUEUE/STOP"
  chown 1000:1001 "$QUEUE/STOP" 2>/dev/null || true
  for _ in $(seq 1 30); do
    [ -z "$(docker ps -q --filter "id=$runner_running")" ] && break
    sleep 1
  done
fi

set +e
"${COMPOSE[@]}" down --remove-orphans --timeout 20 > "$REPORTS/compose-down.txt" 2>&1
down_rc=$?
set -e
cleanup_failure=0
[ "$down_rc" -ne 0 ] && cleanup_failure=1

left_ids="$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")"
[ -n "$left_ids" ] && cleanup_failure=1
left_names="$(docker ps -a --format '{{.Names}}' | grep -Ex "$PREPARE_NAME|$RUNNER_NAME" || true)"
[ -n "$left_names" ] && cleanup_failure=1
network_after="no"
if docker network inspect "$NETWORK" >/dev/null 2>&1; then
  network_after="yes"
  cleanup_failure=1
fi

image_removed="already-absent"
if docker image inspect "$TEST_IMAGE" >/dev/null 2>&1; then
  if docker image rm "$TEST_IMAGE" > "$REPORTS/image-rm.txt" 2>&1; then
    image_removed="yes"
  else
    image_removed="failed"
    cleanup_failure=1
  fi
fi

capture_host_state > "$REPORTS/host-state-after-cleanup.txt"
diff_rc=2
if [ -f "$REPORTS/host-state-before.txt" ]; then
  set +e
  diff -u "$REPORTS/host-state-before.txt" "$REPORTS/host-state-after-cleanup.txt" > "$REPORTS/host-state-diff.txt"
  diff_rc=$?
  set -e
else
  echo "host-state-before.txt missing; cannot compare" > "$REPORTS/host-state-diff.txt"
fi

result="CLEANED"
result_rc=0
if [ "$cleanup_failure" -ne 0 ]; then result="FAILED"; result_rc=1; fi
{
  echo "result=$result"
  echo "batch=$BATCH_ID"
  echo "finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "compose_down_rc=$down_rc"
  echo "network_exists_after=$network_after"
  echo "test_image_removed=$image_removed"
  echo "host_state_diff_rc=$diff_rc"
  echo "prune_run=no"
} > "$REPORTS/cleanup-result.txt"
note "CLEANUP_DONE result=$result host_state_diff_rc=$diff_rc log=$LOG"
exit "$result_rc"
