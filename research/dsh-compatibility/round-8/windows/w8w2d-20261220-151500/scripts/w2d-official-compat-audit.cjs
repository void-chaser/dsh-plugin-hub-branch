'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');

const RUN = path.resolve(__dirname, '..');
const HOST = process.env.W2D_HOST_KIND;
if (!['rc3', 'rc4'].includes(HOST)) throw new Error('W2D_HOST_KIND must be rc3 or rc4');
const expectedRuntime = HOST === 'rc3' ? '0.3.0-rc.3' : '0.3.0-rc.4';
const otherDeclared = HOST === 'rc3' ? '0.3.0-rc.4' : '0.3.0-rc.3';
const undeclared = ['0.3.0-rc.5', '0.3.0-rc.2'];
const installDir = HOST === 'rc3'
  ? 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh'
  : 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh';
const hostRequire = createRequire(path.join(installDir, 'package.json'));
const appBootEntry = hostRequire.resolve('@deepseek-ai/dsh-app-boot');
const dshManifest = JSON.parse(fs.readFileSync(hostRequire.resolve('@deepseek-ai/dsh/package.json'), 'utf8'));
const bootManifest = JSON.parse(fs.readFileSync(hostRequire.resolve('@deepseek-ai/dsh-app-boot/package.json'), 'utf8'));

const names = ['mcp-manager', 'notifier', 'provider-usage', 'verify-isolated', 'plugins-all'];
const featureNames = names.slice(0, 4);
const installedDir = path.join(RUN, 'hosts', `${HOST}-B-w2d-all`, 'home', 'profiles', 'compat', 'node_modules', '@wingsky-1');
const actual = names.map((name) => {
  const manifestPath = path.join(installedDir, `dsh-${name}`, 'package.json');
  return { name, manifestPath, manifest: JSON.parse(fs.readFileSync(manifestPath, 'utf8')) };
});
for (const { name, manifest } of actual) {
  if (manifest.name !== `@wingsky-1/dsh-${name}` || manifest.version !== '0.2.13') {
    throw new Error(`Unexpected installed manifest: ${manifest.name}@${manifest.version}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(`Audit assertion failed: ${message}`);
}

const fixtures = {
  noPeerNoEngine: { name: '@w2d-fixture/undeclared', version: '1.0.0' },
  unrelatedOnly: { name: '@w2d-fixture/unrelated-only', version: '1.0.0', peerDependencies: { react: '^19.0.0' } },
  engineWinsOverMismatchingPeer: {
    name: '@w2d-fixture/engine-wins', version: '0.2.13',
    engines: { dsh: '0.3.0-rc.3 || 0.3.0-rc.4' },
    peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.3' },
  },
  rc3OnlyPeer: {
    name: '@w2d-fixture/rc3-only-peer', version: '0.2.13',
    peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.3' },
  },
};

(async () => {
  const mod = await import(pathToFileURL(appBootEntry).href);
  const version = mod.getDshRuntimeVersion();
  assert(version === bootManifest.version, `runtime ${version} != app-boot ${bootManifest.version}`);
  assert(version === expectedRuntime, `runtime ${version} != expected ${expectedRuntime}`);
  assert(dshManifest.version === expectedRuntime, `dsh manifest ${dshManifest.version} != expected ${expectedRuntime}`);

  const evaluate = (manifest, runtimeVersion) => {
    let value;
    let error = null;
    try {
      value = runtimeVersion === undefined
        ? mod.evaluatePluginCompatibility(manifest)
        : mod.evaluatePluginCompatibility(manifest, {}, runtimeVersion);
    } catch (e) {
      error = String(e.stack || e).slice(0, 1200);
    }
    return {
      evaluatedRuntimeVersion: runtimeVersion ?? version,
      result: value === undefined ? null : value,
      error,
    };
  };

  const actualInstalled = actual.map(({ name, manifestPath, manifest }) => {
    const feature = featureNames.includes(name);
    const native = evaluate(manifest);
    assert(native.error === null, `${manifest.name} native evaluation threw: ${native.error}`);
    assert(native.result === null, `${manifest.name} should accept native ${version}: ${JSON.stringify(native.result)}`);
    const checks = { native };
    if (feature) {
      assert(manifest.engines?.dsh === '0.3.0-rc.3 || 0.3.0-rc.4', `${manifest.name} engines.dsh changed`);
      checks.declaredOther = evaluate(manifest, otherDeclared);
      assert(checks.declaredOther.error === null && checks.declaredOther.result === null,
        `${manifest.name} should accept declared ${otherDeclared}`);
      checks.undeclared = {};
      for (const badVersion of undeclared) {
        const rejected = evaluate(manifest, badVersion);
        checks.undeclared[badVersion] = rejected;
        assert(rejected.error === null, `${manifest.name} on ${badVersion} threw instead of returning incompatibility`);
        assert(rejected.result !== null && rejected.result.name === manifest.name,
          `${manifest.name} should reject undeclared host ${badVersion}`);
        assert(rejected.result.exempted === false, `${manifest.name} on ${badVersion} must not be exempted`);
        assert(rejected.result.requirements && typeof rejected.result.requirements === 'object'
          && Object.keys(rejected.result.requirements).length > 0,
          `${manifest.name} on ${badVersion} should report unmet requirements`);
        assert(rejected.result.requirements['engines.dsh'] === manifest.engines.dsh,
          `${manifest.name} on ${badVersion} should identify the engines.dsh requirement`);
      }
    } else {
      assert(manifest.engines?.dsh === undefined, 'aggregate unexpectedly declares engines.dsh');
      assert(!manifest.peerDependencies || !Object.keys(manifest.peerDependencies).some((p) => p.startsWith('@deepseek-ai/dsh')),
        'aggregate unexpectedly declares DSH peers');
    }
    return {
      name, manifestPath, version: manifest.version,
      enginesDsh: manifest.engines?.dsh ?? null,
      manifestsDshScopedPeers: Object.fromEntries(Object.entries(manifest.peerDependencies || {})
        .filter(([n]) => n === '@deepseek-ai/dsh' || n.startsWith('@deepseek-ai/dsh-'))),
      feature, checks,
    };
  });

  const synthetic = {};
  for (const [key, manifest] of Object.entries(fixtures)) {
    const runtimeVersions = [undefined, '0.3.0-rc.5', '0.3.0-rc.2'];
    synthetic[key] = {};
    for (const runtimeVersion of runtimeVersions) {
      const keyName = runtimeVersion ?? `native-${version}`;
      synthetic[key][keyName] = evaluate(manifest, runtimeVersion);
    }
  }
  assert(synthetic.noPeerNoEngine[`native-${version}`].result === null, 'noPeerNoEngine should pass');
  assert(synthetic.unrelatedOnly[`native-${version}`].result === null, 'unrelatedOnly should pass');
  assert(synthetic.engineWinsOverMismatchingPeer[`native-${version}`].result === null, 'engines should win over mismatching peer');
  if (HOST === 'rc3') {
    assert(synthetic.rc3OnlyPeer[`native-${version}`].result === null, 'rc3-only peer should accept native rc3');
  } else {
    assert(synthetic.rc3OnlyPeer[`native-${version}`].result !== null, 'rc3-only peer should reject native rc4');
  }
  for (const badVersion of undeclared) {
    assert(synthetic.rc3OnlyPeer[badVersion].result !== null, `rc3-only peer should reject ${badVersion}`);
  }

  const out = {
    run: path.basename(RUN), hostKind: HOST, dshVersion: dshManifest.version,
    appBootVersion: bootManifest.version, evaluatedAt: new Date().toISOString(),
    implementation: {
      entry: appBootEntry,
      nodeExecutable: process.execPath, nodeVersion: process.versions.node,
      electronVersion: process.versions.electron ?? null,
      electronRunAsNode: Boolean(process.versions.electron) && process.env.ELECTRON_RUN_AS_NODE === '1',
      input: 'Read-only actual installed manifests plus in-memory synthetic fixtures; no file was modified to simulate a host version',
      runtimeOverride: 'Third argument runtimeVersion of official evaluatePluginCompatibility; default evaluation uses the installed host runtime',
      resultMeaning: 'null = official evaluator returned undefined, i.e. no unmet requirements; non-null = rejection with unmet requirements',
      aggregateMeaning: 'All is manifest-only with no engines or DSH peers; actual child package installation and runtime activation are checked separately',
    },
    actualInstalled,
    syntheticCases: synthetic,
    assertions: 'passed',
  };
  const output = path.join(RUN, 'audit', `official-compat-${HOST}.json`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({
    output, dshVersion: out.dshVersion, appBootVersion: out.appBootVersion, assertions: out.assertions,
    actual: actualInstalled.map((x) => ({ name: x.name, feature: x.feature, enginesDsh: x.enginesDsh, native: x.checks.native.result,
      declaredOther: x.checks.declaredOther?.result ?? 'n/a', undeclared: Object.fromEntries(Object.entries(x.checks.undeclared || {}).map(([v, r]) => [v, r.result])) })),
  }, null, 2));
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
