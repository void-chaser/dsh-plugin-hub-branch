import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import {spawn, spawnSync} from 'node:child_process';
import {R4, NODE, DSH_BIN, slot, delay, cleanText} from './env.mjs';
import {readState, writeState, startHost, hostUrl, alive, portOpen, ensureBrowser, listPages, newPage, Page, SNAPSHOT_FN} from './lib/ui.mjs';
import {dismissOnboarding} from './lib/flows.mjs';
const x=slot('c'); const log={};
fs.mkdirSync(x.cwd,{recursive:true}); fs.mkdirSync(x.tmp,{recursive:true}); fs.mkdirSync(path.join(x.home,'storages'),{recursive:true});
let mock=readState('mock-llm-c'); let mockOk=false; if(mock?.port){try{const r=await fetch('http://127.0.0.1:'+mock.port+'/v1/models',{signal:AbortSignal.timeout(1500)});mockOk=r.ok;}catch{}}
if(!mockOk){ let p=0; for(let q=9421;q<=9429;q++){if(!(await portOpen(q))){p=q;break;}} if(!p) throw new Error('no free B mock port 9421-9429');
  const logFile=path.join(R4,'logs','mock-llm-c-requests.jsonl'); fs.writeFileSync(logFile,'');
  const out=path.join(R4,'temp','state-lead','mock-llm-c.out.log'); const fd=fs.openSync(out,'w');
  const child=spawn(NODE,[path.join(R4,'scripts','mock-llm-server.mjs'),String(p),logFile],{cwd:R4,env:process.env,detached:true,stdio:['ignore',fd,fd],windowsHide:true}); child.unref(); fs.closeSync(fd);
  for(let i=0;i<60;i++){try{const r=await fetch('http://127.0.0.1:'+p+'/v1/models',{signal:AbortSignal.timeout(1000)});if(r.ok)break;}catch{} await delay(200);}
  mock={pid:child.pid,port:p,logFile,url:'http://127.0.0.1:'+p+'/v1',startedAt:new Date().toISOString()}; writeState('mock-llm-c',mock);
}
log.mock=mock; console.log('mock',JSON.stringify(mock));
const wf=path.join(x.home,'storages','workspace.json');
if(!fs.existsSync(wf)){ const wid=crypto.randomUUID(); const now=new Date().toISOString(); const doc={unit:{name:'workspace',version:2},global:{initialized:true,workspaceIds:[wid],archivedSessionIds:[],pinnedSessionIds:[],defaultWorkspaceId:wid},tables:{workspaces:{[wid]:{path:path.resolve(x.cwd),title:'R4 C notifier-only workspace',sessionIds:[],createdAt:now,updatedAt:now}}}}; fs.writeFileSync(wf,JSON.stringify(doc,null,2)); log.workspaceCreated={id:wid,path:path.resolve(x.cwd)}; } else log.workspaceExisting=JSON.parse(fs.readFileSync(wf,'utf8'));
const pf=path.join(x.profileDir,'cordis.patch.yml'); let y=fs.readFileSync(pf,'utf8').replace(/^\[\]\s*$/gm,'');
y=y.replace(/\n# --- R4 mock provider begin ---[\s\S]*?# --- R4 mock provider end ---\n?/g,'\n');
const block=['# --- R4 mock provider begin ---','- id: agent-default-model','  config:','    provider: r4mock','    model: r4-mock','- insert:','    - id: llm-pi-ai-r4mock',"      name: '@deepseek-ai/dsh-llm-pi-ai/provider'",'      config:','        provider: r4mock','        displayName: R4 Mock C (local)','        api: openai-completions','        baseURL: http://127.0.0.1:'+mock.port+'/v1','        apiKeyEnv: R4_MOCK_KEY','        models:','          - id: r4-mock','            name: R4 Mock C','            contextWindow: 128000','- id: locale',"  name: '@deepseek-ai/dsh-client-locale'",'  config:','    preference: zh','# --- R4 mock provider end ---',''].join('\n');
y=y.trimEnd()+'\n'+block; fs.writeFileSync(pf,y); log.profilePatch=pf;
const d=spawnSync(NODE,[DSH_BIN,'--profile',x.profile,'--dump-config'],{cwd:x.cwd,env:{...process.env,...x.env},encoding:'utf8',timeout:120000}); fs.writeFileSync(path.join(R4,'logs','lead-c-dump-config.txt'),cleanText(d.stdout+'\n'+d.stderr));
log.dumpExit=d.status; log.dumpHasPlugins=['dsh-mcp-manager','dsh-notifier','dsh-provider-usage','dsh-verify-isolated'].map(n=>[n,d.stdout.includes(n)]); log.dumpHasMock=d.stdout.includes('llm-pi-ai-r4mock'); console.log('dump',log.dumpExit,log.dumpHasPlugins,log.dumpHasMock); if(d.status!==0||!log.dumpHasMock) throw new Error('B dump failed');
let st=readState('host-c'); if(!st||!alive(st.pid)){ let hp=0; for(let q=9431;q<=9440;q++){if(!(await portOpen(q))){hp=q;break;}} if(!hp) throw new Error('no B host port'); st=await startHost('c',{port:hp}); } log.host=st; console.log('host',st.pid,st.origin);
const br=await ensureBrowser(); log.browserPort=br.port;
const pages=await listPages(br.port); let pg=null; for(const t of pages){ if((t.url||'').includes(st.origin)){pg=t;break;} } let p=null; if(pg) p=await Page.attach(pg); else { const np=await newPage(br.port,hostUrl('c')); p=await Page.attach(np); }
await p.setViewport(1280,900); await p.goto(hostUrl('c'),3000); await delay(1500); await dismissOnboarding(p); await delay(500);
let snap=await p.eval(SNAPSHOT_FN); log.initial={url:snap.url,title:snap.title,body:snap.body.slice(0,1800),buttons:snap.buttons.map(b=>b.text||b.aria).slice(0,60)}; console.log('initial body',snap.body.slice(0,700));
log.shot1=await p.screenshot('r4-c-01-boot');
fs.writeFileSync(path.join(R4,'logs','lead-c-bootstrap.json'),JSON.stringify(log,null,2));
await p.close();