// Notifier #3: persisted setting survives a full dsh host restart.
import fs from 'node:fs'; import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, readState, startHost, stopHost, alive } from './lib/ui.mjs';
import { openNotifier, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1200)); };
try {
  const before = readState('host-a');
  log('before', { pid: before.pid, origin: before.origin });
  const g1 = stopHost('a', { graceful: true });
  log('taskkill-graceful', g1);
  let waited = 0;
  while (waited < 10000 && alive(before.pid)) { await delay(500); waited += 500; }
  log('after-graceful-wait', { alive: alive(before.pid), waitedMs: waited });
  if (alive(before.pid)) { log('taskkill-force', stopHost('a', {})); await delay(1500); }
  log('dead', { alive: alive(before.pid) });
  const st = await startHost('a');
  log('restarted', { pid: st.pid, origin: st.origin });
  const browser = await ensureBrowser();
  const page = await attachFirstPage(browser.port);
  await page.goto(hostUrl('a'), 2500);
  const bodyText = await page.eval(() => document.body.innerText.slice(0, 300));
  log('loaded', { text: bodyText.slice(0, 200) });
  await openNotifier(page);
  const checked = await page.eval(() => document.querySelector('input[aria-label="事件开关：子任务完成"]')?.checked ?? null);
  const g = await apiGet(page, '/api/dsh-notifier/config');
  log('afterRestart', { checkbox: checked, apiStatus: g.status, revision: g.body?.revision, userSubagent: g.body?.user?.notifySubagentDone, effectiveSubagent: g.body?.effective?.notifySubagentDone });
  await page.screenshot('n-04-after-restart');
  result.ok = checked === true && g.body?.effective?.notifySubagentDone === true;
  await page.close();
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); }
fs.writeFileSync(path.join(R3, 'logs', 'notifier-02-restart.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
