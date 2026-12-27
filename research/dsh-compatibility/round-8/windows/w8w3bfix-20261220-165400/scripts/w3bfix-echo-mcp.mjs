// W3-B Fix synthetic stdio MCP server (no side effects outside explicit log file).
import fs from 'node:fs';
const LOG = process.env.W3BFIX_ECHO_LOG;
function log(o) {
  try {
    if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n');
  } catch {}
}
log({ kind: 'startup', cwd: process.cwd(), marker: process.env.W3BFIX_ECHO_MARKER ?? null, label: process.env.W3BFIX_ECHO_LABEL ?? null });

const tools = [
  { name: 'echo', description: 'Synthetic echo tool', inputSchema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] } },
  { name: 'where', description: 'Synthetic marker probe', inputSchema: { type: 'object', properties: {} } },
  { name: 'sleep', description: 'Synthetic short sleep', inputSchema: { type: 'object', properties: { ms: { type: 'number' } } } },
  { name: 'crash', description: 'Synthetic crash marker (no-op in fix verification)', inputSchema: { type: 'object', properties: {} } },
  { name: 'hang', description: 'Synthetic hang marker (no-op in fix verification)', inputSchema: { type: 'object', properties: {} } },
];

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  while (true) {
    const idx = buf.indexOf('\n');
    if (idx < 0) break;
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    handle(m);
  }
});

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function handle(m) {
  if (m.method === 'initialize') {
    send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'w3bfix-echo-mcp', version: '1.0.0' } } });
    return;
  }
  if (m.method === 'notifications/initialized') return;
  if (m.method === 'tools/list') {
    send({ jsonrpc: '2.0', id: m.id, result: { tools } });
    return;
  }
  if (m.method === 'tools/call') {
    const name = m.params?.name;
    const args = m.params?.arguments ?? {};
    log({ kind: 'call', name, args });
    const payload = {
      server: 'w3bfix-echo-mcp',
      tool: name,
      pid: process.pid,
      cwd: process.cwd(),
      marker: process.env.W3BFIX_ECHO_MARKER ?? null,
      label: process.env.W3BFIX_ECHO_LABEL ?? null,
      args,
    };
    log({ kind: 'reply', name, payload });
    send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }], isError: false } });
    return;
  }
  if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + String(m.method) } });
}
