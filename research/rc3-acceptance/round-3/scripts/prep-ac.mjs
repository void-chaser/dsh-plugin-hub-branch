import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { R3, NODE, NPM_CLI, slot, cleanText } from './env.mjs';
const logs = []; const summary = {};
const names = ['wingsky-1-dsh-notifier-0.2.13.tgz','wingsky-1-dsh-mcp-manager-0.2.13.tgz','wingsky-1-dsh-provider-usage-0.2.13.tgz','wingsky-1-dsh-verify-isolated-0.2.13.tgz'];
for (const s of ['a', 'c']) {
  const x = slot(s);
  const list = (s === 'a' ? names : [names[0]]).map(n => path.join(R3, 'artifacts', n).replaceAll('\\', '/'));
  const r = spawnSync(NODE, [NPM_CLI, 'install', ...list, '--prefix', x.profileDir, '--ignore-scripts', '--no-audit', '--no-fund', '--offline', '--cache', `${R3}/temp/npm-cache-${s}`], { encoding: 'utf8', cwd: x.profileDir, timeout: 180000 });
  logs.push(`### npm install ${s} EXIT ${r.status}\n${cleanText(r.stdout ?? '')}\n${cleanText(r.stderr ?? '')}`);
  summary['npmInstall' + s] = r.status;
}
fs.writeFileSync(path.join(R3, 'logs', 'prep-a-c.log'), logs.join('\n'));
console.log(JSON.stringify(summary));
for (const s of ['a', 'c']) {
  const x = slot(s);
  console.log(s, fs.existsSync(x.profileDir + '/node_modules/@wingsky-1') ? fs.readdirSync(x.profileDir + '/node_modules/@wingsky-1') : 'NO NODE_MODULES');
  console.log(fs.readFileSync(x.profileDir + '/package.json', 'utf8'));
}
