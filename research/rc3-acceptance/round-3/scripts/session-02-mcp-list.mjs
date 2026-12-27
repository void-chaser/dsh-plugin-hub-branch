import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl, SNAPSHOT_FN } from './lib/ui.mjs';
import { R3, delay } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const pages = await listPages(b.port); const t = pages.find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const before = (fs.existsSync(R3 + '/temp/mock-llm/requests.jsonl') ? fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').length : 0);
// close MCP panel if it is displayed (button text 关闭 inside panel)
await page.eval(() => { const bs=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='关闭'); if (bs.length) bs[bs.length-1].click(); }); await delay(300);
const spec = { name: 'ws_mcp_list', arguments: {} };
const prompt = '请调用 ws_mcp_list 工具列出 MCP 服务器。 [R3_CALL_B64:' + Buffer.from(JSON.stringify(spec)).toString('base64') + ']';
await page.eval(() => { const el = document.querySelector('[contenteditable=true]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
await page.send('Input.insertText', { text: prompt }); await delay(600);
const typed = await page.eval(() => document.querySelector('[contenteditable=true]').innerText.slice(0,120));
console.log('typed', typed);
const sendDisabled = await page.eval(() => document.querySelector('button[aria-label="发送消息"]')?.disabled);
console.log('sendDisabled', sendDisabled);
await page.eval(() => document.querySelector('button[aria-label="发送消息"]').click());
let state = 'timeout'; const t0 = Date.now(); let body = '';
while (Date.now() - t0 < 60000) { body = await page.eval(() => document.body.innerText); if (body.includes('R3-MOCK tool result received') || body.includes('工具调用') || body.includes('批准') || body.includes('允许执行')) { state = 'saw'; break; } await delay(500); }
console.log('state', state, 'waited', Date.now() - t0);
console.log('BODYTAIL', body.slice(-3000));
await page.screenshot('m-05-mcp-list-call', false);
const reqs = fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').slice(before).map(l=>{ try { return JSON.parse(l); } catch { return l; } });
console.log('REQS', JSON.stringify(reqs.map(r=>({kind:r.kind, lastRole:r.lastRole, name:r.name, present:r.present, lastToolContent:r.lastToolContent?.slice(0,500), lastUser:r.lastUser?.slice(0,120)}))));
fs.writeFileSync(R3 + '/logs/session-02-mcp-list.json', JSON.stringify({ state, waitedMs: Date.now() - t0, bodyTail: body.slice(-5000), reqs }, null, 1));
await page.close(); process.exit(0);