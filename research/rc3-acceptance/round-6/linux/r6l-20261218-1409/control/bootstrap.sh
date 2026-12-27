#!/usr/bin/env bash
# Root-only bootstrap for DSH Plugin Hub Linux validation batch r6l-20261218-1409.
# Fresh attempt: sudo bash bootstrap.sh
# Retry:         sudo bash bootstrap.sh --resume (archives prior work/reports under attempts/)
# The human operator runs this via sudo after authenticating interactively.
set -Eeuo pipefail
umask 022

readonly BATCH_ID="r6l-20261218-1409"
readonly EXPECTED_ROOT="/vol1/1000/Projects/dsh-plugin-hub/linux-ci/${BATCH_ID}"
readonly PROJECT="dshhub-linux-ci-${BATCH_ID}"
readonly TEST_IMAGE="dshhub-linux-ci:${BATCH_ID}"
readonly NETWORK="dshhub-linux-ci-${BATCH_ID}-net"
readonly PREPARE_NAME="dshhub-linux-ci-${BATCH_ID}-prepare"
readonly RUNNER_NAME="dshhub-linux-ci-${BATCH_ID}-runner"
readonly BASE_INDEX_SHA256="sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18"
readonly BASE_A="docker.m.daocloud.io/library/ubuntu@${BASE_INDEX_SHA256}"
readonly BASE_B="docker.1ms.run/library/ubuntu@${BASE_INDEX_SHA256}"

# Root verifies these bytes before making any change. bootstrap.sh is omitted
# because a script cannot contain its own hash; manifest.json pins it instead.
readonly -a FROZEN_SHA256_FILES=(
  "input/SHA256SUMS"
  "input/baseline.bundle"
  "input/candidate.patch"
  "control/compose.yml"
  "control/cleanup.sh"
  "control/image/Dockerfile"
  "control/image/prepare.sh"
  "control/image/runner.sh"
)
readonly -a FROZEN_SHA256_VALUES=(
  "1dbc0665e513e4efa5e075e34ea5c8786f93b409b9db996106fabeb8d839a12d"
  "c66eaf8524fb7b1f6e6c62ded8de76e143c4b0b7960cbc585c48365ade0e8d4c"
  "e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f"
  "ddce61fd246fbf8aa806a7bac3f70b4f2010e2554fa7d72fe33242d7f27376fb"
  "b2025acb2989c13449c443e28f2ed459a0f698ab2033027ac5749001ad38eebc"
  "2a1962cee56e405e218f96c78dfe0ec873e637b5b4184317049c6a87cba5a427"
  "f9716b651a3a1872ab61b11707a253f9a39e189ee2d211f1e42846eb8c016114"
  "fb4bc7d5ed0a8bdf939c75abb932acde37b01b735c064d6ce4cc19bc48620183"
)


usage() {
  cat >&2 <<'EOF'
Usage: sudo bash bootstrap.sh [--resume] [--proxy URL | --build-proxy URL --prepare-proxy URL]

  no option             fresh attempt; work/ and reports/ must both be empty
  --resume              archive a previous attempt under attempts/ and retry this batch
  --proxy URL           same proxy for docker build and the prepare container
  --build-proxy URL     proxy for docker build steps only
  --prepare-proxy URL   proxy for the one-shot prepare container only

Proxy URLs must be http://host:port (no credentials, path or query). A proxy is
opt-in for this invocation only. It is never written into the image or compose
file, is not passed to the runner, and cannot configure docker pull or the daemon.
EOF
}

MODE="fresh"
BATCH_PROXY=""
BUILD_PROXY=""
PREPARE_PROXY=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --resume) MODE="resume"; shift ;;
    --proxy|--build-proxy|--prepare-proxy)
      if [ "$#" -lt 2 ] || [ -z "$2" ]; then
        echo "[bootstrap] $1 requires a non-empty URL" >&2; exit 64
      fi
      case "$1" in
        --proxy) BATCH_PROXY="$2" ;;
        --build-proxy) BUILD_PROXY="$2" ;;
        --prepare-proxy) PREPARE_PROXY="$2" ;;
      esac
      shift 2 ;;
    --proxy=*|--build-proxy=*|--prepare-proxy=*)
      opt="${1%%=*}"; val="${1#*=}"
      if [ -z "$val" ]; then echo "[bootstrap] $opt requires a non-empty URL" >&2; exit 64; fi
      case "$opt" in
        --proxy) BATCH_PROXY="$val" ;;
        --build-proxy) BUILD_PROXY="$val" ;;
        --prepare-proxy) PREPARE_PROXY="$val" ;;
      esac
      shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[bootstrap] unknown argument: $1" >&2; usage; exit 64 ;;
  esac
done
if [ -n "$BATCH_PROXY" ]; then
  if [ -n "$BUILD_PROXY" ] || [ -n "$PREPARE_PROXY" ]; then
    echo "[bootstrap] use --proxy OR the two scope-specific proxy options, not both" >&2
    exit 64
  fi
  BUILD_PROXY="$BATCH_PROXY"
  PREPARE_PROXY="$BATCH_PROXY"
fi
validate_proxy_url() {
  local option="$1" url="$2" port
  if ! [[ "$url" =~ ^http://[A-Za-z0-9][A-Za-z0-9.-]*:[0-9]{1,5}$ ]]; then
    echo "[bootstrap] $option must be http://host:port without credentials, path or query" >&2
    exit 64
  fi
  port="${url##*:}"
  if (( 10#$port < 1 || 10#$port > 65535 )); then
    echo "[bootstrap] $option port is outside 1-65535" >&2
    exit 64
  fi
}
if [ -n "$BUILD_PROXY" ]; then validate_proxy_url --build-proxy "$BUILD_PROXY"; fi
if [ -n "$PREPARE_PROXY" ]; then validate_proxy_url --prepare-proxy "$PREPARE_PROXY"; fi
readonly MODE BATCH_PROXY BUILD_PROXY PREPARE_PROXY

BUILD_PROXY_ARGS=()
if [ -n "$BUILD_PROXY" ]; then
  BUILD_PROXY_ARGS=(
    --build-arg "http_proxy=$BUILD_PROXY"
    --build-arg "https_proxy=$BUILD_PROXY"
    --build-arg "HTTP_PROXY=$BUILD_PROXY"
    --build-arg "HTTPS_PROXY=$BUILD_PROXY"
    --build-arg "no_proxy=localhost,127.0.0.1,::1"
    --build-arg "NO_PROXY=localhost,127.0.0.1,::1"
    --add-host "host.docker.internal:host-gateway"
  )
fi
readonly -a BUILD_PROXY_ARGS
PREPARE_PROXY_ARGS=()
if [ -n "$PREPARE_PROXY" ]; then
  PREPARE_PROXY_ARGS=(
    --env "http_proxy=$PREPARE_PROXY"
    --env "https_proxy=$PREPARE_PROXY"
    --env "HTTP_PROXY=$PREPARE_PROXY"
    --env "HTTPS_PROXY=$PREPARE_PROXY"
    --env "no_proxy=localhost,127.0.0.1,::1"
    --env "NO_PROXY=localhost,127.0.0.1,::1"
  )
fi
readonly -a PREPARE_PROXY_ARGS

if [ "$(id -u)" -ne 0 ]; then
  echo "[bootstrap] must run as root (use sudo); current uid=$(id -u)" >&2
  exit 77
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "[bootstrap] docker CLI not found" >&2
  exit 78
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "[bootstrap] docker compose plugin is unavailable" >&2
  exit 78
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "[bootstrap] python3 is required for the read-only compose/mount contract check" >&2
  exit 78
fi

readonly SCRIPT_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly BATCH_ROOT="$(realpath -e -- "$SCRIPT_DIR/..")"
if [ "$BATCH_ROOT" != "$EXPECTED_ROOT" ] || [ "$SCRIPT_DIR" != "$EXPECTED_ROOT/control" ]; then
  echo "[bootstrap] refusing unexpected path: script=$SCRIPT_DIR resolved=$BATCH_ROOT" >&2
  exit 66
fi
readonly INPUT_DIR="$BATCH_ROOT/input"
readonly WORK_DIR="$BATCH_ROOT/work"
readonly REPORTS="$BATCH_ROOT/reports"
readonly ATTEMPTS_DIR="$BATCH_ROOT/attempts"
readonly ROOT_STATE_DIR="$BATCH_ROOT/.root-state"

for p in "$BATCH_ROOT" "$SCRIPT_DIR" "$SCRIPT_DIR/image" "$INPUT_DIR" "$WORK_DIR" "$REPORTS" \
         "$ATTEMPTS_DIR" "$ROOT_STATE_DIR" \
         "$SCRIPT_DIR/compose.yml" "$SCRIPT_DIR/bootstrap.sh" "$SCRIPT_DIR/cleanup.sh" \
         "$SCRIPT_DIR/image/Dockerfile" "$SCRIPT_DIR/image/prepare.sh" "$SCRIPT_DIR/image/runner.sh"; do
  if [ -L "$p" ]; then
    echo "[bootstrap] refusing symlink at $p" >&2
    exit 66
  fi
done
for f in compose.yml bootstrap.sh cleanup.sh image/Dockerfile image/prepare.sh image/runner.sh; do
  if [ ! -f "$SCRIPT_DIR/$f" ]; then
    echo "[bootstrap] required file missing: $SCRIPT_DIR/$f" >&2
    exit 66
  fi
done
for d in "$INPUT_DIR" "$WORK_DIR" "$REPORTS" "$SCRIPT_DIR/image"; do
  if [ ! -d "$d" ]; then echo "[bootstrap] required directory missing: $d" >&2; exit 66; fi
done

verify_frozen_hashes() {
  local i rel expected actual file
  if [ "${#FROZEN_SHA256_FILES[@]}" -ne "${#FROZEN_SHA256_VALUES[@]}" ]; then
    echo "[bootstrap] internal error: hash pin arrays differ in length" >&2
    return 1
  fi
  for ((i = 0; i < ${#FROZEN_SHA256_FILES[@]}; i++)); do
    rel="${FROZEN_SHA256_FILES[$i]}"
    expected="${FROZEN_SHA256_VALUES[$i]}"
    file="$BATCH_ROOT/$rel"
    if [ ! -f "$file" ] || [ -L "$file" ]; then
      echo "[bootstrap] pinned path is not a regular non-symlink file: $rel" >&2
      return 1
    fi
    actual="$(sha256sum -- "$file" | awk '{print $1}')"
    if [ "$actual" != "$expected" ]; then
      echo "[bootstrap] pinned checksum mismatch for $rel: expected=$expected actual=$actual" >&2
      return 1
    fi
    printf '%s  %s\n' "$actual" "$rel"
  done
}
if ! verify_frozen_hashes >/dev/null; then
  echo "[bootstrap] frozen input or control file failed integrity check; no changes made" >&2
  exit 67
fi

batch_resources_present() {
  docker image inspect "$TEST_IMAGE" >/dev/null 2>&1 && return 0
  docker network inspect "$NETWORK" >/dev/null 2>&1 && return 0
  docker ps -a --format '{{.Names}}' | grep -Ex "$PREPARE_NAME|$RUNNER_NAME" && return 0
  [ -n "$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.ID}}')" ] && return 0
  return 1
}

input_entries="$(find "$INPUT_DIR" -mindepth 1 -maxdepth 1 -printf '%y %f\n' | LC_ALL=C sort)"
if [ "$input_entries" != "$(printf 'f SHA256SUMS\nf baseline.bundle\nf candidate.patch')" ]; then
  echo "[bootstrap] unexpected input directory contents; refusing to continue:" >&2
  printf '%s\n' "$input_entries" >&2
  exit 66
fi
context_entries="$(find "$SCRIPT_DIR/image" -mindepth 1 -maxdepth 1 -printf '%y %f\n' | LC_ALL=C sort)"
if [ "$context_entries" != "$(printf 'f Dockerfile\nf prepare.sh\nf runner.sh')" ]; then
  echo "[bootstrap] build context must contain exactly Dockerfile, prepare.sh, runner.sh; found:" >&2
  printf '%s\n' "$context_entries" >&2
  exit 66
fi
work_nonempty=0
if [ -n "$(find "$WORK_DIR" -mindepth 1 -maxdepth 1 -print -quit)" ]; then work_nonempty=1; fi
reports_nonempty=0
if [ -n "$(find "$REPORTS" -mindepth 1 -maxdepth 1 -print -quit)" ]; then reports_nonempty=1; fi

if [ "$MODE" != "resume" ] && { [ "$work_nonempty" -eq 1 ] || [ "$reports_nonempty" -eq 1 ]; }; then
  echo "[bootstrap] work/ or reports/ is not empty; evidence is preserved and nothing was changed." >&2
  echo "[bootstrap] To retry this batch, run: sudo bash $SCRIPT_DIR/bootstrap.sh --resume" >&2
  exit 65
fi

# Do not move evidence away until we know Docker does not still reference it.
if [ "$MODE" = "resume" ] && { [ "$work_nonempty" -eq 1 ] || [ "$reports_nonempty" -eq 1 ]; }; then
  if ! docker info >/dev/null 2>&1; then
    echo "[bootstrap] --resume needs a reachable Docker CLI before archiving; no changes made" >&2
    exit 1
  fi
  if batch_resources_present; then
    echo "[bootstrap] the previous attempt still owns this batch's Docker image/network/containers." >&2
    echo "[bootstrap] Nothing was archived. First run (with evidence in place): sudo bash $SCRIPT_DIR/cleanup.sh" >&2
    echo "[bootstrap] After cleanup succeeds, retry with: sudo bash $SCRIPT_DIR/bootstrap.sh --resume" >&2
    exit 65
  fi
fi

# Lock down root-consumed files before the first root write. work/ and reports/
# stay owned by 1000:1001 because the container entrypoints write there.
chown root:root "$BATCH_ROOT"
chmod 0755 "$BATCH_ROOT"
chown -R root:root "$SCRIPT_DIR"
find "$SCRIPT_DIR" -mindepth 1 -type d -exec chmod 0755 {} +
find "$SCRIPT_DIR" -mindepth 1 -type f -exec chmod 0644 {} +

ARCHIVED_ATTEMPT=""
if [ "$MODE" = "resume" ] && { [ "$work_nonempty" -eq 1 ] || [ "$reports_nonempty" -eq 1 ]; }; then
  if [ -e "$ATTEMPTS_DIR" ] && { [ -L "$ATTEMPTS_DIR" ] || [ ! -d "$ATTEMPTS_DIR" ]; }; then
    echo "[bootstrap] attempts path is not a directory: $ATTEMPTS_DIR" >&2
    exit 66
  fi
  mkdir -p -- "$ATTEMPTS_DIR"
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  attempt_dir="$ATTEMPTS_DIR/$stamp"
  suffix=1
  while [ -e "$attempt_dir" ] || [ -L "$attempt_dir" ]; do
    attempt_dir="$ATTEMPTS_DIR/${stamp}-${suffix}"
    suffix=$((suffix + 1))
  done
  mkdir -- "$attempt_dir"
  mv -- "$WORK_DIR" "$attempt_dir/work"
  mv -- "$REPORTS" "$attempt_dir/reports"
  mkdir -m 0755 -- "$WORK_DIR" "$REPORTS"
  ARCHIVED_ATTEMPT="$attempt_dir"
  echo "[bootstrap] previous attempt archived intact at $ARCHIVED_ATTEMPT"
fi

# Docker CLI state is confined to this batch instead of /root/.docker or /tmp.
if [ -e "$ROOT_STATE_DIR" ]; then
  if [ "$MODE" != "resume" ] || [ -L "$ROOT_STATE_DIR" ] || [ ! -d "$ROOT_STATE_DIR" ] || [ "$(stat -c '%u' "$ROOT_STATE_DIR")" != "0" ]; then
    echo "[bootstrap] unexpected $ROOT_STATE_DIR; refusing to reuse it" >&2
    exit 66
  fi
fi
for state_subdir in "$ROOT_STATE_DIR/docker-config" "$ROOT_STATE_DIR/tmp"; do
  if [ -L "$state_subdir" ] || { [ -e "$state_subdir" ] && { [ ! -d "$state_subdir" ] || [ "$(stat -c '%u' "$state_subdir")" != "0" ]; }; }; then
    echo "[bootstrap] unexpected Docker state path: $state_subdir" >&2
    exit 66
  fi
done
mkdir -p -- "$ROOT_STATE_DIR/docker-config" "$ROOT_STATE_DIR/tmp"
chown -R root:root "$ROOT_STATE_DIR"
chmod 0700 "$ROOT_STATE_DIR" "$ROOT_STATE_DIR/docker-config" "$ROOT_STATE_DIR/tmp"
export DOCKER_CONFIG="$ROOT_STATE_DIR/docker-config"
export TMPDIR="$ROOT_STATE_DIR/tmp"

chown 1000:1001 "$WORK_DIR" "$REPORTS"
chmod 0755 "$WORK_DIR" "$REPORTS"
chown -R root:root "$INPUT_DIR"
chmod 0555 "$INPUT_DIR"
find "$INPUT_DIR" -mindepth 1 -maxdepth 1 -type f -exec chmod 0444 {} +

readonly LOG="$REPORTS/bootstrap.log"
install -o 1000 -g 1001 -m 0644 /dev/null "$LOG"
exec 3>&1
exec >>"$LOG" 2>&1

finish() {
  local rc=$?
  trap - EXIT
  echo "[bootstrap] finish rc=$rc at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [ "$rc" -ne 0 ] && [ ! -e "$REPORTS/bootstrap-result.txt" ]; then
    printf 'result=FAILED\nexit=%s\nfinished_at=%s\n' "$rc" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$REPORTS/bootstrap-result.txt"
    printf '[bootstrap] FAILED rc=%s; inspect %s\n' "$rc" "$LOG" >&3
  fi
  chown -R 1000:1001 "$REPORTS" 2>/dev/null || true
  exit "$rc"
}
trap finish EXIT
trap 'echo "[bootstrap] ERR line $LINENO exit $?" >&2' ERR

note() { echo "[bootstrap] $*"; echo "[bootstrap] $*" >&3; }
PS4='+ bootstrap:${LINENO}: '
set -x

cd "$SCRIPT_DIR"
note "batch $BATCH_ID starting as $(id -un); log=$LOG"
printf 'mode=%s\narchived_attempt=%s\nDOCKER_CONFIG=%s\nTMPDIR=%s\nbuild_proxy_enabled=%s\nprepare_proxy_enabled=%s\n' \
  "$MODE" "${ARCHIVED_ATTEMPT:-}" "$DOCKER_CONFIG" "$TMPDIR" \
  "$([ -n "$BUILD_PROXY" ] && echo 1 || echo 0)" "$([ -n "$PREPARE_PROXY" ] && echo 1 || echo 0)" \
  > "$REPORTS/bootstrap-options.txt"
if [ -n "$ARCHIVED_ATTEMPT" ]; then printf '%s\n' "$ARCHIVED_ATTEMPT" > "$REPORTS/previous-attempt.txt"; fi
if ! verify_frozen_hashes > "$REPORTS/pinned-sha256.txt"; then echo "[bootstrap] pinned hash recheck failed"; exit 67; fi
date -u +%Y-%m-%dT%H:%M:%SZ
printf 'host_bootstrap_script_sha256=%s\n' "$(sha256sum "$SCRIPT_DIR/bootstrap.sh" | awk '{print $1}')"

if ! docker info > "$REPORTS/docker-info.txt" 2>&1; then
  echo "[bootstrap] docker daemon is not reachable"
  tail -n 30 "$REPORTS/docker-info.txt" || true
  exit 1
fi

capture_host_state() {
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
}
capture_host_state > "$REPORTS/host-state-before.txt"

{
  echo "captured_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "id=$(id)"
  echo "hostname=$(hostname)"
  echo "kernel=$(uname -srm)"
  echo "nproc=$(nproc)"
  free -m
  df -Pk / "$WORK_DIR" "$REPORTS" "$(docker info --format '{{.DockerRootDir}}')"
  echo '--- docker version ---'
  docker version 2>&1
  echo '--- docker compose version ---'
  docker compose version 2>&1
  echo '--- docker ps -a ----'
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- docker networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
  echo '--- docker images ---'
  docker image ls --no-trunc --format '{{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.Size}}' | LC_ALL=C sort
  echo '--- docker volumes (count) ---'
  docker volume ls -q | wc -l
} > "$REPORTS/host-before.txt" 2>&1
docker system df > "$REPORTS/docker-df-before.txt" 2>&1 || true

DOCKER_ROOT="$(docker info --format '{{.DockerRootDir}}')"
if ! [[ "$DOCKER_ROOT" =~ ^/.+ ]]; then
  echo "[bootstrap] unexpected DockerRootDir: $DOCKER_ROOT"; exit 1
fi
avail_kb="$(df -Pk "$DOCKER_ROOT" | awk 'NR==2 {print $4}')"
mem_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
echo "resource_precheck: nproc=$(nproc) mem_kb=$mem_kb docker_root=$DOCKER_ROOT docker_root_avail_kb=$avail_kb"
if [ "$(nproc)" -lt 2 ] || [ "${mem_kb:-0}" -lt 4194304 ] || [ "${avail_kb:-0}" -lt 4194304 ]; then
  echo "[bootstrap] host resources below safe minimum (2 CPU, 4 GiB RAM, 4 GiB free Docker root)"
  exit 1
fi

if docker image inspect "$TEST_IMAGE" >/dev/null 2>&1; then
  echo "[bootstrap] pre-existing image tag $TEST_IMAGE; refusing to overwrite it"
  exit 65
fi
if docker network inspect "$NETWORK" >/dev/null 2>&1; then
  echo "[bootstrap] pre-existing network $NETWORK; refusing to reuse it"
  exit 65
fi
all_names="$(docker ps -a --format '{{.Names}}')"
if printf '%s\n' "$all_names" | grep -Ex "$PREPARE_NAME|$RUNNER_NAME"; then
  echo "[bootstrap] one of this batch's container names already exists; refusing to continue"
  exit 65
fi
label_hits="$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.ID}} {{.Names}}')"
if [ -n "$label_hits" ]; then
  echo "[bootstrap] pre-existing containers for compose project $PROJECT:"
  printf '%s\n' "$label_hits"
  exit 65
fi

readonly -a COMPOSE=(docker compose -p "$PROJECT" -f "$SCRIPT_DIR/compose.yml")
if ! "${COMPOSE[@]}" config > "$REPORTS/compose-effective.yml" 2> "$REPORTS/compose-config.stderr"; then
  echo "[bootstrap] docker compose config failed"
  cat "$REPORTS/compose-config.stderr" || true
  exit 1
fi
if ! "${COMPOSE[@]}" config --format json > "$REPORTS/compose-effective.json" 2>> "$REPORTS/compose-config.stderr"; then
  echo "[bootstrap] docker compose config --format json failed"
  cat "$REPORTS/compose-config.stderr" || true
  exit 1
fi
services="$("${COMPOSE[@]}" config --services | LC_ALL=C sort | tr '\n' ' ')"
if [ "$services" != "prepare runner " ]; then
  echo "[bootstrap] unexpected compose services: $services"
  exit 1
fi

# Read-only guard over the generated config: any changed mount, network mode,
# identity, capability or extra host fails before a container is created.
if ! python3 - "$REPORTS/compose-effective.json" "$BATCH_ROOT" "$TEST_IMAGE" "$NETWORK" "$PROJECT" > "$REPORTS/compose-contract.txt" 2>&1 <<'PY'
import json, sys
path, root, image, network, project = sys.argv[1:6]
errors = []
def check(ok, message):
    if not ok: errors.append(message)
def normalize_extra_hosts(value):
    # Compose v2 may render extra_hosts as a dict or a list of host=target.
    if isinstance(value, dict):
        return set(value.items())
    if isinstance(value, list) and all(isinstance(item, str) for item in value):
        result = set()
        for item in value:
            if "=" not in item:
                return None
            host, target = item.split("=", 1)
            result.add((host, target))
        return result
    return None
with open(path, encoding="utf-8") as handle:
    data = json.load(handle)
check(data.get("name") == project, "unexpected project name")
services = data.get("services") or {}
check(set(services) == {"prepare", "runner"}, "unexpected services")
expected_volumes = {
    ("bind", root + "/input", "/input", True),
    ("bind", root + "/work", "/work", False),
    ("bind", root + "/reports", "/reports", False),
}
for name in ("prepare", "runner"):
    svc = services.get(name) or {}
    check(svc.get("image") == image, name + ": unexpected image")
    check(svc.get("user") == "1000:1001", name + ": user is not 1000:1001")
    check(svc.get("read_only") is True, name + ": root filesystem is writable")
    check(not svc.get("privileged"), name + ": privileged")
    check(svc.get("cap_drop") == ["ALL"], name + ": cap_drop is not ALL")
    check(not svc.get("cap_add"), name + ": cap_add is present")
    check(svc.get("security_opt") == ["no-new-privileges:true"], name + ": no-new-privileges missing")
    check(not svc.get("ports"), name + ": publishes ports")
    check(not svc.get("devices"), name + ": maps devices")
    check(not svc.get("volumes_from"), name + ": uses volumes_from")
    for unsafe in ("pid", "ipc", "uts", "userns_mode"):
        check(not svc.get(unsafe), name + ": unexpected " + unsafe)
    actual = set()
    for volume in svc.get("volumes") or []:
        if isinstance(volume, dict):
            actual.add((volume.get("type"), volume.get("source"), volume.get("target"), bool(volume.get("read_only"))))
    check(actual == expected_volumes, name + ": unexpected bind mount set")
    env = svc.get("environment") or {}
    if isinstance(env, dict):
        check(not any(str(k).lower() in {"http_proxy", "https_proxy", "all_proxy"} for k in env), name + ": baked proxy variable")
    if name == "runner":
        check(svc.get("network_mode") == "none", "runner: network_mode is not none")
        check(not svc.get("networks"), "runner: attached to a network")
        check(not svc.get("extra_hosts"), "runner: extra_hosts present")
    else:
        check(set((svc.get("networks") or {}).keys()) == {"ci-net"}, "prepare: unexpected network attachment")
        check(normalize_extra_hosts(svc.get("extra_hosts")) == {("host.docker.internal", "host-gateway")}, "prepare: unexpected extra_hosts")
networks = data.get("networks") or {}
check(set(networks) == {"ci-net"}, "unexpected top-level networks")
check((networks.get("ci-net") or {}).get("name") == network, "unexpected network name")
check((networks.get("ci-net") or {}).get("driver") == "bridge", "unexpected network driver")
if errors:
    print("compose_contract=FAIL")
    for item in errors: print(" - " + item)
    sys.exit(1)
print("compose_contract=OK services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net")
print("mounts=input:/input:ro,work:/work:rw,reports:/reports:rw; no docker socket or extra host paths")
PY
then
  echo "[bootstrap] compose/mount contract check failed:"
  cat "$REPORTS/compose-contract.txt" || true
  exit 1
fi

if ! ( cd "$INPUT_DIR" && sha256sum -c SHA256SUMS ) > "$REPORTS/preflight-input-sha256.txt" 2>&1; then
  echo "[bootstrap] input checksum verification failed"
  cat "$REPORTS/preflight-input-sha256.txt" || true
  exit 1
fi
stat -c '%n mode=%a owner=%u:%g size=%s' "$INPUT_DIR" "$INPUT_DIR"/* "$SCRIPT_DIR/image"/* > "$REPORTS/preflight-paths.txt"

BASE_USED=""
BASE_ORIGIN=""
base_candidates=("$BASE_A" "$BASE_B")
base_labels=(daocloud 1ms)
# Reuse only an already-local image pinned by the same digest; this avoids a
# registry round-trip without weakening provenance.
for i in 0 1; do
  if docker image inspect "${base_candidates[$i]}" > "$REPORTS/base-local-${base_labels[$i]}.json" 2>/dev/null; then
    BASE_USED="${base_candidates[$i]}"
    BASE_ORIGIN="local-${base_labels[$i]}"
    echo "[bootstrap] reusing already-local pinned base ${base_labels[$i]}"
    break
  fi
done
if [ -z "$BASE_USED" ]; then
  for i in 0 1; do
    echo "[bootstrap] pulling base candidate ${base_labels[$i]}: ${base_candidates[$i]}"
    if docker pull "${base_candidates[$i]}" > "$REPORTS/pull-${base_labels[$i]}.log" 2>&1; then
      BASE_USED="${base_candidates[$i]}"
      BASE_ORIGIN="pull-${base_labels[$i]}"
      break
    fi
    echo "[bootstrap] pull candidate ${base_labels[$i]} failed; see pull-${base_labels[$i]}.log"
  done
fi
if [ -z "$BASE_USED" ]; then
  echo "[bootstrap] could not pull the pinned Ubuntu base from either mirror"
  exit 1
fi
base_digests="$(docker image inspect --format '{{json .RepoDigests}}' "$BASE_USED")"
if ! printf '%s\n' "$base_digests" | grep -Fq "@${BASE_INDEX_SHA256}"; then
  echo "[bootstrap] selected base has an unexpected digest; refusing to build: $base_digests"
  exit 1
fi
printf 'base_used=%s\nbase_origin=%s\nexpected_digest=%s\n' "$BASE_USED" "$BASE_ORIGIN" "$BASE_INDEX_SHA256" > "$REPORTS/base-image-used.txt"
docker image inspect "$BASE_USED" > "$REPORTS/base-image-inspect.json" 2>&1
docker image inspect "$BASE_USED" --format 'id={{.Id}}
repo_digests={{json .RepoDigests}}
os={{.Os}}
architecture={{.Architecture}}
created={{.Created}}' > "$REPORTS/base-image-info.txt" 2>&1

note "building dedicated image $TEST_IMAGE from pinned Ubuntu 24.04"
if ! DOCKER_BUILDKIT=1 docker build --progress=plain \
    "${BUILD_PROXY_ARGS[@]}" \
    --build-arg "BASE_IMAGE=$BASE_USED" \
    --label "org.dshhub.linux-ci.batch=$BATCH_ID" \
    --tag "$TEST_IMAGE" "$SCRIPT_DIR/image" > "$REPORTS/build.log" 2>&1; then
  echo "[bootstrap] docker build failed; tail of build.log:"
  tail -n 80 "$REPORTS/build.log" || true
  exit 1
fi
docker image inspect "$TEST_IMAGE" > "$REPORTS/test-image-inspect.json"
docker image inspect "$TEST_IMAGE" --format 'id={{.Id}}
created={{.Created}}
os={{.Os}}
architecture={{.Architecture}}
user={{.Config.User}}
image_repo_digests={{json .RepoDigests}}' > "$REPORTS/test-image-info.txt"
docker image ls --digests --filter "reference=$TEST_IMAGE" > "$REPORTS/test-image-ls.txt"

preflight_script='
set -euo pipefail
echo "whoami=$(id -un)"
id
. /etc/os-release
echo "PRETTY_NAME=$PRETTY_NAME VERSION_ID=$VERSION_ID ID=$ID VERSION_CODENAME=$VERSION_CODENAME"
echo "arch=$(dpkg --print-architecture) kernel=$(uname -srm)"
echo "node=$(node --version)"
echo "pnpm=$(pnpm --version)"
echo "git=$(git --version)"
echo "bash=$(bash --version | sed -n "1p")"
echo "jq=$(jq --version)"
echo "python3=$(python3 --version)"
echo "gcc=$(g++ --version | sed -n "1p")"
echo "pwd=$(pwd) HOME=$HOME"
echo "path=$PATH"
stat -c "ci_script=%n mode=%a owner=%u:%g" /opt/ci/prepare.sh /opt/ci/runner.sh
grep -E "^(Uid|Gid|CapEff|CapPrm|NoNewPrivs|Seccomp):" /proc/self/status
'
if ! docker run --rm --network none --read-only --cap-drop ALL \
    --security-opt no-new-privileges:true --user 1000:1001 --pids-limit 128 \
    --memory 512m --cpus 1 --tmpfs /tmp:rw,size=16m,mode=1777 \
    "$TEST_IMAGE" /bin/bash -c "$preflight_script" > "$REPORTS/image-preflight.txt" 2>&1; then
  echo "[bootstrap] image preflight failed:"
  cat "$REPORTS/image-preflight.txt" || true
  exit 1
fi

note "starting one-time prepare container (network-enabled only for frozen dependency install)"
set +e
"${COMPOSE[@]}" run --rm -T --no-deps "${PREPARE_PROXY_ARGS[@]}" prepare < /dev/null
prepare_rc=$?
set -e
printf 'prepare_rc=%s\n' "$prepare_rc" > "$REPORTS/prepare-rc.txt"
if [ "$prepare_rc" -ne 0 ]; then
  echo "[bootstrap] prepare container failed rc=$prepare_rc; runner will NOT be started"
  exit "$prepare_rc"
fi
if [ ! -s "$WORK_DIR/prepare.ok" ]; then
  echo "[bootstrap] prepare returned 0 but /work/prepare.ok is missing"
  exit 1
fi
if ! awk -F '\t' 'NR>1 && $2!=0 {bad=1} END {exit(bad ? 1 : 0)}' "$REPORTS/prepare-results.tsv"; then
  echo "[bootstrap] prepare-results.tsv contains a non-zero step"
  cat "$REPORTS/prepare-results.tsv" || true
  exit 1
fi
prepare_containers="$("${COMPOSE[@]}" ps -aq --all 2>/dev/null || true)"
echo "prepare_phase_all_project_container_ids=$prepare_containers"
if docker network inspect "$NETWORK" > "$REPORTS/prepare-network-inspect.json" 2>&1; then
  echo "[bootstrap] dedicated network exists after prepare"
fi

note "starting offline serial runner container"
if ! "${COMPOSE[@]}" up -d --no-build --no-deps runner > "$REPORTS/compose-up-runner.txt" 2>&1; then
  echo "[bootstrap] compose up runner failed:"
  cat "$REPORTS/compose-up-runner.txt" || true
  exit 1
fi
for i in $(seq 1 60); do
  if [ -s "$WORK_DIR/runner.ready" ]; then break; fi
  if [ "$i" -eq 60 ]; then
    echo "[bootstrap] runner did not become ready within 60s"
    "${COMPOSE[@]}" logs --no-color --tail 100 runner || true
    exit 1
  fi
  sleep 1
done
RUNNER_CID="$("${COMPOSE[@]}" ps -q runner)"
if [ -z "$RUNNER_CID" ]; then echo "[bootstrap] could not resolve runner container id"; exit 1; fi
printf '%s\n' "$RUNNER_CID" > "$REPORTS/runner-container-id.txt"
if [ "$(docker inspect -f '{{.State.Status}}' "$RUNNER_CID")" != "running" ]; then
  echo "[bootstrap] runner container is not running"
  docker inspect -f '{{json .State}}' "$RUNNER_CID" || true
  "${COMPOSE[@]}" logs --no-color --tail 100 runner || true
  exit 1
fi
docker inspect "$RUNNER_CID" > "$REPORTS/runner-container-inspect.json"
{
  echo "id={{.Id}}"
  echo "name={{.Name}}"
  echo "status={{.State.Status}}"
  echo "user={{.Config.User}}"
  echo "image={{.Image}}"
  echo "network_mode={{.HostConfig.NetworkMode}}"
  echo "readonly_rootfs={{.HostConfig.ReadonlyRootfs}}"
  echo "cap_drop={{json .HostConfig.CapDrop}}"
  echo "security_opt={{json .HostConfig.SecurityOpt}}"
  echo "privileged={{.HostConfig.Privileged}}"
  echo "pids_limit={{.HostConfig.PidsLimit}}"
  echo "memory={{.HostConfig.Memory}}"
  echo "memory_swap={{.HostConfig.MemorySwap}}"
  echo "nano_cpus={{.HostConfig.NanoCpus}}"
  echo "restart_policy={{json .HostConfig.RestartPolicy}}"
  echo "binds={{json .HostConfig.Binds}}"
  echo "port_bindings={{json .HostConfig.PortBindings}}"
  echo "published_ports={{json .NetworkSettings.Ports}}"
  echo "devices={{json .HostConfig.Devices}}"
  echo "userns_mode={{.HostConfig.UsernsMode}}"
  echo "privileged_mode={{.HostConfig.Privileged}}"
} > "$REPORTS/runner-isolation.txt" 2>&1

{
  echo "result=READY"
  echo "batch=$BATCH_ID"
  echo "finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "base_image=$BASE_USED"
  echo "test_image=$TEST_IMAGE"
  echo "test_image_id=$(docker image inspect -f '{{.Id}}' "$TEST_IMAGE")"
  echo "runner_container_id=$RUNNER_CID"
  echo "project=$PROJECT"
  echo "network=$NETWORK"
} > "$REPORTS/bootstrap-result.txt"
note "BOOTSTRAP_READY batch=$BATCH_ID runner=$RUNNER_NAME ready=$WORK_DIR/runner.ready"
