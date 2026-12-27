import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const round = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2';
const scope = ['dsh-notifier','dsh-mcp-manager','dsh-provider-usage','dsh-verify-isolated','dsh-plugins-all'];
const result = { node: process.version, profiles: {} };
for (const slot of ['a','b']) {
  const base = path.join(round, `temp/dsh-home-${slot}/profiles/verify_rc3_r2_${slot}`);
  const installed = {};
  for (const short of scope) {
    const manifestPath = path.join(base, 'node_modules/@wingsky-1', short, 'package.json');
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    installed[manifest.name] = { version: manifest.version, realPath: fs.realpathSync(path.dirname(manifestPath)) };
  }
  const root = JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8'));
  result.profiles[slot] = { profile: base, rootDependencies: root.dependencies, installed };
}
for (const file of fs.readdirSync(path.join(round,'artifacts'))) {
  if (!file.endsWith('.tgz')) continue;
  result.artifacts ??= {};
  result.artifacts[file] = crypto.createHash('sha256').update(fs.readFileSync(path.join(round,'artifacts',file))).digest('hex');
}
fs.writeFileSync(path.join(round,'logs/install-origin-a-b.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
