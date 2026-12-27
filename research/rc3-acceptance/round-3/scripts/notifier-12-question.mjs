import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl, clickText } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
import { R3, delay } from './env.mjs';
const histPath = R3 + '/temp/home-a/@wingsky-1/dsh-notifier/history.jsonl';
const readHist = () => fs.existsSync(histPath) ? fs.readFileSync(histPath, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }) : [];
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin;
const pages = await listPages(b.port); const t = pages.find(p => (p.url || '').startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await page.goto(hostUrl('a'), 2500);
await dismissOnboarding(page);
for (let i = 0; i < 60; i++) { const s = await page.eval(() => document.body.innerText); if (!s.includes('深度求索中') && !s.includes('正在重试模型请求')) break; await delay(500); }
await clickText(page, '新会话', { selector: 'button', exact: false }); await delay(1500);
const spec = { name: 'ask_user_question', arguments: { questions: [{ id: 'r3q', header: 'R3验收提问', question: 'R3 验收：请选择继续测试的选项。', options: [{ label: '选项 A（推荐）', description: '仅用于本地验收' }, { label: '选项 B' }] }] } };
const prompt = '请调用 ask_user_question 向我提问。 [R3_CALL_B64:' + Buffer.from(JSON.stringify(spec)).toString('base64') + ']';
const before = readHist().length;
await page.eval(() => { const el = document.querySelector('[contenteditable=true]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
await page.send('Input.insertText', { text: prompt }); await delay(600);
const sendOk = await page.eval(() => { const b = document.querySelector('button[aria-label="发送消息"]'); if (!b || b.disabled) return false; b.click(); return true; });
let body = ''; const t0 = Date.now(); let sawQuestion = false;
while (Date.now() - t0 < 40000) { body = await page.eval(() => document.body.innerText); if (body.includes('R3验收提问') || body.includes('请选择继续测试的选项')) sawQuestion = true; if (sawQuestion && readHist().length > before) break; await delay(500); }
console.log('sendOk', sendOk, 'waited', Date.now() - t0, 'sawQuestion', sawQuestion);
let recs = readHist(); let newRecs = recs.slice(before);
if (!sawQuestion) console.log('BODYTAIL', body.slice(-1500));
console.log('NEWRECS', JSON.stringify(newRecs).slice(0, 2000));
await page.screenshot('n-37-question-event', false);
fs.writeFileSync(R3 + '/logs/notifier-12-question.json', JSON.stringify({ sendOk, waitedMs: Date.now() - t0, sawQuestion, histBefore: before, histAfter: recs.length, newRecs, bodyTail: body.slice(-2000) }, null, 1));
await page.close(); process.exit(0);