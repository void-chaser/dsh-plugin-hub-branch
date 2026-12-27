import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage } from './lib/ui.mjs';
const b = await ensureBrowser(); const page = await attachFirstPage(b.port);
const out = await page.eval(() => ({
  resources: [...new Set(performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/api/')).map(n=>n.replace(location.origin,'')))].slice(0,80),
  globals: Object.keys(window).filter(k=>/rpc|remote|client|dsh|workspace/i.test(k)).slice(0,60),
  body: document.body.innerText.slice(0,1200),
}));
console.log(JSON.stringify(out,null,1).slice(0,8000));
await page.close();
