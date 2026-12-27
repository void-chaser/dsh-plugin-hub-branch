import { ensureBrowser, listPages, Page, hostUrl, clickSelector, clickAt, waitUntil, SNAPSHOT_FN } from './lib/ui.mjs';
import { R3, delay } from './env.mjs';
import fs from 'node:fs';
const log = (m, o) => console.log('[' + m + ']', JSON.stringify(o ?? ''));
const b = await ensureBrowser(); const pages = await listPages(b.port);
const origin = new URL(hostUrl('a')).origin;
const t = pages.find(p => p.url.startsWith(origin));
if (!t) throw new Error('app tab missing for ' + origin);
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
let snap = await page.eval(SNAPSHOT_FN); log('before', { dialogs: snap.dialogs.map(d=>d.text.slice(0,100)), body: snap.body.slice(0,200) });
// close any onboarding dialog if present
for (let i=0;i<3;i++) { const has = await page.eval(()=>document.body.innerText.includes('预览版说明')); if (!has) break; await page.eval(()=>{const bs=[...document.querySelectorAll('button')]; const b=bs.find(x=>x.innerText.trim()==='继续'); if(b) b.click();}); await delay(500); }
for (let i=0;i<3;i++) { const has = await page.eval(()=>document.body.innerText.includes('开始使用')); if (!has) break; await page.eval(()=>{const bs=[...document.querySelectorAll('button')]; const b=bs.find(x=>x.innerText.trim()==='关闭'); if(b) b.click();}); await delay(500); }
const text = '你好，本地验收测试。请只回复一句话。';
await page.eval((text) => { const el = document.querySelector('[contenteditable=true]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }, text);
await page.send('Input.insertText', { text });
await delay(600);
const afterType = await page.eval(SNAPSHOT_FN); log('typed', { btn: afterType.buttons.filter(x=>x.aria==='发送消息'), ce: await page.eval(()=>document.querySelector('[contenteditable=true]').innerText.slice(0,200)) });
const beforeReq = fs.existsSync(R3 + '/temp/mock-llm/requests.jsonl') ? fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').length : 0;
await page.eval(() => document.querySelector('button[aria-label="发送消息"]').click());
log('clicked-send');
let got = false; const t0 = Date.now();
while (Date.now() - t0 < 60000) { const body = await page.eval(()=>document.body.innerText); if (body.includes('R3-MOCK-REPLY')) { got = true; break; } await delay(500); }
const waited = Date.now() - t0;
snap = await page.eval(SNAPSHOT_FN);
log('after', { got, waited, body: snap.body.slice(0, 2500) });
await page.screenshot('s-02-plain-reply', false);
const reqLines = fs.existsSync(R3 + '/temp/mock-llm/requests.jsonl') ? fs.readFileSync(R3 + '/temp/mock-llm/requests.jsonl','utf8').trim().split('\n').slice(beforeReq) : [];
const reqs = reqLines.map(l=>{ try { return JSON.parse(l); } catch { return l; } });
log('mockReqs', reqs.map(r=>({kind:r.kind, lastRole:r.lastRole, model:r.model, toolCount:r.toolNames?.length, toolNames:r.toolNames, authPresent:r.authPresent, lastUser:r.lastUser?.slice(0,80)})));
const ev = page.takeEvents(); log('events', ev.slice(0,15));
fs.writeFileSync(R3 + '/logs/session-01-plain.json', JSON.stringify({ got, waited, body: snap.body.slice(0,4000), reqs, events: ev }, null, 1));
await page.close(); process.exit(0);