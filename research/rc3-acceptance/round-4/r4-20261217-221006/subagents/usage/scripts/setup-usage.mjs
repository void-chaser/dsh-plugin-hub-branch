// Setup for usage slot: local synthetic servers, mock provider patch, isolated host.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net';
import { R4, NODE, DSH_BIN, delay, slot, cleanText } from '../../../scripts/env.mjs';
import { readState, writeState, startHost, stopHost, alive, freePort, waitPortFree } from '../../../scripts/lib/ui.mjs';
const x = slot('usage');
const rawDir = path.join(R4, 'temp', 'raw-logs-usage');
for (const d of [x.home, x.agents, x.cwd, x.tmp, rawDir, path.join(R4, 'logs', 'subagents', 'usage'), path.join(R4, 'screenshots', 'usage')]) fs.mkdirSync(d, { recursive: true });
function canListen(p) { return new Promise(resolve => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(p, '127.0.0.1', () => s.close(() => resolve(true))); }); }
async function pick(used) { for (let p = Number(process.env.R4_PORT_MIN); p <= Number(process.env.R4_PORT_MAX); p++) { if (used.includes(p)) continue; if (await canListen(p)) { used.push(p); return p; } } throw new Error('no port in range'); }
const used = [];
const st = readState('usage-servers') || {};
if (!(st.llm && alive(st.llm.pid))) { st.llm = { port: await pick(used), pid: null }; } else used.push(st.llm.port);
if (!(st.adapterData && alive(st.adapterData.pid))) { st.adapterData = { port: await pick(used), pid: null }; } else used.push(st.adapterData.port);
if (!(st.webhook && alive(st.webhook.pid))) { st.webhook = { port: await pick(used), pid: null }; } else used.push(st.webhook.port);
writeState('usage-servers', st);
async function waitPort(port, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { const ok = await new Promise(r => { const s = net.connect({ host: '127.0.0.1', port }, () => { s.end(); r(true); }); s.once('error', () => r(false)); }); if (ok) return true; await delay(150); } return false; }
const scripts = path.join(R4, 'subagents', 'usage', 'scripts');
const ctlFile = path.join(R4, 'temp', 'usage-tmp', 'adapter-control.json');
fs.mkdirSync(path.dirname(ctlFile), { recursive: true });
if (!fs.existsSync(ctlFile)) fs.writeFileSync(ctlFile, JSON.stringify({ mode: 'ok', total: 4321, calls: 7, label: 'U synthetic' }));
if (!st.llm.pid) {
  const child = spawn(NODE, [path.join(scripts, 'usage-mock-llm.mjs'), String(st.llm.port), path.join(rawDir, 'usage-mock-llm.jsonl')], { detached: true, stdio: 'ignore', windowsHide: true }); child.unref(); st.llm.pid = child.pid; writeState('usage-servers', st);
  if (!(await waitPort(st.llm.port))) throw new Error('llm mock port not up');
}
if (!st.adapterData.pid) {
  const child = spawn(NODE, [path.join(scripts, 'usage-adapter-data.mjs'), String(st.adapterData.port), ctlFile, path.join(rawDir, 'usage-adapter-data.jsonl')], { detached: true, stdio: 'ignore', windowsHide: true }); child.unref(); st.adapterData.pid = child.pid; writeState('usage-servers', st);
  if (!(await waitPort(st.adapterData.port))) throw new Error('adapter data port not up');
}
console.log('servers', JSON.stringify(st));
// --- patch profile to add local mock provider (three models)
const pf = path.join(x.profileDir, 'cordis.patch.yml');
const block = ['# --- usage mock provider begin ---', '- id: agent-default-model', '  config:', '    provider: r4mock', '    model: r4-mock', '- insert:', '    - id: llm-pi-ai-r4mock', "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'", '      config:', '        provider: r4mock', '        displayName: U Mock (local)', '        api: openai-completions', '        baseURL: http://127.0.0.1:' + st.llm.port + '/v1', '        apiKeyEnv: R4_MOCK_KEY', '        models:', '          - id: r4-mock', '            name: U Mock A', '            contextWindow: 128000', '          - id: r4-mock-b', '            name: U Mock B', '            contextWindow: 128000', '          - id: r4-mock-c', '            name: U Mock C', '            contextWindow: 128000', '# --- usage mock provider end ---', ''].join('\n');
if (!fs.existsSync(pf)) throw new Error('missing patch file');
let original = fs.readFileSync(pf, 'utf8');
if (!original.includes('usage mock provider begin')) { fs.writeFileSync(path.join(R4, 'subagents', 'usage', 'cordis.patch.original.yml.txt'), original); }
let y = original.replace(/\n# --- usage mock provider begin ---[\s\S]*?# --- usage mock provider end ---\n?/g, '\n');
y = y.split(/\r?\n/).filter(line => !/^\[\]\s*$/.test(line)).join('\n');
y = y.trimEnd() + '\n' + block; fs.writeFileSync(pf, y);
const dumped = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--dump-config'], { cwd: x.cwd, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000 });
fs.writeFileSync(path.join(R4, 'logs', 'subagents', 'usage', 'dump-config-after-patch.txt'), cleanText(dumped.stdout + '\n' + dumped.stderr));
console.log('dump exit', dumped.status, 'has r4mock', dumped.stdout.includes('r4mock'), 'has baseURL', dumped.stdout.includes('127.0.0.1:' + st.llm.port));
if (dumped.status !== 0 || !dumped.stdout.includes('r4mock')) { console.log(dumped.stderr.slice(0, 2000)); throw new Error('dump failed'); }
const prev = readState('host-usage');
if (prev?.pid && alive(prev.pid)) { console.log('host already alive', prev.pid); }
else {
  const port = await freePort();
  const h = await startHost('usage', { port, timeoutMs: 120000 });
  console.log('host started', JSON.stringify(h), 'port', port);
  writeState('usage-port', { port });
}
console.log('setup done');