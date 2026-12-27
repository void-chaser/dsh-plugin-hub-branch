import fs from 'node:fs';
import { ensureBrowser, listPages, Page, hostUrl, SNAPSHOT_FN, clickText } from './lib/ui.mjs';
import { openSettings, apiGet } from './lib/flows.mjs';
import { R3, delay } from './env.mjs';
const b = await ensureBrowser(); const origin = new URL(hostUrl('a')).origin; const t = (await listPages(b.port)).find(p => p.url.startsWith(origin));
const page = await Page.attach(t); await page.setViewport(1280, 900); await delay(300);
await openSettings(page);
await clickText(page, '用量统计', { selector: 'button,[role=tab]' }); await delay(1200);
const out = await page.eval(() => ({ dialogs: [...document.querySelectorAll('[role=dialog]')].map(d => d.innerText.slice(0, 5000)), btns: [...document.querySelectorAll('button,[role=tab]')].filter(b => b.getBoundingClientRect().width>0).map(b => ({ t: (b.innerText||'').trim().slice(0,40), aria: b.getAttribute('aria-label'), sel: b.getAttribute('aria-selected'), cls: (b.className||'').slice(0,50) })).filter(x => x.t || x.aria) }));
console.log('DIALOG', out.dialogs.join('\n---\n').slice(0,4000));
console.log('BTNS', JSON.stringify(out.btns.slice(0,60)).slice(0,2500));
await page.screenshot('u-01-usage-settings', false);
const apis = {}; for (const [k, p] of Object.entries({ stats: '/api/dsh-provider-usage/stats', history: '/api/dsh-provider-usage/history', trend: '/api/dsh-provider-usage/trend?range=7d', adapters: '/api/dsh-provider-usage/adapters.json', health: '/api/dsh-provider-usage/health', reportConfig: '/api/dsh-provider-usage/report-config', uiConfig: '/api/dsh-provider-usage/ui-config' })) { const r = await apiGet(page, p); apis[k] = { status: r.status, keys: r.body && typeof r.body === 'object' ? Object.keys(r.body) : null, len: JSON.stringify(r.body).length, sample: JSON.stringify(r.body).slice(0, 600) }; }
for (const [k, v] of Object.entries(apis)) console.log('API', k, v.status, v.len, (v.sample||'').slice(0,500));
fs.writeFileSync(R3 + '/logs/usage-01-probe.json', JSON.stringify({ dialog: out.dialogs, btns: out.btns, apis }, null, 1));
await page.close(); process.exit(0);