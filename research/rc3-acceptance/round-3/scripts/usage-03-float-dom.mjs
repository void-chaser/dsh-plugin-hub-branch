import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { delay } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const info = await page.eval(() => [...document.querySelectorAll('body *')].filter(e => { const s = (e.innerText||''); return s && s.length < 60 && /无数据|r3mock|MCP 1\/1/.test(s); }).map(e => ({ tag: e.tagName, txt: (e.innerText||'').trim().slice(0,40), aria: e.getAttribute('aria-label'), title: e.getAttribute('title'), cls: String(e.className||'').slice(0,60), r: (()=>{const r=e.getBoundingClientRect(); return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];})() })).filter(x=>x.r[1] < 140));
console.log(JSON.stringify(info).slice(0,3000));
await page.close(); process.exit(0);