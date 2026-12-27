#!/usr/bin/env bash
# Job 010: Strict offline environment, container isolation, host anchor, and 5-tarball member/SRI audit.
# Timeout: 1800s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

readonly OUT="/reports/010-env-isolation-audit.json"
readonly EXPECTED_NODE="v24.22.3"
readonly EXPECTED_PNPM="11.28.5"
readonly EXPECTED_CORDIS="4.2.1"
readonly EXPECTED_TREE="058cb058f0258bce7c1da715727a9d668501283b"
readonly EXPECTED_SUMS_SHA="fbc87c8533b6fb548ca659b093131593ed85a0a3ea074a3f125edb5023697285"
readonly EXPECTED_LIB_SHA="c26fd3709b37aebfe24cca1a16a9aebc5e4462b5ba8448fa2298cf1391cd5cb5"
readonly EXPECTED_RUNNER_SHA="ddd6694ff3b8658ee0a0edf5c54a8172cdc8f05088e136435735221d5d808e44"

if [ -e "$OUT" ]; then
  echo "[010] FAIL: output report already exists (refusing to overwrite): $OUT" >&2
  exit 65
fi
if [ -n "${R8L_REQUIRE_RC4_VERIFY_EXIT2+x}" ]; then
  echo "[010] FAIL: R8L_REQUIRE_RC4_VERIFY_EXIT2 must be unset" >&2
  exit 1
fi

got_uid="$(id -u)"
if [ "$got_uid" != "1000" ]; then
  echo "[010] FAIL: expected uid 1000, got=$got_uid" >&2
  exit 1
fi
got_gid="$(id -g)"
if [ "$got_gid" != "1001" ]; then
  echo "[010] FAIL: expected gid 1001, got=$got_gid" >&2
  exit 1
fi
if [ -w /input ]; then
  echo "[010] FAIL: /input must be read-only" >&2
  exit 1
fi
if [ -e /var/run/docker.sock ]; then
  echo "[010] FAIL: Docker socket must not be mounted" >&2
  exit 1
fi
if awk 'NR>1 && $2=="00000000" {found=1} END {exit !found}' /proc/net/route; then
  echo "[010] FAIL: non-loopback default route present" >&2
  exit 1
fi

for helper in "/input/lib/r9l-lib.mjs:$EXPECTED_LIB_SHA" "/input/lib/r9l-run-version.mjs:$EXPECTED_RUNNER_SHA"; do
  hp="${helper%%:*}"
  hex="${helper##*:}"
  if [ -L "$hp" ] || [ ! -f "$hp" ]; then
    echo "[010] FAIL: helper missing or symlinked: $hp" >&2
    exit 1
  fi
  hgot="$(sha256sum "$hp" | awk '{print $1}')"
  if [ "$hgot" != "$hex" ]; then
    echo "[010] FAIL: helper sha256 mismatch for $hp: got=$hgot expected=$hex" >&2
    exit 1
  fi
done

if [ -L /input/SHA256SUMS ] || [ ! -f /input/SHA256SUMS ]; then
  echo "[010] FAIL: /input/SHA256SUMS missing or symlinked" >&2
  exit 1
fi
got_sums_sha="$(sha256sum /input/SHA256SUMS | awk '{print $1}')"
if [ "$got_sums_sha" != "$EXPECTED_SUMS_SHA" ]; then
  echo "[010] FAIL: /input/SHA256SUMS digest mismatch: got=$got_sums_sha expected=$EXPECTED_SUMS_SHA" >&2
  exit 1
fi

node_v="$(node --version)"
if [ "$node_v" != "$EXPECTED_NODE" ]; then
  echo "[010] FAIL: node version mismatch: got=$node_v expected=$EXPECTED_NODE" >&2
  exit 1
fi
node_path="$(command -v node)"
pnpm_v="$(pnpm --version)"
if [ "$pnpm_v" != "$EXPECTED_PNPM" ]; then
  echo "[010] FAIL: pnpm version mismatch: got=$pnpm_v expected=$EXPECTED_PNPM" >&2
  exit 1
fi
pnpm_path="$(command -v pnpm)"
pnpm_store_path="$(pnpm store path)"

if [ ! -f /work/prepare.ok ]; then
  echo "[010] FAIL: /work/prepare.ok missing" >&2
  exit 1
fi

rc3_dsh="$(/work/hosts/rc3/node_modules/.bin/dsh --version)"
if [ "$rc3_dsh" != "0.3.0-rc.3" ]; then
  echo "[010] FAIL: rc3 dsh version mismatch: got=$rc3_dsh" >&2
  exit 1
fi
rc4_dsh="$(/work/hosts/rc4/node_modules/.bin/dsh --version)"
if [ "$rc4_dsh" != "0.3.0-rc.4" ]; then
  echo "[010] FAIL: rc4 dsh version mismatch: got=$rc4_dsh" >&2
  exit 1
fi

rc3_cordis="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc3/node_modules/@deepseek-ai/cordis/package.json","utf8")).version')"
if [ "$rc3_cordis" != "$EXPECTED_CORDIS" ]; then
  echo "[010] FAIL: rc3 cordis version mismatch: got=$rc3_cordis expected=$EXPECTED_CORDIS" >&2
  exit 1
fi
rc4_cordis="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc4/node_modules/@deepseek-ai/cordis/package.json","utf8")).version')"
if [ "$rc4_cordis" != "$EXPECTED_CORDIS" ]; then
  echo "[010] FAIL: rc4 cordis version mismatch: got=$rc4_cordis expected=$EXPECTED_CORDIS" >&2
  exit 1
fi

rc3_webapp="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc3/node_modules/@deepseek-ai/dsh-web-app/package.json","utf8")).version')"
if [ "$rc3_webapp" != "0.3.0-rc.3" ]; then
  echo "[010] FAIL: rc3 dsh-web-app version mismatch: got=$rc3_webapp" >&2
  exit 1
fi
rc4_webapp="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc4/node_modules/@deepseek-ai/dsh-web-app/package.json","utf8")).version')"
if [ "$rc4_webapp" != "0.3.0-rc.4" ]; then
  echo "[010] FAIL: rc4 dsh-web-app version mismatch: got=$rc4_webapp" >&2
  exit 1
fi

rc3_sc="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc3/node_modules/@deepseek-ai/dsh-api-session-controller/package.json","utf8")).version')"
if [ "$rc3_sc" != "0.3.0-rc.3" ]; then
  echo "[010] FAIL: rc3 dsh-api-session-controller version mismatch: got=$rc3_sc" >&2
  exit 1
fi
rc4_sc="$(node -p 'JSON.parse(require("fs").readFileSync("/work/hosts/rc4/node_modules/@deepseek-ai/dsh-api-session-controller/package.json","utf8")).version')"
if [ "$rc4_sc" != "0.3.0-rc.4" ]; then
  echo "[010] FAIL: rc4 dsh-api-session-controller version mismatch: got=$rc4_sc" >&2
  exit 1
fi

(cd /input/candidate && sha256sum -c ../SHA256SUMS >/dev/null)

MEMBER_AUDIT_JSON="$(python3 - <<'PY'
import hashlib, json, pathlib, posixpath, tarfile

inp = pathlib.Path('/input')
cand = inp / 'candidate'
packages = json.loads((inp / 'packages.json').read_text('utf-8'))
contents = json.loads((inp / 'contents.json').read_text('utf-8'))

per_pkg = {}
total = 0
errors = []
for name in sorted(packages.keys()):
    rec = packages[name]
    tgz = cand / rec['filename']
    if tgz.is_symlink() or not tgz.is_file():
        errors.append(f'missing or symlinked tarball: {tgz.name}')
        continue
    expected = contents.get(name)
    if not isinstance(expected, dict):
        errors.append(f'missing contents.json entry: {name}')
        continue
    actual = {}
    with tarfile.open(tgz, 'r:gz') as tf:
        for member in tf.getmembers():
            raw_name = member.name
            if raw_name.startswith('/') or '\\' in raw_name or '..' in raw_name.split('/'):
                errors.append(f'{name}: unsafe archive member path {raw_name}')
                continue
            norm = posixpath.normpath(raw_name)
            if norm.startswith('package/'):
                rel = norm[len('package/'):]
            else:
                errors.append(f'{name}: archive member missing package/ prefix: {raw_name}')
                continue
            if member.isdir():
                continue
            if not member.isfile():
                errors.append(f'{name}: non-regular archive member: {raw_name}')
                continue
            if rel in actual:
                errors.append(f'{name}: duplicate archive member: {rel}')
                continue
            f = tf.extractfile(member)
            if f is None:
                errors.append(f'{name}: unreadable archive member: {raw_name}')
                continue
            actual[rel] = hashlib.sha256(f.read()).hexdigest()
    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    mismatched = sorted(k for k in (set(expected) & set(actual)) if expected[k] != actual[k])
    if missing or extra or mismatched:
        errors.append(f'{name}: missing={len(missing)} extra={len(extra)} mismatched={len(mismatched)}')
    per_pkg[name] = {
        'expectedCount': len(expected),
        'actualCount': len(actual),
        'missing': missing,
        'extra': extra,
        'mismatched': mismatched,
        'ok': not (missing or extra or mismatched),
    }
    total += len(actual)

result = {
    'passed': (len(errors) == 0 and total == 494),
    'totalMembers': total,
    'perPackage': per_pkg,
    'errors': errors,
}
print(json.dumps(result))
if not result['passed']:
    raise SystemExit(1)
PY
)"

node --input-type=module - "$EXPECTED_TREE" "$node_v" "$node_path" "$pnpm_v" "$pnpm_path" "$pnpm_store_path" "$rc3_dsh" "$rc4_dsh" "$rc3_cordis" "$rc4_cordis" "$rc3_webapp" "$rc4_webapp" "$rc3_sc" "$rc4_sc" "$MEMBER_AUDIT_JSON" "$OUT" <<'JS'
import fs from 'node:fs';
import {
  EXPECTED_SHA256SUMS_DIGEST,
  validateEnvironmentReport,
  verifyCandidateManifests,
} from '/input/lib/r9l-lib.mjs';

const [
  tree, nodeVersion, nodePath, pnpmVersion, pnpmPath, pnpmStorePath,
  rc3, rc4, cordis3, cordis4, webApp3, webApp4, sc3, sc4, memberAuditRaw, out,
] = process.argv.slice(2);

const packagesJson = JSON.parse(fs.readFileSync('/input/packages.json', 'utf8'));
const contentsJson = JSON.parse(fs.readFileSync('/input/contents.json', 'utf8'));
const verified = verifyCandidateManifests({
  sumsPath: '/input/SHA256SUMS',
  candidateDir: '/input/candidate',
  packagesJson,
  contentsJson,
  expectedSumsDigest: EXPECTED_SHA256SUMS_DIGEST,
});
const archiveMemberAudit = JSON.parse(memberAuditRaw);

const status = fs.readFileSync('/proc/self/status', 'utf8');
const capEff = status.match(/^CapEff:\s*(\S+)/m)?.[1] ?? null;
const noNewPrivs = status.match(/^NoNewPrivs:\s*(\S+)/m)?.[1] ?? null;
const seccomp = status.match(/^Seccomp:\s*(\S+)/m)?.[1] ?? null;

const report = {
  job: '010-env-isolation-audit',
  sourceTree: tree,
  sumsDigest: verified.sumsDigest,
  legacyRc4Exit2Unset: !Object.hasOwn(process.env, 'R8L_REQUIRE_RC4_VERIFY_EXIT2'),
  candidatePackages: verified.packages,
  archiveMemberAudit,
  minimumDshVerified: '>=0.3.0-rc.3',
  node: nodeVersion,
  nodePath,
  pnpm: pnpmVersion,
  pnpmPath,
  pnpmStorePath,
  hosts: { rc3, rc4, rc3Cordis: cordis3, rc4Cordis: cordis4, rc3SessionController: sc3, rc4SessionController: sc4 },
  webApps: { rc3: webApp3, rc4: webApp4 },
  uid: 1000,
  gid: 1001,
  inputReadOnly: true,
  dockerSocketAbsent: !fs.existsSync('/var/run/docker.sock'),
  capEff,
  noNewPrivs,
  seccomp,
  offlineRouteCheck: 'no-non-loopback-default',
  envPaths: {
    HOME: process.env.HOME ?? null,
    DSH_HOME: process.env.DSH_HOME ?? null,
    XDG_CACHE_HOME: process.env.XDG_CACHE_HOME ?? null,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? null,
    XDG_DATA_HOME: process.env.XDG_DATA_HOME ?? null,
    TMPDIR: process.env.TMPDIR ?? null,
  },
  passed: false,
};

const check = validateEnvironmentReport({ ...report, passed: true });
report.passed = check.ok;
report.validationErrors = check.errors;
fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  job: report.job,
  passed: report.passed,
  sourceTree: report.sourceTree,
  sumsDigest: report.sumsDigest,
  totalMembers: archiveMemberAudit.totalMembers,
  legacyRc4Exit2Unset: report.legacyRc4Exit2Unset,
  pnpmStorePath: report.pnpmStorePath,
  errors: check.errors,
}));
if (!report.passed) process.exit(1);
JS
