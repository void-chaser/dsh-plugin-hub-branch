import fs from 'node:fs'; import path from 'node:path';
import { R4, delay, cleanText } from '../../../scripts/env.mjs';
import { hostUrl, SNAPSHOT_FN, ensureBrowser, attachFirstPage } from '../../../scripts/lib/ui.mjs';
export const LOGDIR = path.join(R4, 'logs', 'subagents', 'usage');
export function saveJson(name, obj) { fs.mkdirSync(LOGDIR, { recursive: true }); fs.writeFileSync(path.join(LOGDIR, name), JSON.stringify(obj, null, 2)); }
export async function connect() { const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280, 900); return page; }
export async function api(page, p, method = 'GET', body = undefined) {
  return await page.eval(async (p, method, body) => {
    const r = await fetch(p, { method, headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, text: t.slice(0, 6000), json: j };
  }, p, method, body);
}
export async function sendPrompt(page, text, tag) {
  const ed = await page.eval(() => { const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0 && e.getBoundingClientRect().height>0); if(!es.length) return null; const el=es[es.length-1]; el.focus(); const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(r); return { n: es.length, before: el.innerText.slice(0,100) }; });
  if (!ed) throw new Error('no visible editor');
  await page.send('Input.insertText', { text }); await delay(500);
  const typed = await page.eval(() => [...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.innerText.slice(0,200)));
  const clicked = await page.eval(() => { for (const a of ['发送消息','Send message']) { const b=document.querySelector('button[aria-label="'+a+'"]'); if (b && !b.disabled) { b.click(); return a; } } return null; });
  if (!clicked) throw new Error('no enabled send button; typed=' + JSON.stringify(typed).slice(0,300));
  const t0 = Date.now(); let got = false;
  while (Date.now() - t0 < 90000) { const body = await page.eval(() => document.body.innerText); if (body.includes('U-REPLY')) { got = true; break; } await delay(400); }
  const waited = Date.now() - t0; await delay(1200);
  const snap = await page.eval(SNAPSHOT_FN); await page.screenshot('u-' + tag + '-reply');
  const out = { at: new Date().toISOString(), tag, text, clicked, typed, got, waited, bodyTail: cleanText(snap.body).slice(-2200), buttons: snap.buttons.filter(b=>b.aria && /用量|模型|会话/.test(b.aria)).map(b=>({aria:b.aria,text:b.text,title:b.title})) };
  saveJson('send-' + tag + '.json', out);
  return { got, waited, out };
}
export async function stats(page, provider = 'r4mock') { const r = await api(page, '/api/dsh-provider-usage/stats?provider=' + encodeURIComponent(provider)); return r; }
export async function trend(page, q = 'provider=r4mock&hours=24') { return await api(page, '/api/dsh-provider-usage/trend?' + q); }
export function readJsonl(p) { try { return fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return { raw: l }; } }); } catch { return []; } }
export function tailLines(p, from = 0) { return readJsonl(p).slice(from).filter(x => x.kind === 'request' || x.kind === 'responded-500'); }