#!/usr/bin/env bash
set -Eeuo pipefail
unset R8L_REQUIRE_RC4_VERIFY_EXIT2
umask 022

readonly OUT=/reports/010-env-isolation-audit.json
readonly EXPECTED_NODE=v24.22.3
readonly EXPECTED_PNPM=11.28.5
readonly EXPECTED_TREE=058cb058f0258bce7c1da715727a9d668501283b

[ "$(id -u)" = 1000 ] && [ "$(id -g)" = 1001 ]
[ ! -w /input ]
if awk 'NR>1 && $2=="00000000" {found=1} END {exit !found}' /proc/net/route; then
  echo '[010] non-loopback default route present' >&2
  exit 1
fi

node_v="$(node --version)"
pnpm_v="$(pnpm --version)"
[ "$node_v" = "$EXPECTED_NODE" ]
[ "$pnpm_v" = "$EXPECTED_PNPM" ]
(cd /input/candidate && sha256sum -c ../SHA256SUMS)

rc3_dsh="$(/work/hosts/rc3/node_modules/.bin/dsh --version)"
rc4_dsh="$(/work/hosts/rc4/node_modules/.bin/dsh --version)"
[ "$rc3_dsh" = 0.3.0-rc.3 ]
[ "$rc4_dsh" = 0.3.0-rc.4 ]
rc3_cordis="$(node -p 'require("/work/hosts/rc3/node_modules/@deepseek-ai/cordis/package.json").version')"
rc4_cordis="$(node -p 'require("/work/hosts/rc4/node_modules/@deepseek-ai/cordis/package.json").version')"
[ "$rc3_cordis" = 4.2.1 ] && [ "$rc4_cordis" = 4.2.1 ]

node - "$EXPECTED_TREE" "$node_v" "$pnpm_v" "$rc3_dsh" "$rc4_dsh" "$rc3_cordis" "$rc4_cordis" "$OUT" <<'JS'
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const [tree, nodeVersion, pnpmVersion, rc3, rc4, cordis3, cordis4, out] = process.argv.slice(2);
const root = '/input/candidate';
const packages = JSON.parse(fs.readFileSync('/input/packages.json', 'utf8'));
const expected = new Set([
  '@wingsky-1/dsh-mcp-manager',
  '@wingsky-1/dsh-notifier',
  '@wingsky-1/dsh-plugins-all',
  '@wingsky-1/dsh-provider-usage',
  '@wingsky-1/dsh-verify-isolated',
]);
if (Object.keys(packages).length !== expected.size || Object.keys(packages).some(name => !expected.has(name))) throw new Error('unexpected candidate package set');
for (const [name, record] of Object.entries(packages)) {
  const file = path.join(root, record.filename);
  const digest = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (digest !== record.sha256 || record.manifest.name !== name || record.manifest.version !== '0.2.13') throw new Error(`candidate identity mismatch: ${name}`);
}
for (const name of ['@wingsky-1/dsh-mcp-manager', '@wingsky-1/dsh-notifier', '@wingsky-1/dsh-provider-usage', '@wingsky-1/dsh-verify-isolated']) {
  if (packages[name].manifest.engines?.dsh !== '>=0.3.0-rc.3') throw new Error(`minimum DSH engine mismatch: ${name}`);
}
for (const [label, version] of [['rc3', '0.3.0-rc.3'], ['rc4', '0.3.0-rc.4']]) {
  const host = `/work/hosts/${label}`;
  const webApp = JSON.parse(fs.readFileSync(`${host}/node_modules/@deepseek-ai/dsh-web-app/package.json`, 'utf8'));
  if (webApp.name !== '@deepseek-ai/dsh-web-app' || webApp.version !== version) throw new Error(`${label} host web-app missing or mismatched`);
}
const status = fs.readFileSync('/proc/self/status', 'utf8');
const capEff = status.match(/^CapEff:\s*(\S+)/m)?.[1];
const noNewPrivs = status.match(/^NoNewPrivs:\s*(\S+)/m)?.[1];
const seccomp = status.match(/^Seccomp:\s*(\S+)/m)?.[1];
if (capEff !== '0000000000000000' || noNewPrivs !== '1' || seccomp !== '2') throw new Error('container security boundary mismatch');
const result = {
  job: '010-env-isolation-audit',
  passed: true,
  sourceTree: tree,
  candidatePackages: [...expected],
  candidateSha256Verified: true,
  minimumDshVerified: '>=0.3.0-rc.3',
  node: nodeVersion,
  pnpm: pnpmVersion,
  hosts: { rc3, rc4, rc3Cordis: cordis3, rc4Cordis: cordis4 },
  webApps: { rc3: '0.3.0-rc.3', rc4: '0.3.0-rc.4' },
  uid: 1000,
  gid: 1001,
  capEff,
  noNewPrivs,
  seccomp,
  offlineRouteCheck: 'no-non-loopback-default',
};
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
JS
