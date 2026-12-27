
import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { SNAPSHOT_FN } from './lib/ui.mjs';
const b = await ensureBrowser(); const pages = await listPages(b.port);
const t = pages.find(p=>p.url.includes('127.0.0.1:4961'));
const page = await Page.attach(t); await page.setViewport(1280,900);
const snap = await page.eval(SNAPSHOT_FN);
console.log('TEXT', snap.body.slice(0,600));
console.log('INPUTS', JSON.stringify(snap.inputs.slice(0,20)));
console.log('BTNS', JSON.stringify(snap.buttons.filter(b=>/新会话|发送|附件|模型|R3 Mock/i.test(b.text+b.aria)).slice(0,20)));
console.log('contenteditables', await page.eval(()=>[...document.querySelectorAll('[contenteditable=true],[role=textbox]')].map(e=>({tag:e.tagName, aria:e.getAttribute('aria-label'), ph:e.getAttribute('placeholder')||e.getAttribute('data-placeholder'), cls:e.className.slice?.(0,60)}))));
await page.screenshot('s-01-main-mock', false);
await page.close(); process.exit(0);
