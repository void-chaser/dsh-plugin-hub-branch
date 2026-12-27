import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { R3, delay } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const pages = await listPages(b.port); const t = pages.find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
// wait until previous turn is idle
for (let i = 0; i < 60; i++) { const s = await page.eval(() => document.body.innerText); if (!s.includes('深度求索中')) break; await delay(500); }
const before = (fs.existsSync(R3 + '/temp/mock-llm/requests.jsonl') ? fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').length : 0);
const echoLog = R3 + '/temp/mcp/echo-calls.jsonl'; const echoBefore = fs.existsSync(echoLog) ? fs.readFileSync(echoLog,'utf8').trim().split('\n').filter(Boolean).length : 0;
const spec = { name: 'ws_mcp_call', arguments: { server: '@global/r3-echo', tool: 'echo', arguments: { message: 'hello from dsh r3' } } };
const prompt = '请通过 MCP 调用 echo 工具。 [R3_CALL_B64:' + Buffer.from(JSON.stringify(spec)).toString('base64') + ']';
await page.eval(() => { const el = document.querySelector('[contenteditable=true]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
await page.send('Input.insertText', { text: prompt }); await delay(600);
await page.eval(() => document.querySelector('button[aria-label="发送消息"]').click());
let body = ''; const t0 = Date.now(); let saw = false;
while (Date.now() - t0 < 60000) { body = await page.eval(() => document.body.innerText); if (body.includes('R3MCP[r3g] echo: hello from dsh r3')) { saw = true; break; } await delay(400); }
const waited = Date.now() - t0;
console.log('saw', saw, 'waited', waited);
console.log('BODYTAIL', body.slice(-1800));
await delay(1200); await page.screenshot('m-06-mcp-echo-call', false);
const reqs = fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').slice(before).map(l=>{ try { return JSON.parse(l); } catch { return l; } });
console.log('REQS', JSON.stringify(reqs.map(r=>({kind:r.kind, lastRole:r.lastRole, name:r.name, present:r.present, args:r.arguments, lastToolContent:r.lastToolContent?.slice(0,400)}))).slice(0,2500));
const echoLines = fs.existsSync(echoLog) ? fs.readFileSync(echoLog,'utf8').trim().split('\n').filter(Boolean).slice(echoBefore) : [];
console.log('ECHO_LOG new lines', echoLines.filter(l=>l.includes('"kind":"call"')).join('\n').slice(0,800));
fs.writeFileSync(R3 + '/logs/session-03-mcp-call.json', JSON.stringify({ saw, waitedMs: waited, bodyTail: body.slice(-4000), reqs, echoNew: echoLines }, null, 1));
await page.close(); process.exit(0);