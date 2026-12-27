#!/usr/bin/env bash
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

node - <<'JS'
const fs = require('fs');
const reports = '/reports';
const files = {
  environment: '010-env-isolation-audit.json',
  rc3: '030-r9l-rc3-all.json',
  rc4: '050-r9l-rc4-all.json',
  verify: '060-verify-isolated-r9l.json',
};
const loaded = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, JSON.parse(fs.readFileSync(`${reports}/${file}`, 'utf8'))]));
if (!loaded.environment.passed || !loaded.rc3.passed || !loaded.rc4.passed || !loaded.verify.passed) throw new Error('required round-9 evidence did not pass');
const installed = {
  rc3: JSON.parse(fs.readFileSync(`${reports}/030-r9l-rc3-all-installed-packages.json`, 'utf8')),
  rc4: JSON.parse(fs.readFileSync(`${reports}/050-r9l-rc4-all-installed-packages.json`, 'utf8')),
};
for (const [label, proof] of Object.entries(installed)) {
  if (proof.passed !== true || proof.packages.length !== 5) throw new Error(`${label} installed package proof incomplete`);
}
const result = {
  job: '070-round9-linux-summary',
  candidateTree: loaded.environment.sourceTree,
  candidatePackages: loaded.environment.candidatePackages,
  minimumDsh: loaded.environment.minimumDshVerified,
  rc3: { dshVersion: loaded.rc3.dshVersion, passed: loaded.rc3.passed, h1: loaded.rc3.h1.phasePassed, h2: loaded.rc3.h2.phasePassed, installedPackages: installed.rc3.packages },
  rc4: { dshVersion: loaded.rc4.dshVersion, passed: loaded.rc4.passed, h1: loaded.rc4.h1.phasePassed, h2: loaded.rc4.h2.phasePassed, installedPackages: installed.rc4.packages },
  verify: loaded.verify.cases.map(item => ({ mode: item.mode, version: item.expectedVersion, exit: item.exit, cleanup: item.cleanup, providerUsageCredentials: item.providerUsageCredentials, passed: item.passed })),
  browserInteractions: 'UNTESTED_NO_BROWSER',
  liveCredentials: 'SKIP',
  passed: true,
};
fs.writeFileSync(`${reports}/070-round9-linux-summary.json`, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
JS
