// Local loopback OpenAI-compatible mock LLM for W3-B isolated verification.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(path.dirname(logPath), { recursive: true });
function log(o) { fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); }
function sse(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }
function chunk(id, delta, finish = null, extra = {}) {
  return { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'w3b-mock', choices: [{ index: 0, delta, finish_reason: finish }], ...extra };
}
function currentTurnUserText(messages) {
  const parts = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'assistant' || m.role === 'tool') break;
    if (m.role === 'user') {
      const c = m.content;
      parts.unshift(typeof c === 'string' ? c : JSON.stringify(c));
    }
  }
  return parts.join('\n');
}
function extractSystemMcpDecls(messages) {
  const hits = [];
  for (const m of messages) {
    if (m.role !== 'system' && m.role !== 'developer') continue;
    const text = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trimStart();
      if (/^mcp__[A-Za-z0-9_]+\s*:/.test(trimmed)) hits.push(trimmed.slice(0, 80));
    }
  }
  return hits;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && (u.pathname === '/v1/models' || u.pathname === '/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'w3b-mock', object: 'model', created: 0, owned_by: 'w3b-local' }] }));
    return;
  }
  if (req.method !== 'POST' || !u.pathname.endsWith('/chat/completions')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":"not found"}');
    return;
  }
  let body = '';
  for await (const c of req) body += c;
  let j;
  try { j = JSON.parse(body); } catch { res.writeHead(400); res.end('bad json'); return; }
  const msgs = j.messages || [];
  const toolNames = (j.tools || []).map((t) => t.function?.name).filter(Boolean);
  const wsMcpTools = toolNames.filter((n) => n.startsWith('ws_mcp_'));
  const mcpDirectTools = toolNames.filter((n) => n.startsWith('mcp__'));
  const systemMcpDecls = extractSystemMcpDecls(msgs);
  const lastMsg = msgs[msgs.length - 1] || {};
  const lastIsTool = lastMsg.role === 'tool';
  const text = currentTurnUserText(msgs);
  const allText = JSON.stringify(msgs.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''))));
  log({
    kind: 'request',
    path: u.pathname,
    model: j.model,
    stream: !!j.stream,
    messageCount: msgs.length,
    lastRole: lastMsg.role,
    lastUser: text.slice(0, 400),
    toolCount: toolNames.length,
    toolNames,
    wsMcpTools,
    mcpDirectTools,
    systemMcpDecls,
    lastToolContent: lastIsTool ? JSON.stringify(lastMsg.content).slice(0, 8000) : undefined,
    authPresent: !!req.headers.authorization,
  });
  if (!j.stream) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end('{"error":"w3b mock requires stream"}');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const id = 'chatcmpl-w3b-' + Date.now();
  const usage = { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144, prompt_tokens_details: { cached_tokens: 16 } };
  const finish = (finish_reason = 'stop') => {
    sse(res, chunk(id, {}, finish_reason, { usage }));
    res.write('data: [DONE]\n\n');
    res.end();
  };

  // Match [W3B_CALL_B64:<base64>] ONLY in the latest user turn (so earlier messages don't re-trigger!).
  const b64matches = [...text.matchAll(/\[W3B_CALL_B64:([A-Za-z0-9+/=]+)\]/g)];
  const b64m = b64matches.length ? b64matches[b64matches.length - 1] : null;
  if (!lastIsTool && b64m) {
    const spec = JSON.parse(Buffer.from(b64m[1], 'base64').toString('utf8'));
    const present = toolNames.includes(spec.name);
    log({ kind: 'toolcall-attempt', name: spec.name, present, arguments: spec.arguments });
    sse(res, chunk(id, {
      role: 'assistant',
      content: null,
      tool_calls: [{ index: 0, id: 'call_w3b_' + Date.now(), type: 'function', function: { name: spec.name, arguments: JSON.stringify(spec.arguments ?? {}) } }],
    }));
    finish('tool_calls');
    return;
  }
  let answer;
  if (lastIsTool) {
    answer = 'W3B-MOCK tool result received: ' + String(typeof lastMsg.content === 'string' ? lastMsg.content : JSON.stringify(lastMsg.content)).slice(0, 800) + ' — done.';
  } else {
    answer = 'W3B-MOCK-REPLY: ' + text.slice(0, 80);
  }
  sse(res, chunk(id, { role: 'assistant', content: '' }));
  for (let i = 0; i < answer.length; i += 24) {
    sse(res, chunk(id, { content: answer.slice(i, i + 24) }));
    await new Promise((r) => setTimeout(r, 8));
  }
  finish('stop');
});
server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
