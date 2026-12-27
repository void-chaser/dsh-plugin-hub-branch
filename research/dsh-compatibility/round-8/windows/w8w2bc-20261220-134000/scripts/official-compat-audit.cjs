'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');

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

const names = ['mcp-manager', 'notifier', 'provider-usage', 'verify-isolated', 'plugins-all'];
const packageNames = names.map((n) => `@wingsky-1/dsh-${n}`);
const installedDir = path.join(RUN, 'hosts', `rc4-B-all`, 'home', 'profiles', 'compat', 'node_modules', '@wingsky-1');
const actual = [];
for (const packageName of packageNames) {
  const local = packageName.replace('@wingsky-1/', '');
  const manifestPath = path.join(installedDir, local, 'package.json');
  if (fs.existsSync(manifestPath)) actual.push(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
}
const noPeerNoEngine = { name: '@w2bc-fixture/undeclared', version: '1.0.0' };
const unrelatedOnly = {
  name: '@w2bc-fixture/unrelated-only', version: '1.0.0',
  peerDependencies: { react: '^19.0.0' },
};
const candidateRange = {
  name: '@w2bc-fixture/notifier-candidate', version: '0.2.13',
  engines: { dsh: '0.3.0-rc.3 || 0.3.0-rc.4' },
  peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.3' },
};
const rc3OnlyPeer = {
  name: '@w2bc-fixture/rc3-only-peer', version: '0.2.13',
  peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.3' },
};
const engineWinsOverMismatchingPeer = {
  name: '@w2bc-fixture/engine-wins', version: '0.2.13',
  engines: { dsh: '0.3.0-rc.3 || 0.3.0-rc.4' },
  peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.3' },
};
const invalidEmptyRange = {
  name: '@w2bc-fixture/empty-range', version: '0.2.13',
  peerDependencies: { '@deepseek-ai/dsh': '' },
};
const invalidEngine = {
  name: '@w2bc-fixture/invalid-engine', version: '0.2.13',
  engines: { dsh: '0.3.0-rc.2' },
};
const cases = {
  noPeerNoEngine,
  unrelatedOnly,
  candidateRange,
  rc3OnlyPeer,
  engineWinsOverMismatchingPeer,
  invalidEmptyRange,
  invalidEngine,
};

(async () => {
  const mod = await import(pathToFileURL(appBootEntry).href);
  const version = mod.getDshRuntimeVersion();
  if (version !== bootManifest.version) throw new Error(`Runtime version mismatch: ${version} vs ${bootManifest.version}`);
  const evaluate = (manifest) => {
    let value;
    let error = null;
    try { value = mod.evaluatePluginCompatibility(manifest); }
    catch (e) { error = String(e.stack || e).slice(0, 1200); }
    return { manifest, result: value === undefined ? null : value, error };
  };
  const out = {
    run: path.basename(RUN), hostKind: HOST, dshVersion: dshManifest.version,
    appBootVersion: bootManifest.version, evaluatedAt: new Date().toISOString(),
    implementation: {
      entry: path.relative('D:\\', appBootEntry).replaceAll('\\', '/'),
      nodeExecutable: process.execPath, nodeVersion: process.versions.node,
      electronRunAsNode: Boolean(process.env.ELECTRON_RUN_AS_NODE),
      sourceRead: 'official installed @deepseek-ai/dsh-app-boot lib/index.js; original src/plugin-compatibility.ts:55-102 was inspected separately',
      resultMeaning: 'null=official evaluator returned undefined, i.e. no unmet requirements',
    },
    actualInstalledRc4BAllManifests: actual.map(evaluate),
    syntheticCases: Object.fromEntries(Object.entries(cases).map(([key, manifest]) => [key, evaluate(manifest)])),
  };
  const output = path.join(RUN, 'audit', `official-compat-${HOST}.json`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({
    output, dshVersion: out.dshVersion, appBootVersion: out.appBootVersion,
    actual: out.actualInstalledRc4BAllManifests.map((x) => ({ name: x.manifest.name, error: x.error, result: x.result })),
    synthetic: Object.fromEntries(Object.entries(out.syntheticCases).map(([key, x]) => [key, { result: x.result, error: x.error }])),
  }, null, 2));
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
