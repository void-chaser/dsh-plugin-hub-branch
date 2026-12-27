import fs from 'node:fs';
import { R4, delay, cleanText } from '../../../scripts/env.mjs';
import { hostUrl, SNAPSHOT_FN } from '../../../scripts/lib/ui.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
const page = await connect();
const log = [];
function rec(kind, obj) { const e = { kind, at: new Date().toISOString(), ...obj }; log.push(e); saveJson('ui-multi-model-log.json', log); console.log(kind, JSON.stringify(obj).slice(0, 1200)); }
async function chooseModel(label) {
  let b = await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').startsWith('选择模型')); return b ? b.getAttribute('aria-label') : null; });
  if (b && b.includes(label)) return {already:true, b};
  await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').startsWith('选择模型')); if (b) b.click(); });
  await delay(700);
  await page.eval(() => { const b=[...document.querySelectorAll('[role=menuitem]')].find(x=>(x.innerText||'').trim().startsWith('模型')); if (b) b.click(); });
  await delay(700);
  const picked = await page.eval((label) => { const b=[...document.querySelectorAll('[role=menuitemradio]')].find(x=>(x.innerText||'').trim() === label); if (!b) return false; b.click(); return true; }, label);
  await delay(900);
  const now = await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').startsWith('选择模型')); return b ? b.getAttribute('aria-label') : null; });
  return { picked, now };
}
async function send(text, tag, waitSig) {
  const before = await page.eval((sig) => ({ sigCount: (document.body.innerText.match(new RegExp(sig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, len: document.body.innerText.length }), waitSig);
  const ed = await page.eval(() => { const es=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.getBoundingClientRect().width>0 && e.getBoundingClientRect().height>0); if(!es.length) return null; const el=es[es.length-1]; el.focus(); const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(r); return true; });
  if (!ed) throw new Error('no editor');
  await page.send('Input.insertText', { text }); await delay(500);
  const clicked = await page.eval(() => { const b=document.querySelector('button[aria-label="发送消息"]'); if (b && !b.disabled) { b.click(); return true; } return false; });
  if (!clicked) throw new Error('send not clickable for ' + tag);
  const t0 = Date.now(); let got = false; let lastLen = before.len;
  while (Date.now() - t0 < 120000) { const cur = await page.eval((sig) => ({ sigCount: (document.body.innerText.match(new RegExp(sig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, len: document.body.innerText.length }), waitSig); lastLen = cur.len; if (cur.sigCount > before.sigCount) { got = true; break; } await delay(500); }
  const waited = Date.now() - t0; await delay(2000);
  const s = await page.eval(SNAPSHOT_FN); await page.screenshot('u-' + tag + '-reply');
  const out = { tag, got, waited, sig: waitSig, bodyTail: cleanText(s.body).slice(-1800), usageButtons: s.buttons.filter(b => /用量/.test((b.aria||'') + (b.text||''))).map(b => ({ aria: b.aria, text: b.text, title: b.title })), modelButton: (s.buttons.find(b => /选择模型/.test(b.aria||''))||{}).aria };
  saveJson('send2-' + tag + '.json', out);
  rec('sent', { tag, got, waited, usageButtons: out.usageButtons, modelButton: out.modelButton });
  return out;
}
try {
  await page.goto(hostUrl('usage'), 3500);
  const tr0 = await api(page, '/api/dsh-provider-usage/trend?provider=r4mock&hours=24&byModel=1&n=30');
  rec('trend-before', { status: tr0.status, summary: tr0.json && tr0.json.summary, keys: tr0.json && Object.keys(tr0.json), nonzero: tr0.json && tr0.json.series.filter(s=>s.total>0).map(s=>({key:s.key, parts:s.parts, total:s.total})) });
  rec('choose-B', await chooseModel('U Mock B'));
  await send('U-R4-02 model B turn one: local synthetic usage acceptance, reply briefly.', '02-modelb-t1', 'U-REPLY[r4-mock-b]');
  let tr = await api(page, '/api/dsh-provider-usage/trend?provider=r4mock&hours=24&byModel=1&n=30');
  rec('trend-after-02', { summary: tr.json && tr.json.summary, nonzero: tr.json && tr.json.series.filter(s=>s.total>0).map(s=>({key:s.key, parts:s.parts, total:s.total})) });
  await send('U-R4-03 model B turn two: same model follow-up, reply briefly.', '03-modelb-t2', 'U-REPLY[r4-mock-b]');
  tr = await api(page, '/api/dsh-provider-usage/trend?provider=r4mock&hours=24&byModel=1&n=30');
  rec('trend-after-03', { summary: tr.json && tr.json.summary, nonzero: tr.json && tr.json.series.filter(s=>s.total>0).map(s=>({key:s.key, parts:s.parts, total:s.total})) });
  rec('choose-C', await chooseModel('U Mock C'));
  await send('U-R4-04 model C turn: switch model and reply briefly.', '04-modelc', 'U-REPLY[r4-mock-c]');
  tr = await api(page, '/api/dsh-provider-usage/trend?provider=r4mock&hours=24&byModel=1&n=30');
  rec('trend-after-04', { summary: tr.json && tr.json.summary, nonzero: tr.json && tr.json.series.filter(s=>s.total>0).map(s=>({key:s.key, parts:s.parts, total:s.total})) });
  saveJson('trend-after-04.json', tr.json);
  rec('choose-A', await chooseModel('U Mock A'));
  // UI tab: 使用趋势 (open settings → usage → trend tab)
  const s2 = await page.eval(SNAPSHOT_FN);
  saveJson('home-after-multi.json', { bodyTail: cleanText(s2.body).slice(-2200), buttons: s2.buttons.filter(b=>/用量|模型|144|tok/.test((b.text||'')+(b.title||'')+(b.aria||''))).map(b=>({text:b.text, title:b.title, aria:b.aria})) });
} catch (e) { rec('error', { message: String(e && e.stack || e) }); throw e; } finally { await page.close(); }
