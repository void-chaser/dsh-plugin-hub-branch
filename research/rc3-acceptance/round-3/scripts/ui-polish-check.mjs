
import fs from 'node:fs';
import path from 'node:path';
import { ensureBrowser, attachByUrl, hostUrl, clickText, clickSelector, setInputValue } from './lib/ui.mjs';
import { dismissOnboarding, openSettings } from './lib/flows.mjs';
import { delay, R3 } from './env.mjs';

const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin;
const page = await attachByUrl(b.port, origin); await page.setViewport(1280, 900); await delay(300);
await page.send('Page.reload', {}); await delay(2800); await delay(700);
await dismissOnboarding(page); await delay(400);
const log = {};
const bg = () => page.eval(() => getComputedStyle(document.body).backgroundColor);
log.bgInitial = await bg();
await openSettings(page); await delay(500);
// appearance buttons
const appearance = await page.eval(() => [...document.querySelectorAll('button,[role=radio]')].map(x => (x.innerText||'').trim()).filter(t => ['浅色','深色','跟随系统'].includes(t)));
log.appearanceButtons = appearance;
// selects in dialog
const sels = await page.eval(() => [...document.querySelectorAll('[role=dialog] select')].map((s,i) => ({ i, value: s.value, aria: s.getAttribute('aria-label'), options: [...s.options].map(o => o.textContent.trim()).slice(0,10) })));
log.selects = sels;
await clickText(page, '浅色', { selector: 'button', exact: true }).catch(e => { log.lightClickErr = e.message; });
await delay(800);
log.bgLight = await bg();
await page.screenshot('polish-01-light', false);
await clickText(page, '深色', { selector: 'button', exact: true }).catch(e => { log.darkClickErr = e.message; });
await delay(800);
log.bgDark = await bg();
await page.screenshot('polish-02-dark', false);
// language switch: select with option English
const langIdx = sels.find(s => s.options.some(o => /English/i.test(o)))?.i;
log.langSelIdx = langIdx;
if (langIdx !== undefined) {
  const res = await page.eval((i) => { const s=[...document.querySelectorAll('[role=dialog] select')][i]; const opt=[...s.options].find(o=>/English/i.test(o.textContent)); const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; setter.call(s, opt.value); s.dispatchEvent(new Event('change',{bubbles:true})); return { v: s.value, o: opt.value }; }, langIdx);
  log.langSet = res; await delay(1200);
  const body = await page.eval(() => document.body.innerText);
  log.english = { hasNewChat: /New chat/i.test(body), hasSettings: /Settings/i.test(body), snippet: body.slice(0, 300) };
  await page.screenshot('polish-03-english', false);
  // switch back to Chinese
  await page.eval((i) => { const s=[...document.querySelectorAll('[role=dialog] select')][i]; const opt=[...s.options].find(o=>/中文/.test(o.textContent)); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s, opt.value); s.dispatchEvent(new Event('change',{bubbles:true})); }, langIdx).catch(e => log.backErr = e.message);
  await delay(1200);
  log.backChinese = /设置|通用设置/.test(await page.eval(() => document.body.innerText));
}
await page.screenshot('polish-04-after-language', false);
// close settings via Escape? use close button in header
await page.eval(() => { const b=[...document.querySelectorAll('button[aria-label="关闭"]')].filter(x=>x.getBoundingClientRect().width>0); b[0]?.click(); });
await delay(600);
// narrow viewport
await page.setViewport(520, 760); await delay(800);
const narrow = await page.eval(() => ({ innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, horizontalOverflow: document.documentElement.scrollWidth > innerWidth }));
log.narrowMain = narrow; await page.screenshot('polish-05-narrow-main', false);
await openSettings(page); await delay(600);
const narrow2 = await page.eval(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth, dialogs: [...document.querySelectorAll('[role=dialog]')].filter(d=>d.getBoundingClientRect().width>0).map(d => { const r=d.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight }; }) }));
log.narrowSettings = narrow2; await page.screenshot('polish-06-narrow-settings', false);
await page.eval(() => { const b=[...document.querySelectorAll('button[aria-label="关闭"]')].filter(x=>x.getBoundingClientRect().width>0); b[0]?.click(); });
await page.setViewport(1280, 900); await delay(500);
fa(log);
fs.writeFileSync(path.join(R3, 'logs', 'ui-polish-check.json'), JSON.stringify(log, null, 1));
await page.close(); process.exit(0);
function fa(x){ console.log(JSON.stringify(x).slice(0, 4000)); }
