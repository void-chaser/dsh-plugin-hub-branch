import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const semver = require('WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/semver');

function evaluatePluginCompatibility(manifest, runtimeVersion) {
  const engines = manifest.engines ?? {};
  if (Object.hasOwn(engines, 'dsh')) {
    const range = engines.dsh;
    return semver.satisfies(runtimeVersion, range, { includePrerelease: true }) ? undefined : { requirements: { 'engines.dsh': range }, exempted: false };
  }
  const requirements = Object.fromEntries(Object.entries(manifest.peerDependencies ?? {})
    .filter(([name]) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))
    .filter(([, range]) => !semver.satisfies(runtimeVersion, range, { includePrerelease: true })));
  return Object.keys(requirements).length === 0 ? undefined : { requirements, exempted: false };
}

const [hostVersion, profileDir, packageNames, overrideHome] = process.argv.slice(2);
const names = packageNames.split(',').map((name) => name.includes('/') ? name : `@wingsky-1/dsh-${name}`);
const root = path.resolve(profileDir);
const dshHome = path.resolve(overrideHome);
const rows = [];
for (const name of names) {
  const parts = name.split('/');
  const manifestPath = path.join(profileDir, 'node_modules', ...parts, 'package.json');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    rows.push({ name, state: 'not-installed', manifestPath, error: String(error) });
    continue;
  }
  const verdict = evaluatePluginCompatibility(manifest, hostVersion);
  const bundles = Array.isArray(manifest.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : [];
  const unresolvedBundles = bundles.filter((bundle) => {
    try {
      return !fs.existsSync(require.resolve(`${bundle}/package.json`, { paths: [path.resolve(profileDir)] }));
    } catch {
      return true;
    }
  });
  rows.push({
    name: manifest.name,
    version: manifest.version,
    hostVersion,
    compatible: verdict === undefined,
    requirements: verdict?.requirements ?? {},
    exempted: verdict?.exempted ?? false,
    bundleDependencies: bundles,
    unresolvedBundles,
    manifestPath,
  });
}
console.log(JSON.stringify({ hostVersion, dshHome, profileDir: root, rows }, null, 2));
