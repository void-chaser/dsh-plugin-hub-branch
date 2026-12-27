import fs from 'node:fs'; import path from 'node:path';
import { HP, delay, attach, api, mockLines, summarize, sendPrompt, getSummary, P, SVC, ECHOLOG } from './driver.mjs';
const NODE = 'D:/Apps/NodeJS/node.exe';
const page = await attach(); const before = mockLines().length;
fs.writeFileSync(ECHOLOG, '');
const payload = { name: 'hp-echo-1', transport: 'stdio', enabled: true, command: NODE, args: [path.join(HP,'scripts','echo-mcp.mjs')], env: { HP_ECHO_LOG: ECHOLOG, HP_ECHO_MARKER: 'hp-p-1', HP_ECHO_LABEL: 'hp-echo-1' }, cwd: P, scope: 'project', serverCwd: SVC };
fs.writeFileSync(path.join(HP,'state','server-create-payload.json'), JSON.stringify(payload, null, 2));
const post = await api(page, '/api/dsh-mcp/servers', 'POST', payload); console.log('POST', post.status, post.text.slice(0,500));
let sum = null; let srv = null; for (let i=0;i<60;i++) { sum = await getSummary(page, P); srv = (sum.servers||[]).find(x=>x.name==='hp-echo-1'); if (srv && (srv.status==='connected' || srv.status==='failed')) break; await delay(500); }
console.log('server', JSON.stringify(srv).slice(0,1200)); fs.writeFileSync(path.join(HP,'state','server-object.json'), JSON.stringify(srv, null, 2)); fs.writeFileSync(path.join(HP,'logs','11-summary-after-add.json'), JSON.stringify(sum, null, 2));
await delay(1500);
const prompt = 'HP5 list after add。请调用 ws_mcp_list。[HP_CALL_B64:' + Buffer.from(JSON.stringify({name:'ws_mcp_list',arguments:{}})).toString('base64') + ']';
const r = await sendPrompt(page, prompt, 'HP-MOCK tool result received'); console.log('send', r.clicked, r.matched); console.log('tail', r.body.slice(-800).replace(/\n+/g, ' | '));
const lines = mockLines().slice(before); fs.writeFileSync(path.join(HP,'logs','11-after-add-request.json'), JSON.stringify(lines, null, 2));
const reqs = lines.filter(l=>l.kind==='request'); console.log('reqs', reqs.length); for (const q of reqs) console.log('tools', q.toolNames?.length, JSON.stringify(summarize(q.toolNames||[])));
console.log('att', JSON.stringify(lines.filter(l=>l.kind==='toolcall-attempt')));
const withTools = reqs.filter(q=>q.toolNames?.length).at(-1); if (withTools) fs.writeFileSync(path.join(HP,'state','after-add-toolnames.json'), JSON.stringify(withTools.toolNames, null, 2));
await page.screenshot('11-after-add'); await page.close();
