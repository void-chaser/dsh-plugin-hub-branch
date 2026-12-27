import fs from 'node:fs';
import { setInputValue } from '../../../scripts/lib/ui.mjs';
import { attach, api, saveJson, snap, buttonRect, mouseClick, sleep } from './mcp-lib.mjs';
const T=(p,ms,label)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error('TIMEOUT '+label)),ms))]);
const page=await attach(); page.takeEvents();
const reqs=[]; page.on('Network.requestWillBeSent', p=>{ const u=p.request?.url||''; if(u.includes('/api/dsh-mcp/')) reqs.push({url:u.replace(/^https?:\/\/[^/]+/,''),method:p.request.method,postData:p.request.postData||null}); }); await page.send('Network.enable');
const getSum=async()=>{ const r=await api(page,'/api/dsh-mcp/servers'); return r.json?.summary||r.json||{}; };
console.log('STEP attach ok');
let s=await getSum(); console.log('STEP summary', s.servers?.map(x=>x.name+':'+x.scope).filter(x=>x.startsWith('rename')).join(','));
let vd=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].filter(e=>e.getClientRects().length>0).length); console.log('visible dialogs',vd);
if(!vd){ await page.eval(()=>{ const b=document.querySelector('[data-dsh-mcp-float]'); if(b) b.click(); }); await sleep(500); await page.eval(()=>{ const bs=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length>0 && (b.innerText||'').trim()==='管理'); if(bs.length) bs[0].click(); }); await sleep(800); }
console.log('STEP manager open', await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].filter(e=>e.getClientRects().length>0).map(e=>(e.innerText||'').slice(0,120))));
const clicked=await page.eval(()=>{ const dlg=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getClientRects().length>0); if(!dlg) return 'no-dialog'; const bs=[...dlg.querySelectorAll('button')].filter(b=>(b.innerText||'').trim()==='编辑' && b.getClientRects().length>0); for(const b of bs){ let a=b.parentElement; for(let i=0;i<8&&a;i++){ const lines=(a.innerText||'').split('\n').map(x=>x.trim()); if(lines.includes('rename-me-2') && (a.innerText||'').length<900){ b.click(); return 'clicked-edit'; } a=a.parentElement; } } return 'not-found'; });
console.log('STEP edit click', clicked); await sleep(800);
let f1=await page.eval(()=>({title:document.querySelector('#dm-form-title')?.innerText||null, name:document.querySelector('#dm-f-name')?.value||null, scope:document.querySelector('#dm-f-scope')?.value||null, disabled:document.querySelector('#dm-f-scope')?.disabled||false})); console.log('STEP edit form', JSON.stringify(f1));
await page.screenshot('25-scope-edit-before');
await setInputValue(page,'#dm-f-scope','global'); console.log('STEP set scope global');
let f2=await page.eval(()=>({title:document.querySelector('#dm-form-title')?.innerText||null, name:document.querySelector('#dm-f-name')?.value||null, scope:document.querySelector('#dm-f-scope')?.value||null})); console.log('STEP after set', JSON.stringify(f2));
await sleep(300); let f3=await page.eval(()=>({title:document.querySelector('#dm-form-title')?.innerText||null, name:document.querySelector('#dm-f-name')?.value||null, scope:document.querySelector('#dm-f-scope')?.value||null})); console.log('STEP after 300ms', JSON.stringify(f3));
await page.screenshot('25-scope-edit-after');
let br=await page.eval(()=>{ const dlg=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getClientRects().length>0); if(!dlg) return null; const els=[...dlg.querySelectorAll('button,[role=button]')]; const el=els.find(e=>(e.innerText||'').trim()==='保存'); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}; }); console.log('STEP saverect', JSON.stringify(br));
if(br){ await mouseClick(page,br.cx,br.cy); console.log('STEP clicked save'); }
try { await sleep(800); let f4=await T(page.eval(()=>({title:document.querySelector('#dm-form-title')?.innerText||null, dlg:[...document.querySelectorAll('[role=dialog]')].filter(e=>e.getClientRects().length>0).map(e=>(e.innerText||'').slice(0,300))})),6000,'after-save-read'); console.log('STEP after save', JSON.stringify(f4).slice(0,800)); } catch(e){ console.log('HANG', e.message); saveJson('s25-requests.json',reqs); process.exit(0); }
try { s=await getSum(); console.log('STEP summary after save', s.servers.map(x=>x.name+':'+x.scope+':'+x.status).join(',').slice(0,1200)); } catch(e){ console.log('HANG summary',e.message); }
saveJson('s25-requests.json', reqs);
console.log('REQS nonGET', JSON.stringify(reqs.filter(r=>r.method!=='GET').map(r=>({m:r.method,u:r.url.slice(0,130),post:(r.postData||'').slice(0,250)}))).slice(0,2000));
await page.close(); console.log('DONE');