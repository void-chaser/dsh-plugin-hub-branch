import fs from 'node:fs'; import path from 'node:path';
import { delay } from '../../../scripts/env.mjs';
import { stopHost, startHost, waitPortFree, hostUrl, alive } from '../../../scripts/lib/ui.mjs';
import { attach, api, saveJson, OUT, CWD, sleep } from './mcp-lib.mjs';
const logFile = path.join(OUT, 'echo-ui-proj-1.jsonl');
const lines = () => fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').map(l=>JSON.parse(l)) : [];
const pidsBefore = [...new Set(lines().filter(x=>x.kind==='startup').map(x=>x.pid))];
console.log('pidsBefore', pidsBefore);
const hs = JSON.parse(fs.readFileSync(path.join('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/state-mcp/host-mcp.json'),'utf8'));
const r = stopHost('mcp'); await waitPortFree(hs.port || 9211, 15000); await sleep(500);
console.log('stopHost', JSON.stringify(r).slice(0,500), 'aliveAfterStop', pidsBefore.map(p=>[p, alive(p)]));
const hs2 = await startHost('mcp', { port: hs.port || 9211 }); console.log('restarted pid', hs2.pid, hs2.origin);
const page = await attach(); await page.goto(hostUrl('mcp'), 2500);
const h1 = await api(page, '/api/dsh-mcp/health'); saveJson('s07-health-after-restart.json', h1); console.log('health after restart', h1.text.slice(0,400));
const s0 = await api(page, '/api/dsh-mcp/servers'); saveJson('s07-servers-before-session-after-restart.json', s0); console.log('s0', s0.text.slice(0,800));
const set = await api(page, '/api/dsh-mcp/session', 'POST', { cwd: path.join(CWD, 'proj-p') }); console.log('setSession', set.status, set.text.slice(0,200));
let s1 = await api(page, '/api/dsh-mcp/servers'); saveJson('s07-servers-after-setSession.json', s1); console.log('s1', s1.text.slice(0,900));
if (s1.json && (s1.json.servers||[]).every(x=>x.status!=='connected')) { const rv = await api(page, '/api/dsh-mcp/resume', 'POST', { cwd: path.join(CWD, 'proj-p') }); console.log('resume', rv.status, rv.text.slice(0,200)); }
for (let i=0;i<30;i++){ const t = await api(page, '/api/dsh-mcp/servers'); if (t.json && (t.json.servers||[]).some(x=>x.status==='connected')) { s1=t; break; } await sleep(500); }
saveJson('s07-servers-reconnected.json', s1); console.log('s1 final', s1.text.slice(0,900));
await sleep(800); const after = lines(); console.log('startups after restart', JSON.stringify(after.filter(x=>x.kind==='startup').slice(-4).map(x=>({pid:x.pid,cwd:x.cwd,marker:x.marker,label:x.label,at:x.at}))));
const pidsAfter = [...new Set(after.filter(x=>x.kind==='startup').map(x=>x.pid))]; console.log('new pids alive', pidsAfter.map(p=>[p, alive(p)]));
await page.screenshot('09-after-restart-reconnect');
await page.close();