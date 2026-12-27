import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { R4, NODE, DSH_BIN, slot, cleanText } from './env.mjs';
const logs = [];
for (const s of ['a','b','c']) {
  const x = slot(s);
  for (const d of [x.home, x.agents, x.cwd]) fs.mkdirSync(d, { recursive: true });
  for (const k of ['TEMP','TMP','TMPDIR']) { x.env[k] = path.join(R4, 'temp', s + '-tmp'); fs.mkdirSync(x.env[k], { recursive: true }); }
  const r = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--from-default-profile', 'web', '--dump-config'], { env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000, cwd: x.cwd });
  const text = 'EXIT ' + r.status + '\n### stdout\n' + (r.stdout || '') + '\n### stderr\n' + (r.stderr || '');
  fs.writeFileSync(path.join(R4, 'logs', 'dump-config-' + s + '.txt'), cleanText(text) + '\n');
  logs.push('init ' + s + ' exit=' + r.status);
  console.log('init', s, 'exit', r.status, 'profile exists', fs.existsSync(path.join(x.profileDir, 'package.json')));
  if (fs.existsSync(path.join(x.profileDir, 'package.json'))) console.log(fs.readFileSync(path.join(x.profileDir, 'package.json'), 'utf8').slice(0, 800));
}
fs.writeFileSync(path.join(R4, 'logs', 'init-profiles.log'), logs.join('\n') + '\n');
