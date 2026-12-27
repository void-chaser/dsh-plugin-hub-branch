// Start the local webhook receiver on a free port inside this slot's range and record PID/state.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { NLOGS, NODE, delay } from './env.mjs';
import { freePort, writeState, readState, portOpen, alive } from './lib/ui.mjs';
const prev = readState('webhook');
if (prev && prev.pid && alive(prev.pid) && await portOpen(prev.port)) { console.log(JSON.stringify({ reused: true, ...prev })); process.exit(0); }
const port = await freePort();
const logFile = path.join(NLOGS, 'webhook-requests.jsonl');
const controlFile = path.join(path.dirname(logFile), '..', '..', '..', 'temp', 'state-notifier', 'webhook-control.json');
fs.writeFileSync(logFile, ''); fs.writeFileSync(controlFile, JSON.stringify({ mode: 'ok' }));
const child = spawn(NODE, [path.join(import.meta.dirname, 'webhook-server.mjs'), String(port), logFile, controlFile], { stdio: 'ignore', detached: true, windowsHide: true });
child.unref();
let up = false; for (let i = 0; i < 50; i++) { if (await portOpen(port)) { up = true; break; } await delay(200); }
const st = { pid: child.pid, port, url: 'http://127.0.0.1:' + port + '/notifier-webhook', logFile, controlFile, startedAt: new Date().toISOString() };
writeState('webhook', st);
console.log(JSON.stringify({ ...st, up }));
