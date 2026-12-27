import fs from 'node:fs'; import path from 'node:path';
import { HP, delay } from './env.mjs';
import { readState, listPages, Page, hostUrl, SNAPSHOT_FN } from './ui.mjs';
export { delay, HP };
export const P = path.join(HP,'temp','projects','proj-p'); export const W = path.join(HP,'temp','projects','proj-w'); export const SVC = path.join(HP,'temp','projects','svc-plain');
export const MOCKLOG = path.join(HP,'logs','mock-llm-requests.jsonl');
export const ECHOLOG = path.join(HP,'logs','echo-main.jsonl');
export async function attach() { const b = readState('browser'); const st = readState('host-mcp'); const pages = await listPages(b.port); const t = pages.find(p => (p.url||'').startsWith(st.origin)); if (!t) throw new Error('no host page'); const page = await Page.attach(t); await page.setViewport(1440,1000); await delay(250); return page; }
export async function api(page, p, method='GET', body) { return await page.eval(async (p, m, b) => { const r = await fetch(p, { method: m, headers: b === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' }, body: (b === null || m === 'GET' || m === 'HEAD') ? undefined : JSON.stringify(b) }); let j=null, t=''; try { t=await r.text(); j=JSON.parse(t); } catch {} return { status: r.status, json: j, text: t.slice(0,2000) }; }, p, method, body ?? null); }
export function mockLines() { try { return fs.readFileSync(MOCKLOG,'utf8').split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l)); } catch { return []; } }
export function echoLines() { try { return fs.readFileSync(ECHOLOG,'utf8').split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l)); } catch { return []; } }
export async function sendPrompt(page, text, marker, timeoutMs = 90000) {
  const before = await page.eval((m) => m ? ((document.body.innerText || '').split(m).length - 1) : 0, marker || '');
  const r = await page.eval(() => { const els=[...document.querySelectorAll('[contenteditable="true"]')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0&&r.height>0;}); const el=els[els.length-1]; if(!el) return false; el.focus(); const range=document.createRange(); range.selectNodeContents(el); range.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(range); return true; });
  if (!r) throw new Error('no contenteditable');
  await page.send('Input.insertText', { text }); await delay(500);
  const clicked = await page.eval(() => { const bs=[...document.querySelectorAll('button')].filter(b=>b.getAttribute('aria-label')==='发送消息' && b.getBoundingClientRect().width>0); if (bs.length) { bs[bs.length-1].click(); return bs.length; } return 0; });
  if (!clicked) throw new Error('no send button');
  const end = Date.now() + timeoutMs; let body = ''; let matched = false;
  while (Date.now() < end) { body = await page.eval(() => document.body.innerText || ''); if (marker) { const c = body.split(marker).length - 1; if (c > before) { matched = true; break; } } await delay(400); }
  await delay(700);
  return { clicked, matched, before, body: body.slice(-2000) };
}
export function summarize(toolNames) { return { count: toolNames.length, ws: toolNames.filter(n=>n.startsWith('ws_mcp')), mcp: toolNames.filter(n=>n.startsWith('mcp__')), otherSample: toolNames.filter(n=>!n.startsWith('mcp__')&&!n.startsWith('ws_mcp')).slice(0,8) }; }
export async function getSummary(page, cwd) { const r = await api(page, '/api/dsh-mcp/servers' + (cwd ? '?cwd=' + encodeURIComponent(cwd) : '')); return r.json?.summary || r.json || {}; }
