import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { R3, NODE, delay } from './env.mjs';
import { freePort, readState, writeState, alive } from './lib/ui.mjs';
const prev = readState('mock-llm');
if (prev && alive(prev.pid)) { console.log(JSON.stringify(prev)); process.exit(0); }
const port = await freePort();
const dir = path.join(R3, 'temp', 'mock-llm');
fs.mkdirSync(dir, { recursive: true });
const logFile = path.join(dir, 'requests.jsonl');
fs.writeFileSync(logFile, '');
const out = fs.openSync(path.join(dir, 'server.out.log'), 'w');
const err = fs.openSync(path.join(dir, 'server.err.log'), 'w');
const child = spawn(NODE, [path.join(R3, 'scripts', 'mock-llm-server.mjs'), String(port), logFile], { stdio: ['ignore', out, err], detached: true, windowsHide: true });
child.unref();
const st = { pid: child.pid, port, baseUrl: 'http://127.0.0.1:' + port + '/v1', logFile };
for (let i = 0; i < 50; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/v1/models'); if (r.ok) break; } catch {} await delay(200); }
writeState('mock-llm', st);
console.log(JSON.stringify(st));