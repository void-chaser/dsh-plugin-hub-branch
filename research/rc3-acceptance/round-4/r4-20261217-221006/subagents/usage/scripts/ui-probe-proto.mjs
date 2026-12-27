import { delay, cleanText } from '../../../scripts/env.mjs';
import { openSettings } from '../../../scripts/lib/flows.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
const page = await connect();
const log = {};
try {
  let a = await api(page, '/api/dsh-provider-usage/adapters.json');
  log.afterAdd = { enabled: a.json.enabled, errors: a.json.errors, host: a.json.host.map(h => ({ name: h.name, label: h.label, providers: h.providers, source: h.source, file: h.file })), modelProviders: a.json.modelProviders };
  const ps = await api(page, '/api/dsh-provider-usage/stats?provider=__proto__');
  log.statsProto = ps.json;
  const hs = await api(page, '/api/dsh-provider-usage/history?provider=__proto__&days=7');
  log.historyProto = { status: hs.status, json: hs.json && { ok: hs.json.ok, adapterName: hs.json.adapterName, error: hs.json.error, panel: hs.json.panelHtml && hs.json.panelHtml.slice(0,1000), range: hs.json.range } };
  // open settings fresh page → adapters tab
  await openSettings(page); await delay(800);
  const click = async (label) => page.eval((label) => { const d = [...document.querySelectorAll('[role=dialog]')].pop() || document; const b = [...d.querySelectorAll('button')].find(x => x.getBoundingClientRect().width > 0 && (x.innerText||'').trim() === label); if (!b) return false; b.click(); return true; }, label);
  await click('用量统计'); await delay(1000); await click('适配器'); await delay(1000);
  const dtext = await page.eval(() => { const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d ? d.innerText : ''; });
  log.freshDialogAdapters = cleanText(dtext).slice(-3500);
  log.freshDom = await page.eval(() => ({ adapterRows: [...document.querySelectorAll('.dou-adapterRow')].map(x => (x.innerText||'').slice(0,100)), provHeads: [...document.querySelectorAll('.dou-provHead')].map(x => (x.innerText||'').slice(0,120)) }));
  await page.screenshot('u-20-proto-fresh-adapters-tab');
  saveJson('ui-proto-probe.json', log);
  console.log('proto stats', JSON.stringify(ps.json).slice(0,500));
  console.log('fresh dialog tail', log.freshDialogAdapters.slice(-1200));
  console.log('freshDOM', JSON.stringify(log.freshDom).slice(0,900));
} catch (e) { log.error = String(e && e.stack || e); saveJson('ui-proto-probe.json', log); console.log('ERR', log.error); }
try {
  const sel = await api(page, '/api/dsh-provider-usage/adapters/select', 'POST', { provider: 'r4mock', adapterName: 'u4mock-a' });
  console.log('select back A', sel.status, sel.text.slice(0,200));
  await delay(1200);
  const st = await api(page, '/api/dsh-provider-usage/stats?provider=r4mock');
  console.log('r4mock stats', st.status, JSON.stringify({ adapterName: st.json && st.json.adapterName, status: st.json && st.json.status, capsule: st.json && st.json.capsuleHtml }));
  saveJson('ui-proto-after-select-a.json', { sel, stats: st.json });
} catch (e) { console.log('restore err', String(e)); }
await page.close();
