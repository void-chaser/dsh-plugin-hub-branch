import fs from 'node:fs'; import path from 'node:path';
import { ensureBrowser, listPages, Page, hostUrl } from './lib/ui.mjs';
import { delay, R3 } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
const api = async (p, method='GET', body) => { const out = await page.eval(async (p, method, body) => { const r=await fetch(p, {method, headers: body?{'content-type':'application/json'}:{}, body: body?JSON.stringify(body):undefined}); const tx=await r.text(); return {status:r.status, body:tx}; }, p, method, body); try { out.json=JSON.parse(out.body); } catch {} return out; };
const log = [];
// 1. bad adapter
let r = await api('/api/dsh-provider-usage/adapters/add', 'POST', { file: path.join(R3, 'scripts', 'r3-usage-bad.mjs') });
console.log('ADD_BAD', r.status, r.body.slice(0,400)); log.push({step:'addBad', status:r.status, body:r.body.slice(0,600)});
await delay(2500);
let st = await api('/api/dsh-provider-usage/stats?provider=r3mock'); console.log('STATS_BAD', st.status, st.body.slice(0,900)); log.push({step:'statsBad', status:st.status, body:st.body.slice(0,800)});
await page.screenshot('u-18-adapter-bad-error', false);
// 2. switch back to good
r = await api('/api/dsh-provider-usage/adapters/select', 'POST', { provider: 'r3mock', adapterName: 'r3-usage-local' }); console.log('SELECT_GOOD', r.status, r.body.slice(0,200)); log.push({step:'selectGood', status:r.status, body:r.body.slice(0,200)});
await delay(800); st = await api('/api/dsh-provider-usage/stats?provider=r3mock'); console.log('STATS_GOOD_AGAIN', st.status, st.body.slice(0,300)); log.push({step:'statsGoodAgain', body:st.body.slice(0,300)});
// 3. hang adapter
r = await api('/api/dsh-provider-usage/adapters/add', 'POST', { file: path.join(R3, 'scripts', 'r3-usage-hang.mjs') }); console.log('ADD_HANG', r.status, r.body.slice(0,300)); log.push({step:'addHang', status:r.status, body:r.body.slice(0,400)});
const t0 = Date.now();
for (let i=0;i<7;i++) { await delay(1000); st = await api('/api/dsh-provider-usage/stats?provider=r3mock'); const j=st.json||{}; console.log('POLL', i, Date.now()-t0, j.status, j.ok, j.error, j.reason); if (j.error) { log.push({step:'hangError', afterMs: Date.now()-t0, body: st.body.slice(0,800)}); break; } }
await page.screenshot('u-19-adapter-hang-error', false);
// 4. restore good
r = await api('/api/dsh-provider-usage/adapters/select', 'POST', { provider: 'r3mock', adapterName: 'r3-usage-local' }); console.log('RESTORE', r.status, r.body.slice(0,200));
await delay(1000); st = await api('/api/dsh-provider-usage/stats?provider=r3mock'); console.log('FINAL_STATS', st.status, st.body.slice(0,400));
fs.writeFileSync(R3 + '/logs/usage-09-adapter-errors.json', JSON.stringify({log, final: st.body.slice(0,1000)}, null, 1));
await page.close(); process.exit(0);