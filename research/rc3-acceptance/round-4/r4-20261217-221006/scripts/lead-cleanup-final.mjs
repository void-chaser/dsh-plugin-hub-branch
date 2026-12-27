process.env.R4_NS='lead';
import fs from 'node:fs'; import net from 'node:net'; import cp from 'node:child_process';
import {stopHost,stopBrowser,readState,hostUrl,portOpen,waitPortFree,alive} from './lib/ui.mjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const runDir=new URL('../',import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1').replaceAll('/', '\\');
const log=(...a)=>console.log(...a); const out={at:new Date().toISOString(),hosts:[],mocks:[],browser:null,ports:{},aliveAfter:{}};
for (const slot of ['a','b','c','mclone','dup']) { const st=readState('host-'+slot); if(!st){out.hosts.push({slot,absent:true});continue;} const was=st.pid; let r=null; try{r=stopHost(slot,{});}catch(e){r={error:String(e)}} const port=st.origin?Number(new URL(st.origin).port):null; out.hosts.push({slot,pid:was,port,result:r,aliveAfter:alive(was)}); }
out.browser=stopBrowser(); await delay(800);
for (const nm of ['mock-llm-a','mock-llm-b','mock-llm-c','mock-llm-mclone']) { const st=readState(nm); if(!st){out.mocks.push({nm,absent:true}); continue;} let kill=null; if(alive(st.pid)){try{cp.execFileSync('taskkill.exe',['/PID',String(st.pid),'/T','/F'],{stdio:'ignore'});kill='taskkill /T /F exit '+0;}catch(e){kill='taskkill exit '+e.status;}} out.mocks.push({nm,pid:st.pid,port:st.port,kill,aliveAfter:alive(st.pid)}); }
await delay(1000); for(const [nm,port] of [['host-a',8447],['host-b',9431],['host-c',9432],['host-mclone',9440],['browserCDP',6939],['mock-a',9420],['mock-b',9421],['mock-c',9422],['mock-mclone',9441]]) out.ports[nm]=await portOpen(port);
const sts=['host-a','host-b','host-c','host-mclone','mock-llm-a','mock-llm-b','mock-llm-c','mock-llm-mclone','browser']; for(const nm of sts){let st=readState(nm); if(st)out.aliveAfter[nm]=alive(st.pid);}
out.ok=Object.values(out.ports).every(v=>!v)&&Object.values(out.aliveAfter).every(v=>!v); out.atEnd=new Date().toISOString(); fs.writeFileSync('../logs/lead-cleanup-final.json',JSON.stringify(out,null,2)); log(JSON.stringify(out,null,2)); process.exit(out.ok?0:2);
