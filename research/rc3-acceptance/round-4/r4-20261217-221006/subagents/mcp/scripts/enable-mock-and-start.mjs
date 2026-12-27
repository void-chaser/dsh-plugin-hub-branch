import fs from 'node:fs'; import path from 'node:path';
import { R4, NODE, DSH_BIN, slot, delay, cleanText } from '../../../scripts/env.mjs';
import { freePort, readState, writeState, alive, startHost } from '../../../scripts/lib/ui.mjs';
import { spawn, spawnSync } from 'node:child_process';
const x = slot('mcp');
const LOG = path.join(R4, 'subagents', 'mcp', 'scripts');
const OUT = path.join(R4, 'logs', 'subagents', 'mcp');
let mock = readState('mock-llm-mcp');
let ok = false;
if (mock?.port) { try { const r = await fetch('http://127.0.0.1:' + mock.port + '/v1/models', { signal: AbortSignal.timeout(1500) }); ok = r.ok; } catch {} }
if (!ok) {
  const port = await freePort();
  const logFile = path.join(OUT, 'mock-llm-requests.jsonl'); fs.writeFileSync(logFile, '');
  const outFile = path.join(R4, 'temp', 'state-mcp', 'mock-llm.out.log'); const fd = fs.openSync(outFile, 'w');
  const child = spawn(NODE, [path.join(LOG, 'mock-llm-mcp.mjs'), String(port), logFile], { cwd: R4, env: process.env, detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  child.unref(); fs.closeSync(fd);
  for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/v1/models', { signal: AbortSignal.timeout(1000) }); if (r.ok) break; } catch {} await delay(200); }
  mock = { pid: child.pid, port, logFile, url: 'http://127.0.0.1:' + port + '/v1', startedAt: new Date().toISOString() };
  writeState('mock-llm-mcp', mock);
}
console.log('mock', JSON.stringify(mock));
// patch profile cordis.patch.yml (backup first)
const pf = path.join(x.profileDir, 'cordis.patch.yml');
const bak = pf + '.r4-orig.bak'; if (!fs.existsSync(bak)) fs.copyFileSync(pf, bak);
let y = fs.readFileSync(pf, 'utf8');
y = y.replace(/\n# --- R4 mock provider begin ---[\s\S]*?# --- R4 mock provider end ---\n?/g, '\n');
const block = ['- id: agent-default-model', '  config:', '    provider: r4mock', '    model: r4-mock', '- insert:', '    - id: llm-pi-ai-r4mock', "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'", '      config:', '        provider: r4mock', '        displayName: R4 Mock (local)', '        api: openai-completions', '        baseURL: http://127.0.0.1:' + mock.port + '/v1', '        apiKeyEnv: R4_MOCK_KEY', '        models:', '          - id: r4-mock', '            name: R4 Mock', '            contextWindow: 128000'].join('\n');
if (y.includes('\n[]\n') || y.trimEnd().endsWith('[]')) { y = y.replace(/^\s*\[\]\s*$/m, '').trimEnd() + '\n'; }
if (!y.includes('R4 mock provider begin')) y = y.trimEnd() + '\n# --- R4 mock provider begin ---\n' + block + '\n# --- R4 mock provider end ---\n';
fs.writeFileSync(pf, y);
console.log('patched profile patch file');
const dumped = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--dump-config'], { cwd: x.cwd, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000 });
fs.writeFileSync(path.join(OUT, 'config-dump.txt'), cleanText(dumped.stdout + '\n' + dumped.stderr));
const hasMock = dumped.stdout.includes('r4mock'), hasMcp = dumped.stdout.includes('dsh-mcp-manager') || dumped.stdout.includes('mcp-manager');
console.log('dump exit', dumped.status, 'has r4mock', hasMock, 'mentions mcp manager', hasMcp, 'len', dumped.stdout.length);
if (dumped.status !== 0 || !hasMock) { console.log((dumped.stderr||'').slice(0,1500)); throw new Error('dump failed'); }
const existing = readState('host-mcp');
if (existing && alive(existing.pid)) { console.log('host already alive', existing.pid); }
else {
  const port = await freePort();
  const st = await startHost('mcp', { port });
  writeState('host-main.json', { ...st, port });
  console.log('host', JSON.stringify(st), 'port', port);
}
