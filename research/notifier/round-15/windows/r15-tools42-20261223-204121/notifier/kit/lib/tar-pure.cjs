'use strict';
// Zero-subprocess, zero-dependency pure-Node .tar.gz (POSIX/USTAR + PAX/GNU longname) reader.
// Allows static check and install auditing to inspect all members and SHA-256 hashes without spawning tar.
const fs = require('node:fs');
const zlib = require('node:zlib');
const { sha256Buffer } = require('./manifest.cjs');

function readNullTerminatedString(buf, start, length) {
  let end = start;
  const max = start + length;
  while (end < max && buf[end] !== 0) end++;
  return buf.subarray(start, end).toString('utf8');
}

function parseOctal(buf, start, length) {
  const raw = readNullTerminatedString(buf, start, length).trim();
  if (!raw) return 0;
  // Support GNU base-256 if high bit set
  if ((buf[start] & 0x80) !== 0) {
    let val = 0;
    for (let i = start + 1; i < start + length; i++) {
      val = val * 256 + buf[i];
    }
    return val;
  }
  const n = parseInt(raw, 8);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Invalid tar octal field: ${raw}`);
  }
  return n;
}

function verifyHeaderChecksum(buf, offset) {
  const expected = parseOctal(buf, offset + 148, 8);
  let sum = 0;
  for (let i = 0; i < 512; i++) {
    sum += (i >= 148 && i < 156) ? 32 : buf[offset + i];
  }
  return sum === expected;
}

function parsePaxRecords(dataBuf) {
  const out = {};
  const text = dataBuf.toString('utf8');
  let i = 0;
  while (i < text.length) {
    const sp = text.indexOf(' ', i);
    if (sp < 0) break;
    const len = parseInt(text.slice(i, sp), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const rec = text.slice(sp + 1, i + len - 1);
    const eq = rec.indexOf('=');
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

/**
 * Parses a gzipped tarball buffer completely in memory (zero child processes).
 * Returns Map<normalizedRelPath, Buffer> for regular files and checks unsafe paths / symlinks / duplicates.
 */
function readTgzBuffer(gzBuffer) {
  const tarBuf = zlib.gunzipSync(gzBuffer);
  const files = new Map();
  const seen = new Set();
  const issues = [];
  let offset = 0;
  let pendingPax = null;
  let pendingGnuLongName = null;

  while (offset + 512 <= tarBuf.length) {
    // End of archive: 512 zero bytes
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (tarBuf[offset + i] !== 0) { allZero = false; break; }
    }
    if (allZero) break;

    if (!verifyHeaderChecksum(tarBuf, offset)) {
      throw new Error(`Tar header checksum mismatch at offset ${offset}`);
    }

    const nameField = readNullTerminatedString(tarBuf, offset, 100);
    const size = parseOctal(tarBuf, offset + 124, 12);
    const typeFlag = String.fromCharCode(tarBuf[offset + 156] || 48);
    const prefix = readNullTerminatedString(tarBuf, offset + 345, 155);

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (dataEnd > tarBuf.length) {
      throw new Error(`Tar member truncated at offset ${offset}`);
    }
    const content = tarBuf.subarray(dataStart, dataEnd);
    const padded = Math.ceil(size / 512) * 512;
    offset = dataStart + padded;

    if (typeFlag === 'x') {
      pendingPax = parsePaxRecords(content);
      continue;
    }
    if (typeFlag === 'g') {
      continue;
    }
    if (typeFlag === 'L') {
      pendingGnuLongName = content.toString('utf8').replace(/\0+$/, '');
      continue;
    }

    let fullName = pendingGnuLongName
      || (pendingPax && pendingPax.path)
      || (prefix ? `${prefix}/${nameField}` : nameField);
    pendingPax = null;
    pendingGnuLongName = null;

    fullName = fullName.replaceAll('\\', '/').replace(/^\.\//, '');
    if (typeFlag === '5') {
      // directory entry
      continue;
    }
    if (typeFlag === '2' || typeFlag === '1') {
      issues.push(`link-entry-disallowed:${fullName}`);
      continue;
    }
    if (typeFlag !== '0' && typeFlag !== '\0') {
      continue;
    }

    if (!fullName || fullName.startsWith('/') || fullName.split('/').includes('..')) {
      issues.push(`unsafe-member-path:${fullName}`);
      continue;
    }
    if (seen.has(fullName)) {
      issues.push(`duplicate-member:${fullName}`);
      continue;
    }
    seen.add(fullName);
    files.set(fullName, Buffer.from(content));
  }

  return { files, issues };
}

/**
 * Inspects a .tgz file on disk purely in-process (0 child processes).
 */
function inspectTgzFilePure(tgzPath) {
  const gzBuf = fs.readFileSync(tgzPath);
  const { files, issues } = readTgzBuffer(gzBuf);
  const memberHashes = {};
  for (const [k, buf] of files.entries()) {
    memberHashes[k] = sha256Buffer(buf);
  }
  return {
    bytes: gzBuf.length,
    sha256: sha256Buffer(gzBuf),
    memberCount: files.size,
    issues,
    clientJsSha256: memberHashes['package/lib/client.js'] || null,
    indexJsSha256: memberHashes['package/lib/index.js'] || null,
    memberHashes,
  };
}

module.exports = {
  readTgzBuffer,
  inspectTgzFilePure,
};
