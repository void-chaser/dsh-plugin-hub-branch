// Local loopback OpenAI-compatible mock LLM for Round 10 MCP HIGH verification.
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

function findSdkMcpDecls(messages) {
  const decls = [];
  for (const m of messages) {
    if (m.role !== 'system') continue;
    const text = contentToText(m.content);
    for (const line of text.split(/\r?\n/)) {
      const t = line.trimStart();
      if (/^mcp__[A-Za-z0-9_]+:/.test(t)) decls.push(t.slice(0, 160));
    }
  }
  return decls;
}

function sse(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
}

function chunk(id, delta, finish_reason = null) {
  return {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'r10-mock',
    choices: [{ index: 0, delta, finish_reason }],
  };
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

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'r10-mock', object: 'model' }] }));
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
  const last = messages[messages.length - 1] || {};
  const trailingToolContent = extractTrailingTool(messages);
  const lastToolContent = trailingToolContent;
  const userText = extractUserCommand(messages);
  const systemMcpDecls = findSdkMcpDecls(messages);

  log({
    kind: 'request',
    messageCount: messages.length,
    lastRole: last.role || null,
    hasTrailingTool: trailingToolContent !== null,
    toolCount: tools.length,
    toolNames: tools,
    mcpDirectTools: tools.filter((n) => n.startsWith('mcp__')),
    wsMcpTools: tools.filter((n) => n.startsWith('ws_mcp_')),
    systemMcpDecls,
    userCmd: userText.slice(0, 300),
    lastToolContent: lastToolContent ? lastToolContent.slice(0, 4000) : null,
  });

  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  const id = 'chatcmpl-' + Date.now();
  const finish = (reason) => {
    sse(res, chunk(id, {}, reason));
    res.write('data: [DONE]\n\n');
    res.end();
  };

  if (trailingToolContent !== null) {
    const answer = 'R10_TOOL_DONE:' + trailingToolContent.slice(0, 600);
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { content: answer }));
    finish('stop');
    return;
  }

  let toolCall = null;
  const isTitleOrNoTool = tools.length === 0 || userText.startsWith('Generate the session title');
  const b64Match = !isTitleOrNoTool && userText.match(/\[CALL_B64:([A-Za-z0-9+/=]+)\]/);
  const listMatch = !isTitleOrNoTool && userText.includes('[WS_LIST]');

  if (b64Match) {
    const spec = JSON.parse(Buffer.from(b64Match[1], 'base64').toString('utf8'));
    toolCall = { name: spec.name, arguments: JSON.stringify(spec.arguments ?? {}) };
    log({
      kind: 'toolcall-attempt',
      via: spec.name.startsWith('mcp__') ? 'direct' : spec.name,
      name: spec.name,
      args: spec.arguments ?? {},
      presentInTools: tools.includes(spec.name),
    });
  } else if (listMatch) {
    toolCall = { name: 'ws_mcp_list', arguments: '{}' };
    log({ kind: 'toolcall-attempt', via: 'ws_mcp_list', presentInTools: tools.includes('ws_mcp_list') });
  }

  if (toolCall) {
    sse(res, chunk(id, { role: 'assistant', content: '' }));
    sse(res, chunk(id, { tool_calls: [{ index: 0, id: 'call_' + Date.now(), type: 'function', function: toolCall }] }));
    finish('tool_calls');
    return;
  }

  const answer = 'R10_ACK:' + userText.slice(0, 80);
  sse(res, chunk(id, { role: 'assistant', content: '' }));
  sse(res, chunk(id, { content: answer }));
  finish('stop');
});

server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));
