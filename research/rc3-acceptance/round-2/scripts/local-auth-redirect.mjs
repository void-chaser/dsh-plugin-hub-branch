import fs from 'node:fs';
import http from 'node:http';

const logPath = process.argv[2];
if (!logPath) throw new Error('Usage: local-auth-redirect.mjs <isolated-dsh-log>');
const server = http.createServer((req, res) => {
  if (req.url !== '/' && req.url !== '/open') {
    res.writeHead(404).end('not found');
    return;
  }
  const log = fs.readFileSync(logPath, 'utf8');
  const match = log.match(/dsh web: (https?:\/\/[^\s]+)/);
  if (!match) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end('isolated DSH URL not ready');
    return;
  }
  res.writeHead(302, { location: match[1], 'cache-control': 'no-store' }).end();
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  console.log(`redirect helper listening on 127.0.0.1:${address.port}`);
});
