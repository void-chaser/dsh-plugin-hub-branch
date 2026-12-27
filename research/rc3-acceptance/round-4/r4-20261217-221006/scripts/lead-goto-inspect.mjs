import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, SNAPSHOT_FN } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'), 2500); await delay(1500);
await dismissOnboarding(page); await delay(500);
const out = await page.eval(() => ({
  title: document.title, url: location.href.replace(/token=[^&]+/,'token=***'),
  buttons: [...document.querySelectorAll('button')].slice(0,120).map(e=>({t:(e.innerText||'').trim().slice(0,40), a:e.getAttribute('aria-label'), title:e.getAttribute('title')})).filter(e=>e.t||e.a||e.title),
  text: document.body.innerText.slice(0,1000),
}));
console.log(JSON.stringify(out,null,1).slice(0,12000));
await page.screenshot('r4-05-reopened');
await page.close();
