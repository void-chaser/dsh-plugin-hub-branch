import fs from 'node:fs'; import path from 'node:path';
import { ensureBrowser, newPage, Page } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
import { delay, R3 } from './env.mjs';
const home = path.join(R3, 'temp', 'vi-tmp', 'dsh-verify-LmHwJS');
const st = JSON.parse(fs.readFileSync(path.join(home, 'browser.state'), 'utf8'));
const b = await ensureBrowser(); const target = await newPage(b.port, 'about:blank');
const page = await Page.attach(target); await page.setViewport(1280, 900); await delay(300);
await page.goto(st.dshWebUrl, 3000); await delay(500);
await page.screenshot('vi-04-before-dismiss', false);
await dismissOnboarding(page); await delay(500);
const clicked = await page.eval(() => { const bs=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.innerText.trim()==='插件'); if (bs[0]) { bs[0].click(); return true; } return false; });
let last=''; for (let i=0;i<15;i++){ await delay(1000); const body = await page.eval(() => document.body.innerText); if (body!==last) { console.log('T'+i, JSON.stringify(body.slice(0,500))); last=body; } }
await page.screenshot('vi-05-plugins-after-wait', false);
console.log('EVENTS', JSON.stringify(page.takeEvents().slice(0,10)).slice(0,1000));
await page.close(); process.exit(0);