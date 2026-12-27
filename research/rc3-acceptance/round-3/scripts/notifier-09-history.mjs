// Notifier history UI: list after reload, refresh, records detail, two-step clear.
import fs from 'node:fs'; import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, hostUrl } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1400)); };
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('a')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(1200);
  const h = await apiGet(page, '/api/dsh-notifier/history');
  log('records-api', { n: h.body?.records?.length, records: h.body?.records?.map(r => ({ ts: r.ts, kind: r.kind, title: r.title, suppressed: r.suppressed, channels: r.channels })) });
  const t0 = await dialogText(page);
  log('ui-after-reload', { tail: t0.slice(-1300) });
  await page.screenshot('n-28-history-after-reload');
  await clickText(page, '刷新', { selector: 'button' }); await delay(1000);
  const t1 = await dialogText(page);
  log('ui-after-refresh', { tail: t1.slice(-1600) });
  await page.screenshot('n-29-history-refreshed');

  // two-step clear
  await clickText(page, '清理记录', { selector: 'button' }); await delay(500);
  const t2 = await dialogText(page);
  log('clear-armed', { hasConfirm: t2.includes('确认清理记录'), tail: t2.slice(-200) });
  await page.screenshot('n-30-clear-armed');
  await clickText(page, '确认清理记录', { selector: 'button', exact: false }); await delay(1500);
  const t3 = await dialogText(page);
  const h2 = await apiGet(page, '/api/dsh-notifier/history');
  const clearedOk = h2.body?.records?.length === 0 && t3.includes('暂无通知记录');
  log('after-clear', { apiCount: h2.body?.records?.length, hasClearedToast: t3.includes('已清空'), hasEmpty: t3.includes('暂无通知记录') });
  await page.screenshot('n-31-history-cleared');

  // send a real test from history tab and observe whether list refreshes on its own
  await clickText(page, '发送测试通知', { selector: 'button' }); await delay(3000);
  const h3 = await apiGet(page, '/api/dsh-notifier/history');
  const t4 = await dialogText(page);
  const autoRefreshed = t4.includes('DSH：测试通知');
  log('after-send-without-refresh', { apiCount: h3.body?.records?.length, autoRefreshed });
  await page.screenshot('n-32-history-after-send-no-refresh');
  await clickText(page, '刷新', { selector: 'button' }); await delay(1000);
  const t5 = await dialogText(page);
  const refreshedShows = t5.includes('DSH：测试通知');
  log('after-manual-refresh', { refreshedShows });
  await page.screenshot('n-33-history-after-manual-refresh');
  result.ui_refresh_observation = { autoRefreshedAfterSendTest: autoRefreshed, refreshedAfterManualReload: refreshedShows };
  result.ok = !!(h.body?.records?.length === 2 && t0.includes('DSH：测试通知') && clearedOk && h3.body?.records?.length === 1 && refreshedShows);
  result.summary = { recordsBefore: h.body?.records?.length, recordsAfterClear: h2.body?.records?.length, recordsAfterSend: h3.body?.records?.length, autoRefreshedAfterSendTest: autoRefreshed, listedAfterReload: t0.includes('DSH：测试通知') };
  if (result.ok) { result.historyAfterReloadText = t0.slice(t0.indexOf('通知记录（最近')); }
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-history-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(R3, 'logs', 'notifier-09-history.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;