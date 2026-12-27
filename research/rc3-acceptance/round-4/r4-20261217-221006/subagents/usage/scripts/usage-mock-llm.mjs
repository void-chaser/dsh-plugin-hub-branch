// usage slot local OpenAI-compatible streaming server for round-4 acceptance (no network).
// argv: node usage-mock-llm.mjs <port> <logPath>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2]);
const logPath = process.argv[3];
fs.mkdirSync(path.dirname(logPath), { recursive: true });
let seq = 0; const failOnceSeen = new Set();
function log(o) { fs.appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); }
function sse(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }
function chunk(id, model, delta, finish = null, extra = {}) {
  return { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, delta, finish_reason: finish }], ...extra };
}
function lastUser(messages) { for (let i = messages.length - 1; i >= 0; i--) { if (messages[i].role === 'user') { const c = messages[i].content; return typeof c === 'string' ? c : JSON.stringify(c); } } return ''; }
function usageFor(model) {
  if (model === 'r4-mock-b') return { prompt_tokens: 200, completion_tokens: 50, total_tokens: 250, prompt_tokens_details: { cached_tokens: 100 } };
  if (model === 'r4-mock-c') return { prompt_tokens: 60, completion_tokens: 10, total_tokens: 70 };
  return { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144, prompt_tokens_details: { cached_tokens: 16 } };
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && (u.pathname === '/v1/models' || u.pathname === '/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: ['r4-mock', 'r4-mock-b', 'r4-mock-c'].map(id => ({ id, object: 'model', created: 0, owned_by: 'usage-local' })) })); return;
  }
  if (req.method !== 'POST' || !u.pathname.endsWith('/chat/completions')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not found"}'); return; }
  let body = ''; for await (const c of req) body += c;
  let j; try { j = JSON.parse(body); } catch { res.writeHead(400); res.end('bad json'); return; }
  seq += 1; const mySeq = seq;
  const msgs = j.messages || [];
  const lastMsg = msgs[msgs.length - 1] || {};
  const lastIsTool = lastMsg.role === 'tool';
  const text = lastUser(msgs);
  const model = j.model || 'r4-mock';
  const usage = usageFor(model);
  const errOnce = text.includes('[U_ERR_ONCE]');
  let willFail = false;
  let willEmpty = false;
  if (errOnce && !failOnceSeen.has('err-once')) { failOnceSeen.add('err-once'); willFail = true; }
  if (text.includes('[U_ERR_ONCE_B]') && !failOnceSeen.has('err-once-b')) { failOnceSeen.add('err-once-b'); willFail = true; }
  if (text.includes('[U_ERR_ALWAYS]')) willFail = true;
  if (text.includes('[U_EMPTY_ONCE]') && !failOnceSeen.has('empty-once')) { failOnceSeen.add('empty-once'); willEmpty = true; log({ kind: 'empty-once-armed', seq: mySeq }); }
  log({ kind: 'request', seq: mySeq, path: u.pathname, model, stream: !!j.stream, messageCount: msgs.length, lastRole: lastMsg.role, lastUser: text.slice(0, 300), willFail, willEmpty, usage, hasTools: (j.tools||[]).length });
  if (willFail) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'U-mock transient internal error (intentional)', type: 'server_error' } })); log({ kind: 'responded-500', seq: mySeq, model }); return; }
  if (willEmpty) { const eid = 'chatcmpl-empty-' + mySeq; res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' }); sse(res, chunk(eid, model, { role: 'assistant', content: '' })); sse(res, chunk(eid, model, {}, 'stop', { usage })); res.write('data: [DONE]\n\n'); res.end(); log({ kind: 'responded-empty-sse', seq: mySeq, model, usage }); return; }
  const answer = lastIsTool ? 'U-REPLY tool result: ' + String(typeof lastMsg.content === 'string' ? lastMsg.content : JSON.stringify(lastMsg.content)).slice(0, 300) + ' — done.' : 'U-REPLY[' + model + ']: ' + text.slice(0, 50);
  const id = 'chatcmpl-usage-' + mySeq;
  if (!j.stream) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, message: { role: 'assistant', content: answer }, finish_reason: 'stop' }], usage }));
    log({ kind: 'responded-json', seq: mySeq, model }); return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  sse(res, chunk(id, model, { role: 'assistant', content: '' }));
  for (let i = 0; i < answer.length; i += 12) { sse(res, chunk(id, model, { content: answer.slice(i, i + 12) })); await new Promise(r => setTimeout(r, 12)); }
  sse(res, chunk(id, model, {}, 'stop', { usage }));
  res.write('data: [DONE]\n\n'); res.end();
  log({ kind: 'responded-sse', seq: mySeq, model, usage });
});
server.listen(port, '127.0.0.1', () => log({ kind: 'listening', port }));