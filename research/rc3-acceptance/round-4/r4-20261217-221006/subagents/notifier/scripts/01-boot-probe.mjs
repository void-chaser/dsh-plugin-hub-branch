// 01 boot probe: start notifier host, open real Edge, snapshot UI + APIs.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, startHost, freePort, readState, writeState, SNAPSHOT_FN } from '../../../scripts/lib/ui.mjs';
const out = { startedAt: new Date().toISOString(), steps: [] };
const rec = (name, data) => { out.steps.push({ name, at: new Date().toISOString(), ...data }); console.log('##', name, JSON.stringify(data).slice(0, 1500)); };
const port = await freePort();
rec('port', { port });
const st = await startHost('notifier', { port });
rec('host', { pid: st.pid, origin: st.origin, profileDir: st.profileDir });
const b = await ensureBrowser(); rec('browser', { pid: b.pid, port: b.port });
const page = await attachFirstPage(b.port); await page.setViewport(1280, 900);
await page.goto(hostUrl('notifier'), 2500);
await delay(1500);
let s = await page.eval(SNAPSHOT_FN);
rec('initial', { title: s.title, body: s.body.slice(0, 2500), dialogs: s.dialogs, buttons: s.buttons.slice(0, 30) });
await page.screenshot('n01-boot');
const apis = {};
for (const e of ['/api/dsh-notifier/health','/api/dsh-notifier/config','/api/dsh-notifier/status','/api/dsh-notifier/history','/api/dsh-notifier/diagnostics']) {
  const g = await page.eval(async (p) => { const r = await fetch(p, { headers: { accept: 'application/json' } }); let j=null; try{j=await r.json();}catch{} return { status: r.status, body: j }; }, e);
  apis[e] = { status: g.status, body: JSON.stringify(g.body).slice(0, 3000) };
}
rec('apis', apis);
rec('consoleErrors', page.takeEvents());
out.urlOrigin = new URL(hostUrl('notifier')).origin;
fs.writeFileSync(path.join(NLOGS, 'n01-boot-probe.json'), JSON.stringify(out, null, 2));
await page.close();
console.log('DONE');
