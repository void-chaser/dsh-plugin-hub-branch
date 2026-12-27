process.env.R4_NS='usage'; process.env.R4_PORT_MIN='9250'; process.env.R4_PORT_MAX='9289';
const fs=await import('node:fs'); const path=await import('node:path'); const ui=await import('../../../scripts/lib/ui.mjs'); const {delay}=await import('../../../scripts/env.mjs');
const stateDir=new URL('../../../temp/state-usage/',import.meta.url); const out={at:new Date().toISOString(),scope:'usage only',targets:[]};
const read=(name)=>JSON.parse(fs.readFileSync(new URL(name,stateDir),'utf8'));
try {
  const hp=read('host-usage.json'); out.targets.push({kind:'host',pid:hp.pid,origin:hp.origin}); out.hostStop=ui.stopHost('usage',{});
  const br=read('browser.json'); out.targets.push({kind:'browser',pid:br.pid,port:br.port,profileDir:br.profileDir}); ui.stopBrowser(); out.browserStop={pid:br.pid,dispatched:true};
  const sr=read('usage-servers.json'); const mr=read('mock-llm-usage.json'); const rr=read('receiver-usage.json');
  for(const [kind,pid,port] of [['mock',mr.pid,mr.port],['adapterData',sr.adapterData.pid,sr.adapterData.port],['receiver',rr.pid,rr.port]]) { out.targets.push({kind,pid,port}); try{ process.kill(pid); out[kind+'Kill']={pid,sent:true}; }catch(e){ out[kind+'Kill']={pid,sent:false,error:String(e)}; } }
  out.portsFree={}; for(const p of [9250,9251,9252,9253,9254]) { out.portsFree[p]=await ui.waitPortFree(p,8000); }
  await delay(800);
  out.portsFreeFinal={}; for(const p of [9250,9251,9252,9253,9254]) out.portsFreeFinal[p]=!(await ui.portOpen(p));
  out.alive={}; for(const t of out.targets){ try { process.kill(t.pid,0); out.alive[t.pid]=true; } catch(e) { out.alive[t.pid]=false; } }
  out.expectation='All own usage host/browser/mock/adapterData/receiver were stopped; ports 9250-9254 free.';
} catch(e){out.error=String(e&&e.stack||e); console.log(out.error); process.exitCode=1;}
fs.mkdirSync(new URL('../../../logs/subagents/usage/',import.meta.url),{recursive:true}); fs.writeFileSync(new URL('../../../logs/subagents/usage/cleanup-usage.json',import.meta.url),JSON.stringify(out,null,2)); console.log(JSON.stringify(out,null,2).slice(0,2500));
