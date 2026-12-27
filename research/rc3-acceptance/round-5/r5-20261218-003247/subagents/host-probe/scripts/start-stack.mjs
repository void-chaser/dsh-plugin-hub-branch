import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process';
import { HP, NODE, DSH_BIN, slot, delay, cleanText } from './env.mjs';
import { freePort, readState, writeState, alive, startHost, ensureBrowser, listPages, hostUrl, Page, SNAPSHOT_FN } from './ui.mjs';
const x = slot('mcp');
let mock = readState('mock-llm');
let ok = false; if (mock?.port) { try { const r = await fetch('http://127.0.0.1:' + mock.port + '/v1/models', { signal: AbortSignal.timeout(1500) }); ok = r.ok; } catch {} }
if (!ok) {
  const port = await freePort(); const logFile = path.join(HP, 'logs', 'mock-llm-requests.jsonl'); fs.writeFileSync(logFile, '');
  const outFile = path.join(HP, 'logs', 'raw', 'mock-llm.out.log'); const fd = fs.openSync(outFile, 'w');
  const child = spawn(NODE, [path.join(HP, 'scripts', 'mock-llm-mcp.mjs'), String(port), logFile], { cwd: HP, env: process.env, detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  child.unref(); fs.closeSync(fd);
  for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/v1/models', { signal: AbortSignal.timeout(1000) }); if (r.ok) break; } catch {} await delay(200); }
  mock = { pid: child.pid, port, logFile, startedAt: new Date().toISOString() }; writeState('mock-llm', mock);
}
console.log('mock', JSON.stringify(mock));
const pf = path.join(x.profileDir, 'cordis.patch.yml');
const bak = pf + '.hp-orig.bak'; if (!fs.existsSync(bak)) fs.copyFileSync(pf, bak);
let y = fs.readFileSync(pf, 'utf8');
y = y.replace(/\n# --- HP mock provider begin ---[\s\S]*?# --- HP mock provider end ---\n?/g, '\n');
const block = ['- id: agent-default-model', '  config:', '    provider: hpmock', '    model: hp-mock', '- insert:', '    - id: llm-pi-ai-hpmock', "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'", '      config:', '        provider: hpmock', '        displayName: HP Mock (local)', '        api: openai-completions', '        baseURL: http://127.0.0.1:' + mock.port + '/v1', '        apiKeyEnv: R5_MOCK_KEY', '        models:', '          - id: hp-mock', '            name: HP Mock', '            contextWindow: 128000'].join('\n');
if (y.includes('\n[]\n') || y.trimEnd().endsWith('[]')) { y = y.replace(/^\s*\[\]\s*$/m, '').trimEnd() + '\n'; }
if (!y.includes('# --- HP mock provider begin ---')) y = y.trimEnd() + '\n# --- HP mock provider begin ---\n' + block + '\n# --- HP mock provider end ---\n';
fs.writeFileSync(pf, y);
const dumped = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--dump-config'], { cwd: x.cwd, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000 });
fs.writeFileSync(path.join(HP, 'logs', 'config-dump.txt'), cleanText(dumped.stdout + '\n' + dumped.stderr) + '\n');
const hasMock = dumped.stdout.includes('hpmock'); console.log('dump exit', dumped.status, 'hasMock', hasMock, 'len', dumped.stdout.length);
if (dumped.status !== 0 || !hasMock) { console.log((dumped.stderr || '').slice(0, 1500)); throw new Error('dump failed'); }
let hs = readState('host-mcp');
let hostPort = hs?.port;
if (!(hs && alive(hs.pid))) { hostPort = await freePort(); hs = await startHost('mcp', { port: hostPort }); hs.port = hostPort; writeState('host-mcp', hs); console.log('started host', JSON.stringify(hs)); } else console.log('host already alive', hs.pid);
const b = await ensureBrowser(); console.log('browser', JSON.stringify(b));
let pages = await listPages(b.port); let target = pages.find(p => (p.url || '').startsWith(hs.origin));
let page;
if (!target) { const pg = await Page.attach(pages[0]); await pg.setViewport(1440, 1000); await pg.goto(await hostUrl('mcp'), 2500); await delay(2500); page = pg; } else { page = await Page.attach(target); await page.setViewport(1440, 1000); }
await delay(800);
const snap = await page.eval(SNAPSHOT_FN); fs.writeFileSync(path.join(HP, 'logs', '01-initial-snapshot.json'), JSON.stringify(snap, null, 2));
const shot = await page.screenshot('01-initial'); console.log('shot', shot);
console.log('title', snap.title, 'bodylen', snap.body.length, 'dialogs', snap.dialogs.length); console.log(snap.body.slice(0, 1200));
console.log('ports', JSON.stringify({ mock: mock.port, host: hostPort, browser: b.port }));
fs.writeFileSync(path.join(HP, 'state', 'ports.json'), JSON.stringify({ mock: mock.port, host: hostPort, browser: b.port }, null, 2));
await page.close();
