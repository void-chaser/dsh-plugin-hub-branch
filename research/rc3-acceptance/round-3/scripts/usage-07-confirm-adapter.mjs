import fs from 'node:fs'; import path from 'node:path';
import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { delay, R3 } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const dlg = () => page.eval(() => [...document.querySelectorAll('[role=dialog]')].filter(d=>d.innerText.includes('Settings · Provider Usage'))[0].innerText);
await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getBoundingClientRect().width>0 && x.innerText.trim()==='检测文件'); if (b) b.click(); });
await delay(1500);
let txt = await dlg(); console.log('AFTER_DETECT', txt.slice(-700));
await page.screenshot('u-13-adapter-detected', false);
const confirmState = await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='确认添加' && x.getBoundingClientRect().width>0); return b ? !b.disabled : null; });
console.log('confirmEnabled', confirmState);
if (confirmState) { await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='确认添加' && x.getBoundingClientRect().width>0); b.click(); }); await delay(1500); }
txt = await dlg(); console.log('AFTER_ADD', txt.slice(-900));
await page.screenshot('u-14-adapter-added', false);
for (const p of ['/api/dsh-provider-usage/adapters.json', '/api/dsh-provider-usage/stats?provider=r3mock', '/api/dsh-provider-usage/health']) { const out = await page.eval(async (p) => { const r=await fetch(p); const t=await r.text(); return { status:r.status, body:t.slice(0,1500) }; }, p); console.log('API', p, out.status, out.body.slice(0,700)); fs.writeFileSync(R3 + '/logs/usage-07-' + p.split('/').pop().replace(/[?=&]/g,'_') + '.json', JSON.stringify(out)); }
await page.close(); process.exit(0);