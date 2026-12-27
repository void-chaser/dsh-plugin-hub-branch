import fs from 'node:fs'; import path from 'node:path';
import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { delay, R3 } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const adapter = path.join(R3, 'scripts', 'r3-usage-adapter.mjs');
const rect = await page.eval(() => { const i=[...document.querySelectorAll('[role=dialog] input.dou-input')].find(x=>x.getBoundingClientRect().width>0); if(!i) return null; i.focus(); i.select(); const r=i.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; });
console.log('rect', rect);
if (rect) { await page.eval(() => { const i=[...document.querySelectorAll('[role=dialog] input.dou-input')].find(x=>x.getBoundingClientRect().width>0); i.focus(); i.select(); }); await page.send('Input.insertText', { text: adapter }); }
await delay(500);
console.log('value', await page.eval(() => [...document.querySelectorAll('[role=dialog] input.dou-input')].find(x=>x.getBoundingClientRect().width>0)?.value));
const st = await page.eval(() => [...document.querySelectorAll('[role=dialog] button')].filter(x=>x.getBoundingClientRect().width>0).map(x=>({t:x.innerText.trim(), d:x.disabled})).filter(x=>/检测文件|确认添加/.test(x.t)));
console.log('btnState', JSON.stringify(st));
await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getBoundingClientRect().width>0 && x.innerText.trim()==='检测文件'); if (b && !b.disabled) b.click(); });
await delay(1500);
let txt = await page.eval(() => [...document.querySelectorAll('[role=dialog]')].filter(d=>d.innerText.includes('Settings · Provider Usage'))[0].innerText);
console.log('AFTER_INSPECT', txt.slice(-900));
await page.screenshot('u-10-adapter-inspected', false);
await page.close(); process.exit(0);