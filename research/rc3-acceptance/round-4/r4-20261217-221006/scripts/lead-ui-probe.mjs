import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, SNAPSHOT_FN } from './lib/ui.mjs';
import { dismissOnboarding, openSettings, openNotifier, dialogText, apiGet } from './lib/flows.mjs';
const b = await ensureBrowser(); const page = await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'), 2000);
await dismissOnboarding(page);
let s = await page.eval(SNAPSHOT_FN);
console.log('after dismiss dialogs:', s.dialogs.map(d=>d.text.slice(0,150)));
await page.screenshot('r4-02-after-onboarding');
await openSettings(page);
await delay(800);
const dlg = await dialogText(page);
console.log('settings dialog (first 1200):', dlg.slice(0,1200));
await page.screenshot('r4-03-settings');
const endpoints = ['/api/dsh-notifier/health','/api/dsh-notifier/config','/api/dsh-provider-usage/health','/api/dsh-provider-usage/ui-config','/api/dsh-mcp/servers','/api/dsh-mcp/health'];
const apis = {}; for (const e of endpoints) { const g = await apiGet(page, e); apis[e] = { status: g.status, body: JSON.stringify(g.body).slice(0,500) }; }
console.log(JSON.stringify(apis, null, 1).slice(0,3000));
await openNotifier(page);
const cb = await page.eval(() => document.querySelector('input[aria-label="事件开关：子任务完成"]')?.checked ?? null);
console.log('checkbox', cb);
await page.screenshot('r4-04-notifier');

fs.writeFileSync(path.join(R4,'logs','lead-ui-probe.json'), JSON.stringify({ dialogHead: dlg.slice(0,2500), apis, notifierCheckbox: cb, events: page.takeEvents() }, null, 2));
await page.close();
