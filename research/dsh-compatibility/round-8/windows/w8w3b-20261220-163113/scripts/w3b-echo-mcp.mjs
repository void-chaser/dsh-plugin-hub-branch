// W3-B synthetic stdio MCP server (no side effects outside explicit log file).
import fs from 'node:fs';
const LOG = process.env.W3B_ECHO_LOG;
function log(o) {
  try {
    if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n');
  } catch {}
}
log({
  kind: 'startup',
  cwd: process.cwd(),
  marker: process.env.W3B_ECHO_MARKER ?? null,
  argv: process.argv.slice(2),
  label: process.env.W3B_ECHO_LABEL ?? null,
});
const tools = [
  { name: 'echo', description: 'W3B echo tool: returns received args plus cwd and marker.', inputSchema: { type: 'object', properties: { message: { type: 'string' }, note: { type: 'string' } }, required: ['message'] } },
  { name: 'where', description: 'W3B marker probe: returns pid, cwd, marker, label.', inputSchema: { type: 'object', properties: {} } },
  { name: 'sleep', description: 'W3B sleep tool (ms delay).', inputSchema: { type: 'object', properties: { ms: { type: 'number' }, tag: { type: 'string' } } } },
  { name: 'crash', description: 'W3B crash tool: exits abruptly.', inputSchema: { type: 'object', properties: {} } },
  { name: 'hang', description: 'W3B hang tool: never answers.', inputSchema: { type: 'object', properties: {} } },
];
function send(o) { try { process.stdout.write(JSON.stringify(o) + '\n'); } catch {} }
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line) void handle(line);
  }
});
process.stdin.on('end', () => { log({ kind: 'stdin-end' }); setTimeout(() => process.exit(0), 100); });
async function handle(line) {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  log({ kind: 'in', method: m.method ?? null, id: m.id ?? null });
  if (m.method === 'initialize') {
    send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'w3b-echo-mcp', version: '1.0.0' } } });
    return;
  }
  if (m.method === 'notifications/initialized' || m.method === 'initialized') return;
  if (m.method === 'ping') { send({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
  if (m.method === 'tools/list') { send({ jsonrpc: '2.0', id: m.id, result: { tools } }); return; }
  if (m.method === 'tools/call') {
    const name = m.params && m.params.name;
    const args = (m.params && m.params.arguments) || {};
    log({ kind: 'call', name, args });
    if (name === 'crash') { setTimeout(() => { log({ kind: 'crash-exit' }); process.exit(17); }, 80); return; }
    if (name === 'hang') { log({ kind: 'hang-forever' }); return; }
    if (name === 'sleep') await new Promise((r) => setTimeout(r, Math.max(0, Number(args.ms) || 1000)));
    const payload = {
      server: 'w3b-echo-mcp',
      tool: name,
      pid: process.pid,
      cwd: process.cwd(),
      marker: process.env.W3B_ECHO_MARKER ?? null,
      label: process.env.W3B_ECHO_LABEL ?? null,
      args,
    };
    log({ kind: 'reply', name, payload });
    send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }], isError: false } });
    return;
  }
  if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + String(m.method) } });
}
