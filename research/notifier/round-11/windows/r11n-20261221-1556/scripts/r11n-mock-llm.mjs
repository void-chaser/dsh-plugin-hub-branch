// Local loopback OpenAI-compatible mock LLM for Round 11 Notifier acceptance.
// Supports scripted tool calls, delays, and controlled HTTP 500 errors.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(path.dirname(logPath), { recursive: true });

function log(o) {
  fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');
}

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
      const nonRem = m.content.filter(
        (p) => p?.type === 'text' && !String(p.text || '').trimStart().startsWith('<system-reminder>'),
      );
      if (nonRem.length > 0) return nonRem.map((p) => p.text).join('\n');
    } else {
      const t = contentToText(m.content);
      if (t && !t.trimStart().startsWith('<system-reminder>')) return t;
    }
  }
  return '';
}

function extractTrailingTool(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m) continue;
    if (m.role === 'tool') return contentToText(m.content);
    if (m.role === 'user') {
      const t = contentToText(m.content).trimStart();
      if (t.startsWith('<system-reminder>')) continue;
    }
    break;
  }
  return null;
}

function sse(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
}

function chunk(id, delta, finish_reason = null) {
  return {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'r11n-mock',
    choices: [{ index: 0, delta, finish_reason }],
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'r11n-mock', object: 'model' }] }));
    return;
  }
  if (req.method !== 'POST' || !req.url.startsWith('/v1/chat/completions')) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const messages = body.messages || [];
  const tools = (body.tools || []).map((t) => t.function?.name || t.name).filter(Boolean);
  const trailingToolContent = extractTrailingTool(messages);
  const userText = extractUserCommand(messages);
  const isTitle = tools.length === 0 || userText.startsWith('Generate the session title');

  log({
    kind: 'request',
    isTitle,
    messageCount: messages.length,
    hasTrailingTool: trailingToolContent !== null,
    toolCount: tools.length,
    hasAskUserTool: tools.includes('ask_user_question'),
    hasPwshTool: tools.includes('pwsh'),
    hasNoopGuarded: tools.includes('r11n_noop_guarded'),
    userCmd: userText.slice(0, 300),
    lastToolContent: trailingToolContent ? trailingToolContent.slice(0, 2000) : null,
  });

  if (isTitle) {
    // Derive a deterministic, readable session title if tagged [TITLE:...]
    const tm = userText.match(/\[TITLE:([^\]]+)\]/);
    const title = tm ? tm[1].trim() : 'R11N Session';
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const id = 'chatcmpl-title-' + Date.now();
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { content: title }));
    sse(res, chunk(id, {}, 'stop'));
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  const delayMatch = userText.match(/\[DELAY_MS:(\d+)\]/);
  if (delayMatch) {
    await sleep(Math.min(15000, Number(delayMatch[1])));
  }

  if (userText.includes('[ERR_500]') && trailingToolContent === null) {
    log({ kind: 'error-response', code: 500 });
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'R11N synthetic 500 error', type: 'server_error' } }));
    return;
  }

  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  const id = 'chatcmpl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const finish = (reason) => {
    sse(res, chunk(id, {}, reason));
    res.write('data: [DONE]\n\n');
    res.end();
  };

  if (trailingToolContent !== null) {
    const answer = 'R11N_TOOL_DONE:' + trailingToolContent.slice(0, 800);
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { content: answer }));
    finish('stop');
    return;
  }

  const b64Match = userText.match(/\[CALL_B64:([A-Za-z0-9+/=]+)\]/);
  if (b64Match) {
    const spec = JSON.parse(Buffer.from(b64Match[1], 'base64').toString('utf8'));
    const toolCall = { name: spec.name, arguments: JSON.stringify(spec.arguments ?? {}) };
    log({
      kind: 'toolcall-attempt',
      name: spec.name,
      args: spec.arguments ?? {},
      presentInTools: tools.includes(spec.name),
    });
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { tool_calls: [{ index: 0, id: 'call_' + Date.now(), type: 'function', function: toolCall }] }));
    finish('tool_calls');
    return;
  }

  const answer = 'R11N_ACK:' + userText.slice(0, 120);
  sse(res, chunk(id, { role: 'assistant', content: '' }));
  sse(res, chunk(id, { content: answer }));
  finish('stop');
});

server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
