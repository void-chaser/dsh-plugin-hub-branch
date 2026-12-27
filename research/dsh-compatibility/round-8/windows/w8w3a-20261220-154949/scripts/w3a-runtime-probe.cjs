'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const run = path.resolve(__dirname, '..');
const kind = process.argv[2];
if (!['rc3', 'rc4'].includes(kind)) throw new Error('usage: runtime-probe.cjs rc3|rc4');
const installDir = kind === 'rc3'
  ? 'WORKSPACE/dsh-plugin-hub\\research\\rc3\\node_modules\\@deepseek-ai\\dsh'
  : 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh';
const hr = createRequire(path.join(installDir, 'package.json'));
const manifestPath = hr.resolve('@deepseek-ai/dsh/package.json');
const entryPath = hr.resolve('@deepseek-ai/dsh/lib/bin.js');
const bootManifestPath = hr.resolve('@deepseek-ai/dsh-app-boot/package.json');
const bootEntryPath = hr.resolve('@deepseek-ai/dsh-app-boot');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const boot = JSON.parse(fs.readFileSync(bootManifestPath, 'utf8'));
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const node = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe';
const pnpm = 'D:\\Apps\\Deepseek Harness\\resources\\runtime\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.mjs';
const electron = 'D:\\Apps\\Deepseek Harness\\DeepSeek Harness.exe';
const info = {
  kind, capturedAt: new Date().toISOString(),
  invokedBy: { execPath: process.execPath, argv0: process.argv0, node: process.versions.node, electron: process.versions.electron ?? null, electronRunAsNode: process.env.ELECTRON_RUN_AS_NODE === '1' },
  installDir, manifestPath, entryPath, bootManifestPath, bootEntryPath,
  dsh: { name: manifest.name, version: manifest.version, bin: manifest.bin ?? null, exports: manifest.exports ?? null, manifestBytes: fs.statSync(manifestPath).size, manifestSha256: sha(manifestPath), entryBytes: fs.statSync(entryPath).size, entrySha256: sha(entryPath) },
  appBoot: { name: boot.name, version: boot.version, manifestSha256: sha(bootManifestPath) },
  toolchainFiles: [node, pnpm, electron].map((file) => ({ path: file, bytes: fs.existsSync(file) ? fs.statSync(file).size : null, sha256: fs.existsSync(file) ? sha(file) : null })),
};
if (kind === 'rc4') {
  try { info.invokedBy.productVersion = fs.statSync(electron).mtime.toISOString(); } catch {}
}
fs.writeFileSync(path.join(run, 'audit', `runtime-${kind}.json`), JSON.stringify(info, null, 2) + '\n');
console.log(JSON.stringify(info, null, 2));
