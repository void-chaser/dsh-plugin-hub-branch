import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { R4, NODE, NPM_CLI, slot, cleanText } from './env.mjs';
const logs = []; const summary = {};
const pack = JSON.parse(fs.readFileSync(path.join(R4, 'logs', 'pack-local.json'), 'utf8'));
const all = pack.artifacts.map(a => a.name);
const notifier = all.find(n => n.includes('dsh-notifier'));
for (const s of ['a', 'c']) {
  const x = slot(s);
  const list = (s === 'a' ? all.filter(n => !n.includes('plugins-all')) : [notifier]).map(n => path.join(R4, 'artifacts', n).replaceAll('\\', '/'));
  const r = spawnSync(NODE, [NPM_CLI, 'install', ...list, '--prefix', x.profileDir, '--ignore-scripts', '--no-audit', '--no-fund', '--offline', '--cache', `${R4}/temp/npm-cache-${s}`], { encoding: 'utf8', cwd: x.profileDir, timeout: 180000, env: { ...process.env, ...x.env } });
  logs.push(`### npm install ${s} EXIT ${r.status}\n${cleanText(r.stdout ?? '')}\n${cleanText(r.stderr ?? '')}`);
  summary['npmInstall' + s] = r.status;
}
fs.writeFileSync(path.join(R4, 'logs', 'prep-a-c.log'), logs.join('\n'));
console.log(JSON.stringify(summary));
for (const s of ['a', 'c']) {
  const x = slot(s);
  console.log(s, fs.existsSync(x.profileDir + '/node_modules/@wingsky-1') ? fs.readdirSync(x.profileDir + '/node_modules/@wingsky-1') : 'NO NODE_MODULES');
  console.log(fs.readFileSync(x.profileDir + '/package.json', 'utf8'));
}
