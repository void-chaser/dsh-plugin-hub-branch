// Round-4 local loopback webhook receiver (mode controlled by control.json: ok | error | slow | hang).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const port = Number(process.argv[2]); const out = process.argv[3]; const ctl = process.argv[4];
fs.mkdirSync(path.dirname(out), { recursive: true });
let seq = 0;
function readControl() { try { return JSON.parse(fs.readFileSync(ctl, 'utf8')); } catch { return { mode: 'ok' }; } }
const log = (o) => { try { fs.appendFileSync(out, JSON.stringify(o) + '\n'); } catch {} };
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => { b += c; if (b.length > 200000) req.destroy(); });
  req.on('end', () => {
    const c = readControl(); const id = ++seq; const at = Date.now();
    let parsed = null; try { parsed = JSON.parse(b); } catch {}
    const h = req.headers || {};
    const entry = { id, at, iso: new Date(at).toISOString(), method: req.method, url: req.url, contentType: h['content-type'] || null, userAgent: h['user-agent'] || null, headerNames: Object.keys(h).sort(), syntheticAuthHeaderPresent: !!(h['x-r4-auth']), body: parsed ?? b.slice(0, 2000), mode: c.mode || 'ok', plannedDelayMs: c.delayMs || 0 };
    log(entry);
    const respond = () => {
      let status = 200; let payload = { ok: true, synthetic: 'r4-webhook', id };
      if (c.mode === 'error') { status = 500; payload = { ok: false, error: 'synthetic-r4-failure' }; }
      if (c.mode === 'hang') { return; }
      res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload));
      log({ event: 'responded', id, at: Date.now(), iso: new Date().toISOString(), status, elapsedMs: Date.now() - at });
    };
    if (c.mode === 'slow') setTimeout(respond, Number(c.delayMs) || 3000); else respond();
  });
});
srv.on('error', (e) => { log({ event: 'server-error', at: Date.now(), error: String(e) }); process.exit(1); });
srv.listen(port, '127.0.0.1', () => log({ event: 'listening', at: Date.now(), port }));
