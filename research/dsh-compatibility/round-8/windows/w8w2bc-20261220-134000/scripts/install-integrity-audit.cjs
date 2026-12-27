'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const run = path.resolve(__dirname, '..');
const artifactsDir = path.join(run, 'artifacts');
const hostsDir = path.join(run, 'hosts');
const unpackedDir = path.join(run, 'audit', 'unpacked');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function sha512Base64(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');
}

function walkFiles(root, relative = '') {
  const result = [];
  const dir = path.join(root, relative);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      result.push(...walkFiles(root, child));
    } else if (entry.isFile()) {
      result.push(child);
    }
  }
  return result.sort();
}

function comparePackage(installedRoot, archiveRoot) {
  const installedFiles = walkFiles(installedRoot);
  const archiveFiles = walkFiles(archiveRoot);
  const sameFileSet = installedFiles.length === archiveFiles.length
    && installedFiles.every((file, index) => file === archiveFiles[index]);
  const differences = [];
  if (sameFileSet) {
    for (const file of archiveFiles) {
      if (sha256(path.join(installedRoot, file)) !== sha256(path.join(archiveRoot, file))) {
        differences.push(file);
      }
    }
  }
  return {
    installedFileCount: installedFiles.length,
    archiveFileCount: archiveFiles.length,
    sameFileSet,
    byteDifferences: differences,
    byteIdentical: sameFileSet && differences.length === 0,
  };
}

const artifactByTarget = new Map();
const artifactFiles = new Map();
for (const group of ['A', 'B']) {
  for (const name of fs.readdirSync(path.join(artifactsDir, group))) {
    if (!name.endsWith('.tgz')) continue;
    const target = path.join(artifactsDir, group, name);
    const info = {
      group,
      target,
      basename: name,
      sha256: sha256(target),
      sha512Base64: sha512Base64(target),
      bytes: fs.statSync(target).size,
    };
    artifactByTarget.set(path.resolve(target).toLowerCase(), info);
    artifactFiles.set(name, info);
  }
}

const slots = [];
for (const slotName of fs.readdirSync(hostsDir).sort()) {
  const slotDir = path.join(hostsDir, slotName);
  if (!fs.statSync(slotDir).isDirectory()) continue;
  const profile = path.join(slotDir, 'home', 'profiles', 'compat');
  const manifestPath = path.join(profile, 'package.json');
  const lockPath = path.join(profile, 'pnpm-lock.yaml');
  const record = {
    slot: slotName,
    profileExists: fs.existsSync(manifestPath),
    profileManifest: manifestPath,
    lockExists: fs.existsSync(lockPath),
  };
  if (record.profileExists) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    record.dependencies = manifest.dependencies || {};
    record.bundles = manifest.dsh?.profile?.bundles || [];
  }
  record.lockEntries = [];
  record.installed = [];
  if (record.lockExists) {
    const lock = fs.readFileSync(lockPath, 'utf8');
    const re = /^  '(@wingsky-1\/dsh-[^']+)@file:([^'\n]+)':\r?\n    resolution: \{integrity: sha512-([^,}\n]+), tarball: file:([^}\n]+)\}/gm;
    let match;
    while ((match = re.exec(lock)) !== null) {
      const [, name, specRel, integrity, tarballRel] = match;
      const resolved = path.resolve(profile, tarballRel);
      const artifact = artifactByTarget.get(resolved.toLowerCase());
      const actualIntegrity = fs.existsSync(resolved) ? sha512Base64(resolved) : null;
      record.lockEntries.push({
        name,
        specRel,
        tarballRel,
        resolved,
        artifactBasename: artifact?.basename || null,
        artifactGroup: artifact?.group || null,
        withinThisRunArtifacts: resolved.toLowerCase().startsWith(`${artifactsDir.toLowerCase()}${path.sep}`),
        integrityRecorded: integrity,
        integrityActual: actualIntegrity,
        integrityValid: actualIntegrity === integrity,
        artifactSha256: artifact?.sha256 || null,
      });
    }
  }
  const wingRoot = path.join(profile, 'node_modules', '@wingsky-1');
  if (fs.existsSync(wingRoot)) {
    for (const name of fs.readdirSync(wingRoot).sort()) {
      const installedRoot = path.join(wingRoot, name);
      const packageJson = path.join(installedRoot, 'package.json');
      if (!fs.existsSync(packageJson)) continue;
      const pj = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
      const shortName = name.replace(/^dsh-/, 'dsh-');
      const lockEntry = record.lockEntries.find((entry) => entry.name === pj.name);
      const group = lockEntry?.artifactGroup || null;
      const archiveRoot = group
        ? path.join(unpackedDir, group, name === 'dsh-plugins-all' ? 'dsh-plugins-all' : name, 'package')
        : null;
      const officialPeers = Object.fromEntries(Object.entries(pj.peerDependencies || {}).filter(([key]) => key === '@deepseek-ai/dsh' || key.startsWith('@deepseek-ai/dsh-')));
      record.installed.push({
        directory: name,
        packageName: pj.name,
        version: pj.version,
        enginesDsh: pj.engines?.dsh ?? null,
        cordisPeer: pj.peerDependencies?.['@deepseek-ai/cordis'] ?? null,
        officialDshPeers: officialPeers,
        artifactGroup: group,
        resolvedVersionFromLock: record.lockEntries.find((entry) => entry.name === pj.name)?.tarballRel || null,
        manifestSha256: sha256(packageJson),
        archiveComparison: archiveRoot && fs.existsSync(archiveRoot) ? comparePackage(installedRoot, archiveRoot) : null,
      });
    }
  }
  record.allLockEntriesWithinRun = record.lockEntries.every((entry) => entry.withinThisRunArtifacts && entry.integrityValid);
  record.allInstalledMatchArchive = record.installed.every((entry) => entry.archiveComparison?.byteIdentical === true);
  record.valid = record.profileExists && record.allLockEntriesWithinRun && record.allInstalledMatchArchive;
  slots.push(record);
}

const artifacts = [...artifactFiles.values()].map(({ group, basename, sha256: h, sha512Base64: s, bytes }) => ({
  group, basename, sha256: h, sha512Base64: s, bytes,
}));
const out = {
  generatedAt: new Date().toISOString(),
  run,
  method: {
    lockIntegrity: 'SHA-512 of the artifact tgz, base64 encoded, compared with pnpm-lock.yaml resolution.integrity',
    installedBytes: 'Recursive file-set and SHA-256 comparison between profile/node_modules installed package and this run unpacked B/A tgz; nested node_modules excluded',
  },
  artifacts,
  slots,
};
const output = path.join(run, 'logs', 'install-integrity-audit.json');
fs.writeFileSync(output, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
for (const slot of slots) {
  console.log(`${slot.slot}: profile=${slot.profileExists} locked=${slot.lockEntries.length} installed=${slot.installed.map((x) => x.directory).join(',') || '-'} lockAndBytesValid=${slot.valid} ${slot.installed.map((x) => `${x.directory}:${x.artifactGroup}:${x.archiveComparison?.byteIdentical}`).join(' ')}`);
}
console.log(output);
