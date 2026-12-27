const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const run = path.resolve(__dirname, '..');
const kind = process.argv[2] === 'rc3' ? 'rc3' : 'rc4';
const base = kind === 'rc3'
  ? path.join(run, '..', '..', '..', '..', 'rc3', 'node_modules', '@deepseek-ai')
  : 'D:\\Apps\\Deepseek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const files = {
  appBoot: path.join(base, 'dsh-app-boot', 'lib', 'index.js'),
  pluginManagerPackage: path.join(base, 'dsh-plugin-manager', 'package.json'),
  operations: path.join(base, 'dsh-plugin-manager', 'lib', 'types', 'operations.js'),
  dshPackage: path.join(base, 'dsh', 'package.json'),
};
function linesAround(text, needles, radius = 3) {
  const lines = text.split(/\r?\n/);
  const found = [];
  const seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (!needles.some((n) => lines[i].includes(n))) continue;
    const start = Math.max(0, i - radius), end = Math.min(lines.length - 1, i + radius);
    const key = `${start}:${end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ start: start + 1, end: end + 1, lines: lines.slice(start, end + 1) });
    if (found.length >= 24) break;
  }
  return found;
}
const result = { capturedAt: new Date().toISOString(), versions: { node: process.versions.node, electron: process.versions.electron }, files: {}, excerpts: {} };
for (const [key, file] of Object.entries(files)) {
  const buf = fs.readFileSync(file);
  result.files[key] = { path: file, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}
const appBoot = fs.readFileSync(files.appBoot, 'utf8');
result.excerpts.appBootConfiguration = linesAround(appBoot, ['const PROFILE_PNPM_WORKSPACE', 'nodeLinker:', 'autoInstallPeers:', 'function initProfile(dir', 'if (!existsSync(workspacePath))'], 4);
const operations = fs.readFileSync(files.operations, 'utf8');
result.excerpts.operationsSpawn = linesAround(operations, ['const environment = { ...', 'const child = execa(options.command', "const template = PROFILE_TEMPLATES[context.profile]", 'function runPluginCommand(context'], 4);
const pluginManagerPackage = JSON.parse(fs.readFileSync(files.pluginManagerPackage, 'utf8'));
result.pluginManagerPackage = { name: pluginManagerPackage.name, version: pluginManagerPackage.version, operationsExport: pluginManagerPackage.exports?.['./operations'] };
const dshPackage = JSON.parse(fs.readFileSync(files.dshPackage, 'utf8'));
result.dshPackage = { name: dshPackage.name, version: dshPackage.version, bin: dshPackage.bin };
result.kind = kind;
const out = path.join(run, 'audit', `${kind}-source-evidence.json`);
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
