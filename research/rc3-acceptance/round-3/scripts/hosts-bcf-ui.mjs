
import fs from 'node:fs';
import path from 'node:path';
import { ensureBrowser, startHost, stopHost, hostUrl, newPage, Page, attachByUrl } from './lib/ui.mjs';
import { dismissOnboarding } from './lib/flows.mjs';
import { delay, R3 } from './env.mjs';

const out = {};
const browser = await ensureBrowser();
for (const s of ['f', 'b', 'c']) {
  try {
    const st = await startHost(s);
    console.log(s, 'started', st.pid, st.origin);
    const target = await newPage(browser.port, 'about:blank');
    const page = await Page.attach(target);
    await page.setViewport(1280, 900); await delay(300);
    await page.goto(hostUrl(s), 3500); await delay(600);
    await dismissOnboarding(page); await delay(500);
    const body0 = await page.eval(() => document.body.innerText);
    const clicked = await page.eval(() => { const bs=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.innerText.trim()==='插件'); if (bs[0]) { bs[0].click(); return true; } return false; });
    let body = ''; const t0 = Date.now();
    while (Date.now() - t0 < 10000) { await delay(400); body = await page.eval(() => document.body.innerText); if (body.includes('已安装插件')) break; }
    await delay(700);
    body = await page.eval(() => document.body.innerText);
    const has = (n) => body.includes(n);
    const checks = { clicked, hasInstalled: body.includes('已安装插件'), mcpManager: has('MCP 管理器'), notifier: has('通知器'), providerUsage: has('用量统计'), verifyIsolated: has('隔离验证') };
    console.log(s, JSON.stringify(checks));
    await page.screenshot('host-' + s + '-plugins', false);
    const events = page.takeEvents();
    out[s] = { pid: st.pid, origin: st.origin, checks, events: events.slice(0, 8), bodySnippet: body.slice(-1200) };
    await page.close();
  } catch (e) { console.log(s, 'ERROR', e.message); out[s] = { error: e.message }; }
  try { const sr = stopHost(s, {}); console.log(s, 'stop', JSON.stringify(sr).slice(0, 200)); } catch {}
  await delay(800);
}
fs.writeFileSync(path.join(R3, 'logs', 'hosts-bcf-ui.json'), JSON.stringify(out, null, 1));
process.exit(0);
