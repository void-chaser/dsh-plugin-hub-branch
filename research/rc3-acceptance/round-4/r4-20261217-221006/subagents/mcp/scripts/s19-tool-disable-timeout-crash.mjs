import fs from 'node:fs'; import path from 'node:path';
import { attach, api, saveJson, sleep, snap } from './mcp-lib.mjs';
const OUT='WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp';
const HOME='WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/home-mcp';
const S=JSON.parse(fs.readFileSync('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/state-mcp/prep.json','utf8'));
const page=await attach(); page.takeEvents();
const getSum=async()=>{ const r=await api(page,'/api/dsh-mcp/servers'); return r.json?.summary||r.json||{}; };
const find=(s,n)=> (s.servers||[]).find(x=>x.name===n);
let s=await getSum(); const P=s.projectRoot; const rootP=P;
const mk=async(name,args)=>{ const payload={name:'ws_mcp_call',arguments:{server:'@'+rootP+'/iso-echo',tool:name,arguments:args}}; return 'R4-S19 '+name+' '+JSON.stringify(args||{})+' [R4_CALL_B64:'+Buffer.from(JSON.stringify(payload)).toString('base64')+']'; };
const send=async(label,text,timeoutMs=60000)=>{
 const b0=await page.eval(()=>document.body.innerText); const cnt0=(b0.match(/R4-MOCK tool result received:/g)||[]).length;
 await page.eval(()=>{ const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0); if(!es.length) return false; const el=es[es.length-1]; el.focus(); const rg=document.createRange(); rg.selectNodeContents(el); rg.collapse(false); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(rg); return true; });
 await page.send('Input.insertText',{text}); await sleep(500); await page.eval(()=>{ const b=document.querySelector('button[aria-label="发送消息"]'); if(b) b.click(); return !!b; });
 const t0=Date.now(); let hit=false; while(Date.now()-t0<timeoutMs){ const b=await page.eval(()=>document.body.innerText); if((b.match(/R4-MOCK tool result received:/g)||[]).length>cnt0){ hit=true; break; } await sleep(500); }
 await sleep(700); const sn=await snap(page); saveJson('s19-'+label+'-snapshot.json', sn); await page.screenshot('19-'+label);
 const idx=sn.body.lastIndexOf('R4-MOCK tool result received:');
 console.log(label, JSON.stringify({hit,waited:Date.now()-t0,result:sn.body.slice(idx,idx+900).replace(/\n+/g,' | ').slice(0,900)}));
 return {hit,waited:Date.now()-t0,sn};
};
let r=await api(page,'/api/dsh-mcp/tool-disable?cwd='+encodeURIComponent(P),'PATCH',{server:'@'+S.dirs.W+'/iso-echo',tool:'echo',disabled:true}); console.log('tool-disable wrong-ws', r.status, r.text.slice(0,200));
r=await api(page,'/api/dsh-mcp/tool-disable?cwd='+encodeURIComponent(P),'PATCH',{server:'@'+P+'/iso-echo',tool:'echo',disabled:true}); console.log('tool-disable echo', r.status, r.text.slice(0,200));
try { console.log('user-state', fs.readFileSync(HOME+'/@wingsky-1/dsh-mcp-manager/user-state.json','utf8').slice(0,400)); } catch(e) { console.log('user-state read err', String(e).slice(0,120)); }
await send('echo-disabled', await mk('echo',{message:'should-be-denied'}));
r=await api(page,'/api/dsh-mcp/tool-disable?cwd='+encodeURIComponent(P),'PATCH',{server:'@'+P+'/iso-echo',tool:'echo',disabled:false}); console.log('tool-enable echo', r.status, r.text.slice(0,100));
await send('echo-reenabled', await mk('echo',{message:'after-reenable'}));
r=await api(page,'/api/dsh-mcp/servers?name=iso-echo&scope=project&cwd='+encodeURIComponent(P),'PATCH',{toolCallTimeoutMs:800}); console.log('set timeout 800', r.status, r.text.slice(0,80)); await sleep(500);
await send('timeout', await mk('sleep',{ms:2500,tag:'timeout-s19'}), 50000);
s=await getSum(); console.log('after timeout summary', JSON.stringify(find(s,'iso-echo')?.status), JSON.stringify(s.counts));
r=await api(page,'/api/dsh-mcp/servers?name=iso-echo&scope=project&cwd='+encodeURIComponent(P),'PATCH',{toolCallTimeoutMs:15000}); console.log('restore timeout', r.status);
await send('after-timeout-echo', await mk('echo',{message:'after-timeout-echo'}));
const beforeCrash=find(await getSum(),'iso-echo')?.status;
await send('crash', await mk('crash',{}), 30000);
const seq=[]; const t0=Date.now(); while(Date.now()-t0<20000){ const st=find(await getSum(),'iso-echo'); seq.push({t:Date.now()-t0,status:st?.status}); if(seq.length>3 && st?.status==='connected') break; await sleep(400); } console.log('status seq after crash', JSON.stringify(seq.slice(0,40)));
await sleep(1000); let sAfter=await getSum(); console.log('after crash final', JSON.stringify({status:find(sAfter,'iso-echo')?.status,counts:sAfter.counts}));
const crashLog=fs.readFileSync(OUT+'/echo-iso-P.jsonl','utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)); console.log('last echo log lines', JSON.stringify(crashLog.slice(-4)).slice(0,800));
await send('after-crash-echo', await mk('echo',{message:'after-crash'}), 30000);
saveJson('s19-crash-status-seq.json', seq);
await page.close();