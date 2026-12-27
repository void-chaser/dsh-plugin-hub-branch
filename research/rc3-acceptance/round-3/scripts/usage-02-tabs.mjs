import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl, clickText } from './lib/ui.mjs';
import { R3, delay } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const dlgs = await page.eval(() => [...document.querySelectorAll('[role=dialog]')].map(d => d.innerText.slice(0,200)));
console.log('dialogs-before', dlgs.map(x=>x.slice(0,80)));
const out = {};
for (const [i, tab] of ['使用趋势', '用量报告', '历史报告', '适配器', '悬浮窗'].entries()) {
  const ok = await page.eval((tab) => { const b=[...document.querySelectorAll('button,[role=tab]')].find(x=>x.innerText.trim()===tab); if(!b) return false; b.click(); return true; }, tab);
  await delay(900); console.log('tab', tab, ok);
  const txt = await page.eval(() => { const ds=[...document.querySelectorAll('[role=dialog]')].filter(d=>d.innerText.includes('Settings · Provider Usage')); return ds.length ? ds[0].innerText : document.body.innerText.slice(-6000); });
  out[tab] = txt.slice(0, 6000);
  console.log('TEXT', tab, 'LEN', txt.length, txt.slice(0, 1200).replace(/\n+/g,' | '));
  await page.screenshot('u-0' + (i + 2) + '-usage-' + ({使用趋势:'trend',用量报告:'reports',历史报告:'history',适配器:'adapters',悬浮窗:'float'})[tab], false);
}
const floats = await page.eval(() => [...document.querySelectorAll('button,[role=button]')].filter(e => /无数据|r3mock|DeepSeek|MCP/.test((e.innerText||'') + (e.getAttribute('aria-label')||'')) && e.getBoundingClientRect().width>0 && e.getBoundingClientRect().top < 120).map(e => ({ t: (e.innerText||'').trim().slice(0,60), aria: e.getAttribute('aria-label'), title: e.getAttribute('title'), cls: (e.className||'').slice(0,50), rect: (()=>{const r=e.getBoundingClientRect(); return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];})() })));
console.log('FLOATS', JSON.stringify(floats).slice(0,1500));
fs.writeFileSync(R3 + '/logs/usage-02-tabs.json', JSON.stringify({ out, floats }, null, 1));
await page.close(); process.exit(0);