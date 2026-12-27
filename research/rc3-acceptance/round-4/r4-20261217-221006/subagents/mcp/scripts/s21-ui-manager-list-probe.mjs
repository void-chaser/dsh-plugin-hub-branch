import { attach, api, saveJson, sleep, snap } from './mcp-lib.mjs';
const page=await attach(); page.takeEvents();
let sn=await snap(page); console.log('texts count', sn.texts.length, JSON.stringify(sn.texts).slice(0,300));
if(!sn.texts.length){ const m=await page.eval(()=>{ const bs=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length>0 && (b.innerText||'').trim()==='管理'); if(!bs.length) return false; bs[0].click(); return true; }); console.log('click 管理', m); await sleep(1200); sn=await snap(page); }
console.log('dialog text', JSON.stringify(sn.texts).slice(0,3000));
const btn=await page.eval(()=>{ const d=[...document.querySelectorAll('[role=dialog],dialog')].filter(e=>e.getClientRects().length>0); const scope=d[0]||document; return [...scope.querySelectorAll('button')].map(b=>({t:(b.innerText||'').trim().slice(0,30),a:b.getAttribute('aria-label'),title:b.title})).slice(0,80); });
console.log('dialog buttons', JSON.stringify(btn).slice(0,3000));
await page.screenshot('21-manager-modal-list'); saveJson('s21-manager-modal-snapshot.json', sn);
await page.close();