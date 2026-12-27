// HP MCP acceptance: local stdio echo/marker MCP server. Synthetic data only.
// Logs startup + every tools/call to the file named in env HP_ECHO_LOG (explicit cfg env).
import fs from 'node:fs';
const LOG = process.env.HP_ECHO_LOG;
function log(o) { try { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); } catch {} }
log({ kind: 'startup', cwd: process.cwd(), marker: process.env.HP_ECHO_MARKER ?? null, argv: process.argv.slice(2), label: process.env.HP_ECHO_LABEL ?? null });
const tools = [
  { name: 'echo', description: 'HP echo tool: returns the received arguments plus process cwd and marker.', inputSchema: { type: 'object', properties: { message: { type: 'string' }, note: { type: 'string' } }, required: ['message'] } },
  { name: 'where', description: 'HP marker probe: returns pid, cwd, marker, label without args.', inputSchema: { type: 'object', properties: {} } },
  { name: 'sleep', description: 'HP sleep tool (ms delay) for concurrency/isolation checks.', inputSchema: { type: 'object', properties: { ms: { type: 'number' }, tag: { type: 'string' } } } },
  { name: 'crash', description: 'HP crash tool: exits process abruptly without answering.', inputSchema: { type: 'object', properties: {} } },
  { name: 'hang', description: 'HP hang tool: never answers (timeout test).', inputSchema: { type: 'object', properties: {} } }
];
function send(o) { try { process.stdout.write(JSON.stringify(o) + '\n'); } catch {} }
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (line) void handle(line);
  }
});
process.stdin.on('end', () => { log({ kind: 'stdin-end' }); setTimeout(() => process.exit(0), 100); });
async function handle(line) {
  let m; try { m = JSON.parse(line); } catch { return; }
  log({ kind: 'in', method: m.method ?? null, id: m.id ?? null });
  if (m.method === 'initialize') {
    send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'hp-echo-mcp', version: '1.0.0' } } });
    return;
  }
  if (m.method === 'notifications/initialized' || m.method === 'initialized') return;
  if (m.method === 'ping') { send({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
  if (m.method === 'tools/list') { send({ jsonrpc: '2.0', id: m.id, result: { tools } }); return; }
  if (m.method === 'tools/call') {
    const name = m.params && m.params.name; const args = (m.params && m.params.arguments) || {};
    log({ kind: 'call', name, args });
    if (name === 'crash') { setTimeout(() => { log({ kind: 'crash-exit' }); process.exit(17); }, 80); return; }
    if (name === 'hang') { log({ kind: 'hang-forever' }); return; }
    if (name === 'sleep') await new Promise((r) => setTimeout(r, Math.max(0, Number(args.ms) || 1000)));
    const payload = { server: 'hp-echo-mcp', tool: name, pid: process.pid, cwd: process.cwd(), marker: process.env.HP_ECHO_MARKER ?? null, label: process.env.HP_ECHO_LABEL ?? null, args, argv: process.argv.slice(2) };
    log({ kind: 'reply', name, payload });
    send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }], isError: false } });
    return;
  }
  if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + String(m.method) } });
}
