import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from '../../../scripts/env.mjs';
import { readState, listPages, Page, hostUrl, writeState } from '../../../scripts/lib/ui.mjs';
export const OUT = path.join(R4, 'logs', 'subagents', 'mcp');
export const SHOT = path.join(R4, 'screenshots', 'mcp');
export const CWD = path.join(R4, 'temp', 'cwd-mcp');
export const HOME = path.join(R4, 'temp', 'home-mcp');
export function saveJson(name, obj) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2)); return path.join(OUT, name); }
export async function attach() {
  const b = readState('browser'); const hs = readState('host-mcp');
  if (!b || !hs) throw new Error('no browser/host state');
  const pages = await listPages(b.port);
  const t = pages.find(p => p.type === 'page' && (p.url || '').startsWith(hs.origin));
  if (!t) throw new Error('no host page: ' + JSON.stringify(pages.map(p=>p.url?.slice(0,60))));
  const page = await Page.attach(t); await page.setViewport(1440, 1000); await delay(250); return page;
}
export async function api(page, apiPath, method = 'GET', body) {
  return await page.eval(async (apiPath, method, body) => {
    const init = { method, headers: { Accept: 'application/json' } };
    if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    const r = await fetch(apiPath, init); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, text: text.slice(0, 4000), json };
  }, apiPath, method, body);
}
export function logStep(scn, step) { fs.appendFileSync(path.join(OUT, 'steps.jsonl'), JSON.stringify({ t: new Date().toISOString(), scn, ...step }) + '\n'); }
export async function jsClick(page, selector) { return await page.eval((sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; }, selector); }
export async function buttonRect(page, text, scope) { return await page.eval((text, scope) => { const root = scope ? document.querySelector(scope) : document; if (!root) return null; const els = [...root.querySelectorAll('button,[role=button],a,[role=menuitem]')]; const el = els.find(e => (e.innerText || '').trim() === text || e.getAttribute('aria-label') === text); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width/2, cy: r.y + r.height/2, text: (el.innerText||'').trim().slice(0,40), aria: el.getAttribute('aria-label') }; }, text, scope || null); }
export async function mouseClick(page, x, y) {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await delay(250);
}
export async function snap(page) { return await page.eval(() => ({ texts: [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].map(d => (d.innerText||'').slice(0,2000)), body: (document.body.innerText || '').slice(0,3000), inputs: [...document.querySelectorAll('input,textarea,select')].filter(e => e.getBoundingClientRect().width>0).map(e=>({id:e.id, name:e.name, type:e.type, value: e.type==='checkbox'||e.type==='radio' ? e.checked : String(e.value).slice(0,200), placeholder:e.placeholder, aria:e.getAttribute('aria-label'), tag:e.tagName})), buttons:[...document.querySelectorAll('button')].filter(e=>e.getBoundingClientRect().width>0).map(e=>({id:e.id,text:(e.innerText||'').trim().slice(0,50),aria:e.getAttribute('aria-label'),cls:(typeof e.className==='string'?e.className:'').slice(0,70)})).filter(b=>b.text||b.aria) })); }
export function sleep(ms) { return new Promise(r=>setTimeout(r, ms)); }
export async function waitFor(page, fn, args=[], ms=8000, step=250) { const end=Date.now()+ms; let v; while(Date.now()<end){ try{ v=await page.eval(fn,...args); if(v) return v; }catch{} await delay(step); } return null; }