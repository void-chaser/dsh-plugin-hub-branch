#!/usr/bin/env bash
# Job 030: rc.3 full serial suite (offline install + source/SRI/494-member audit + web-app assembly
#          + real-session h1 + h2-restart + plugin contracts + Verify normal/controlled/low/invalid).
# Fails fast at the first error; stops before restart if h1 fails; stops before Verify if h2 fails.
# Timeout: 1800s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

readonly EXPECTED_LIB_SHA="c26fd3709b37aebfe24cca1a16a9aebc5e4462b5ba8448fa2298cf1391cd5cb5"
readonly EXPECTED_RUNNER_SHA="ddd6694ff3b8658ee0a0edf5c54a8172cdc8f05088e136435735221d5d808e44"

if [ -n "${R8L_REQUIRE_RC4_VERIFY_EXIT2+x}" ]; then
  echo "[030] FAIL: R8L_REQUIRE_RC4_VERIFY_EXIT2 must be unset" >&2
  exit 1
fi
for helper in "/input/lib/r9l-lib.mjs:$EXPECTED_LIB_SHA" "/input/lib/r9l-run-version.mjs:$EXPECTED_RUNNER_SHA"; do
  hp="${helper%%:*}"
  hex="${helper##*:}"
  if [ -L "$hp" ] || [ ! -f "$hp" ]; then
    echo "[030] FAIL: helper missing or symlinked: $hp" >&2
    exit 66
  fi
  hgot="$(sha256sum "$hp" | awk '{print $1}')"
  if [ "$hgot" != "$hex" ]; then
    echo "[030] FAIL: helper sha256 mismatch for $hp: got=$hgot expected=$hex" >&2
    exit 66
  fi
done

exec node /input/lib/r9l-run-version.mjs \
  --rc rc3 \
  --dsh-version 0.3.0-rc.3 \
  --slot r9l-rc3-all \
  --profile r9l_rc3_all \
  --host-dir /work/hosts/rc3 \
  --input-dir /input \
  --slot-root /work/slots/r9l-rc3-all \
  --reports-dir /reports \
  --job-prefix 030
