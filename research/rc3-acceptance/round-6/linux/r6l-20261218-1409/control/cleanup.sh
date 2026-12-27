#!/usr/bin/env bash
# Root-only cleanup for DSH Plugin Hub Linux validation batch r6l-20261218-1409.
# Removes only this batch's compose project resources and its dedicated image tag.
set -Eeuo pipefail
umask 022

readonly BATCH_ID="r6l-20261218-1409"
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
if [ ! -f "$SCRIPT_DIR/compose.yml" ]; then echo "[cleanup] compose.yml missing" >&2; exit 66; fi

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
PS4='+ cleanup:${LINENO}: '
set -x
cd "$SCRIPT_DIR"

note "batch $BATCH_ID cleanup starting; log=$LOG"
echo "---- cleanup run $(date -u +%Y-%m-%dT%H:%M:%SZ) ----"
docker info > "$REPORTS/cleanup-docker-info.txt" 2>&1
readonly -a COMPOSE=(docker compose -p "$PROJECT" -f "$SCRIPT_DIR/compose.yml")

capture_host_state() {
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
}

if [ "${DSHHUB_CLEANUP_FORCE:-0}" != "1" ]; then
  active="$(find "$QUEUE/running" -maxdepth 1 -type f -name '*.sh' -print -quit 2>/dev/null || true)"
  if [ -n "$active" ]; then
    echo "[cleanup] refusing: a job is still marked running: $active"
    exit 3
  fi
  pending_count="$(find "$QUEUE/pending" -maxdepth 1 -type f -name '*.sh' -print 2>/dev/null | wc -l)"
  if [ "${pending_count:-0}" -ne 0 ]; then
    echo "[cleanup] refusing: $pending_count pending job script(s) remain"
    exit 3
  fi
fi

capture_host_state > "$REPORTS/host-state-before-cleanup.txt"
{
  echo "captured_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "project=$PROJECT"
  echo '--- compose containers before cleanup ---'
  docker ps -a --no-trunc --filter "label=com.docker.compose.project=$PROJECT" \
    --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- this network ---'
  if docker network inspect "$NETWORK" >/dev/null 2>&1; then
    docker network inspect "$NETWORK" --format '{{.Id}} {{.Name}} {{.Driver}} {{json .Containers}}'
  else
    echo 'network_absent'
  fi
} > "$REPORTS/cleanup-targets-before.txt" 2>&1

runner_running="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=runner")"
if [ -n "$runner_running" ]; then
  echo "[cleanup] runner container is still running; asking it to stop via STOP sentinel"
  touch "$QUEUE/STOP"
  chown 1000:1001 "$QUEUE/STOP" 2>/dev/null || true
  for i in $(seq 1 30); do
    if [ -z "$(docker ps -q --filter "id=$runner_running")" ]; then break; fi
    sleep 1
  done
  if [ -n "$(docker ps -q --filter "id=$runner_running")" ]; then
    echo "[cleanup] runner still running after 30s; compose down will stop it"
  fi
fi

set +e
"${COMPOSE[@]}" down --remove-orphans --timeout 20 > "$REPORTS/compose-down.txt" 2>&1
down_rc=$?
set -e
printf 'compose_down_rc=%s\n' "$down_rc" > "$REPORTS/compose-down-rc.txt"
cat "$REPORTS/compose-down.txt" || true

cleanup_failure=0
if [ "$down_rc" -ne 0 ]; then
  echo "[cleanup] compose down returned non-zero"
  cleanup_failure=1
fi

left_ids="$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")"
if [ -n "$left_ids" ]; then
  echo "[cleanup] containers still exist for project $PROJECT:"
  docker ps -a --no-trunc --filter "label=com.docker.compose.project=$PROJECT" --format '{{.ID}} {{.Names}} {{.Status}}' || true
  cleanup_failure=1
fi
left_names="$(docker ps -a --format '{{.Names}}' | grep -Ex "$PREPARE_NAME|$RUNNER_NAME" || true)"
if [ -n "$left_names" ]; then
  echo "[cleanup] batch container names still exist: $left_names"
  cleanup_failure=1
fi
if docker network inspect "$NETWORK" >/dev/null 2>&1; then
  echo "[cleanup] network $NETWORK still exists"
  cleanup_failure=1
fi

image_removed=no
if docker image inspect "$TEST_IMAGE" >/dev/null 2>&1; then
  if docker image rm "$TEST_IMAGE" > "$REPORTS/image-rm.txt" 2>&1; then
    image_removed=yes
  else
    echo "[cleanup] failed to remove dedicated image tag $TEST_IMAGE:"
    cat "$REPORTS/image-rm.txt" || true
    cleanup_failure=1
  fi
else
  echo "[cleanup] dedicated image tag $TEST_IMAGE was not present"
  image_removed=already-absent
fi
if docker image inspect "$TEST_IMAGE" >/dev/null 2>&1; then
  echo "[cleanup] image still exists after removal attempt"
  cleanup_failure=1
fi

capture_host_state > "$REPORTS/host-state-after-cleanup.txt"
diff_rc=0
if [ -f "$REPORTS/host-state-before.txt" ]; then
  set +e
  diff -u "$REPORTS/host-state-before.txt" "$REPORTS/host-state-after-cleanup.txt" > "$REPORTS/host-state-diff.txt"
  diff_rc=$?
  set -e
else
  echo "host-state-before.txt missing; cannot compare" > "$REPORTS/host-state-diff.txt"
  diff_rc=2
fi
echo "[cleanup] host state diff rc=$diff_rc (0 means identical container/port/network identity list)"
if [ "$diff_rc" -ne 0 ]; then cat "$REPORTS/host-state-diff.txt" || true; fi

{
  echo "captured_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "docker_ps_a"
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}' | LC_ALL=C sort
  echo "docker_network_ls"
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
} > "$REPORTS/host-after-cleanup.txt" 2>&1
docker system df > "$REPORTS/docker-df-after.txt" 2>&1 || true
docker image ls --no-trunc --format '{{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.Size}}' | LC_ALL=C sort > "$REPORTS/docker-images-after.txt" 2>&1 || true

result="CLEANED"
result_rc=0
if [ "$cleanup_failure" -ne 0 ]; then result="FAILED"; result_rc=1; fi
{
  echo "result=$result"
  echo "batch=$BATCH_ID"
  echo "finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "compose_down_rc=$down_rc"
  echo "project_containers_left=$(printf '%s' "$left_ids" | grep -c . || true)"
  echo "network_exists_after=no"
  echo "test_image_removed=$image_removed"
  echo "host_state_diff_rc=$diff_rc"
  echo "host_state_same=$([ "$diff_rc" -eq 0 ] && echo yes || echo no)"
  echo "prune_run=no (never run docker prune / builder prune)"
} > "$REPORTS/cleanup-result.txt"
note "CLEANUP_DONE result=$result host_state_diff_rc=$diff_rc log=$LOG"
exit "$result_rc"
