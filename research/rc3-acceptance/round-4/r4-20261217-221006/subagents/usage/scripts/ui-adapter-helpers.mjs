import { delay, cleanText } from '../../../scripts/env.mjs';
import { openSettings } from '../../../scripts/lib/flows.mjs';
export async function openAdaptersPanel(page, provider='r4mock') {
  await openSettings(page); await delay(800);
  const clicked = async (label, scope) => page.eval(({label, scope}) => {
    const d = scope === 'dialog' ? [...document.querySelectorAll('[role=dialog]')].pop() || document : document;
    const cands = [...d.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 0 && (b.innerText||'').trim() === label);
    if (!cands.length) return false; cands[0].click(); return true;
  }, {label, scope});
  if (!await clicked('用量统计')) throw new Error('usage nav not found'); await delay(900);
  if (!await clicked('适配器')) throw new Error('adapter tab not found'); await delay(900);
  const exp = await page.eval((provider) => {
    const b = [...document.querySelectorAll('button')].find(x => x.getBoundingClientRect().width > 0 && (x.innerText||'').includes(provider) && /已启用|未启用/.test(x.innerText||''));
    if (!b) return {found:false};
    if (b.getAttribute('aria-expanded') === 'true') return {found:true, already:true};
    b.click(); return {found:true, clicked:true};
  }, provider);
  console.log('expand', JSON.stringify(exp)); await delay(700);
  if (!await clicked('+ 添加适配器')) { console.log('add button not visible (maybe form already open)'); }
  await delay(500);
  const ready = await page.eval(() => !!([...document.querySelectorAll('input')].find(i => (i.placeholder||'').includes('xxx.mjs'))));
  console.log('form ready', ready);
  return ready;
}
export async function setAdapterInput(page, file) {
  return page.eval((file) => { const inp=[...document.querySelectorAll('input')].find(i=>(i.placeholder||'').includes('xxx.mjs')); if(!inp) return {ok:false}; const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value'); d.set.call(inp,file); inp.dispatchEvent(new Event('input',{bubbles:true})); inp.dispatchEvent(new Event('change',{bubbles:true})); return {ok:true, value:inp.value}; }, file);
}
export async function clickButtonText(page, label) { return page.eval((label) => { const b=[...document.querySelectorAll('button')].find(x=>x.getBoundingClientRect().width>0 && (x.innerText||'').trim()===label); if(!b) return {found:false}; const disabled=b.disabled; b.click(); return {found:true, disabled}; }, label); }
export async function installFetchTap(page) { await page.eval(() => { if (window.__uFetchTap) return; const orig = window.fetch.bind(window); window.__uFetchTap = []; window.fetch = async (...args) => { const res = await orig(...args); try { const u = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || ''; const clone = res.clone(); clone.text().then(t => window.__uFetchTap.push({url:u.slice(0,200), status:res.status, body:t.slice(0,4000), at:Date.now()})).catch(()=>{}); } catch {} return res; }; }); }
export async function readFetchTap(page) { const tap = await page.eval(() => window.__uFetchTap || []); await page.eval(() => { if (Array.isArray(window.__uFetchTap)) window.__uFetchTap = []; }); return tap; }
export async function dialogTailText(page) { const s = await page.eval(() => { const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d ? d.innerText : ''; }); return cleanText(s); }
export async function waitFor(page, predicate, predArg, tries=20, gapMs=500) { for (let i=0;i<tries;i++){ const v = await page.eval((a) => { const f = new Function('arg', 'return (' + a.fn + ')(arg)'); return f(a.arg); }, {fn: predicate.toString(), arg: predArg}); if (v) return v; await delay(gapMs); } return null; }