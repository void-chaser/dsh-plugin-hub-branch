import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, SNAPSHOT_FN, clickText } from './lib/ui.mjs';
import { dismissOnboarding, dialogText } from './lib/flows.mjs';
const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'), 2500); await delay(1800); await dismissOnboarding(page);
await page.eval(() => document.querySelector('button[aria-label="Add workspace"]').click()); await delay(800);
const out = await page.eval(() => ({
  dialogs: [...document.querySelectorAll('[role=dialog], dialog')].map(d=>(d.innerText||'').slice(0,1600)),
  inputs: [...document.querySelectorAll('input,textarea,select')].slice(0,40).map(e=>({tag:e.tagName,type:e.type,ph:e.placeholder,aria:e.getAttribute('aria-label'),value:e.value})),
  buttons: [...document.querySelectorAll('[role=dialog] button, dialog button')].map(e=>({t:(e.innerText||'').trim().slice(0,50),a:e.getAttribute('aria-label')})),
  text: document.body.innerText.slice(-1500),
}));
console.log(JSON.stringify(out,null,1).slice(0,10000));
await page.screenshot('r4-06-add-workspace-dialog');
await page.close();
