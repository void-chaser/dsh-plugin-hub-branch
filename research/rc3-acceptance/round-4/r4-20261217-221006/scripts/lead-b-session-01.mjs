import fs from 'node:fs'; import path from 'node:path';
import {R4, delay} from './env.mjs';
import {ensureBrowser, listPages, Page, hostUrl, SNAPSHOT_FN} from './lib/ui.mjs';
const log=(m,o)=>console.log('['+m+']',JSON.stringify(o??'').slice(0,1200));
const url=hostUrl('b'); const origin=new URL(url).origin; const br=await ensureBrowser(); const ps=await listPages(br.port); const t=ps.find(p=>(p.url||'').startsWith(origin)); if(!t) throw new Error('no B page'); const p=await Page.attach(t); await p.setViewport(1280,900); await delay(300);
let snap=await p.eval(SNAPSHOT_FN); log('initial',{body:snap.body.slice(0,700)});
const msg='R4 B 聚合：你好，本地验收，请只回复。';
const ed=await p.eval(()=>{const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0); if(!es.length)return null; const el=es[es.length-1]; el.focus(); const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r); return {n:es.length, text:el.innerText.slice(0,80)};}); log('editor',ed); if(!ed) throw new Error('no visible editor');
await p.send('Input.insertText',{text:msg}); await delay(400);
const before=fs.existsSync(path.join(R4,'logs','mock-llm-b-requests.jsonl'))?fs.readFileSync(path.join(R4,'logs','mock-llm-b-requests.jsonl'),'utf8').trim().split('\n').filter(Boolean).length:0;
const send=await p.eval(()=>{for(const a of ['发送消息','Send message']){const b=document.querySelector('button[aria-label="'+a+'"]'); if(b){b.click();return a;}} return null;}); log('send',send); if(!send) throw new Error('no send button');
let got=false; const t0=Date.now(); while(Date.now()-t0<90000){const b=await p.eval(()=>document.body.innerText); if(b.includes('R4-MOCK-REPLY')){got=true;break;} await delay(400);} const waited=Date.now()-t0; log('reply',{got,waited}); await delay(1800); snap=await p.eval(SNAPSHOT_FN); log('after',{tail:snap.body.slice(-1400)});
const shot=await p.screenshot('r4-b-02-first-reply');
const apis={}; for(const kurl of [['mcpServers','/api/dsh-mcp/servers'],['usageTrend','/api/dsh-provider-usage/trend?days=1'],['usageHealth','/api/dsh-provider-usage/health'],['notifierStatus','/api/dsh-notifier/status'],['notifierHistory','/api/dsh-notifier/history']]){ const k=kurl[0],u=kurl[1]; apis[k]=await p.eval(async(u)=>{const r=await fetch(u); const text=await r.text(); return {status:r.status,text:text.slice(0,12000)};},u); }
const newLines=fs.existsSync(path.join(R4,'logs','mock-llm-b-requests.jsonl'))?fs.readFileSync(path.join(R4,'logs','mock-llm-b-requests.jsonl'),'utf8').trim().split('\n').filter(Boolean).slice(before):[]; const reqs=newLines.map(l=>{try{return JSON.parse(l)}catch{return l}}); log('reqs',reqs.map(r=>({kind:r.kind,model:r.model,lastRole:r.lastRole,messageCount:r.messageCount,lastUser:r.lastUser?.slice(0,100),lastToolContent:r.lastToolContent?.slice(0,200)})));
fs.writeFileSync(path.join(R4,'logs','lead-b-session-01.json'),JSON.stringify({got,waited,message:msg,bodyTail:snap.body.slice(-3500),events:p.takeEvents().slice(0,20),reqs,apis,shot},null,2));
await p.close(); process.exit(got?0:1);
