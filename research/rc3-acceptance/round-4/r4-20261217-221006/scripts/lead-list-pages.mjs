import { ensureBrowser, listPages } from './lib/ui.mjs';
const b = await ensureBrowser(); const pages = await listPages(b.port);
console.log(JSON.stringify(pages.map(p=>({id:p.id,url:p.url,title:p.title,type:p.type})),null,1));
