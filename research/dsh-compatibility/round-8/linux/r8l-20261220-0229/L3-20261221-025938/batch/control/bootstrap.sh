#!/usr/bin/env bash
# Root-only bootstrap for DSH Plugin Hub Round 8 Linux batch r8l-20261220-0229.
# L3-A FINALIZED — NOT executed in L3-A. Runs only after explicit L3-B authorization.
# No proxy, no automatic mirror switching, no automatic retry.
set -Eeuo pipefail
umask 022

readonly BATCH_ID="r8l-20261220-0229"
readonly EXPECTED_ROOT="/vol1/1000/Projects/dsh-plugin-hub/linux-ci/${BATCH_ID}"
readonly PROJECT="dshhub-linux-ci-${BATCH_ID}"
readonly TEST_IMAGE="dshhub-linux-ci:${BATCH_ID}"
readonly NETWORK="dshhub-linux-ci-${BATCH_ID}-net"
readonly PREPARE_NAME="dshhub-linux-ci-${BATCH_ID}-prepare"
readonly RUNNER_NAME="dshhub-linux-ci-${BATCH_ID}-runner"

RESUME=0

usage() {
  cat <<'EOF'
Usage: sudo bash control/bootstrap.sh [--resume]

Note: Round 8 L3-B uses strict no-proxy, single approved base image source,
      and zero automatic mirror switching or retries.
      (Compose resource limits do NOT cap `docker build`; review host memory first.)

Exit codes:
  64  invalid arguments or non-frozen manifest
  65  non-empty work/reports without --resume, or existing batch Docker resources
  66  unexpected path or symlink layout
  67  manifest / file-set / pin / SHA-256 verification failure
  77  must run as root (uid 0)
  78  missing docker / compose / python3
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --resume) RESUME=1; shift ;;
    *) echo "[bootstrap] unknown or disallowed arg (no proxy flags in r8l): $1" >&2; exit 64 ;;
  esac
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

readonly MANIFEST="$SCRIPT_DIR/manifest.json"
readonly MANIFEST_SHA_FILE="$SCRIPT_DIR/manifest.sha256"
readonly CHECKER="$SCRIPT_DIR/check-contract.py"
for p in "$MANIFEST" "$CHECKER"; do
  if [ ! -f "$p" ] || [ -L "$p" ]; then
    echo "[bootstrap] missing or symlinked required control file: $p" >&2
    exit 64
  fi
done

# Optional external trust anchor check if caller supplies R8L_MANIFEST_SHA256
if [ -n "${R8L_MANIFEST_SHA256:-}" ]; then
  got_msha="$(sha256sum "$MANIFEST" | awk '{print $1}')"
  if [ "$got_msha" != "$R8L_MANIFEST_SHA256" ]; then
    echo "[bootstrap] manifest SHA-256 anchor mismatch: got=$got_msha exp=$R8L_MANIFEST_SHA256" >&2
    exit 67
  fi
elif [ -f "$MANIFEST_SHA_FILE" ] && [ ! -L "$MANIFEST_SHA_FILE" ]; then
  exp_msha="$(awk '{print $1}' "$MANIFEST_SHA_FILE")"
  got_msha="$(sha256sum "$MANIFEST" | awk '{print $1}')"
  if [ "$got_msha" != "$exp_msha" ]; then
    echo "[bootstrap] manifest SHA-256 mismatch vs manifest.sha256: got=$got_msha exp=$exp_msha" >&2
    exit 67
  fi
fi

# Strict full manifest validation (non-empty files[], exact set, hashes, no symlinks/traversal)
if ! python3 "$CHECKER" --manifest "$BATCH_ROOT" "$MANIFEST"; then
  echo "[bootstrap] frozen manifest validation failed; aborting before any Docker or permission changes" >&2
  exit 67
fi

# Parse runtime pins directly into variable (never use readarray < <(...) which hides exit codes)
RUNTIME_RAW=""
if ! RUNTIME_RAW="$(python3 "$CHECKER" --emit-runtime "$MANIFEST")"; then
  echo "[bootstrap] failed to emit runtime pins from manifest; aborting" >&2
  exit 64
fi
declare -A RT=()
while IFS='=' read -r k v; do
  [ -n "$k" ] || continue
  RT["$k"]="$v"
done <<< "$RUNTIME_RAW"

for req_k in BASE_IMAGE_REF BASE_IMAGE_DIGEST NODE_VERSION NODE_SHA256 PNPM_VERSION PNPM_TARBALL_URL PNPM_SHA512_SRI \
  RC3_DSH_INTEGRITY RC4_DSH_INTEGRITY CORDIS_421_INTEGRITY \
  RC3_APP_BOOT_INTEGRITY RC4_APP_BOOT_INTEGRITY RC3_WEB_APP_INTEGRITY RC4_WEB_APP_INTEGRITY \
  RC3_SKILL_FS_INTEGRITY RC4_SKILL_FS_INTEGRITY RC3_SUBPROCESS_LOCAL_INTEGRITY RC4_SUBPROCESS_LOCAL_INTEGRITY; do
  if [ -z "${RT[$req_k]:-}" ]; then
    echo "[bootstrap] missing runtime pin key: $req_k" >&2
    exit 64
  fi
done

readonly WORK_DIR="$BATCH_ROOT/work"
readonly REPORTS="$BATCH_ROOT/reports"
readonly INPUT_DIR="$BATCH_ROOT/input"
readonly JOBS_DIR="$BATCH_ROOT/jobs"
for d in "$WORK_DIR" "$REPORTS" "$INPUT_DIR" "$JOBS_DIR"; do
  [ -d "$d" ] && [ ! -L "$d" ] || { echo "[bootstrap] invalid directory $d" >&2; exit 66; }
done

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

{
  echo "batch=$BATCH_ID"
  echo "started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "proxy_enabled=false"
  echo "auto_mirror_switch=false"
  echo "node=${RT[NODE_VERSION]}"
  echo "pnpm=${RT[PNPM_VERSION]}"
  echo "base_image_ref=${RT[BASE_IMAGE_REF]}"
  echo "base_image_digest=${RT[BASE_IMAGE_DIGEST]}"
} > "$REPORTS/bootstrap-options.txt"

{
  docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Ports}}' | LC_ALL=C sort
  echo '--- networks ---'
  docker network ls --no-trunc --format '{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}' | LC_ALL=C sort
} > "$REPORTS/host-state-before.txt"

# Validate effective Compose JSON contract before any pull/build/run
readonly -a COMPOSE=(docker compose -p "$PROJECT" -f "$SCRIPT_DIR/compose.yml")
"${COMPOSE[@]}" config --format json > "$REPORTS/compose-effective.json"
python3 "$CHECKER" --compose-json "$REPORTS/compose-effective.json"

# Single approved base image source ONLY — ZERO automatic fallback / mirror switching!
BASE_REF="${RT[BASE_IMAGE_REF]}"
BASE_DIGEST="${RT[BASE_IMAGE_DIGEST]}"
if docker image inspect "$BASE_REF" >/dev/null 2>&1; then
  echo "[bootstrap] reusing local approved base image: $BASE_REF"
else
  echo "[bootstrap] pulling single approved base image (no fallback): $BASE_REF"
  docker pull "$BASE_REF" > "$REPORTS/pull-base.log" 2>&1
fi
got_digests="$(docker image inspect "$BASE_REF" --format '{{json .RepoDigests}}')"
if ! printf '%s' "$got_digests" | grep -Fq "$BASE_DIGEST"; then
  echo "[bootstrap] base image digest mismatch: got=$got_digests exp=$BASE_DIGEST" >&2
  exit 67
fi

# Note: Compose CPU/memory limits do NOT apply to `docker build`.
DOCKER_BUILDKIT=1 docker build \
  --build-arg "BASE_IMAGE=${BASE_REF}" \
  --build-arg "NODE_VERSION=${RT[NODE_VERSION]}" \
  --build-arg "NODE_SHA256=${RT[NODE_SHA256]}" \
  --build-arg "PNPM_VERSION=${RT[PNPM_VERSION]}" \
  --build-arg "PNPM_TARBALL_URL=${RT[PNPM_TARBALL_URL]}" \
  --build-arg "PNPM_SHA512_SRI=${RT[PNPM_SHA512_SRI]}" \
  -t "$TEST_IMAGE" \
  "$SCRIPT_DIR/image" > "$REPORTS/build.log" 2>&1

# Run one-time prepare container (non-root 1000:1001, separate from offline runner)
"${COMPOSE[@]}" run --rm --name "$PREPARE_NAME" \
  -e "R8L_NODE_VERSION=${RT[NODE_VERSION]}" \
  -e "R8L_PNPM_VERSION=${RT[PNPM_VERSION]}" \
  -e "R8L_RC3_DSH_INTEGRITY=${RT[RC3_DSH_INTEGRITY]}" \
  -e "R8L_RC4_DSH_INTEGRITY=${RT[RC4_DSH_INTEGRITY]}" \
  -e "R8L_CORDIS_421_INTEGRITY=${RT[CORDIS_421_INTEGRITY]}" \
  -e "R8L_RC3_APP_BOOT_INTEGRITY=${RT[RC3_APP_BOOT_INTEGRITY]}" \
  -e "R8L_RC4_APP_BOOT_INTEGRITY=${RT[RC4_APP_BOOT_INTEGRITY]}" \
  -e "R8L_RC3_WEB_APP_INTEGRITY=${RT[RC3_WEB_APP_INTEGRITY]}" \
  -e "R8L_RC4_WEB_APP_INTEGRITY=${RT[RC4_WEB_APP_INTEGRITY]}" \
  -e "R8L_RC3_SKILL_FS_INTEGRITY=${RT[RC3_SKILL_FS_INTEGRITY]}" \
  -e "R8L_RC4_SKILL_FS_INTEGRITY=${RT[RC4_SKILL_FS_INTEGRITY]}" \
  -e "R8L_RC3_SUBPROCESS_LOCAL_INTEGRITY=${RT[RC3_SUBPROCESS_LOCAL_INTEGRITY]}" \
  -e "R8L_RC4_SUBPROCESS_LOCAL_INTEGRITY=${RT[RC4_SUBPROCESS_LOCAL_INTEGRITY]}" \
  prepare > "$REPORTS/prepare.log" 2>&1

test -f "$WORK_DIR/prepare.ok"
echo "[bootstrap] READY batch=$BATCH_ID"
