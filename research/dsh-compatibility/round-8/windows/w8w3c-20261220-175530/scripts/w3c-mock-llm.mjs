// Local loopback OpenAI-compatible mock LLM for W3-C isolated verification.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(path.dirname(logPath), { recursive: true });
const log = (o) => fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');

function contentToText(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((x) => (x?.type === 'text' ? x.text : '')).join('\n');
  return String(c ?? '');
}
function extractUserCommand(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m) continue;
    if (m.role !== 'user') break;
    if (Array.isArray(m.content)) {
      const nonRem = m.content.filter((p) => p?.type === 'text' && !String(p.text || '').trimStart().startsWith('<system-reminder>'));
      if (nonRem.length > 0) return nonRem.map((p) => p.text).join('\n');
    } else {
      const t = contentToText(m.content);
      if (t && !t.trimStart().startsWith('<system-reminder>')) return t;
    }
  }
  return '';
}
const sse = (res, obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
const chunk = (id, delta, finish_reason = null) => ({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'w3c-mock', choices: [{ index: 0, delta, finish_reason }] });

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'w3c-mock', object: 'model' }] }));
    return;
  }
  if (req.method !== 'POST' || !req.url.startsWith('/v1/chat/completions')) { res.writeHead(404); res.end('not found'); return; }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const messages = body.messages || [];
  const tools = (body.tools || []).map((t) => t.function?.name || t.name).filter(Boolean);
  const last = messages[messages.length - 1] || {};
  const lastToolContent = last.role === 'tool' ? contentToText(last.content) : null;
  const userText = extractUserCommand(messages);

  log({ kind: 'request', messageCount: messages.length, lastRole: last.role || null, toolCount: tools.length, mcpDirectTools: tools.filter((n) => n.startsWith('mcp__')), userCmd: userText.slice(0, 240), lastToolContent: lastToolContent ? lastToolContent.slice(0, 800) : null });

  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const id = 'chatcmpl-' + Date.now();
  const finish = (reason) => { sse(res, chunk(id, {}, reason)); res.write('data: [DONE]\n\n'); res.end(); };

  if (last.role === 'tool') {
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { content: 'W3C_TOOL_DONE:' + (lastToolContent || '').slice(0, 400) }));
    finish('stop');
    return;
  }

  const isTitleOrNoTool = tools.length === 0 || userText.startsWith('Generate the session title');
  const b64Match = !isTitleOrNoTool && userText.match(/\[CALL_B64:([A-Za-z0-9+/=]+)\]/);
  if (b64Match) {
    const spec = JSON.parse(Buffer.from(b64Match[1], 'base64').toString('utf8'));
    log({ kind: 'toolcall-attempt', name: spec.name, presentInTools: tools.includes(spec.name) });
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { tool_calls: [{ index: 0, id: 'call_' + Date.now(), type: 'function', function: { name: spec.name, arguments: JSON.stringify(spec.arguments ?? {}) } }] }));
    finish('tool_calls');
    return;
  }

  sse(res, chunk(id, { role: 'assistant', content: '' }));
  sse(res, chunk(id, { content: 'W3C_ACK:' + userText.slice(0, 80) }));
  finish('stop');
});
server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
