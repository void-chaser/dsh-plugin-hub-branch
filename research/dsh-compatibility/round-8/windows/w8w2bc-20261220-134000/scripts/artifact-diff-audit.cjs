'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const RUN = path.resolve(__dirname, '..');
const tar = 'C:\\Windows\\System32\\tar.exe';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const files = ['mcp-manager', 'notifier', 'provider-usage', 'verify-isolated', 'plugins-all'].map((p) => `wingsky-1-dsh-${p}-0.2.13.tgz`);
const outRoot = path.join(RUN, 'audit', 'unpacked');
if (fs.existsSync(outRoot)) fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });
function walk(dir, prefix = '') {
  const result = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) result.push(...walk(full, rel));
    else result.push({ path: rel, size: st.size, sha256: sha(fs.readFileSync(full)), buffer: fs.readFileSync(full) });
  }
  return result;
}
function diffJson(a, b, prefix = '') {
  const changes = [];
  if (isDeepStrictEqual(a, b)) return changes;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) {
    changes.push({ path: prefix || '$', before: a ?? null, after: b ?? null });
    return changes;
  }
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const child = prefix ? `${prefix}.${key}` : key;
    if (!(key in a)) changes.push({ path: child, before: null, after: b[key] });
    else if (!(key in b)) changes.push({ path: child, before: a[key], after: null });
    else changes.push(...diffJson(a[key], b[key], child));
  }
  return changes;
}
const result = { run: path.basename(RUN), tar, groups: {} };
for (const group of ['A', 'B']) result.groups[group] = {};
for (const file of files) {
  const pkgKey = file.replace('wingsky-1-', '').replace('-0.2.13.tgz', '');
  for (const group of ['A', 'B']) {
    const archive = path.join(RUN, 'artifacts', group, file);
    const dest = path.join(outRoot, group, pkgKey);
    fs.mkdirSync(dest, { recursive: true });
    const p = spawnSync(tar, ['-xzf', archive, '-C', dest], { encoding: 'utf8', windowsHide: true });
    if (p.status !== 0) throw new Error(`tar extraction failed ${group}/${file}: ${p.stderr}`);
    const filesFound = walk(dest, 'package').map(({ buffer, ...rest }) => rest);
    result.groups[group][pkgKey] = {
      archive: `artifacts/${group}/${file}`, archiveSha256: sha(fs.readFileSync(archive)).toUpperCase(),
      fileCountExcludingMetadata: filesFound.length, files: filesFound,
    };
  }
  const pa = path.join(outRoot, 'A', pkgKey, 'package');
  const pb = path.join(outRoot, 'B', pkgKey, 'package');
  const fa = walk(pa, 'package');
  const fb = walk(pb, 'package');
  const mapA = new Map(fa.map((x) => [x.path, x]));
  const mapB = new Map(fb.map((x) => [x.path, x]));
  const paths = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
  const changedFiles = [];
  for (const p of paths) {
    const a = mapA.get(p), b = mapB.get(p);
    if (!a || !b || a.sha256 !== b.sha256) changedFiles.push({ path: p, A: a?.sha256 || null, B: b?.sha256 || null });
  }
  const ma = JSON.parse(fs.readFileSync(path.join(pa, 'package.json'), 'utf8'));
  const mb = JSON.parse(fs.readFileSync(path.join(pb, 'package.json'), 'utf8'));
  const jsonChanges = diffJson(ma, mb);
  const functional = pkgKey !== 'dsh-plugins-all';
  const expectedFiles = functional
    ? changedFiles.length === 1 && changedFiles[0].path === 'package/package.json'
    : changedFiles.length === 0;
  const expectedSemantics = functional
    ? jsonChanges.length === 1 && jsonChanges[0].path === 'engines.dsh'
      && jsonChanges[0].before === null && jsonChanges[0].after === '0.3.0-rc.3 || 0.3.0-rc.4'
    : jsonChanges.length === 0;
  result.groups[pkgKey] = {
    changedFiles, sameFileSet: fa.length === fb.length && paths.length === fa.length,
    packageJsonSemanticChanges: jsonChanges,
    expectedArchiveDifference: expectedFiles, expectedOnlyEnginesDshAdded: expectedSemantics,
    matchesAllowedExperiment: expectedFiles && expectedSemantics,
    archiveByteIdentical: result.groups.A[pkgKey].archiveSha256 === result.groups.B[pkgKey].archiveSha256,
    nonPackageJsonFilesByteIdentical: changedFiles.every((x) => x.path === 'package/package.json'),
    A: { fileCount: result.groups.A[pkgKey].fileCountExcludingMetadata, archiveSha256: result.groups.A[pkgKey].archiveSha256 },
    B: { fileCount: result.groups.B[pkgKey].fileCountExcludingMetadata, archiveSha256: result.groups.B[pkgKey].archiveSha256 },
  };
}
const output = path.join(RUN, 'audit', 'artifact-diff-proof.json');
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ output, summary: Object.fromEntries(Object.entries(result.groups).filter(([k]) => ['dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage', 'dsh-verify-isolated', 'dsh-plugins-all'].includes(k))) }, null, 2));
