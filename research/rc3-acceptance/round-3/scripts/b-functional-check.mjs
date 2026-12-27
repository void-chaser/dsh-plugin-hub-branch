
import fs from 'node:fs';
import path from 'node:path';
import { ensureBrowser, startHost, stopHost, hostUrl, newPage, Page } from './lib/ui.mjs';
import { dismissOnboarding, openSettings, openNotifier, closeSettings } from './lib/flows.mjs';
import { delay, R3 } from './env.mjs';

const browser = await ensureBrowser();
const st = await startHost('b'); console.log('b started', st.pid, st.origin);
const target = await newPage(browser.port, 'about:blank'); const page = await Page.attach(target);
await page.setViewport(1280, 900); await delay(300);
await page.goto(hostUrl('b'), 3500); await delay(600);
await dismissOnboarding(page); await delay(500);
const floats = await page.eval(() => [...document.querySelectorAll('button')].map(b => b.getAttribute('aria-label') || '').filter(x => x.includes('管理器') || x.includes('用量')));
console.log('float buttons', JSON.stringify(floats));
await openSettings(page); await delay(500);
let body = await page.eval(() => document.body.innerText);
console.log('settings tabs', JSON.stringify({ notifier: body.includes('通知中心'), usage: body.includes('用量统计') }));
const api = async (p) => { try { const r = await page.eval(async (p) => { const r = await fetch(p); const t = await r.text(); return { status: r.status, text: t.slice(0, 500) }; }, p); return { status: r.status, text: r.text.slice(0, 200) }; } catch (e) { return { error: e.message }; } };
for (const p of ['/api/dsh-notifier/health', '/api/dsh-notifier/config', '/api/dsh-provider-usage/health', '/api/dsh-provider-usage/ui-config', '/api/dsh-mcp/servers', '/api/dsh-mcp/health']) console.log('API', p, JSON.stringify(await api(p)));
await openNotifier(page); await delay(500);
body = await page.eval(() => document.body.innerText);
console.log('notifier opened', body.includes('通知事件'), body.includes('通知频道'), body.includes('通知记录'));
await page.screenshot('b-01-notifier-settings', false);
const tabs = await page.eval(() => [...document.querySelectorAll('button,[role=tab]')].map(b => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(x => x.includes('通知')).slice(0, 10));
console.log('notifier tabs', JSON.stringify(tabs));
// open usage settings too
const clickedUsage = await page.eval(() => { const bs=[...document.querySelectorAll('button,[role=tab]')].filter(x=>x.innerText.trim()==='用量统计'); if (bs[0]) { bs[0].click(); return true; } return false; });
await delay(700);
body = await page.eval(() => document.body.innerText);
console.log('usage opened', clickedUsage, body.includes('用量与报告'), body.includes('用量可视化'));
await page.screenshot('b-02-usage-settings', false);
const ev = page.takeEvents(); console.log('events', JSON.stringify(ev.slice(0,6)).slice(0, 600));
fs.writeFileSync(path.join(R3, 'logs', 'b-functional-check.json'), JSON.stringify({ floats, events: ev.slice(0,6) }, null, 1));
await page.close();
console.log('stop', JSON.stringify(stopHost('b', {})));
process.exit(0);
