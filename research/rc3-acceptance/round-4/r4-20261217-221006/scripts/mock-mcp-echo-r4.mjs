// Round-3 acceptance-only local stdio MCP server. No network. JSON-RPC lines on stdin/stdout.
import fs from 'node:fs';
const logFile = process.env.MCP_LOG || '';
const marker = process.env.MCP_MARKER || 'r3';
const delayMs = Number(process.env.MCP_DELAY_MS || 0);
function log(o) { if (logFile) fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); }
const tools = [
  { name: 'echo', description: 'R4 acceptance echo: returns marker plus the given message', inputSchema: { type: 'object', properties: { message: { type: 'string', description: 'text to echo back' } }, required: ['message'] } },
  { name: 'marker', description: 'R4 acceptance marker: returns this server instance marker only', inputSchema: { type: 'object', properties: {} } },
];
let buf = '';
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk; let ix;
  while ((ix = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, ix).trim(); buf = buf.slice(ix + 1); if (!line) continue;
    let req; try { req = JSON.parse(line); } catch { log({ kind: 'parse-error', line: line.slice(0, 200) }); continue; }
    void handle(req);
  }
});
async function handle(req) {
  log({ kind: 'in', method: req.method, id: req.id, params: req.params });
  if (req.method === 'notifications/initialized' || req.method === 'notifications/cancelled') return;
  if (req.method === 'initialize') { send({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: req.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'r3-echo-' + marker, version: '1.0.0' } } }); return; }
  if (req.method === 'tools/list') { send({ jsonrpc: '2.0', id: req.id, result: { tools } }); return; }
  if (req.method === 'ping') { send({ jsonrpc: '2.0', id: req.id, result: {} }); return; }
  if (req.method === 'tools/call') {
    const name = req.params?.name; const a = req.params?.arguments || {};
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    log({ kind: 'call', name, arguments: a });
    if (name === 'echo') { send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: `R4MCP[${marker}] echo: ${String(a.message ?? '')}` }], isError: false } }); return; }
    if (name === 'marker') { send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: `R4MCP[${marker}] marker-only` }], isError: false } }); return; }
    send({ jsonrpc: '2.0', id: req.id, error: { code: -32602, message: 'unknown tool ' + name } }); return;
  }
  if (req.id !== undefined) send({ jsonrpc: '2.0', id: req.id, error: { code: -32601, message: 'method not found: ' + req.method } });
}
process.on('SIGTERM', () => process.exit(0));
log({ kind: 'started', marker });
setInterval(() => {}, 1 << 30);
