// R4 main: duplicate bundle registration check on a disposable copy of the reinstalled aggregate B profile.
import fs from 'node:fs'; import path from 'node:path';
import {R4} from './env.mjs'; import {slot,delay} from './env.mjs'; import {startHost,stopHost,freePort,alive,portOpen} from './lib/ui.mjs';
const src=path.join(R4,'temp','home-b','profiles','verify_rc4_b'); const x=slot('dup'); const dst=x.profileDir;
if (!fs.existsSync(src)) throw new Error('source B profile missing');
fs.rmSync(x.home,{recursive:true,force:true}); fs.rmSync(x.tmp,{recursive:true,force:true}); fs.rmSync(x.agents,{recursive:true,force:true}); fs.rmSync(x.cwd,{recursive:true,force:true});
fs.mkdirSync(path.dirname(dst),{recursive:true}); fs.cpSync(src,dst,{recursive:true,dereference:true,preserveTimestamps:true});
const pjPath=path.join(dst,'package.json'); const pj=JSON.parse(fs.readFileSync(pjPath,'utf8')); const before=JSON.parse(JSON.stringify(pj.dsh.profile.bundles));
if(!before.includes('@wingsky-1/dsh-plugins-all')) throw new Error('aggregate bundle missing in copy');
pj.dsh.profile.bundles.push('@wingsky-1/dsh-notifier'); fs.writeFileSync(pjPath,JSON.stringify(pj,null,2));
const port=await freePort(); const out={at:new Date().toISOString(),slot:x.slot,profileDir:dst,port,beforeBundles:before,afterBundles:pj.dsh.profile.bundles,notifierDirPresent:fs.existsSync(path.join(dst,'node_modules','@wingsky-1','dsh-notifier')),injected:'@wingsky-1/dsh-notifier',cleanup:null};
try { const st=await startHost('dup',{port,timeoutMs:20000}); out.unexpectedStarted=st; out.startedAlive=alive(st.pid); out.portOpen=await portOpen(port); out.cleanup=stopHost('dup'); }
catch(e){ out.startRejected=true; out.startError=String(e.message).slice(-3000); out.portOpen=await portOpen(port); }
const raw=path.join(R4,'temp','raw-logs-lead'); for(const f of ['host-dup.out.log','host-dup.err.log']) { const q=path.join(raw,f); if(fs.existsSync(q)) out[f]=fs.readFileSync(q,'utf8').slice(-6000); }
fs.writeFileSync(path.join(R4,'logs','lead-duplicate-check.json'),JSON.stringify(out,null,2)); console.log(JSON.stringify({startRejected:out.startRejected,unexpectedStarted:out.unexpectedStarted,portOpen:out.portOpen,error:out.startError?.slice(-800),outTail:out['host-dup.out.log']?.slice(-800),errTail:out['host-dup.err.log']?.slice(-800),cleanup:out.cleanup}));
