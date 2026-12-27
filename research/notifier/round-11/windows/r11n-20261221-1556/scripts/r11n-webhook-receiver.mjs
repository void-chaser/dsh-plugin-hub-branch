// Local loopback webhook receiver for Round 11 Notifier acceptance.
// Supports /fast, /slow/<ms>, /fail/<status>, /timeout/<ms> endpoints.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(path.dirname(logPath), { recursive: true });

function log(o) {
  fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ts: Date.now(), ...o }) + '\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = http.createServer(async (req, res) => {
  const receivedTs = Date.now();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const rawBody = Buffer.concat(chunks).toString('utf8');
  let parsed = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {}
  const url = req.url || '/';

  log({
    kind: 'received',
    method: req.method,
    url,
    receivedTs,
    bodyTitle: parsed?.title ?? null,
    bodyKind: parsed?.kind ?? null,
    bodyLen: rawBody.length,
    hasAuthHeader: Boolean(req.headers.authorization),
  });

  if (url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const slowMatch = url.match(/^\/slow\/(\d+)/);
  if (slowMatch) {
    const ms = Math.min(15000, Number(slowMatch[1]));
    await sleep(ms);
    log({ kind: 'responded', url, status: 200, delayMs: ms });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, delayMs: ms }));
    return;
  }

  const failMatch = url.match(/^\/fail\/(\d+)/);
  if (failMatch) {
    const status = Number(failMatch[1]);
    log({ kind: 'responded', url, status });
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: `synthetic-${status}` }));
    return;
  }

  const timeoutMatch = url.match(/^\/timeout\/(\d+)/);
  if (timeoutMatch) {
    const ms = Math.min(15000, Number(timeoutMatch[1]));
    await sleep(ms);
    if (!res.destroyed) {
      log({ kind: 'responded-late', url, status: 200, delayMs: ms });
      try {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, late: true }));
      } catch {}
    }
    return;
  }

  log({ kind: 'responded', url, status: 200 });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true }));
});

server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
