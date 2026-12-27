import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, SNAPSHOT_FN } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
const log = (m,o)=>console.log('['+m+']', JSON.stringify(o??'').slice(0,1200));
const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'), 2500); await delay(1500); await dismissOnboarding(page);
let snap = await page.eval(SNAPSHOT_FN); log('initial', { text: snap.body.slice(0,500) });
const needsWorkspace = await page.eval(() => /Choose a workspace to start/.test(document.body.innerText));
if (needsWorkspace) {
  await page.eval(() => document.querySelector('button[aria-label="Choose workspace"]').click()); await delay(600);
  const chosen = await page.eval(() => { const menu=document.querySelector('[role=menu]'); if(!menu) return false; const leaves=[...menu.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.innerText||'').trim()==='R4 A isolated workspace'); if(leaves.length){ leaves[0].click(); return true; } return false; });
  log('chooseWorkspace', { chosen }); await delay(1500);
}
snap = await page.eval(SNAPSHOT_FN); log('afterChoose', { text: snap.body.slice(0,700) });
const cs1 = await page.eval(async () => { const r=await fetch('/api/dsh-mcp/servers'); return { status:r.status, body: (await r.text()).slice(0,600) }; }); log('mcpServersAfterSession', cs1);
const text='R4 阶段一：你好，本地验收测试。请只回复一句话。';
const editor = await page.eval(() => { const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0); if(!es.length) return null; const el=es[es.length-1]; el.focus(); const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(r); return { n: es.length, ce: el.innerText.slice(0,80) }; });
log('editor', editor); if (!editor) throw new Error('no visible editor');
await page.send('Input.insertText', { text }); await delay(500);
const typed = await page.eval(() => [...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.innerText.slice(0,200))); log('typed', typed);
const beforeReq = fs.existsSync(path.join(R4,'logs','mock-llm-a-requests.jsonl')) ? fs.readFileSync(path.join(R4,'logs','mock-llm-a-requests.jsonl'),'utf8').trim().split('\n').filter(Boolean).length : 0;
const sendSel = await page.eval(() => { for (const a of ['发送消息','Send message']) { const b=document.querySelector('button[aria-label="'+a+'"]'); if (b) { b.click(); return a; } } return null; }); log('clickedSend', sendSel); if (!sendSel) throw new Error('no send button');
let got=false; const t0=Date.now(); while (Date.now()-t0<120000) { const body=await page.eval(()=>document.body.innerText); if (body.includes('R4-MOCK-REPLY')) { got=true; break; } await delay(500); }
const waited=Date.now()-t0; snap=await page.eval(SNAPSHOT_FN); log('afterReply', { got, waited, tail: snap.body.slice(-1600) });
await page.screenshot('r4-09-first-mock-reply');
const lines=fs.existsSync(path.join(R4,'logs','mock-llm-a-requests.jsonl')) ? fs.readFileSync(path.join(R4,'logs','mock-llm-a-requests.jsonl'),'utf8').trim().split('\n').filter(Boolean).slice(beforeReq) : [];
const reqs=lines.map(l=>{try{return JSON.parse(l)}catch{return l}}); log('mockRequests', reqs.map(r=>({kind:r.kind,model:r.model,lastRole:r.lastRole,msgCount:r.messageCount,toolNames:r.toolNames?.slice(0,10),auth:r.authPresent,lastUser:r.lastUser?.slice(0,80)})));
const out={got,waited,message:text,bodyTail:snap.body.slice(-2500),reqs,events:page.takeEvents().slice(0,20),mcpServersAfterSession:cs1};
fs.writeFileSync(path.join(R4,'logs','lead-session-01.json'), JSON.stringify(out,null,2));
await page.close(); process.exit(got?0:1);
