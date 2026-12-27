#!/usr/bin/env bash
# Job 070: Independent strict summary over 010, 030 (rc.3 + Verify), and 050 (rc.4 + Verify).
# Validates concrete versions, SRI/source/494 members, real-session skills/list, contracts,
# Verify exit codes/cleanup, and unset legacy rc.4 exit 2 flag — never trusts bare passed flags.
# Timeout: 600s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

readonly OUT="/reports/070-round9-linux-summary.json"
readonly EXPECTED_LIB_SHA="c26fd3709b37aebfe24cca1a16a9aebc5e4462b5ba8448fa2298cf1391cd5cb5"

if [ -e "$OUT" ]; then
  echo "[070] FAIL: output report already exists (refusing to overwrite): $OUT" >&2
  exit 65
fi
if [ -n "${R8L_REQUIRE_RC4_VERIFY_EXIT2+x}" ]; then
  echo "[070] FAIL: R8L_REQUIRE_RC4_VERIFY_EXIT2 must be unset" >&2
  exit 1
fi
if [ -L /input/lib/r9l-lib.mjs ] || [ ! -f /input/lib/r9l-lib.mjs ]; then
  echo "[070] FAIL: /input/lib/r9l-lib.mjs missing or symlinked" >&2
  exit 66
fi
got_lib_sha="$(sha256sum /input/lib/r9l-lib.mjs | awk '{print $1}')"
if [ "$got_lib_sha" != "$EXPECTED_LIB_SHA" ]; then
  echo "[070] FAIL: /input/lib/r9l-lib.mjs sha256 mismatch: got=$got_lib_sha" >&2
  exit 66
fi

node --input-type=module - "$OUT" <<'JS'
import fs from 'node:fs';
import { validateSummaryInputs } from '/input/lib/r9l-lib.mjs';

const out = process.argv[2];
const reports = '/reports';
const load = (name) => {
  const fp = `${reports}/${name}`;
  if (!fs.existsSync(fp) || fs.lstatSync(fp).isSymbolicLink()) return null;
  return JSON.parse(fs.readFileSync(fp, 'utf8'));
};

const envReport = load('010-env-isolation-audit.json');
const rc3Report = load('030-r9l-rc3-all.json');
const rc4Report = load('050-r9l-rc4-all.json');
const check = validateSummaryInputs({ envReport, rc3Report, rc4Report });

const summarizeVersion = (rep, checkRes) => {
  if (!rep) return { present: false, ok: false, errors: checkRes.errors };
  return {
    present: true,
    ok: checkRes.ok,
    dshVersion: rep.dshVersion ?? null,
    lockSha256: rep.installedAudit?.lockSha256 ?? null,
    totalMembersVerified: rep.installedAudit?.totalMembersVerified ?? 0,
    webBundlesAfter: rep.webBundleDiff?.afterBundles ?? null,
    h1Passed: rep.h1?.phasePassed ?? false,
    h1SkillClassification: rep.h1?.skillCatalog?.classification ?? null,
    h2Passed: rep.h2?.phasePassed ?? false,
    h2SkillClassification: rep.h2?.skillCatalog?.classification ?? null,
    adapterStateOk: rep.adapterState?.ok ?? false,
    verify: (rep.verify?.cases ?? []).map((c) => ({
      mode: c.mode,
      expectedVersion: c.expectedVersion,
      exit: c.exit,
      ready: c.ready,
      ok: c.ok,
      cleanup: c.cleanup,
      portClosed: c.portClosed,
      pidGone: c.pidGone,
      dshHomeExists: c.dshHomeExists,
      tempLeftCount: Array.isArray(c.tempLeft) ? c.tempLeft.length : null,
      sentinelUnchanged: c.sentinelUnchanged,
      tokenInStdout: c.tokenInStdout,
      providerUsageCredentials: c.providerUsageCredentials,
      betaNoticeWarningPresent: c.betaNoticeWarningPresent,
      passed: c.passed,
    })),
    errors: checkRes.errors,
  };
};

const result = {
  job: '070-round9-linux-summary',
  legacyRc4Exit2Unset: !Object.hasOwn(process.env, 'R8L_REQUIRE_RC4_VERIFY_EXIT2'),
  sourceTree: envReport?.sourceTree ?? null,
  sumsDigest: envReport?.sumsDigest ?? null,
  candidatePackages: envReport?.candidatePackages
    ? Object.values(envReport.candidatePackages).map((p) => ({
      name: p.name,
      version: p.version,
      sha256: p.sha256,
      integrity: p.integrity,
      enginesDsh: p.enginesDsh,
      fileCount: p.fileCount,
    }))
    : [],
  environment: { ok: check.envCheck.ok, errors: check.envCheck.errors },
  rc3: summarizeVersion(rc3Report, check.rc3Check),
  rc4: summarizeVersion(rc4Report, check.rc4Check),
  browserInteractions: 'UNTESTED_NO_BROWSER',
  liveCredentials: 'SKIP',
  passed: check.ok,
  errors: check.errors,
};

fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  job: result.job,
  passed: result.passed,
  envOk: check.envCheck.ok,
  rc3Ok: check.rc3Check.ok,
  rc4Ok: check.rc4Check.ok,
  errors: check.errors,
}));
if (!result.passed) process.exit(1);
JS
