import fs from 'node:fs'; import path from 'node:path'; import {spawnSync} from 'node:child_process';
import {R4,NODE,DSH_BIN,slot,cleanText} from './env.mjs';
const x=slot('dup'); const r=spawnSync(NODE,[DSH_BIN,'--profile',x.profile,'--dump-config'],{cwd:x.cwd,env:{...process.env,...x.env},encoding:'utf8',timeout:120000});
fs.writeFileSync(path.join(R4,'logs','lead-duplicate-dump-config.txt'),cleanText(r.stdout+'\n'+r.stderr));
const out={status:r.status,signal:r.signal,bytes:r.stdout.length,errBytes:r.stderr.length,errHead:r.stderr.slice(0,1000),notifierLines:r.stdout.split(/\r?\n/).filter(l=>l.includes('dsh-notifier')).slice(0,10),mcpLines:r.stdout.split(/\r?\n/).filter(l=>l.includes('dsh-mcp-manager')).slice(0,8)}; console.log(JSON.stringify(out).slice(0,4500));
