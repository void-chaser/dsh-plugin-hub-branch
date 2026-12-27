import { delay, cleanText } from '../../../scripts/env.mjs';
import { connect, saveJson } from './lib-usage.mjs';
const page = await connect();
// menu should still be open from previous script (same tab); click 模型 menuitem if exists else reopen
let r = await page.eval(() => { const b=[...document.querySelectorAll('[role=menuitem]')].find(x=>(x.innerText||'').includes('U Mock')); if(!b) return false; b.click(); return true; });
if (!r) { await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').startsWith('选择模型')); b && b.click(); }); await delay(500); r = await page.eval(() => { const b=[...document.querySelectorAll('[role=menuitem]')].find(x=>(x.innerText||'').includes('U Mock')); if(!b) return false; b.click(); return true; }); }
console.log('clicked menu item', r); await delay(1000);
const info = await page.eval(() => {
  const vis = el => { const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'; };
  const menuEls=[...document.querySelectorAll('[role=menu],[role=listbox],[role=dialog]')].filter(vis).map(e=>({tag:e.tagName,role:e.getAttribute('role'),cls:(typeof e.className==='string'?e.className:'').slice(0,80),text:(e.innerText||'').slice(0,1500)}));
  const items=[...document.querySelectorAll('[role=menuitem],[role=option],[role=menuitemradio],[role=button],button')].filter(vis).map(e=>({tag:e.tagName,role:e.getAttribute('role'),aria:e.getAttribute('aria-label'),text:(e.innerText||'').trim().slice(0,160),cls:(typeof e.className==='string'?e.className:'').slice(0,60)})).filter(x=>/U Mock|r4-mock/i.test((x.text||'')+(x.aria||'')));
  return {menuEls,items};
});
console.log(JSON.stringify(info,null,1).slice(0,5000));
await page.screenshot('u-27-model-submenu-open');
saveJson('model-submenu-probe.json', info);
await page.close();
