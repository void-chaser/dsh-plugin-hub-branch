import fs from 'node:fs'; import path from 'node:path';
import { HP, delay, attach, api, mockLines, summarize, sendPrompt, getSummary, P, W } from './driver.mjs';
import { readState, writeState, alive, stopHost, startHost, hostUrl, waitPortFree, Page, listPages, SNAPSHOT_FN } from './ui.mjs';
const old = readState('host-mcp'); const prevPort = old.port;
const st = stopHost('mcp'); console.log('stop', JSON.stringify(st).slice(0,300), 'aliveAfter', alive(old.pid)); await waitPortFree(prevPort, 15000); await delay(500);
const hs = await startHost('mcp', { port: prevPort }); hs.port = prevPort; writeState('host-mcp', hs); console.log('restarted', hs.pid, hs.origin);
await delay(1500);
const b = readState('browser'); const pages = await listPages(b.port); const t = pages.find(p=>(p.url||'').startsWith(hs.origin)); const page = await Page.attach(t); await page.setViewport(1440,1000); await page.goto(await hostUrl('mcp'), 2500); await delay(1500);
let snap = await page.eval(SNAPSHOT_FN); fs.writeFileSync(path.join(HP,'logs','12-after-restart-snapshot.json'), JSON.stringify(snap,null,2)); console.log('body after restart:', snap.body.slice(0,700).replace(/\n+/g,' | '));
let ev = page.takeEvents(); fs.writeFileSync(path.join(HP,'logs','12-restart-console-events.json'), JSON.stringify(ev,null,2)); console.log('events', JSON.stringify(ev).slice(0,1200));
let sum = await getSummary(page); console.log('summary after restart', JSON.stringify({cwd:sum.cwd, counts:sum.counts, names:(sum.servers||[]).map(x=>[x.name,x.status])}).slice(0,500));
const set = await api(page, '/api/dsh-mcp/session', 'POST', { cwd: P }); console.log('set session', set.status, set.text.slice(0,200));
for (let i=0;i<40;i++) { sum = await getSummary(page); const srv=(sum.servers||[]).find(x=>x.name==='hp-echo-1'); if (srv && srv.status==='connected') break; await delay(500); }
sum = await getSummary(page); console.log('after session set', JSON.stringify(sum.counts), JSON.stringify((sum.servers||[]).map(x=>[x.name,x.status,x.tools?.length])));
if (!(sum.servers||[]).some(x=>x.status==='connected')) { const rv = await api(page, '/api/dsh-mcp/resume', 'POST', { cwd: P }); console.log('resume', rv.status, rv.text.slice(0,200)); for (let i=0;i<40;i++) { sum = await getSummary(page); if ((sum.servers||[]).some(x=>x.status==='connected')) break; await delay(500); } }
await delay(1000);
const before = mockLines().length;
const prompt = 'HP5 list after restart. ws_mcp_list. [HP_CALL_B64:' + Buffer.from(JSON.stringify({name:'ws_mcp_list',arguments:{}})).toString('base64') + ']';
const r = await sendPrompt(page, prompt, 'HP-MOCK tool result received'); console.log('send', r.clicked, r.matched, 'tail', r.body.slice(-700).replace(/\n+/g,' | '));
const lines = mockLines().slice(before); fs.writeFileSync(path.join(HP,'logs','12-after-restart-request.json'), JSON.stringify(lines,null,2));
const reqs=lines.filter(l=>l.kind==='request'); for (const q of reqs) console.log('tools', q.toolNames?.length, JSON.stringify(summarize(q.toolNames||[])));
console.log('att', JSON.stringify(lines.filter(l=>l.kind==='toolcall-attempt')));
const withTools=reqs.filter(q=>q.toolNames?.length).at(-1); if (withTools) fs.writeFileSync(path.join(HP,'state','after-restart-toolnames.json'), JSON.stringify(withTools.toolNames,null,2));
ev = page.takeEvents(); fs.writeFileSync(path.join(HP,'logs','12-restart-console-events-after.json'), JSON.stringify(ev,null,2)); console.log('events2', JSON.stringify(ev).slice(0,1200));
await page.screenshot('12-after-restart'); await page.close();
