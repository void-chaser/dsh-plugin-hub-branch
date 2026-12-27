// Local, predictable OpenAI-compatible provider used ONLY by round-4 isolated DSH instances.
// Nodes: argv[2]=port argv[3]=jsonl log path. Listens on 127.0.0.1 only.
import http from 'node:http';
import fs from 'node:fs';
const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(new URL('.', 'file:///' + logPath.replace(/\\/g, '/')).pathname.replace(/^\/([A-Za-z]:)/, '$1'), { recursive: true });
function log(o) { fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); }
function sse(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }
function chunk(id, delta, finish = null, extra = {}) {
  return { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'r4-mock', choices: [{ index: 0, delta, finish_reason: finish }], ...extra };
}
function lastUser(messages) {
  for (let i = messages.length - 1; i >= 0; i--) { if (messages[i].role === 'user') { const c = messages[i].content; return typeof c === 'string' ? c : JSON.stringify(c); } }
  return '';
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && (u.pathname === '/v1/models' || u.pathname === '/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'r4-mock', object: 'model', created: 0, owned_by: 'r3-local' }] }));
    return;
  }
  if (req.method !== 'POST' || !u.pathname.endsWith('/chat/completions')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not found"}'); return; }
  let body = '';
  for await (const c of req) body += c;
  let j; try { j = JSON.parse(body); } catch { res.writeHead(400); res.end('bad json'); return; }
  const msgs = j.messages || [];
  const toolNames = (j.tools || []).map(t => t.function?.name).filter(Boolean);
  const lastMsg = msgs[msgs.length - 1] || {};
  const lastIsTool = lastMsg.role === 'tool';
  const text = lastUser(msgs);
  const allText = JSON.stringify(msgs.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''))));
  log({ kind: 'request', path: u.pathname, model: j.model, stream: !!j.stream, messageCount: msgs.length, lastRole: lastMsg.role, lastUser: text.slice(0, 500), toolNames, lastToolContent: lastIsTool ? JSON.stringify(lastMsg.content).slice(0, 12000) : undefined, authPresent: !!req.headers.authorization });
  if (!j.stream) {
    res.writeHead(400, { 'content-type': 'application/json' }); res.end('{"error":"r3 mock requires stream"}'); return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const id = 'chatcmpl-r4-' + Date.now();
  const usage = { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144, prompt_tokens_details: { cached_tokens: 16 } };
  const finish = (finish_reason = 'stop') => { sse(res, chunk(id, {}, finish_reason, { usage })); res.write('data: [DONE]\n\n'); res.end(); };
  // Error scenario: prompt containing [R4_ERROR] -> HTTP 500 json (tests task error path).
  if (text.includes('[R4_ERROR]')) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'R3 mock internal error (intentional)', type: 'server_error' } })); log({ kind: 'error500' }); return; }
  // Generic tool call scenario (base64 JSON {name, arguments}) added for MCP acceptance.
  const b64matches = [...allText.matchAll(/\[R4_CALL_B64:([A-Za-z0-9+/=]+)\]/g)];
  const b64m = b64matches.length ? b64matches[b64matches.length - 1] : null;
  if (!lastIsTool && b64m) {
    const spec = JSON.parse(Buffer.from(b64m[1], 'base64').toString('utf8'));
    const present = toolNames.includes(spec.name);
    log({ kind: 'toolcall-attempt', name: spec.name, present, arguments: spec.arguments });
    sse(res, chunk(id, { role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_r4_b64', type: 'function', function: { name: spec.name, arguments: JSON.stringify(spec.arguments ?? {}) } }] }));
    finish('tool_calls'); return;
  }
  // Tool scenario: prompt contains [R4_CALL:<tool name>] -> emit a function tool call for that tool (must be discovered in j.tools).
  const m = text.match(/\[R4_CALL:([A-Za-z0-9_.:-]+)\]/);
  if (!lastIsTool && m) {
    const name = m[1];
    const present = toolNames.includes(name);
    log({ kind: 'toolcall-attempt', name, present, toolNames });
    sse(res, chunk(id, { role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_r4_1', type: 'function', function: { name, arguments: JSON.stringify({ message: 'r4-mock-echo' }) } }] }));
    finish('tool_calls'); return;
  }
  let answer;
  if (lastIsTool) { answer = 'R4-MOCK tool result received: ' + String(typeof lastMsg.content === 'string' ? lastMsg.content : JSON.stringify(lastMsg.content)).slice(0, 400) + ' — done.'; }
  else if (text.includes('[R4_LONG]')) { answer = 'R4-MOCK-LONG ' + Array.from({ length: 40 }, (_, i) => '段' + (i + 1)).join(' '); }
  else { answer = 'R4-MOCK-REPLY: ' + text.slice(0, 80); }
  sse(res, chunk(id, { role: 'assistant', content: '' }));
  for (let i = 0; i < answer.length; i += 12) { sse(res, chunk(id, { content: answer.slice(i, i + 12) })); await new Promise(r => setTimeout(r, 15)); }
  finish('stop');
});
server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
