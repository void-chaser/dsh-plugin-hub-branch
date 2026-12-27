// Notifier #3: settings edit -> save -> reload -> host restart persistence.
import fs from 'node:fs'; import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, clickSelector, clickText, waitUntil, hostUrl } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';

const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1600)); };
let browser = await ensureBrowser();
let page = await attachFirstPage(browser.port);

async function state(label) {
  const checked = await page.eval(() => document.querySelector('input[aria-label="事件开关：子任务完成"]')?.checked ?? null);
  const g = await apiGet(page, '/api/dsh-notifier/config');
  const s = { label, checkbox: checked, apiStatus: g.status, revision: g.body?.revision, userSubagent: g.body?.user?.notifySubagentDone ?? null, effectiveSubagent: g.body?.effective?.notifySubagentDone ?? null, wroteDisk: fs.existsSync(path.join(R3, 'temp', 'home-a', '@wingsky-1', 'dsh-notifier', 'config.json')) };
  log('state:' + label, s); return s;
}

try {
  await openNotifier(page);
  const before = await state('before');
  if (before.checkbox !== false) throw new Error('expected initial subagent checkbox false, got ' + before.checkbox);

  // Trusted click on the switch (input inside label)
  await clickSelector(page, 'input[aria-label="事件开关：子任务完成"]');
  await delay(300);
  const afterToggle = await page.eval(() => document.querySelector('input[aria-label="事件开关：子任务完成"]').checked);
  log('toggle', { checkedAfterClick: afterToggle });
  if (afterToggle !== true) throw new Error('switch did not toggle');
  await page.screenshot('n-01-edited-dirty');

  // Save via trusted click
  await clickText(page, '保存', { selector: 'button' });
  const saved = await waitText(page, '已保存', 8000);
  await delay(500);
  const textAfterSave = await dialogText(page);
  log('saved', { sawSavedText: saved, textTail: textAfterSave.slice(-600) });
  await page.screenshot('n-02-after-save');
  const afterSave = await state('afterSave');

  // Reload page
  await page.send('Page.reload', { ignoreCache: false });
  await delay(2500);
  for (let i=0;i<30;i++){ try { if (await page.eval(() => document.readyState) === 'complete') break; } catch {} await delay(200); }
  await delay(1200);
  await openNotifier(page);
  const afterReload = await state('afterReload');
  await page.screenshot('n-03-after-reload');
  await page.close();

  result.ok = (afterReload.checkbox === true) && (afterReload.effectiveSubagent === true);
} catch (e) {
  result.error = String(e && e.stack || e).slice(0, 2000);
  try { await page.screenshot('n-error'); } catch {}
  try { await page.close(); } catch {}
}
fs.writeFileSync(path.join(R3, 'logs', 'notifier-01-save-reload.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
