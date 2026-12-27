import { delay } from '../../../scripts/env.mjs';
import fs from 'node:fs';
import { connect, saveJson, api } from './lib-usage.mjs';
const ctlFile = process.argv[2];
const control = (patch) => { const cur = JSON.parse(fs.readFileSync(ctlFile,'utf8')); fs.writeFileSync(ctlFile, JSON.stringify({...cur, ...patch})); };
const page=await connect();
async function readStats(){ const s=await api(page,'/api/dsh-provider-usage/stats?provider=r4mock'); return s.json; }
async function pill(){ const p=await page.eval(() => { const b=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'')==='用量统计'); return b ? {text:(b.innerText||'').trim(), title:b.title} : null; }); return p; }
async function uiTick(){ await page.eval(() => document.dispatchEvent(new Event('visibilitychange'))); await delay(900); return await pill(); }
const evidence=[];
let shot=0;
async function step(name){ const s=await readStats(); const p=await uiTick(); await page.screenshot('u-16-failure-'+String(++shot).padStart(2,'0')+'-'+name); const e={name,at:Date.now(),stats:s,pill:p}; evidence.push(e); saveJson('ui-failure-log.json', evidence); console.log('STEP',name, JSON.stringify({status:s.status,fetchedAt:s.fetchedAt,lastSuccessAt:s.lastSuccessAt,ok:s.ok,reason:s.reason,error:s.error,capsule:s.capsuleHtml,pill:p})); return s; }
async function waitNewFetch(prevFetchedAt, budgetMs){ const t0=Date.now(); const seen=[]; while(Date.now()-t0<budgetMs){ const s=await readStats(); seen.push({at:Date.now(),status:s.status,fetchedAt:s.fetchedAt,ok:s.ok,error:s.error,reason:s.reason,lastSuccessAt:s.lastSuccessAt}); if(s.fetchedAt!==prevFetchedAt && s.status!=='cached'){ console.log('NEW FETCH after', Date.now()-t0,'ms', JSON.stringify(seen[seen.length-1])); return {s,seen,waitedMs:Date.now()-t0}; } await delay(1200); } throw new Error('no new fetch within '+budgetMs+'ms'); }
let s0 = await step('baseline-ok');
control({mode:'fail'}); console.log('control -> fail');
const r1 = await waitNewFetch(s0.fetchedAt, 60000); saveJson('ui-failure-1-wait.json', r1);
let s1 = await step('upstream-500-stale');
const hist = await api(page,'/api/dsh-provider-usage/history?provider=r4mock&days=7'); saveJson('ui-failure-history.json', hist.json); console.log('HISTORY ok', hist.json.ok, 'err', hist.json.error, 'hasPanel', !!(hist.json.panelHtml||'').length, 'panel snippet', (hist.json.panelHtml||'').slice(0,300));
const health = await api(page,'/api/dsh-provider-usage/health'); saveJson('ui-failure-health.json', health.json); console.log('HEALTH fetchErrors', JSON.stringify(health.json.fetchErrors||health.json.errors||null).slice(0,600));
await delay(1200); control({mode:'ok'}); console.log('control -> ok');
const r2 = await waitNewFetch(s1.fetchedAt, 60000); saveJson('ui-failure-2-wait.json', r2);
let s2 = await step('recovered-after-500');
control({mode:'hang'}); console.log('control -> hang');
const t0=Date.now(); const rhang = await waitNewFetch(s2.fetchedAt, 60000); console.log('hang request wall ms', Date.now()-t0);
let s3 = await step('timeout-stale');
const health2 = await api(page,'/api/dsh-provider-usage/health'); saveJson('ui-failure-health2.json', health2.json); console.log('HEALTH2 fetchErrors', JSON.stringify(health2.json.fetchErrors||health2.json.errors||null).slice(0,600));
await delay(1200); control({mode:'ok'}); console.log('control -> ok (recover after timeout)');
const r3 = await waitNewFetch(s3.fetchedAt, 60000); saveJson('ui-failure-3-wait.json', r3);
let s4 = await step('recovered-after-timeout');
const totals = evidence.map(e=>({name:e.name,fetchedAt:e.stats.fetchedAt,lastSuccessAt:e.stats.lastSuccessAt,status:e.stats.status,ok:e.stats.ok,error:e.stats.error})); saveJson('ui-failure-summary.json', {totals, timingHangMs: Date.now()-t0});
await page.close();