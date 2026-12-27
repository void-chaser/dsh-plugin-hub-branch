import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'; import { spawn } from 'node:child_process';
import { R4, NODE, delay } from './env.mjs';
import { readState, writeState, alive, freePort } from './lib/ui.mjs';
const action = process.argv[2] || 'start';
const name = process.argv[3] || 'mock-llm-a';
const old = readState(name);
if (action === 'stop') { if (old && alive(old.pid)) { try { process.kill(old.pid); } catch {} } console.log(JSON.stringify({stopped: old?.pid ?? null})); process.exit(0); }
if (action === 'status') { let http=false; if(old?.port){ try { const r=await fetch('http://127.0.0.1:'+old.port+'/v1/models',{signal:AbortSignal.timeout(1500)}); http=r.ok; } catch {} } console.log(JSON.stringify({...old, alive: old? alive(old.pid):false, http})); process.exit(0); }
if (old && old.port) { try { const r=await fetch('http://127.0.0.1:'+old.port+'/v1/models',{signal:AbortSignal.timeout(1500)}); if(r.ok) { console.log(JSON.stringify(old)); process.exit(0); } } catch {} }
const port = await freePort();
const logFile = path.join(R4, 'logs', name + '-requests.jsonl'); fs.writeFileSync(logFile, '');
const out = path.join(R4, 'temp', 'state-lead', name + '.out.log'); const fd = fs.openSync(out, 'w');
const child = spawn(NODE, [path.join(R4,'scripts','mock-llm-server.mjs'), String(port), logFile], { cwd: R4, env: process.env, detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
child.unref(); fs.closeSync(fd);
for (let i=0;i<60;i++){ try { const r=await fetch('http://127.0.0.1:'+port+'/v1/models',{signal:AbortSignal.timeout(1000)}); if(r.ok) break; } catch {} await delay(200); }
const st={pid:child.pid,port,logFile,url:'http://127.0.0.1:'+port+'/v1',startedAt:new Date().toISOString()}; writeState(name,st); writeState('mock-llm-a', st);
fs.writeFileSync(path.join(R4,'logs','lead-mock-llm.json'), JSON.stringify(st,null,2));
console.log(JSON.stringify(st));
