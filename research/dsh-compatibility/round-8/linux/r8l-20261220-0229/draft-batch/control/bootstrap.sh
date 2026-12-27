#!/usr/bin/env bash
# Root-only bootstrap for DSH Plugin Hub Round 8 Linux batch r8l-20261220-0229.
# DRAFT — NOT deployed, NOT executed in L2. Refuses to run while manifest is DRAFT or pins missing.
set -Eeuo pipefail
umask 022

readonly BATCH_ID="r8l-20261220-0229"
readonly EXPECTED_ROOT="/vol1/1000/Projects/dsh-plugin-hub/linux-ci/${BATCH_ID}"
readonly PROJECT="dshhub-linux-ci-${BATCH_ID}"
readonly TEST_IMAGE="dshhub-linux-ci:${BATCH_ID}"
readonly NETWORK="dshhub-linux-ci-${BATCH_ID}-net"
readonly PREPARE_NAME="dshhub-linux-ci-${BATCH_ID}-prepare"
readonly RUNNER_NAME="dshhub-linux-ci-${BATCH_ID}-runner"
readonly BASE_INDEX_SHA256="sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18"
readonly BASE_A="docker.m.daocloud.io/library/ubuntu@${BASE_INDEX_SHA256}"
readonly BASE_B="docker.1ms.run/library/ubuntu@${BASE_INDEX_SHA256}"

RESUME=0
PROXY_ALL=""
BUILD_PROXY=""
PREPARE_PROXY=""

usage() {
  cat <<'EOF'
Usage: sudo bash control/bootstrap.sh [--resume] [--proxy URL | --build-proxy URL --prepare-proxy URL]

Exit codes:
  64  invalid arguments or DRAFT/unfrozen manifest
  65  non-empty work/reports without --resume, or existing batch Docker resources
  66  unexpected path or symlink layout
  67  manifest / pin / SHA-256 verification failure
  77  must run as root (uid 0)
  78  missing docker / compose / python3
EOF
}

validate_proxy_url() {
  local u="$1"
  python3 - "$u" <<'PY'
import sys, urllib.parse
u = sys.argv[1]
p = urllib.parse.urlsplit(u)
if p.scheme != "http" or not p.hostname or p.port is None or not (1 <= p.port <= 65535):
    raise SystemExit(1)
if p.username or p.password or p.path not in ("", "/") or p.query or p.fragment:
    raise SystemExit(1)
PY
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --resume) RESUME=1; shift ;;
    --proxy)
      [ "$#" -ge 2 ] || { echo "[bootstrap] --proxy requires URL" >&2; exit 64; }
      PROXY_ALL="$2"; shift 2 ;;
    --build-proxy)
      [ "$#" -ge 2 ] || { echo "[bootstrap] --build-proxy requires URL" >&2; exit 64; }
      BUILD_PROXY="$2"; shift 2 ;;
    --prepare-proxy)
      [ "$#" -ge 2 ] || { echo "[bootstrap] --prepare-proxy requires URL" >&2; exit 64; }
      PREPARE_PROXY="$2"; shift 2 ;;
    *) echo "[bootstrap] unknown arg: $1" >&2; exit 64 ;;
  esac
done

if [ -n "$PROXY_ALL" ] && { [ -n "$BUILD_PROXY" ] || [ -n "$PREPARE_PROXY" ]; }; then
  echo "[bootstrap] cannot mix --proxy with --build-proxy/--prepare-proxy" >&2
  exit 64
fi
if [ -n "$PROXY_ALL" ]; then
  BUILD_PROXY="$PROXY_ALL"
  PREPARE_PROXY="$PROXY_ALL"
fi
for pu in "$BUILD_PROXY" "$PREPARE_PROXY"; do
  if [ -n "$pu" ] && ! validate_proxy_url "$pu"; then
    echo "[bootstrap] invalid proxy URL (must be http://host:port without credentials/path/query)" >&2
    exit 64
  fi
done

if [ "$(id -u)" -ne 0 ]; then
  echo "[bootstrap] must run as root (use sudo); current uid=$(id -u)" >&2
  exit 77
fi
for cmd in docker python3; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "[bootstrap] missing required command: $cmd" >&2; exit 78; }
done
docker compose version >/dev/null 2>&1 || { echo "[bootstrap] docker compose unavailable" >&2; exit 78; }

readonly SCRIPT_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly BATCH_ROOT="$(realpath -e -- "$SCRIPT_DIR/..")"
if [ "$BATCH_ROOT" != "$EXPECTED_ROOT" ] || [ "$SCRIPT_DIR" != "$EXPECTED_ROOT/control" ]; then
  echo "[bootstrap] refusing unexpected path: script=$SCRIPT_DIR resolved=$BATCH_ROOT" >&2
  exit 66
fi

# Require frozen manifest.json (explicitly reject draft or missing selected runtime pins)
readonly MANIFEST="$SCRIPT_DIR/manifest.json"
if [ ! -f "$MANIFEST" ] || [ -L "$MANIFEST" ]; then
  echo "[bootstrap] missing or symlinked frozen manifest: $MANIFEST (draft manifest cannot launch)" >&2
  exit 64
fi

# Parse frozen manifest and refuse any null/TBD fields
readarray -t M_VALS < <(python3 - "$MANIFEST" <<'PY'
import json, sys
m = json.loads(open(sys.argv[1], encoding="utf-8").read())
if m.get("status") != "FROZEN_FOR_L3":
    raise SystemExit(f"manifest status must be FROZEN_FOR_L3, got {m.get('status')!r}")
rt = m.get("selected_runtime") or {}
req = ["node_version", "node_linux_x64_sha256", "pnpm_version", "pnpm_tarball_url", "pnpm_sha512_sri", "rc3_dsh_integrity", "rc4_dsh_integrity"]
for k in req:
    v = rt.get(k)
    if not v or not isinstance(v, str) or "TBD" in v:
        raise SystemExit(f"missing or unconfirmed selected_runtime.{k}: {v!r}")
for k in req:
    print(rt[k])
PY
) || { echo "[bootstrap] manifest validation failed" >&2; exit 64; }

readonly NODE_VERSION="${M_VALS[0]}"
readonly NODE_SHA256="${M_VALS[1]}"
readonly PNPM_VERSION="${M_VALS[2]}"
readonly PNPM_TARBALL_URL="${M_VALS[3]}"
readonly PNPM_SHA512_SRI="${M_VALS[4]}"
readonly RC3_DSH_INTEGRITY="${M_VALS[5]}"
readonly RC4_DSH_INTEGRITY="${M_VALS[6]}"

readonly WORK_DIR="$BATCH_ROOT/work"
readonly REPORTS="$BATCH_ROOT/reports"
readonly INPUT_DIR="$BATCH_ROOT/input"
for d in "$WORK_DIR" "$REPORTS" "$INPUT_DIR"; do
  [ -d "$d" ] && [ ! -L "$d" ] || { echo "[bootstrap] invalid directory $d" >&2; exit 66; }
done

# Non-empty check / resume handling
check_existing_docker() {
  if docker image inspect "$TEST_IMAGE" >/dev/null 2>&1 || \
     docker network inspect "$NETWORK" >/dev/null 2>&1 || \
     [ -n "$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")" ] || \
     [ -n "$(docker ps -a --format '{{.Names}}' | grep -Ex "$PREPARE_NAME|$RUNNER_NAME" || true)" ]; then
    return 0
  fi
  return 1
}

work_nonempty=0
[ -n "$(find "$WORK_DIR" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null || true)" ] && work_nonempty=1
rep_nonempty=0
[ -n "$(find "$REPORTS" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null || true)" ] && rep_nonempty=1

if [ "$RESUME" -eq 0 ] && { [ "$work_nonempty" -eq 1 ] || [ "$rep_nonempty" -eq 1 ]; }; then
  echo "[bootstrap] work/ or reports/ non-empty without --resume; exiting 65" >&2
  exit 65
fi
if [ "$RESUME" -eq 1 ]; then
  docker info >/dev/null 2>&1 || { echo "[bootstrap] docker daemon unreachable" >&2; exit 1; }
  if check_existing_docker; then
    echo "[bootstrap] batch Docker resources still exist; run cleanup.sh first" >&2
    exit 65
  fi
  if [ "$work_nonempty" -eq 1 ] || [ "$rep_nonempty" -eq 1 ]; then
    ts="$(date -u +%Y%m%dT%H%M%SZ)"
    att="$BATCH_ROOT/attempts/$ts"
    n=1
    while [ -e "$att" ]; do att="$BATCH_ROOT/attempts/${ts}-${n}"; n=$((n+1)); done
    mkdir -p "$att"
    mv "$WORK_DIR" "$att/work"
    mv "$REPORTS" "$att/reports"
    mkdir -p "$WORK_DIR" "$REPORTS"
    printf 'previous_attempt=%s\n' "$att" > "$REPORTS/previous-attempt.txt"
  fi
else
  if check_existing_docker; then
    echo "[bootstrap] batch Docker resources already exist; refusing fresh start" >&2
    exit 65
  fi
fi

# Verify all files declared in manifest before any writes
python3 - "$BATCH_ROOT" "$MANIFEST" <<'PY'
import hashlib, json, sys
from pathlib import Path
root = Path(sys.argv[1])
m = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
for f in m.get("files") or []:
    p = root / f["path"]
    if not p.is_file() or p.is_symlink():
        raise SystemExit(f"missing or symlink: {f['path']}")
    b = p.read_bytes()
    h = hashlib.sha256(b).hexdigest()
    if len(b) != f["bytes"] or h != f["sha256"]:
        raise SystemExit(f"hash mismatch: {f['path']}")
print(f"MANIFEST_FILES_OK count={len(m.get('files') or [])}")
PY

export DOCKER_CONFIG="$BATCH_ROOT/.root-state/docker-config"
export TMPDIR="$BATCH_ROOT/.root-state/tmp"
mkdir -p "$DOCKER_CONFIG" "$TMPDIR"
chmod 0700 "$BATCH_ROOT/.root-state" "$DOCKER_CONFIG" "$TMPDIR"

chown -R 1000:1001 "$WORK_DIR" "$REPORTS"
find "$INPUT_DIR" -type d -exec chmod 0555 {} +
find "$INPUT_DIR" -type f -exec chmod 0444 {} +

readonly LOG="$REPORTS/bootstrap.log"
touch "$LOG"
exec 3>&1
exec >>"$LOG" 2>&1
finish() {
  local rc=$?
  trap - EXIT
  if [ "$rc" -eq 0 ]; then
    echo "READY" > "$REPORTS/bootstrap-result.txt"
  else
    echo "FAILED exit=$rc" > "$REPORTS/bootstrap-result.txt"
  fi
  chown -R 1000:1001 "$REPORTS" 2>/dev/null || true
  printf '[bootstrap] RESULT exit=%s log=%s\n' "$rc" "$LOG" >&3
  exit "$rc"
}
trap finish EXIT

printf 'build_proxy_enabled=%s\nprepare_proxy_enabled=%s\n' \
  "$([ -n "$BUILD_PROXY" ] && echo true || echo false)" \
  "$([ -n "$PREPARE_PROXY" ] && echo true || echo false)" > "$REPORTS/bootstrap-options.txt"

# Capture host Docker baseline before changes
{
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
} > "$REPORTS/host-state-before.txt"

# Render and validate effective Compose JSON contract
readonly -a COMPOSE=(docker compose -p "$PROJECT" -f "$SCRIPT_DIR/compose.yml")
"${COMPOSE[@]}" config --format json > "$REPORTS/compose-effective.json"
python3 "$SCRIPT_DIR/check-contract.py" --compose-json "$REPORTS/compose-effective.json"

# Reuse local base image digest if present; otherwise pull pinned digest
BASE_USED=""
for cand in "$BASE_A" "$BASE_B"; do
  if docker image inspect "$cand" >/dev/null 2>&1; then
    BASE_USED="$cand"
    break
  fi
done
if [ -z "$BASE_USED" ]; then
  if docker pull "$BASE_A" > "$REPORTS/pull-daocloud.log" 2>&1; then
    BASE_USED="$BASE_A"
  elif docker pull "$BASE_B" > "$REPORTS/pull-1ms.log" 2>&1; then
    BASE_USED="$BASE_B"
  else
    echo "[bootstrap] failed to pull pinned base image digest from both mirrors" >&2
    exit 1
  fi
fi

# Build dedicated image with BuildKit built-in frontend
BUILD_ARGS=(
  --build-arg "BASE_IMAGE=$BASE_USED"
  --build-arg "NODE_VERSION=$NODE_VERSION"
  --build-arg "NODE_SHA256=$NODE_SHA256"
  --build-arg "PNPM_VERSION=$PNPM_VERSION"
  --build-arg "PNPM_TARBALL_URL=$PNPM_TARBALL_URL"
  --build-arg "PNPM_SHA512_SRI=$PNPM_SHA512_SRI"
  -t "$TEST_IMAGE"
)
if [ -n "$BUILD_PROXY" ]; then
  BUILD_ARGS+=(
    --add-host "host.docker.internal:host-gateway"
    --build-arg "http_proxy=$BUILD_PROXY"
    --build-arg "https_proxy=$BUILD_PROXY"
    --build-arg "HTTP_PROXY=$BUILD_PROXY"
    --build-arg "HTTPS_PROXY=$BUILD_PROXY"
    --build-arg "no_proxy=localhost,127.0.0.1,::1"
    --build-arg "NO_PROXY=localhost,127.0.0.1,::1"
  )
fi
DOCKER_BUILDKIT=1 docker build "${BUILD_ARGS[@]}" "$SCRIPT_DIR/image" > "$REPORTS/build.log" 2>&1

# Run one-time prepare container
PREP_ENV=(
  -e "R8L_NODE_VERSION=$NODE_VERSION"
  -e "R8L_PNPM_VERSION=$PNPM_VERSION"
  -e "R8L_RC3_DSH_INTEGRITY=$RC3_DSH_INTEGRITY"
  -e "R8L_RC4_DSH_INTEGRITY=$RC4_DSH_INTEGRITY"
)
if [ -n "$PREPARE_PROXY" ]; then
  PREP_ENV+=(
    -e "http_proxy=$PREPARE_PROXY"
    -e "https_proxy=$PREPARE_PROXY"
    -e "HTTP_PROXY=$PREPARE_PROXY"
    -e "HTTPS_PROXY=$PREPARE_PROXY"
    -e "no_proxy=localhost,127.0.0.1,::1"
    -e "NO_PROXY=localhost,127.0.0.1,::1"
  )
fi
"${COMPOSE[@]}" run --rm --name "$PREPARE_NAME" "${PREP_ENV[@]}" prepare > "$REPORTS/prepare.log" 2>&1
test -f "$WORK_DIR/prepare.ok"
echo "[bootstrap] READY batch=$BATCH_ID"
