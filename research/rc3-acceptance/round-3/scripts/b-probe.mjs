
import { ensureBrowser, attachByUrl, hostUrl } from './lib/ui.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('b')).origin;
const page = await attachByUrl(b.port, origin); await page.setViewport(1280, 900); await new Promise(r=>setTimeout(r,300));
const info = await page.eval(() => ({ dialogs: [...document.querySelectorAll('[role=dialog]')].map(d => ({ text: d.innerText.slice(0, 500), btns: [...d.querySelectorAll('button')].map(x => ({ t: (x.innerText||'').trim().slice(0,30), aria: x.getAttribute('aria-label'), vis: x.getBoundingClientRect().width>0 })) })) }));
console.log(JSON.stringify(info).slice(0,2500));
await page.close(); process.exit(0);
