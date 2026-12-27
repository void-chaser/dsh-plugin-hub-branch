import fs from 'node:fs'; import path from 'node:path'; import { R4 } from './env.mjs';
import { ensureBrowser, attachFirstPage } from './lib/ui.mjs';
const b=await ensureBrowser(); const page=await attachFirstPage(b.port);
const out=await page.eval(async()=>{
  const paths=['/api/dsh-provider-usage/health','/api/dsh-provider-usage/stats','/api/dsh-provider-usage/history','/api/dsh-provider-usage/trend','/api/dsh-provider-usage/adapters.json','/api/dsh-notifier/health','/api/dsh-notifier/status','/api/dsh-mcp/servers'];
  const r={};
  for(const p of paths){ try{ const x=await fetch(p); const t=await x.text(); r[p]={status:x.status,type:x.headers.get('content-type'),len:t.length,head:t.slice(0,3500)}; }catch(e){ r[p]={error:String(e)}; } }
  return r;
});
for(const [k,v] of Object.entries(out)) console.log('\n### '+k+' '+v.status+' len='+v.len+' '+v.type+'\n'+String(v.head).slice(0,1800));
fs.writeFileSync(path.join(R4,'logs','lead-phase1-probe.json'),JSON.stringify(out,null,2));
await page.close();
