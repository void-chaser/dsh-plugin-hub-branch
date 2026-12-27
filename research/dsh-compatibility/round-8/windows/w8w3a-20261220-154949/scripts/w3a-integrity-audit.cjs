'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const OLD = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2d-20261220-151500';
const tar = 'C:\\Windows\\System32\\tar.exe';
const stems = ['dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated', 'dsh-plugins-all'];
const expectedSha256 = {
  'dsh-mcp-manager': 'c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d',
  'dsh-notifier': 'd78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe',
  'dsh-provider-usage': '83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160',
  'dsh-verify-isolated': '839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5',
  'dsh-plugins-all': 'af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d',
};
const slot = process.env.W3A_SLOT || 'rc4-official-default-02';
if (!/^[a-z0-9-]+$/.test(slot)) throw new Error('invalid W3A_SLOT');
const profileDir = path.join(RUN, 'hosts', slot, 'home', 'dsh', 'profiles', 'compat');
const archiveDir = path.join(OLD, 'artifacts', 'group-B-w2d');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const assert = (condition, message) => { if (!condition) throw new Error(`Integrity assertion failed: ${message}`); };
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

function walk(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).replaceAll('\\', '/');
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push({ rel, full, sha256: sha256(fs.readFileSync(full)), size: fs.statSync(full).size });
    else out.push({ rel, full, unsupportedType: true });
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

const lockPath = path.join(profileDir, 'pnpm-lock.yaml');
const lockText = fs.readFileSync(lockPath, 'utf8');
const lockLines = lockText.split(/\r?\n/);
const lockPackages = new Map();
const lockSnapshots = new Map();
let section = null;
let currentPackage = null;
let currentSnapshot = null;
let snapshotDepMode = false;
for (const line of lockLines) {
  if (/^[a-z][a-z0-9]*:$/.test(line)) {
    section = line.slice(0, -1);
    currentPackage = null;
    currentSnapshot = null;
    snapshotDepMode = false;
    continue;
  }
  if (section === 'packages') {
    const key = line.match(/^  '([^']+)':$/);
    if (key) {
      currentPackage = { key: key[1] };
      lockPackages.set(key[1], currentPackage);
      continue;
    }
    const resolution = currentPackage && line.match(/^    resolution: \{integrity: (sha512-[^,]+), tarball: (file:[^}]+)\}$/);
    if (resolution) {
      currentPackage.integrity = resolution[1];
      currentPackage.tarball = resolution[2];
    }
  } else if (section === 'snapshots') {
    const key = line.match(/^  '([^']+)':(?: \{\})?$/);
    if (key) {
      currentSnapshot = { key: key[1], dependencies: {} };
      lockSnapshots.set(key[1], currentSnapshot);
      snapshotDepMode = false;
      continue;
    }
    if (!currentSnapshot) continue;
    if (line === '    dependencies:') { snapshotDepMode = true; continue; }
    if (/^    \S/.test(line)) { snapshotDepMode = false; continue; }
    if (snapshotDepMode) {
      const dep = line.match(/^      '?([^':]+)'?: (.*)$/);
      if (dep) currentSnapshot.dependencies[dep[1]] = dep[2];
    }
  }
}
assert(lockPackages.size === 5, `expected 5 lock packages, got ${lockPackages.size}`);
assert(lockSnapshots.size === 5, `expected 5 lock snapshots, got ${lockSnapshots.size}`);
const settings = {};
let inSettings = false;
for (const line of lockLines) {
  if (line === 'settings:') { inSettings = true; continue; }
  if (inSettings && /^\S/.test(line)) inSettings = false;
  if (inSettings) {
    const m = line.match(/^  ([a-zA-Z]+): (.*)$/);
    if (m) settings[m[1]] = m[2];
  }
}
assert(settings.autoInstallPeers === 'false', 'lockfile autoInstallPeers must be false');

const packages = [];
for (const stem of stems) {
  const archive = path.join(archiveDir, `wingsky-1-${stem}-0.2.13.tgz`);
  const archiveBytes = fs.readFileSync(archive);
  const archiveHash = sha256(archiveBytes);
  const artifactIntegrity = `sha512-${crypto.createHash('sha512').update(archiveBytes).digest('base64')}`;
  assert(archiveHash === expectedSha256[stem], `${stem} artifact hash differs from expected`);
  const lockKeyMatches = [...lockPackages.values()].filter((p) => p.key.startsWith(`@wingsky-1/${stem}@file:`));
  assert(lockKeyMatches.length === 1, `${stem} expected one lock package entry`);
  const lockPackage = lockKeyMatches[0];
  const lockRel = lockPackage.key.slice(`@wingsky-1/${stem}@file:`.length);
  assert(lockPackage.tarball === `file:${lockRel}`, `${stem} lock tarball/key mismatch`);
  const lockAbsolute = path.resolve(profileDir, lockRel);
  assert(samePath(lockAbsolute, archive), `${stem} lock tarball does not resolve to archived artifact`);
  assert(lockPackage.integrity === artifactIntegrity, `${stem} lock integrity differs from SHA-512 of archive bytes`);
  const snapshotMatches = [...lockSnapshots.values()].filter((s) => s.key.startsWith(`@wingsky-1/${stem}@file:`));
  assert(snapshotMatches.length === 1, `${stem} expected one lock snapshot`);
  const snapshot = snapshotMatches[0];
  assert(snapshot.key === lockPackage.key, `${stem} snapshot key differs from package key`);

  const members = execFileSync(tar, ['-tf', archive], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true })
    .split(/\r?\n/).filter(Boolean).filter((m) => !m.endsWith('/')).sort();
  const archivedFiles = members.map((member) => {
    assert(member.startsWith('package/'), `unexpected archive member prefix ${member}`);
    const rel = member.slice('package/'.length);
    const bytes = execFileSync(tar, ['-xOf', archive, member], { maxBuffer: 32 * 1024 * 1024, windowsHide: true });
    return { member, rel, sha256: sha256(bytes), size: bytes.length };
  }).sort((a, b) => a.rel.localeCompare(b.rel));
  const archiveDigest = sha256(archivedFiles.map((f) => `${f.sha256}  ${f.rel}\n`).join(''));
  const installedDir = path.join(profileDir, 'node_modules', '@wingsky-1', stem);
  const lstat = fs.lstatSync(installedDir);
  assert(lstat.isDirectory() && !lstat.isSymbolicLink(), `${stem} installed path is not a real directory`);
  const realpath = fs.realpathSync(installedDir);
  assert(samePath(realpath, installedDir), `${stem} realpath differs from top-level install path`);
  const actualFiles = walk(installedDir);
  const archivedByRel = new Map(archivedFiles.map((f) => [f.rel, f]));
  const actualByRel = new Map(actualFiles.map((f) => [f.rel, f]));
  const missing = archivedFiles.filter((f) => !actualByRel.has(f.rel)).map((f) => f.rel);
  const extra = actualFiles.filter((f) => !archivedByRel.has(f.rel)).map((f) => f.rel);
  const differing = actualFiles.filter((f) => archivedByRel.has(f.rel) && archivedByRel.get(f.rel).sha256 !== f.sha256).map((f) => f.rel);
  const unsupported = actualFiles.filter((f) => f.unsupportedType).map((f) => f.rel);
  assert(missing.length === 0 && extra.length === 0 && differing.length === 0 && unsupported.length === 0,
    `${slot} ${stem} files differ from archive: missing=${missing.join(',')} extra=${extra.join(',')} differing=${differing.join(',')} unsupported=${unsupported.join(',')}`);
  const directoryDigest = sha256(actualFiles.map((f) => `${f.sha256}  ${f.rel}\n`).join(''));
  assert(directoryDigest === archiveDigest, `${stem} installed content digest differs from archive`);
  const installedManifest = JSON.parse(fs.readFileSync(path.join(installedDir, 'package.json'), 'utf8'));
  packages.push({
    stem, archive, artifactSha256: archiveHash, archiveBytes: archiveBytes.length, artifactIntegrity,
    archiveDigest, archiveFileCount: archivedFiles.length,
    lock: { key: lockPackage.key, resolvedTarball: lockAbsolute, sha256MatchesArchive: true, integrityMatchesArchiveSha512: true },
    installed: {
      path: installedDir, realpath, isRealDirectory: true, isSymbolicLink: false,
      directoryDigest, fileCount: actualFiles.length, matchesArchiveExactly: true,
      name: installedManifest.name, version: installedManifest.version,
      engines: installedManifest.engines ?? null,
      declaredDependencies: installedManifest.dependencies ?? null,
      declaredPeerDependencies: installedManifest.peerDependencies ?? null,
      optionalPeers: Object.entries(installedManifest.peerDependenciesMeta ?? {}).filter(([, v]) => v.optional).map(([k]) => k),
      lockSnapshot: snapshot,
    },
  });
}
const all = packages.find((p) => p.stem === 'dsh-plugins-all');
const expectedDependencyNames = ['@wingsky-1/dsh-notifier', '@wingsky-1/dsh-provider-usage', '@wingsky-1/dsh-verify-isolated', '@wingsky-1/dsh-mcp-manager'].sort();
const allDeps = Object.keys(all.installed.declaredDependencies ?? {}).sort();
const snapshotDeps = Object.keys(all.installed.lockSnapshot.dependencies).sort();
assert(allDeps.join('|') === expectedDependencyNames.join('|'), `All manifest dependencies mismatch: ${allDeps.join(',')}`);
assert(snapshotDeps.join('|') === expectedDependencyNames.join('|'), `All snapshot dependencies mismatch: ${snapshotDeps.join(',')}`);
for (const dep of snapshotDeps) {
  const spec = all.installed.lockSnapshot.dependencies[dep];
  const match = spec.match(/^file:(.+wingsky-1-(dsh-[a-z-]+)-0\.2\.13\.tgz)$/);
  assert(match, `unexpected All snapshot dependency ${dep}: ${spec}`);
  assert(samePath(path.resolve(profileDir, spec.slice(5)), path.join(archiveDir, path.basename(match[1]))), `All dependency not bound to archive: ${dep}`);
}
const modulesPath = path.join(profileDir, 'node_modules', '.modules.yaml');
const modulesText = fs.readFileSync(modulesPath, 'utf8');
const declaredNodeLinker = modulesText.match(/^\s*"nodeLinker": "([^"]+)"/m)?.[1] ?? modulesText.match(/^nodeLinker: "?([^"\r\n]+)"?$/m)?.[1] ?? null;
const packageManager = modulesText.match(/^\s*"packageManager": "([^"]+)"/m)?.[1] ?? null;
assert(declaredNodeLinker !== null && packageManager !== null, 'pnpm layout metadata missing nodeLinker/packageManager');
if (slot.includes('official-default')) assert(declaredNodeLinker === 'hoisted', `official default slot unexpectedly used ${declaredNodeLinker}`);
const hoistedLocations = [...modulesText.matchAll(/^    "([^"]+)": \[$/gm)].map((m) => m[1]);
assert(hoistedLocations.length === 5, `expected 5 hoistedLocations, got ${hoistedLocations.length}`);
const topLevelScope = fs.readdirSync(path.join(profileDir, 'node_modules', '@wingsky-1')).sort();
assert(topLevelScope.join('|') === stems.slice().sort().join('|'), `unexpected top-level @wingsky-1 entries: ${topLevelScope.join(',')}`);
const absent = {};
for (const name of ['@deepseek-ai/dsh-skill-filesystem', '@deepseek-ai/cordis', 'react']) {
  absent[name] = {
    profileTopLevelExists: fs.existsSync(path.join(profileDir, 'node_modules', ...name.split('/'))),
    pnpmVirtualStoreExists: fs.existsSync(path.join(profileDir, 'node_modules', '.pnpm', 'node_modules', ...name.split('/'))),
  };
  assert(!absent[name].profileTopLevelExists && !absent[name].pnpmVirtualStoreExists, `unexpected installed peer ${name}`);
}
const out = {
  run: path.basename(RUN), slot, generatedAt: new Date().toISOString(),
  implementation: 'SHA-256 artifact hashes; pnpm lock SHA-512 integrity recomputed over archived tgz bytes; tar member extraction compared byte-for-byte against actual installed packages; realpath/lstat and lock snapshot ownership assertions',
  assertions: 'passed',
  profileDir,
  lockfile: { path: lockPath, sha256: sha256(fs.readFileSync(lockPath)), bytes: fs.statSync(lockPath).size, lockfileVersion: lockText.match(/^lockfileVersion: '([^']+)'/m)?.[1], settings, packageEntries: lockPackages.size, snapshotEntries: lockSnapshots.size },
  modulesMetadata: { path: modulesPath, sha256: sha256(fs.readFileSync(modulesPath)), nodeLinker: declaredNodeLinker, packageManager, hoistedLocations },
  topLevelWingskyEntries: topLevelScope,
  absentPeersChecked: absent,
  packages,
};
const output = path.join(RUN, 'audit', `layout-integrity-${slot}.json`);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ output, slot, assertions: out.assertions, lockfileSha256: out.lockfile.sha256, nodeLinker: declaredNodeLinker, packageManager, packages: packages.map((p) => ({ stem: p.stem, artifactSha256: p.artifactSha256, bytes: p.archiveBytes, integrityMatches: p.lock.integrityMatchesArchiveSha512, installedRealpath: p.installed.realpath, files: p.installed.fileCount, exact: p.installed.matchesArchiveExactly, directoryDigest: p.installed.directoryDigest })), absent }, null, 2));
