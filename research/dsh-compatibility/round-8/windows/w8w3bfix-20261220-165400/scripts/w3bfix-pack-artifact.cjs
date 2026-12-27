'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const RUN = path.resolve(__dirname, '..');
const WT = 'WORKSPACE/dsh-plugin-hub\\worktrees\\w8-w3b-fix-20261220-165400';
const W2D_DIR = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2d-20261220-151500\\artifacts\\group-B-w2d';
const W2D_SUMS = 'WORKSPACE/dsh-plugin-hub\\research\\dsh-compatibility\\round-8\\windows\\w8w2d-20261220-151500\\artifacts\\group-B-w2d.sha256.txt';
const NODE = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe';
const PNPM = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.mjs';

const rawDir = path.join(RUN, 'artifacts', 'raw');
const outDir = path.join(RUN, 'artifacts', 'group-B-w3bfix');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parseTar(buf) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= buf.length) {
    const header = Buffer.from(buf.subarray(offset, offset + 512));
    if (header.every((b) => b === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const name = prefix ? `${prefix}/${rawName}` : rawName;
    const mode = header.subarray(100, 108).toString('utf8').replace(/[\0\s]+$/g, '');
    const sizeStr = header.subarray(124, 136).toString('utf8').replace(/[\0\s]+$/g, '');
    const size = sizeStr ? parseInt(sizeStr, 8) : 0;
    const typeFlag = String.fromCharCode(header[156] || 0);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    const data = Buffer.from(buf.subarray(dataStart, dataEnd));
    entries.push({ name, mode, size, typeFlag, header, data });
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

function buildTar(entries) {
  const chunks = [];
  for (const entry of entries) {
    const header = Buffer.from(entry.header);
    // Update octal size field (bytes 124..135)
    const sizeOct = entry.data.length.toString(8).padStart(11, '0') + '\0';
    header.write(sizeOct, 124, 12, 'ascii');
    // Recompute header checksum (bytes 148..155)
    header.fill(0x20, 148, 156);
    let sum = 0;
    for (let i = 0; i < 512; i += 1) sum += header[i];
    const chksum = sum.toString(8).padStart(6, '0') + '\0 ';
    header.write(chksum, 148, 8, 'ascii');
    chunks.push(header);
    chunks.push(entry.data);
    const rem = entry.data.length % 512;
    if (rem !== 0) chunks.push(Buffer.alloc(512 - rem, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(chunks);
}

// 1. Pack untouched raw MCP Manager from worktree
const packRes = spawnSync(NODE, [PNPM, '--filter', '@wingsky-1/dsh-mcp-manager', 'pack', '--pack-destination', rawDir], {
  cwd: WT,
  encoding: 'utf8',
});
fs.writeFileSync(path.join(RUN, 'logs', '11-mcp-pack-raw.log'), (packRes.stdout || '') + (packRes.stderr || ''));
fs.writeFileSync(path.join(RUN, 'logs', '11-mcp-pack-raw.exit'), String(packRes.status ?? 1));
if (packRes.status !== 0) {
  throw new Error(`pnpm pack failed with exit ${packRes.status}: ${packRes.stderr}`);
}

const rawTgz = path.join(rawDir, 'wingsky-1-dsh-mcp-manager-0.2.13.tgz');
const rawBuf = fs.readFileSync(rawTgz);
const rawTarEntries = parseTar(zlib.gunzipSync(rawBuf));

// 2. Patch ONLY package/package.json engines.dsh inside the experimental copy
let patchedCount = 0;
let rawPkgObj = null;
let expPkgObj = null;
const expTarEntries = rawTarEntries.map((entry) => {
  if (entry.name !== 'package/package.json') return entry;
  rawPkgObj = JSON.parse(entry.data.toString('utf8'));
  if (rawPkgObj.engines && rawPkgObj.engines.dsh !== undefined) {
    throw new Error(`Expected formal package.json to have no engines.dsh, got: ${rawPkgObj.engines.dsh}`);
  }
  expPkgObj = JSON.parse(entry.data.toString('utf8'));
  expPkgObj.engines = { ...expPkgObj.engines, dsh: '0.3.0-rc.3 || 0.3.0-rc.4' };
  const nextText = JSON.stringify(expPkgObj, null, 2) + '\n';
  patchedCount += 1;
  return { ...entry, data: Buffer.from(nextText, 'utf8'), size: Buffer.byteLength(nextText, 'utf8') };
});
if (patchedCount !== 1) throw new Error(`Expected to patch 1 package/package.json, patched ${patchedCount}`);

const expTar = buildTar(expTarEntries);
const expBuf = zlib.gzipSync(expTar, { level: 9, mtime: 0 });
const expTgz = path.join(outDir, 'wingsky-1-dsh-mcp-manager-0.2.13.tgz');
fs.writeFileSync(expTgz, expBuf);

// 3. Copy the other 4 unchanged W2-D artifacts verbatim and verify SHA-256
const expectedMap = new Map();
for (const line of fs.readFileSync(W2D_SUMS, 'utf8').trim().split(/\r?\n/)) {
  const [name, bytes, hex] = line.trim().split(/\s+/);
  expectedMap.set(name, { bytes: Number(bytes), sha256: hex.toLowerCase() });
}

const carried = [];
for (const [name, info] of expectedMap.entries()) {
  if (name === 'wingsky-1-dsh-mcp-manager-0.2.13.tgz') continue;
  const src = path.join(W2D_DIR, name);
  const dst = path.join(outDir, name);
  fs.copyFileSync(src, dst);
  const b = fs.readFileSync(dst);
  const h = sha256(b);
  if (b.length !== info.bytes || h !== info.sha256) {
    throw new Error(`Copied artifact hash mismatch for ${name}: expected ${info.sha256} got ${h}`);
  }
  carried.push({ artifact: name, bytes: b.length, sha256: h, source: 'w8w2d-20261220-151500/artifacts/group-B-w2d', unchangedFromW2D: true });
}

// 4. Member-by-member diff: raw vs experimental
const checkExpEntries = parseTar(zlib.gunzipSync(fs.readFileSync(expTgz)));
if (checkExpEntries.length !== rawTarEntries.length) {
  throw new Error(`Entry count mismatch: raw=${rawTarEntries.length} exp=${checkExpEntries.length}`);
}
const rawVsExpDiffs = [];
for (let i = 0; i < rawTarEntries.length; i += 1) {
  const a = rawTarEntries[i];
  const b = checkExpEntries[i];
  if (a.name !== b.name || a.mode !== b.mode || sha256(a.data) !== sha256(b.data)) {
    rawVsExpDiffs.push({
      name: a.name,
      modeSame: a.mode === b.mode,
      rawMode: a.mode,
      expMode: b.mode,
      rawSha256: sha256(a.data),
      expSha256: sha256(b.data),
    });
  }
}

// Check only engines.dsh differs in package.json
const rawPkgCopy = JSON.parse(JSON.stringify(rawPkgObj));
const expPkgCopy = JSON.parse(JSON.stringify(expPkgObj));
delete expPkgCopy.engines.dsh;
const pkgOnlyEnginesDshDiff = JSON.stringify(rawPkgCopy) === JSON.stringify(expPkgCopy);
if (rawVsExpDiffs.length !== 1 || rawVsExpDiffs[0].name !== 'package/package.json' || !rawVsExpDiffs[0].modeSame || !pkgOnlyEnginesDshDiff) {
  throw new Error(`Unexpected raw vs experimental diff: ${JSON.stringify(rawVsExpDiffs)}`);
}

// 5. Member-by-member diff: old W2-D MCP vs new experimental MCP
const oldMcpPath = path.join(W2D_DIR, 'wingsky-1-dsh-mcp-manager-0.2.13.tgz');
const oldMcpBuf = fs.readFileSync(oldMcpPath);
const oldMcpEntries = new Map(parseTar(zlib.gunzipSync(oldMcpBuf)).map((e) => [e.name, e]));
const newMcpEntries = new Map(checkExpEntries.map((e) => [e.name, e]));
const oldVsNewChanged = [];
for (const name of new Set([...oldMcpEntries.keys(), ...newMcpEntries.keys()])) {
  const o = oldMcpEntries.get(name);
  const n = newMcpEntries.get(name);
  if (!o) oldVsNewChanged.push({ name, change: 'added', newSha256: sha256(n.data) });
  else if (!n) oldVsNewChanged.push({ name, change: 'removed', oldSha256: sha256(o.data) });
  else if (sha256(o.data) !== sha256(n.data) || o.mode !== n.mode) {
    oldVsNewChanged.push({ name, change: 'modified', oldMode: o.mode, newMode: n.mode, oldSha256: sha256(o.data), newSha256: sha256(n.data) });
  }
}

const sumsLines = [];
const allArtifacts = fs.readdirSync(outDir).filter((f) => f.endsWith('.tgz')).sort();
for (const f of allArtifacts) {
  const b = fs.readFileSync(path.join(outDir, f));
  sumsLines.push(`${f} ${b.length} ${sha256(b).toUpperCase()}`);
}
fs.writeFileSync(path.join(RUN, 'artifacts', 'group-B-w3bfix.sha256.txt'), sumsLines.join('\n') + '\n');

const provenance = {
  generatedAt: new Date().toISOString(),
  rawMcp: {
    path: 'artifacts/raw/wingsky-1-dsh-mcp-manager-0.2.13.tgz',
    bytes: rawBuf.length,
    sha256: sha256(rawBuf),
    entryCount: rawTarEntries.length,
    engines: rawPkgObj.engines,
    libIndexSha256: sha256(rawTarEntries.find((e) => e.name === 'package/lib/index.js').data),
  },
  experimentalMcp: {
    path: 'artifacts/group-B-w3bfix/wingsky-1-dsh-mcp-manager-0.2.13.tgz',
    bytes: expBuf.length,
    sha256: sha256(expBuf),
    entryCount: checkExpEntries.length,
    engines: expPkgObj.engines,
    libIndexSha256: sha256(checkExpEntries.find((e) => e.name === 'package/lib/index.js').data),
  },
  oldW2DMcp: {
    path: oldMcpPath,
    bytes: oldMcpBuf.length,
    sha256: sha256(oldMcpBuf),
    entryCount: oldMcpEntries.size,
    libIndexSha256: sha256(oldMcpEntries.get('package/lib/index.js').data),
  },
  rawVsExperimentalProof: {
    onlyPackageJsonDiffers: rawVsExpDiffs.length === 1 && rawVsExpDiffs[0].name === 'package/package.json',
    onlyEnginesDshAdded: pkgOnlyEnginesDshDiff,
    modePreserved: rawVsExpDiffs[0].modeSame,
    diffs: rawVsExpDiffs,
  },
  oldW2DVsNewExperimentalChangedEntries: oldVsNewChanged,
  carriedUnchangedArtifacts: carried,
};
fs.writeFileSync(path.join(RUN, 'audit', 'artifact-provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
console.log(JSON.stringify(provenance, null, 2));
