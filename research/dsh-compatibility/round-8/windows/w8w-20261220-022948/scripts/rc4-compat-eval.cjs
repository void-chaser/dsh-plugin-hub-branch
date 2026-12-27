const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const hostRequire = createRequire(process.env.DSH_INSTALL_DIR + '/package.json');
const semver = hostRequire('semver');
const source = fs.readFileSync(process.argv[2], 'utf8');
const names = process.argv[3].split(',').map((name) => name.includes('/') ? name : `@wingsky-1/dsh-${name}`);
const hostVersion = process.argv[4];
const profileDir = process.argv[5];
const dshHome = process.argv[6];
const appBootManifest = JSON.parse(fs.readFileSync(hostRequire.resolve('@deepseek-ai/dsh-app-boot/package.json'), 'utf8'));
if (appBootManifest.version !== hostVersion) throw new Error(`app-boot ${appBootManifest.version} != requested runtime ${hostVersion}`);
const satisfies = (version, range) => typeof range === 'string' && range.trim() !== '' && semver.satisfies(version, range, { includePrerelease: true });
const evaluate = (manifest) => {
  const engines = manifest.engines && typeof manifest.engines === 'object' ? manifest.engines : {};
  if (Object.hasOwn(engines, 'dsh')) return satisfies(hostVersion, engines.dsh) ? {} : { 'engines.dsh': engines.dsh };
  return Object.fromEntries(Object.entries(manifest.peerDependencies || {}).filter(([name]) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-')).filter(([, range]) => !satisfies(hostVersion, range)));
};
const rows = names.map((name) => {
  const manifestPath = path.join(profileDir, 'node_modules', ...name.split('/'), 'package.json');
  const sourcePath = path.join(process.argv[7], 'packages', name.split('/')[1], 'package.json');
  let manifest;
  let installed = false;
  if (fs.existsSync(manifestPath)) { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); installed = true; }
  else manifest = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const requirements = evaluate(manifest);
  const bundleDependencies = manifest.dsh && manifest.dsh.bundle ? [] : [];
  const allDeps = { ...(manifest.dependencies || {}), ...(manifest.peerDependencies || {}) };
  const resolution = {};
  for (const [dep, version] of Object.entries(allDeps)) {
    if (dep.startsWith('@deepseek-ai/dsh')) {
      try { const depManifest = JSON.parse(fs.readFileSync(hostRequire.resolve(dep + '/package.json'), 'utf8')); resolution[dep] = { required: version, resolved: depManifest.version, officialPath: hostRequire.resolve(dep + '/package.json') }; }
      catch (error) { resolution[dep] = { required: version, unresolved: error.code || error.message }; }
    }
  }
  return { name: manifest.name, version: manifest.version, installed, compatible: Object.keys(requirements).length === 0, unmetRequirements: requirements, enginesDsh: manifest.engines && manifest.engines.dsh || null, dshPeerCount: Object.keys(manifest.peerDependencies || {}).filter((dep) => dep === '@deepseek-ai/dsh' || dep.startsWith('@deepseek-ai/dsh-')).length, bundleDependencies, dependencyResolution: resolution, manifestPath: installed ? manifestPath : sourcePath };
});
console.log(JSON.stringify({ hostVersion, node: process.versions.node, electron: process.versions.electron, appBootVersion: appBootManifest.version, profileDir, dshHome, rows }, null, 2));
