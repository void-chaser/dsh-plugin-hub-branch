import fs from 'node:fs'; import path from 'node:path';
import { R4, delay, slot } from './env.mjs';
import { readState, stopHost, startHost, alive } from './lib/ui.mjs';
const x=slot('a'); const st0=readState('host-a'); console.log('host before', st0?.pid, st0?.origin);
if (st0?.pid) { console.log('stop', stopHost('a', {})); for(let i=0;i<40 && alive(st0.pid);i++) await delay(250); }
if (st0?.pid && alive(st0.pid)) throw new Error('host still alive');
const wf=path.join(x.home,'storages','workspace.json'); const doc=JSON.parse(fs.readFileSync(wf,'utf8'));
const ws=doc.tables.workspaces[doc.global.workspaceIds[0]]; console.log('old', ws.path);
ws.path=path.resolve(x.cwd); console.log('new', ws.path, 'cwd', x.cwd); ws.sessionIds=[];
fs.writeFileSync(wf, JSON.stringify(doc,null,2));
for(const d of [path.join(x.home,'sessions'), path.join(x.home,'storages','session_projcache')]) { fs.rmSync(d,{recursive:true,force:true}); console.log('cleared',d); }
const st=await startHost('a'); console.log('restarted', st.pid, st.origin);
fs.writeFileSync(path.join(R4,'logs','lead-workspace-path-fix.json'), JSON.stringify({at:new Date().toISOString(), oldPath:st0?.origin??null, wsPath:ws.path, cwd:x.cwd, host:st},null,2));
