'use strict';
// Binary-format SHA-256 manifest writer and strict verifier with optional fsOps injection for pure-memory tests.
// Checks format ("<64-hex> *<relpath>"), root boundary, symlinks, duplicates, and extras.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath, fsOps = fs) {
  return sha256Buffer(fsOps.readFileSync(filePath));
}

function sha512SriFile(filePath, fsOps = fs) {
  return 'sha512-' + crypto.createHash('sha512').update(fsOps.readFileSync(filePath)).digest('base64');
}

function walkRelativeFiles(rootDir, excludeRel = new Set(), fsOps = fs) {
  const out = [];
  function visit(cur) {
    for (const entry of fsOps.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      const rel = path.relative(rootDir, full).replaceAll('\\', '/');
      if (excludeRel.has(rel)) continue;
      if (entry.isSymbolicLink()) {
        throw new Error(`Symbolic link not allowed in manifest tree: ${rel}`);
      }
      if (entry.isDirectory()) visit(full);
      else out.push(rel);
    }
  }
  visit(rootDir);
  return out.sort();
}

function writeManifest(rootDir, manifestName = 'MANIFEST.sha256', extraExclude = [], fsOps = fs) {
  const exclude = new Set([manifestName, ...extraExclude]);
  const files = walkRelativeFiles(rootDir, exclude, fsOps);
  const lines = files.map((rel) => `${sha256File(path.join(rootDir, rel), fsOps)} *${rel}`);
  const outPath = path.join(rootDir, manifestName);
  fsOps.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
  return { outPath, count: files.length, selfSha256: sha256File(outPath, fsOps) };
}

function verifyManifest(rootDir, manifestName = 'MANIFEST.sha256', options = {}) {
  const allowExtra = Boolean(options.allowExtra);
  const fsOps = options.fsOps || fs;
  const manifestPath = path.join(rootDir, manifestName);
  const rootResolved = path.resolve(rootDir);
  const rootPrefix = rootResolved.endsWith(path.sep) ? rootResolved : rootResolved + path.sep;
  if (!fsOps.existsSync(manifestPath)) {
    return { ok: false, reason: `manifest missing: ${manifestName}`, okCount: 0, total: 0, bad: 1, oob: 0, dup: 0, link: 0, extra: [], entries: [], issues: ['missing'] };
  }
  const stManifest = fsOps.lstatSync(manifestPath);
  if (stManifest.isSymbolicLink()) {
    return { ok: false, reason: 'manifest is a symlink', okCount: 0, total: 0, bad: 1, oob: 0, dup: 0, link: 1, extra: [], entries: [], issues: ['manifest-symlink'] };
  }
  const raw = fsOps.readFileSync(manifestPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const seen = new Set();
  const entries = [];
  const issues = [];
  let okCount = 0;
  let bad = 0;
  let oob = 0;
  let dup = 0;
  let link = 0;

  for (const line of lines) {
    const m = /^([0-9a-fA-F]{64}) \*(.+)$/.exec(line);
    if (!m) {
      bad++;
      issues.push(`bad-format:${line.slice(0, 80)}`);
      continue;
    }
    const exp = m[1].toLowerCase();
    const rel = m[2];
    if (rel.startsWith('/') || rel.startsWith('\\') || /^[A-Za-z]:/.test(rel) || rel.includes('..') || rel.includes('\\')) {
      oob++;
      issues.push(`unsafe-rel:${rel}`);
      continue;
    }
    if (seen.has(rel)) {
      dup++;
      issues.push(`dup:${rel}`);
      continue;
    }
    seen.add(rel);
    const abs = path.resolve(rootResolved, rel);
    if (!abs.toLowerCase().startsWith(rootPrefix.toLowerCase())) {
      oob++;
      issues.push(`oob:${rel}`);
      continue;
    }
    if (!fsOps.existsSync(abs)) {
      bad++;
      issues.push(`missing:${rel}`);
      continue;
    }
    const segs = rel.split('/');
    let cur = rootResolved;
    let hasLink = false;
    for (const seg of segs) {
      cur = path.join(cur, seg);
      if (fsOps.lstatSync(cur).isSymbolicLink()) {
        hasLink = true;
        break;
      }
    }
    if (hasLink) {
      link++;
      issues.push(`symlink:${rel}`);
      continue;
    }
    const act = sha256File(abs, fsOps);
    if (act === exp) {
      okCount++;
      entries.push({ rel, sha256: act });
    } else {
      bad++;
      issues.push(`mismatch:${rel}`);
    }
  }

  let extra = [];
  if (!allowExtra) {
    try {
      const actualFiles = walkRelativeFiles(rootResolved, new Set([manifestName]), fsOps);
      extra = actualFiles.filter((rel) => !seen.has(rel));
      for (const e of extra) issues.push(`extra:${e}`);
    } catch (err) {
      link++;
      issues.push(`walk-error:${err.message}`);
    }
  }

  const ok = lines.length > 0 && bad === 0 && oob === 0 && dup === 0 && link === 0 && extra.length === 0;
  return {
    ok,
    selfSha256: sha256File(manifestPath, fsOps),
    total: lines.length,
    okCount,
    bad,
    oob,
    dup,
    link,
    extra,
    entries,
    issues,
  };
}

module.exports = {
  sha256Buffer,
  sha256File,
  sha512SriFile,
  walkRelativeFiles,
  writeManifest,
  verifyManifest,
};
