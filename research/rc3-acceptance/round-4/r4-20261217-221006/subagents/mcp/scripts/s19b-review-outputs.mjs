import fs from 'node:fs';
const OUT='WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp';
const rows=fs.readFileSync(OUT+'/mock-llm-requests.jsonl','utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
const reqs=rows.filter(x=>x.kind==='request');
console.log('total requests', reqs.length);
for (const r of reqs.slice(-8)) { console.log('REQ', r.messageCount, r.lastRole, 'TOOLRES=', (r.lastToolContent||'').replace(/\n/g,' ').slice(0,420)); }
const echoRows=fs.readFileSync(OUT+'/echo-iso-P.jsonl','utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
console.log('echo tail: ', JSON.stringify(echoRows.slice(-8)));
const ev=fs.existsSync(OUT+'/s19-crash-status-seq.json')?JSON.parse(fs.readFileSync(OUT+'/s19-crash-status-seq.json','utf8')):null; console.log('seq', JSON.stringify(ev));
const req=reqs.at(-1); console.log('last request tail', JSON.stringify({messageCount:req.messageCount,lastRole:req.lastRole,lastToolContent:(req.lastToolContent||'').slice(0,800)}));