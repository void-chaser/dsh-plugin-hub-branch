#!/usr/bin/env bash
# Job 010: Verify container isolation, runtime versions, restored tree, both hosts, and 5 plugin tarballs.
# Timeout: 1800s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
umask 022

readonly EXPECTED_TREE="a62a25398248f554a7e2ac4c03d10fac79745216"
readonly EXPECTED_NODE="v24.22.3"
readonly EXPECTED_PNPM="11.28.5"
readonly OUT="/reports/010-env-audit.json"

echo "[010] uid=$(id -u) gid=$(id -g)"
[ "$(id -u)" = "1000" ] && [ "$(id -g)" = "1001" ]
[ ! -w /input ]

# Confirm no non-loopback default route
if awk 'NR>1 && $2=="00000000" {found=1} END {exit !found}' /proc/net/route; then
  echo "[010] FAIL: non-loopback default route present" >&2
  exit 1
fi

got_node="$(node --version)"
got_pnpm="$(pnpm --version)"
echo "[010] node=$got_node pnpm=$got_pnpm"
[ "$got_node" = "$EXPECTED_NODE" ]
[ "$got_pnpm" = "$EXPECTED_PNPM" ]

# Re-verify input checksums
(cd /input && sha256sum -c SHA256SUMS)

# Verify restored source tree hash
TMP_IDX="$(mktemp /tmp/r8l-010-idx.XXXXXX)"
trap 'rm -f "$TMP_IDX"' EXIT
GIT_INDEX_FILE="$TMP_IDX" git -C /work/trees/candidate read-tree 952447f9eda5ad6f388d12484fc1238dfe413d06
GIT_INDEX_FILE="$TMP_IDX" git -C /work/trees/candidate add -A
got_tree="$(GIT_INDEX_FILE="$TMP_IDX" git -C /work/trees/candidate write-tree)"
[ "$got_tree" = "$EXPECTED_TREE" ]

rc3_dsh="$(/work/hosts/rc3/node_modules/.bin/dsh --version)"
rc4_dsh="$(/work/hosts/rc4/node_modules/.bin/dsh --version)"
[ "$rc3_dsh" = "0.3.0-rc.3" ]
[ "$rc4_dsh" = "0.3.0-rc.4" ]

rc3_cordis="$(node -e 'console.log(require("/work/hosts/rc3/node_modules/@deepseek-ai/cordis/package.json").version)')"
rc4_cordis="$(node -e 'console.log(require("/work/hosts/rc4/node_modules/@deepseek-ai/cordis/package.json").version)')"

python3 - "$OUT" "$got_node" "$got_pnpm" "$got_tree" "$rc3_dsh" "$rc4_dsh" "$rc3_cordis" "$rc4_cordis" <<'PY'
import json, sys
out, node_v, pnpm_v, tree, rc3, rc4, c3, c4 = sys.argv[1:9]
data = {
    "job": "010-env-isolation-audit",
    "passed": True,
    "node": node_v,
    "pnpm": pnpm_v,
    "tree": tree,
    "rc3_dsh": rc3,
    "rc4_dsh": rc4,
    "rc3_cordis": c3,
    "rc4_cordis": c4,
    "browser_available": False,
    "offline_verified": True,
}
open(out, "w", encoding="utf-8").write(json.dumps(data, indent=2) + "\n")
print("010_OK", json.dumps(data))
PY
