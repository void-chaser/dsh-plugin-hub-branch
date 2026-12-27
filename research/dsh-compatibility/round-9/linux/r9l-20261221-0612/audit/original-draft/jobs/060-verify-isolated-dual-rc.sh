#!/usr/bin/env bash
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

readonly VERIFY_SHA=2b03afd4eb2429c6dc75420f83e4f9dcbe9a9b9c858edb29bfa894e6fa86f045
readonly WORK_V=/work/slots/verify-exec-r9l
readonly OUT=/reports/060-verify-isolated-r9l.json

if [ -e "$WORK_V" ] || [ -e "$OUT" ]; then
  echo '[060] refusing existing verify work or report' >&2
  exit 65
fi
mkdir -p "$WORK_V"

run_case() {
  local rc="$1" mode="$2" slot="$3" version="$4"
  local profile="r9l_${rc}_all"
  local installed="/work/slots/r9l-${rc}-all/dsh-home/profiles/${profile}/node_modules/@wingsky-1/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs"
  local usage="/work/slots/r9l-${rc}-all/dsh-home/profiles/${profile}/node_modules/@wingsky-1/dsh-provider-usage"
  local host="/work/hosts/${rc}/node_modules/.bin/dsh"
  local case_dir="$WORK_V/${rc}-${mode}"
  local wrapper="$case_dir/bin"
  local tmp="$case_dir/tmp"
  local sentinel="$case_dir/outside.sentinel"
  local output="$case_dir/stdout.raw"
  local error="$case_dir/stderr.raw"
  local result="$case_dir/result.json"
  local script_sha status before after

  [ -f "$installed" ] && [ -d "$usage" ] && [ -x "$host" ]
  script_sha="$(sha256sum "$installed" | awk '{print $1}')"
  [ "$script_sha" = "$VERIFY_SHA" ]
  mkdir -p "$wrapper" "$tmp" "$case_dir/home"
  printf '#!/usr/bin/env bash\nexec %q "$@"\n' "$host" > "$wrapper/dsh"
  chmod 0755 "$wrapper/dsh"
  printf 'r9l-${rc}-${mode}-sentinel\n' > "$sentinel"
  before="$(sha256sum "$sentinel" | awk '{print $1}')"

  set +e
  if [ "$mode" = normal ]; then
    PATH="$wrapper:$PATH" HOME="$case_dir/home" TMPDIR="$tmp" TMP="$tmp" TEMP="$tmp" node "$installed" --json --port 0 --no-build --probe-provider-usage "$usage" > "$output" 2> "$error"
  else
    PATH="$wrapper:$PATH" HOME="$case_dir/home" TMPDIR="$tmp" TMP="$tmp" TEMP="$tmp" node "$installed" --json --port 0 --no-build -- "$case_dir/does-not-exist-plugin" > "$output" 2> "$error"
  fi
  status=$?
  set -e

  node - "$output" "$error" "$result" "$sentinel" "$before" "$tmp" "$status" "$version" "$mode" "$script_sha" <<'JS'
(async () => {
const fs = require('fs');
const crypto = require('crypto');
const net = require('net');
const [outFile, errFile, resultFile, sentinel, before, tmp, statusText, expectedVersion, mode, scriptSha] = process.argv.slice(2);
const redact = value => String(value)
  .replace(/([?&]token=)[^\s"&]+/gi, '$1[redacted]')
  .replace(/\b(Bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/gi, '$1[redacted]')
  .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-[redacted]');
const stdout = fs.readFileSync(outFile, 'utf8');
const stderr = fs.readFileSync(errFile, 'utf8');
fs.writeFileSync(outFile, redact(stdout));
fs.writeFileSync(errFile, redact(stderr));
let data;
try { data = JSON.parse(stdout); } catch (error) {
  fs.writeFileSync(resultFile, JSON.stringify({ mode, expectedVersion, exit: Number(statusText), parsed: false, passed: false }, null, 2) + '\n');
  throw error;
}
const status = Number(statusText);
const sentinelUnchanged = crypto.createHash('sha256').update(fs.readFileSync(sentinel)).digest('hex') === before;
const tempLeft = fs.readdirSync(tmp);
let passed = sentinelUnchanged && tempLeft.length === 0;
let portClosed = null;
let pidGone = null;
if (mode === 'normal') {
  passed = passed && status === 0 && data.ready === true && data.ok === true && data.cleanup === 'done' && data.dsh?.version === expectedVersion;
  if (Number.isInteger(data.port?.actual) && data.port.actual > 0) {
    portClosed = await new Promise(resolve => {
      const socket = net.connect(data.port.actual, '127.0.0.1');
      socket.once('connect', () => { socket.destroy(); resolve(false); });
      socket.once('error', error => resolve(error.code === 'ECONNREFUSED'));
    });
    passed = passed && portClosed;
  } else passed = false;
  if (data.dshHome) passed = passed && !fs.existsSync(data.dshHome);
  else passed = false;
  if (Number.isInteger(data.pid) && data.pid > 0) {
    try { process.kill(data.pid, 0); pidGone = false; }
    catch (error) { pidGone = error.code === 'ESRCH'; }
    passed = passed && pidGone;
  } else passed = false;
  passed = passed && data.providerUsage?.status === 'skip' && data.providerUsage?.credentials?.present === false;
} else {
  const controlledError = typeof data.error === 'string' && /dsh plugin add 失败/.test(data.error) && data.error.includes('does-not-exist-plugin');
  passed = passed && status === 1 && data.ok === false && data.exitCode === 1 && data.audit === null && controlledError;
}
const summary = {
  mode,
  expectedVersion,
  exit: status,
  scriptSha256: scriptSha,
  dsh: data.dsh ?? null,
  dshHome: data.dshHome ?? null,
  ready: data.ready ?? null,
  ok: data.ok ?? null,
  cleanup: data.cleanup ?? null,
  port: data.port ?? null,
  portClosed,
  pid: data.pid ?? null,
  pidGone,
  providerUsage: data.providerUsage ?? null,
  providerUsageCredentials: mode === 'normal' && data.providerUsage?.status === 'skip' ? 'SKIP' : null,
  controlledError: data.error ?? null,
  audit: data.audit ?? null,
  tempLeft,
  sentinelUnchanged,
  passed,
};
fs.writeFileSync(resultFile, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary));
if (!passed) process.exit(1);
})().catch(error => { console.error(error); process.exit(1); });
JS
}

run_case rc3 normal rc3 0.3.0-rc.3
run_case rc3 controlled rc3 0.3.0-rc.3
run_case rc4 normal rc4 0.3.0-rc.4
run_case rc4 controlled rc4 0.3.0-rc.4

node - "$WORK_V" "$OUT" <<'JS'
const fs = require('fs');
const path = require('path');
const [root, out] = process.argv.slice(2);
const files = ['rc3-normal/result.json', 'rc3-controlled/result.json', 'rc4-normal/result.json', 'rc4-controlled/result.json'];
const cases = files.map(file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')));
if (cases.length !== 4 || cases.some(item => item.passed !== true)) throw new Error('Verify case matrix incomplete or failed');
const result = { job: '060-verify-isolated-r9l', cases, passed: true };
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ job: result.job, passed: true, exits: cases.map(item => item.exit) }));
JS
