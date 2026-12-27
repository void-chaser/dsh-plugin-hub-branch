const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const root = process.argv[2];
const hostVersion = process.argv[3];
const profileDir = process.argv[4];
const names = process.argv[5].split(',').map((name) => `@wingsky-1/dsh-${name}`);
const dshHome = process.argv[6];
const hostRequire = createRequire(path.join(root, 'package.json'));
const semver = require('WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/semver');
const official = hostRequire('@deepseek-ai/dsh-official-bundles');
const { PROFILE_TEMPLATES } = official;
const rows = names.map((name) => {
  const manifestPath = path.join(profileDir, 'node_modules', ...name.split('/'), 'package.json');
  const sourcePath = path.join(process.argv[7], 'packages', name.split('/')[1], 'package.json');
  const isInstalled = fs.existsSync(manifestPath);
  const selectedPath = isInstalled ? manifestPath : sourcePath;
  const manifest = JSON.parse(fs.readFileSync(selectedPath, 'utf8'));
  const requirements = {};
  if (Object.hasOwn(manifest.engines || {}, 'dsh')) {
    if (!semver.satisfies(hostVersion, manifest.engines.dsh, { includePrerelease: true })) requirements['engines.dsh'] = manifest.engines.dsh;
  } else {
    for (const [peer, range] of Object.entries(manifest.peerDependencies || {})) {
      if ((peer === '@deepseek-ai/dsh' || peer.startsWith('@deepseek-ai/dsh-')) && !semver.satisfies(hostVersion, range, { includePrerelease: true })) requirements[peer] = range;
    }
  }
  const bundles = PROFILE_TEMPLATES.web.bundles;
  const denied = Object.keys(requirements).length > 0;
  return { name: manifest.name, version: manifest.version, installed: isInstalled, compatible: !denied, disabledByOfficialPreflight: denied, unmetRequirements: requirements, profileTemplateBundles: bundles, resolvedProfileBundles: denied ? [...bundles, manifest.name] : bundles, denyAction: denied ? 'disabled=true before loader; not imported' : null, manifestPath: selectedPath };
});
console.log(JSON.stringify({ hostVersion, node: process.versions.node, runtimePackage: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, profileDir, dshHome, rows }, null, 2));
