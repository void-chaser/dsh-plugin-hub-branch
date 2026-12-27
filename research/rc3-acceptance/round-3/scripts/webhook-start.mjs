import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { R3, NODE, delay } from './env.mjs';
import { freePort, writeState, readState, portOpen, alive } from './lib/ui.mjs';
const prev = readState('webhook');
if (prev && prev.pid && alive(prev.pid) && await portOpen(prev.port)) { console.log(JSON.stringify(prev)); process.exit(0); }
const port = await freePort();
const logFile = path.join(R3, 'temp', 'webhook', 'requests.jsonl');
fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.writeFileSync(logFile, '');
const child = spawn(NODE, [path.join(R3, 'scripts', 'webhook-server.mjs'), String(port), logFile], { stdio: 'ignore', detached: true, windowsHide: true });
child.unref();
let up = false; for (let i = 0; i < 50; i++) { if (await portOpen(port)) { up = true; break; } await delay(200); }
const st = { pid: child.pid, port, url: 'http://127.0.0.1:' + port + '/notifier-webhook', logFile, startedAt: new Date().toISOString() };
writeState('webhook', st);
console.log(JSON.stringify({ ...st, up }));
