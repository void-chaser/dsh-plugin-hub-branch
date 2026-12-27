import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { R3, DSH_BIN, NODE, slot, cleanText } from './env.mjs';
const summary = {};
for (const s of ['a','b','c']) {
  const x = slot(s);
  const r = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--dump-config'], { cwd: x.cwd, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000 });
  const text = cleanText(r.stdout || '') + '\n' + cleanText(r.stderr || '');
  fs.writeFileSync(path.join(R3, 'logs', `dump-config-${s}.txt`), text);
  summary[s] = { exit: r.status, length: text.length, hasNotifier: /dsh-notifier/.test(text), hasMcp: /dsh-mcp-manager/.test(text), hasUsage: /provider-usage/.test(text), hasVerify: /verify-isolated|skill-filesystem/.test(text) };
}
console.log(JSON.stringify(summary, null, 1));
