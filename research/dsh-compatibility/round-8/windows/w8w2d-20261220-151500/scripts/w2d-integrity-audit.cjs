'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const OLD = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2bc-20261220-134000';
const tar = 'C:\\Windows\\System32\\tar.exe';
const stems = ['dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated', 'dsh-plugins-all'];
const originalHashes = {
  'dsh-mcp-manager': 'c77edbefda52b81ce474ee02de64e1bb45f189f3025aa4441b5a367ec34b134d',
  'dsh-notifier': 'd78701b47b1b85ee9e88c568f281f27864707d5d4b4a12668c87341fe2211ffe',
  'dsh-provider-usage': '83e4d3d8dfef7b49cb4abe15d8eb398027f47e8f0489f5fc0db349d64de2a160',
  'dsh-verify-isolated': '839a210098a5edf65850ae0a3e9c0aef644993572fd8b8f58a7842a242613ad5',
};
const newAggregateHash = 'af6f56241448bf419f4a6c3bb22fa90ec9d81f5d5ba422de1bc3473c245e1e1d';
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const assert = (condition, message) => { if (!condition) throw new Error(`Integrity assertion failed: ${message}`); };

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

const packages = [];
for (const stem of stems) {
  const archive = path.join(RUN, 'artifacts', 'group-B-w2d', `wingsky-1-${stem}-0.2.13.tgz`);
  const originalArchive = path.join(OLD, 'artifacts', 'B', `wingsky-1-${stem}-0.2.13.tgz`);
  const archiveHash = sha256(fs.readFileSync(archive));
  const originalArchiveHash = sha256(fs.readFileSync(originalArchive));
  const isFeature = stem !== 'dsh-plugins-all';
  if (isFeature) {
    assert(originalArchiveHash === originalHashes[stem], `${stem} original W2BC artifact bytes changed`);
    assert(archiveHash === originalHashes[stem], `${stem} copied artifact bytes differ from original`);
  } else {
    assert(archiveHash === newAggregateHash, 'new aggregate tarball hash differs from expected');
    assert(originalArchiveHash !== archiveHash, 'new aggregate unexpectedly equals old W2BC aggregate');
  }
  const members = execFileSync(tar, ['-tf', archive], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true })
    .split(/\r?\n/).filter(Boolean).filter((m) => !m.endsWith('/')).sort();
  const archivedFiles = members.map((member) => {
    assert(member.startsWith('package/'), `unexpected archive member prefix ${member}`);
    const rel = member.slice('package/'.length);
    const bytes = execFileSync(tar, ['-xOf', archive, member], { maxBuffer: 32 * 1024 * 1024, windowsHide: true });
    return { member, rel, sha256: sha256(bytes), size: bytes.length };
  }).sort((a, b) => a.rel.localeCompare(b.rel));
  const archiveDigest = sha256(archivedFiles.map((f) => `${f.sha256}  ${f.rel}\n`).join(''));
  const installs = {};
  for (const kind of ['rc3', 'rc4']) {
    const profileDir = path.join(RUN, 'hosts', `${kind}-B-w2d-all`, 'home', 'profiles', 'compat');
    const installedDir = path.join(profileDir, 'node_modules', '@wingsky-1', stem);
    const actualFiles = walk(installedDir);
    const archivedByRel = new Map(archivedFiles.map((f) => [f.rel, f]));
    const actualByRel = new Map(actualFiles.map((f) => [f.rel, f]));
    const missing = archivedFiles.filter((f) => !actualByRel.has(f.rel)).map((f) => f.rel);
    const extra = actualFiles.filter((f) => !archivedByRel.has(f.rel)).map((f) => f.rel);
    const differing = actualFiles.filter((f) => archivedByRel.has(f.rel) && archivedByRel.get(f.rel).sha256 !== f.sha256).map((f) => f.rel);
    const unsupported = actualFiles.filter((f) => f.unsupportedType).map((f) => f.rel);
    assert(missing.length === 0 && extra.length === 0 && differing.length === 0 && unsupported.length === 0,
      `${kind} ${stem} installed files differ from archive: missing=${missing.join(',')} extra=${extra.join(',')} differing=${differing.join(',')} unsupported=${unsupported.join(',')}`);
    const directoryDigest = sha256(actualFiles.map((f) => `${f.sha256}  ${f.rel}\n`).join(''));
    assert(directoryDigest === archiveDigest, `${kind} ${stem} installed content digest differs from archive`);
    const lockPath = path.join(profileDir, 'pnpm-lock.yaml');
    const profileManifestPath = path.join(profileDir, 'package.json');
    installs[kind] = {
      installedDir,
      realpath: fs.realpathSync(installedDir),
      files: actualFiles.map(({ rel, sha256: hash, size }) => ({ rel, sha256: hash, size })),
      fileCount: actualFiles.length,
      directoryDigest,
      matchesArchiveExactly: true,
      pnpmLock: { path: lockPath, exists: fs.existsSync(lockPath), sha256: fs.existsSync(lockPath) ? sha256(fs.readFileSync(lockPath)) : null },
      profileManifest: (() => {
        const p = JSON.parse(fs.readFileSync(profileManifestPath, 'utf8'));
        return { path: profileManifestPath, sha256: sha256(fs.readFileSync(profileManifestPath)), dependencies: p.dependencies ?? {}, bundles: p.dsh?.profile?.bundles ?? [] };
      })(),
    };
  }
  packages.push({
    stem, archive, archiveHash, archiveBytes: fs.statSync(archive).size,
    originalArchive, originalArchiveHash, originalUnchanged: isFeature ? originalArchiveHash === originalHashes[stem] : null,
    sourceRole: isFeature ? 'W2-B/C verified feature tarball, byte-identical copy' : 'W2-D newly packed aggregate',
    archiveDigest, archiveFileCount: archivedFiles.length,
    archivedFiles: archivedFiles.map(({ rel, sha256: hash, size }) => ({ rel, sha256: hash, size })),
    installs,
  });
}

const out = {
  run: path.basename(RUN), generatedAt: new Date().toISOString(),
  implementation: 'SHA-256 of each artifact; tar.exe read-only member extraction compared file-by-file and as a path+sorted-content digest against both actual isolated installations',
  packages, assertions: 'passed',
};
const output = path.join(RUN, 'audit', 'artifact-integrity.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ output, assertions: out.assertions, packages: packages.map((p) => ({ stem: p.stem, archiveHash: p.archiveHash, bytes: p.archiveBytes, originalArchiveHash: p.originalArchiveHash, originalUnchanged: p.originalUnchanged, archiveDigest: p.archiveDigest, files: p.archiveFileCount, rc3InstalledDigest: p.installs.rc3.directoryDigest, rc4InstalledDigest: p.installs.rc4.directoryDigest, exact: [p.installs.rc3.matchesArchiveExactly, p.installs.rc4.matchesArchiveExactly] })) }, null, 2));
