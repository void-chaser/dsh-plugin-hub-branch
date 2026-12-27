import fs from 'node:fs'; import path from 'node:path';
import { attach, api, saveJson, sleep, snap } from './mcp-lib.mjs';
const OUT = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/logs/subagents/mcp';
const S = JSON.parse(fs.readFileSync('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-4/r4-20261217-221006/temp/state-mcp/prep.json','utf8'));
const MOCK=OUT+'/mock-llm-requests.jsonl';
const countLines=()=>fs.readFileSync(MOCK,'utf8').trim().split('\n').filter(Boolean).length;
const page = await attach(); page.takeEvents();
const sum = async(tag)=>{ let r=await api(page,'/api/dsh-mcp/servers'); let s=r.json?.summary||r.json||{}; console.log(tag, JSON.stringify({cwd:path.basename(s.cwd||''), root:path.basename(s.projectRoot||''), n:(s.servers||[]).length, names:(s.servers||[]).map(x=>x.name).join(',')})); return s; };
await sum('s17 start');
async function callInCurrent(tag, tool, args, rootBase){
  const before=countLines();
  const srv='@'+rootBase+'/iso-echo';
  const payload={name:'ws_mcp_call',arguments:{server:srv,tool,arguments:args}};
  const text='R4-ISO-'+tag+' iso-echo '+tool+' [R4_CALL_B64:'+Buffer.from(JSON.stringify(payload)).toString('base64')+']';
  await page.eval(()=>{ const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0); if(!es.length) return false; const el=es[es.length-1]; el.focus(); const rg=document.createRange(); rg.selectNodeContents(el); rg.collapse(false); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(rg); return true; });
  await page.send('Input.insertText',{text}); await sleep(500);
  await page.eval(()=>{ const b=document.querySelector('button[aria-label="发送消息"]'); if(b) b.click(); return !!b; });
  let hit=false; const t0=Date.now(); while(Date.now()-t0<60000){ const b=await page.eval(()=>document.body.innerText); if(b.includes('R4-MOCK tool result received:')) { const idx=b.lastIndexOf('R4-MOCK tool result received:'); if(b.slice(idx).includes('marker')) { hit=true; break; } } await sleep(500); }
  await sleep(800);
  const sn=await snap(page); saveJson('s17-'+tag+'-snapshot.json', sn); await page.screenshot('17-'+tag);
  const lines=fs.readFileSync(MOCK,'utf8').trim().split('\n').filter(Boolean).slice(before).map(l=>JSON.parse(l));
  saveJson('s17-'+tag+'-requests.json', lines.map(x=>x.kind==='request'?{...x,toolNames:(x.toolNames||[]).length}:x));
  const idx=sn.body.lastIndexOf('R4-MOCK tool result received:');
  console.log('call',tag,JSON.stringify({hit,waited:Date.now()-t0,result:sn.body.slice(idx,idx+800).replace(/\n+/g,' | ').slice(0,800)}));
  return lines;
}
const wl=await callInCurrent('W-where','where',{tag:'W'}, S.dirs.W);
const clickP = await page.eval(()=>{ const b=[...document.querySelectorAll('button[aria-label]')].find(b=>b.getAttribute('aria-label').includes('R4 MCP workspace P') && b.getAttribute('aria-label').includes('新建会话')); if(!b) return null; b.click(); return b.getAttribute('aria-label'); });
console.log('clicked P new', clickP); await sleep(2500); await sum('after P new session');
let snp=await snap(page); console.log('P body', JSON.stringify(snp.body.slice(0,180)));
const pl=await callInCurrent('P-where','where',{tag:'P'}, S.dirs.P);
const reqW=wl.filter(x=>x.kind==='request').at(-1); const reqP=pl.filter(x=>x.kind==='request').at(-1);
console.log('mcp direct counts W/P', (reqW?.toolNames||[]).filter(n=>n.startsWith('mcp__')).length, (reqP?.toolNames||[]).filter(n=>n.startsWith('mcp__')).length);
await page.close();