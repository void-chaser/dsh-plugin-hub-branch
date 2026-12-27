import { delay, cleanText } from '../../../scripts/env.mjs';
import { hostUrl } from '../../../scripts/lib/ui.mjs';
import { openSettings } from '../../../scripts/lib/flows.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
const page = await connect();
const log = {};
try {
  const url = hostUrl('usage');
  await page.goto(url, 3500);
  await page.screenshot('u-21-after-hard-reload-main');
  await openSettings(page); await delay(800);
  const click = async (label) => page.eval((label) => { const d = [...document.querySelectorAll('[role=dialog]')].pop() || document; const b = [...d.querySelectorAll('button')].find(x => x.getBoundingClientRect().width > 0 && (x.innerText||'').trim() === label); if (!b) return false; b.click(); return true; }, label);
  await click('用量统计'); await delay(1000); await click('适配器'); await delay(1000);
  const dtext = await page.eval(() => { const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d ? d.innerText : ''; });
  log.freshDialogAdapters = cleanText(dtext);
  log.freshDom = await page.eval(() => ({ adapterRows: [...document.querySelectorAll('.dou-adapterRow')].map(x => (x.innerText||'').slice(0,100)), provHeads: [...document.querySelectorAll('.dou-provHead')].map(x => (x.innerText||'').slice(0,120)), counts: [...document.querySelectorAll('[role=dialog] *')].filter(x => /Provider|提供商|适配器/.test(x.textContent||'') && x.children.length === 0).map(x => (x.textContent||'').slice(0,100)).slice(0,20) }));
  // click 用量可视化 tab and read to see whether statsByProvider was affected
  await click('用量可视化'); await delay(800);
  const vt = await page.eval(() => { const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d ? d.innerText : ''; });
  log.visText = cleanText(vt).slice(0,1200);
  await page.screenshot('u-22-proto-after-hard-reload-adapters');
  saveJson('ui-proto-fresh-reload.json', log);
  console.log('DIALOG TAIL', log.freshDialogAdapters.slice(-1500));
  console.log('DOM', JSON.stringify(log.freshDom).slice(0,1500));
  console.log('VIS', log.visText.slice(0,800));
  console.log('EVENTS', JSON.stringify(page.takeEvents()).slice(0,1500));
} catch (e) { log.error = String(e && e.stack || e); saveJson('ui-proto-fresh-reload.json', log); console.log('ERR', log.error); }
await page.close();
