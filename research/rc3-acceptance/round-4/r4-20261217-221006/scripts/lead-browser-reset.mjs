import { stopBrowser, ensureBrowser, listPages } from './lib/ui.mjs';
import { delay } from './env.mjs';
stopBrowser(); await delay(1500);
const b = await ensureBrowser(); await delay(1000);
console.log(JSON.stringify({b, pages: (await listPages(b.port)).map(p=>({id:p.id,url:p.url,title:p.title}))}, null, 1));
