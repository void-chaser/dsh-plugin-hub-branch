// Loopback webhook receiver for round-3 acceptance (writes every request to a JSONL log).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const port = Number(process.argv[2]); const out = process.argv[3];
fs.mkdirSync(path.dirname(out), { recursive: true });
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => { b += c; if (b.length > 200000) req.destroy(); });
  req.on('end', () => {
    let parsed = null; try { parsed = JSON.parse(b); } catch {}
    const h = req.headers || {};
    const entry = { at: new Date().toISOString(), method: req.method, url: req.url, contentType: h['content-type'] || null, userAgent: h['user-agent'] || null, headerNames: Object.keys(h).sort(), body: parsed ?? b.slice(0, 2000) };
    try { fs.appendFileSync(out, JSON.stringify(entry) + '\n'); } catch {}
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true }));
  });
});
srv.listen(port, '127.0.0.1', () => { fs.appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), event: 'listening', port }) + '\n'); });
