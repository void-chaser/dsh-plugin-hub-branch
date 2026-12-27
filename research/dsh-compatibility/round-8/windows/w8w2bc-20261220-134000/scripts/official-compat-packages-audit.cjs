'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const HOST = process.env.W2A_HOST_KIND;
if (!['rc3', 'rc4'].includes(HOST)) throw new Error('W2A_HOST_KIND must be rc3 or rc4');
const installDir = HOST === 'rc3'
  ? 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh'
  : 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh';
const hostRequire = createRequire(path.join(installDir, 'package.json'));
const appBootEntry = hostRequire.resolve('@deepseek-ai/dsh-app-boot');
const dshManifest = JSON.parse(fs.readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
const bootManifest = JSON.parse(fs.readFileSync(hostRequire.resolve('@deepseek-ai/dsh-app-boot/package.json'), 'utf8'));
const packageStems = ['dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated', 'dsh-plugins-all'];

function readArchivedManifest(group, stem) {
  const archive = path.join(RUN, 'artifacts', group, `wingsky-1-${stem}-0.2.13.tgz`);
  const raw = execFileSync('C:\\Windows\\System32\\tar.exe', ['-xOf', archive, 'package/package.json'], {
    encoding: 'utf8', maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  return { archive: path.relative(RUN, archive).replaceAll('\\', '/'), manifest: JSON.parse(raw) };
}

(async () => {
  const mod = await import(pathToFileURL(appBootEntry).href);
  const version = mod.getDshRuntimeVersion();
  if (version !== bootManifest.version) throw new Error(`Runtime version mismatch: ${version} vs ${bootManifest.version}`);
  const evaluate = (entry) => {
    let value;
    let error = null;
    try { value = mod.evaluatePluginCompatibility(entry.manifest); }
    catch (e) { error = String(e.stack || e).slice(0, 1200); }
    return {
      group: entry.group, archive: entry.archive, name: entry.manifest.name,
      version: entry.manifest.version, enginesDsh: entry.manifest.engines?.dsh ?? null,
      dshPeerVersions: Object.fromEntries(Object.entries(entry.manifest.peerDependencies || {})
        .filter(([n]) => n === '@deepseek-ai/dsh' || n.startsWith('@deepseek-ai/dsh-'))),
      result: value === undefined ? null : value, error,
    };
  };
  const results = {};
  for (const group of ['A', 'B']) {
    results[group] = packageStems.map((stem) => evaluate({ group, ...readArchivedManifest(group, stem) }));
  }
  const out = {
    run: path.basename(RUN), hostKind: HOST, dshVersion: dshManifest.version,
    appBootVersion: bootManifest.version, evaluatedAt: new Date().toISOString(),
    implementation: {
      entry: path.relative('D:\\', appBootEntry).replaceAll('\\', '/'),
      nodeExecutable: process.execPath, nodeVersion: process.versions.node,
      electronRunAsNode: Boolean(process.env.ELECTRON_RUN_AS_NODE),
      input: 'package/package.json read-only from each local RUN tarball',
      resultMeaning: 'null=official evaluator returned undefined, i.e. its own manifest declares no unmet requirement; All is manifest-only and its install also checks child packages',
    },
    packages: results,
  };
  const output = path.join(RUN, 'audit', `official-compat-packages-${HOST}.json`);
  fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({
    output, dshVersion: out.dshVersion,
    packages: Object.fromEntries(Object.entries(results).map(([g, rows]) => [g,
      rows.map((r) => ({ name: r.name, result: r.result, error: r.error }))])),
  }, null, 2));
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
