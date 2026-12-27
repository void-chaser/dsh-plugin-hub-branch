
import { ensureBrowser, listPages } from './lib/ui.mjs';
const b = await ensureBrowser(); const p = await listPages(b.port);
console.log(JSON.stringify(p.map(x=>({id:x.id,url:x.url.slice(0,60),keys:Object.keys(x)}))));
const r = await fetch('http://127.0.0.1:'+b.port+'/json/new?about:blank',{method:'PUT'}); const j = await r.json(); console.log('new keys', Object.keys(j), JSON.stringify(j.webSocketDebuggerUrl||'')); 
