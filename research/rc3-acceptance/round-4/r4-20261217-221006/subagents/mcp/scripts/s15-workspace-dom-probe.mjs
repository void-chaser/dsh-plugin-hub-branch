import { attach, saveJson, sleep, snap } from './mcp-lib.mjs';
const page = await attach();
const info = await page.eval(() => { const bs=[...document.querySelectorAll('button,[role=button],[role=menuitem],[role=tab]')].filter(e=>e.getClientRects().length>0); return bs.map(e=>({t:(e.innerText||'').trim().slice(0,40), a:e.getAttribute('aria-label'), title:e.getAttribute('title'), cls:(typeof e.className==='string'?e.className:'').slice(0,40)})).filter(x=>x.t||x.a||x.title).slice(0,80); });
console.log(JSON.stringify(info).slice(0,4000));
const row = await page.eval(() => { const el=[...document.querySelectorAll('[role=treeitem]')].find(e=>(e.innerText||'').includes('R4 MCP workspace W')); if(!el) return null; const out=[]; let n=el; for(let i=0;i<4&&n;i++,n=n.parentElement){ out.push({tag:n.tagName, cls:(typeof n.className==='string'?n.className:'').slice(0,60), html:n.outerHTML.slice(0,600), buttons:[...n.querySelectorAll('button')].map(b=>({t:(b.innerText||'').slice(0,30),a:b.getAttribute('aria-label'),title:b.title}))}); } return out; });
console.log('row', JSON.stringify(row).slice(0,4500));
await page.close();