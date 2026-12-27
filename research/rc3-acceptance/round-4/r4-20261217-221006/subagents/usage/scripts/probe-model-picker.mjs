import { delay, cleanText } from '../../../scripts/env.mjs';
import { connect, saveJson } from './lib-usage.mjs';
const page = await connect();
const clicked = await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').startsWith('选择模型')); if(!b) return null; b.click(); return b.getAttribute('aria-label'); });
console.log('clicked', clicked); await delay(900);
const info = await page.eval(() => {
  const vis = el => { const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'; };
  const menuEls=[...document.querySelectorAll('[role=menu],[role=listbox],[role=dialog],[data-radix-popper-content-wrapper],[class*=menu],[class*=Menu]')].filter(vis).map(e=>({tag:e.tagName,role:e.getAttribute('role'),cls:(typeof e.className==='string'?e.className:'').slice(0,80),text:(e.innerText||'').slice(0,1000)}));
  const items=[...document.querySelectorAll('[role=menuitem],[role=option],[role=menuitemradio],[role=menuitemcheckbox],[role=button],button')].filter(vis).map(e=>({tag:e.tagName,role:e.getAttribute('role'),aria:e.getAttribute('aria-label'),text:(e.innerText||'').trim().slice(0,120),cls:(typeof e.className==='string'?e.className:'').slice(0,60)})).filter(x=>/U Mock|r4-mock/i.test((x.text||'')+(x.aria||'')));
  return {menuEls,items,bodyTail:document.body.innerText.slice(-1200)};
});
console.log(JSON.stringify(info,null,1).slice(0,5000));
await page.screenshot('u-26-model-picker-open');
saveJson('model-picker-probe.json', info);
await page.close();
