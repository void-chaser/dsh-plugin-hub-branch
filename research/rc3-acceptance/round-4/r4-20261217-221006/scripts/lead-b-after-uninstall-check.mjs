import fs from 'node:fs'; import path from 'node:path';
import {ensureBrowser,listPages,Page,hostUrl,startHost} from './lib/ui.mjs'; import {delay,R4} from './env.mjs';
const out={}; const t1=Date.now(); const st=await startHost('b',{port:9431}); out.started={pid:st.pid,ms:Date.now()-t1,origin:st.origin}; await delay(1200);
const b=await ensureBrowser(); const origin=new URL(hostUrl('b')).origin; const t=(await listPages(b.port)).find(p=>(p.url||'').startsWith(origin)); if(!t) throw new Error('B tab missing after uninstall'); const p=await Page.attach(t); await p.send('Page.bringToFront'); await p.setViewport(1280,900); await p.goto(hostUrl('b'),4000); await delay(1200);
const body=await p.eval(()=>document.body.innerText); out.bodyHead=body.slice(0,800); out.bodyTail=body.slice(-800); out.shot=await p.screenshot('r4-b-10-after-uninstall');
const routes={}; for(const u of ['/api/dsh-mcp/servers','/api/dsh-provider-usage/health','/api/dsh-notifier/health','/api/dsh-notifier/status']){routes[u]=await p.eval(async u=>{try{const r=await fetch(u); return {status:r.status,text:(await r.text()).slice(0,160)};}catch(e){return {error:String(e)}}},u);} out.routes=routes;
out.ui={hasMCP:body.includes('MCP'),hasNotifierWords:body.includes('通知中心')||body.includes('Notifier'),hasUsageWords:body.includes('用量统计')||body.includes('Token')};
out.dump=null; console.log(JSON.stringify(out,null,2).slice(0,4000)); fs.writeFileSync(path.join(R4,'logs','lead-b-after-uninstall-check.json'),JSON.stringify(out,null,2)); await p.close();
const ok=Object.values(routes).every(r=>r.status===404); process.exit(ok?0:1);
