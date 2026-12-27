// usage slot local synthetic endpoint for the user-supplied v2 adapter.
// argv: node usage-adapter-data.mjs <port> <controlFile> <logPath>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2]);
const controlFile = process.argv[3];
const logPath = process.argv[4];
fs.mkdirSync(path.dirname(logPath), { recursive: true });
function ctl() { try { return JSON.parse(fs.readFileSync(controlFile, 'utf8')); } catch { return { mode: 'ok', total: 4321, calls: 7 }; } }
function log(o) { fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); }
let served = 0;
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const c = ctl();
  log({ kind: 'hit', seq: served + 1, path: u.pathname, query: u.search.slice(0, 200), mode: c.mode });
  if (u.pathname === '/usage') {
    if (c.mode === 'fail') { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"U adapter upstream failure (intentional)"}'); return; }
    if (c.mode === 'hang') { await new Promise(r => setTimeout(r, 12000)); try { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"total":1}'); } catch {} return; }
    if (c.mode === 'badjson') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{not-json'); return; }
    served += 1;
    const total = (c.total ?? 4321) + served;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ total, calls: c.calls ?? 7, served, label: c.label ?? 'U synthetic', now: Date.now() })); return;
  }
  if (u.pathname === '/hits') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ hits: served })); return; }
  res.writeHead(404); res.end('not found');
});
server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port, controlFile }));