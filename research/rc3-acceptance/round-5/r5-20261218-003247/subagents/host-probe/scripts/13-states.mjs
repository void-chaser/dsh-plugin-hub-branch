import fs from 'node:fs'; import path from 'node:path';
import { HP, delay, attach, api, mockLines, summarize, sendPrompt, getSummary, P, W } from './driver.mjs';
const out = (n, o) => fs.writeFileSync(path.join(HP,'logs',n), JSON.stringify(o,null,2));
function slim(s){ return {cwd:s.cwd, counts:s.counts, servers:(s.servers||[]).map(x=>({name:x.name,status:x.status,enabled:x.enabled,tools:(x.tools||[]).length,disabledTools:x.disabledTools,scope:x.scope})) }; }
const call = (name, args) => ' [HP_CALL_B64:' + Buffer.from(JSON.stringify({name, arguments:args})).toString('base64') + ']';
const page = await attach();
const all = { steps: [] };
async function turn(label, prompt){
  const before = mockLines().length;
  const r = await sendPrompt(page, prompt, 'HP-MOCK tool result received', 60000);
  await delay(500);
  const ls = mockLines().slice(before); out('13-'+label+'-request.json', ls);
  const reqs = ls.filter(l=>l.kind==='request' && l.toolNames?.length);
  const last = reqs.at(-1);
  const sm = last ? summarize(last.toolNames) : null;
  if (last) fs.writeFileSync(path.join(HP,'state','13-'+label+'-toolnames.json'), JSON.stringify(last.toolNames,null,2));
  const att = ls.filter(l=>l.kind==='toolcall-attempt').map(a=>({name:a.name,present:a.present}));
  const rec = {label, matched:r.matched, clicked:r.clicked, tools:sm, attempts:att, replyTail:r.body.slice(-450)};
  all.steps.push(rec); out('13-states.json', all); console.log(label, JSON.stringify(rec).slice(0,900));
  await page.screenshot('13-'+label); return rec;
}
let s = await getSummary(page); console.log('start', JSON.stringify(slim(s)));

// 1. server disabled via PATCH
let p = await api(page,'/api/dsh-mcp/servers?name=hp-echo-1&scope=project&cwd='+encodeURIComponent(P),'PATCH',{enabled:false});
console.log('PATCH disable', p.status, p.text.slice(0,200));
await delay(2000); s = await getSummary(page); all.afterServerDisabled = slim(s); out('13-states.json', all); console.log('afterServerDisabled', JSON.stringify(all.afterServerDisabled));
let r = await turn('server-disabled-list', 'HP5 server disabled state. ws_mcp_list.' + call('ws_mcp_list', {}));
let r2 = await turn('server-disabled-echo', 'HP5 disabled server echo call.' + call('ws_mcp_call', {server:'@'+P+'/hp-echo-1', tool:'echo', arguments:{message:'hp5-while-disabled'}}));

// 2. re-enable
p = await api(page,'/api/dsh-mcp/servers?name=hp-echo-1&scope=project&cwd='+encodeURIComponent(P),'PATCH',{enabled:true});
console.log('PATCH enable', p.status, p.text.slice(0,200));
for (let i=0;i<40;i++){ s=await getSummary(page); const sv=(s.servers||[]).find(x=>x.name==='hp-echo-1'); if (sv && sv.status==='connected') break; await delay(500); }
await delay(800); s=await getSummary(page); all.afterServerEnabled=slim(s); out('13-states.json', all); console.log('afterServerEnabled', JSON.stringify(all.afterServerEnabled));
r = await turn('server-reenabled-list', 'HP5 server re-enabled. ws_mcp_list.' + call('ws_mcp_list', {}));
r2 = await turn('server-reenabled-echo', 'HP5 re-enabled echo.' + call('ws_mcp_call', {server:'@'+P+'/hp-echo-1', tool:'echo', arguments:{message:'hp5-after-reenable'}}));

// 3. switch plugin session to W, then back to P
p = await api(page,'/api/dsh-mcp/session','POST',{cwd:W}); console.log('setSession W', p.status, p.text.slice(0,200));
await delay(1500); s=await getSummary(page); all.afterSwitchW=slim(s); out('13-states.json', all); console.log('afterSwitchW', JSON.stringify(all.afterSwitchW));
r = await turn('session-w-list', 'HP5 session W workspace. ws_mcp_list.' + call('ws_mcp_list', {}));
p = await api(page,'/api/dsh-mcp/session','POST',{cwd:P}); console.log('setSession P', p.status, p.text.slice(0,200));
for (let i=0;i<40;i++){ s=await getSummary(page); const sv=(s.servers||[]).find(x=>x.name==='hp-echo-1'); if (sv && sv.status==='connected') break; await delay(500); }
await delay(800); s=await getSummary(page); all.afterSwitchBackP=slim(s); out('13-states.json', all); console.log('afterSwitchBackP', JSON.stringify(all.afterSwitchBackP));
r = await turn('session-back-p-list', 'HP5 back to P. ws_mcp_list.' + call('ws_mcp_list', {}));

// 4. tool-level disable: echo
p = await api(page,'/api/dsh-mcp/tool-disable?cwd='+encodeURIComponent(P),'PATCH',{server:'@'+P+'/hp-echo-1', tool:'echo', disabled:true});
console.log('tool-disable echo', p.status, p.text.slice(0,300));
await delay(800); s=await getSummary(page); all.afterToolDisable=slim(s); out('13-states.json', all); console.log('afterToolDisable', JSON.stringify(all.afterToolDisable));
r = await turn('tool-disabled-list', 'HP5 echo tool disabled. ws_mcp_list.' + call('ws_mcp_list', {}));
r2 = await turn('tool-disabled-echo', 'HP5 echo tool disabled call.' + call('ws_mcp_call', {server:'@'+P+'/hp-echo-1', tool:'echo', arguments:{message:'hp5-echo-disabled'}}));
r = await turn('tool-disabled-where', 'HP5 where still allowed.' + call('ws_mcp_call', {server:'@'+P+'/hp-echo-1', tool:'where', arguments:{}}));

// restore
p = await api(page,'/api/dsh-mcp/tool-disable?cwd='+encodeURIComponent(P),'PATCH',{server:'@'+P+'/hp-echo-1', tool:'echo', disabled:false});
console.log('tool-enable echo', p.status, p.text.slice(0,200));
await delay(800); s=await getSummary(page); all.afterToolEnable=slim(s); out('13-states.json', all); console.log('afterToolEnable', JSON.stringify(all.afterToolEnable));
r = await turn('tool-reenabled-echo', 'HP5 echo enabled again.' + call('ws_mcp_call', {server:'@'+P+'/hp-echo-1', tool:'echo', arguments:{message:'hp5-echo-restored'}}));
out('13-states.json', all);
await page.close();
