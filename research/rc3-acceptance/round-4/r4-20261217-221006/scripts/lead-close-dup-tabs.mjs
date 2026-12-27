import {ensureBrowser,listPages,closeTarget} from './lib/ui.mjs';
const b=await ensureBrowser(); const pg=await listPages(b.port); const hits=pg.filter(t=>(t.url||'').includes('12488')||(t.url||'').includes('3230')); for(const h of hits){console.log('closing',h.id,(h.url||'').split('?')[0]); await closeTarget(b.port,h.id);} console.log('pagesLeft',(await listPages(b.port)).length);
process.exit(0);
