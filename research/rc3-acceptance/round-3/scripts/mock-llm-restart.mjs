import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { R3, NODE } from './env.mjs';
const port = 14964; const logFile = R3 + '/temp/mock-llm/requests.jsonl';
const outF = fs.openSync(R3 + '/temp/raw-logs/mock-llm-restart.out.log', 'w');
const errF = fs.openSync(R3 + '/temp/raw-logs/mock-llm-restart.err.log', 'w');
const c = spawn(NODE, [R3 + '/scripts/mock-llm-server.mjs', String(port), logFile], { detached: true, stdio: ['ignore', outF, errF] }); c.unref();
fs.writeFileSync(R3 + '/temp/state/mock-llm.json', JSON.stringify({ pid: c.pid, port, baseUrl: 'http://127.0.0.1:' + port + '/v1', logFile, restartedAt: new Date().toISOString() }, null, 1));
console.log(JSON.stringify({ pid: c.pid, port }));