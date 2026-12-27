import { delay } from '../../../scripts/env.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
import { installFetchTap, readFetchTap, dialogTailText } from './ui-adapter-helpers.mjs';
const page=await connect();
await installFetchTap(page); await readFetchTap(page);
async function snap(tag) {
  const ad = await api(page, '/api/dsh-provider-usage/adapters.json');
  const st = await api(page, '/api/dsh-provider-usage/stats?provider=r4mock');
  const rows = await page.eval(() => [...document.querySelectorAll('.dou-adapterRow')].map(r=>({text:(r.innerText||'').replace(/\n/g,' | ').slice(0,120), active:r.className.includes('dou-active'), checked:!!r.querySelector('input.dou-switch')?.checked, title:r.querySelector('.dou-switchWrap')?.title||'', disabled:!!r.querySelector('input.dou-switch')?.disabled})));
  const badge = await page.eval(() => { const it=[...document.querySelectorAll('.dou-provItem')].find(x=>x.querySelector('.dou-provName')?.textContent==='r4mock'); return it ? (it.querySelector('.dou-provHead')?.innerText||'').replace(/\n/g,' | ') : null; });
  const tail = (await dialogTailText(page)).slice(-900);
  saveJson('ui-switch-'+tag+'.json', {enabled:ad.json.enabled, rows, badge, stats:st.json, tail: tail.slice(-600)});
  console.log('=== '+tag, JSON.stringify({enabled:ad.json.enabled['r4mock'], rows:rows.map(r=>r.checked+':'+r.active+':'+r.text.slice(0,40)), badge, stats:{adapterName:st.json.adapterName,status:st.json.status,reason:st.json.reason,error:st.json.error,ok:st.json.ok,capsuleHtml:st.json.capsuleHtml}}));
  return {ad, st, rows, badge};
}
async function flip(target) {
  const r = await page.eval((target) => { const row=[...document.querySelectorAll('.dou-adapterRow')].find(r=> (r.innerText||'').includes(target)); if(!row) return {found:false}; const inp=row.querySelector('input.dou-switch'); if(!inp) return {found:true, noInput:true}; const before=inp.checked; inp.click(); return {found:true, before, after: inp.checked}; }, target);
  console.log('flip', target, JSON.stringify(r)); await delay(1300); return r;
}
await snap('0-before-switch');
await flip('u4mock-a'); await snap('1-switched-to-a');
const tap1=await readFetchTap(page); saveJson('ui-switch-1-fetch-tap.json', tap1); console.log('TAP1', tap1.map(x=>x.status+' '+x.url).join(' | ').slice(0,800));
await page.screenshot('u-13-switched-to-a');
await flip('u4mock-a'); await snap('2-disabled-a');
const tap2=await readFetchTap(page); saveJson('ui-switch-2-fetch-tap.json', tap2); console.log('TAP2', tap2.map(x=>x.status+' '+x.url+' '+x.body.slice(0,120)).join(' | ').slice(0,1200));
await page.screenshot('u-14-disabled-a');
await flip('u4mock-a'); await snap('3-reenabled-a');
const tap3=await readFetchTap(page); saveJson('ui-switch-3-fetch-tap.json', tap3); console.log('TAP3', tap3.map(x=>x.status+' '+x.url).join(' | ').slice(0,800));
await page.screenshot('u-15-reenabled-a');
await page.close();