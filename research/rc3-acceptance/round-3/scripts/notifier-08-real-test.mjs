// Notifier: real "发送测试通知" (POST /test broadcast) -> local webhook receiver; disable & re-enable channel.
import fs from 'node:fs'; import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, clickSelector, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1200)); };
const hook = readState('webhook');
const readHooks = () => fs.readFileSync(hook.logFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).filter(x => x.event !== 'listening');
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('a')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(1000);
  const n0 = readHooks().length;
  log('before-test', { hooksBefore: n0, hist0: (await apiGet(page, '/api/dsh-notifier/history')).body?.records?.length });

  await clickText(page, '发送测试通知', { selector: 'button' });
  await delay(3000);
  const hooks = readHooks(); const n1 = hooks.length;
  log('after-test', { newRequests: n1 - n0, req: n1 > n0 ? { method: hooks[n1 - 1].method, url: hooks[n1 - 1].url, contentType: hooks[n1 - 1].contentType, headerNames: hooks[n1 - 1].headerNames, body: hooks[n1 - 1].body } : null });
  const hist1 = await apiGet(page, '/api/dsh-notifier/history');
  const st1 = await apiGet(page, '/api/dsh-notifier/status');
  log('after-test-state', { historyCount: hist1.body?.records?.length, lastRecord: hist1.body?.records?.[0], status: st1.body?.channels });
  await page.screenshot('n-25-real-test-notification');
  const histText = await dialogText(page);
  log('history-ui-tail', { tail: histText.slice(-900) });

  // disable channel via UI
  await clickText(page, '通知频道', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  await clickSelector(page, 'input[type=checkbox][aria-label="停用频道：R3 本地接收器"]'); await delay(250);
  await clickText(page, '保存频道', { selector: 'button' }); await delay(1500);
  let c = await apiGet(page, '/api/dsh-notifier/config');
  log('disabled', { enabled: c.body?.effective?.channels?.find(x => x.id === 'webhook-1')?.enabled, rev: c.body?.revision });
  await page.screenshot('n-26-webhook-disabled');

  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  const n2 = readHooks().length;
  await clickText(page, '发送测试通知', { selector: 'button' }); await delay(3000);
  const n3 = readHooks().length;
  const hist2 = await apiGet(page, '/api/dsh-notifier/history');
  log('test-while-disabled', { newRequests: n3 - n2, historyCount: hist2.body?.records?.length, lastRecord: hist2.body?.records?.[0] });
  await page.screenshot('n-27-test-while-disabled');

  // re-enable channel
  await clickText(page, '通知频道', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  await clickSelector(page, 'input[type=checkbox][aria-label="启用频道：R3 本地接收器"]'); await delay(250);
  await clickText(page, '保存频道', { selector: 'button' }); await delay(1500);
  c = await apiGet(page, '/api/dsh-notifier/config');
  log('reenabled', { enabled: c.body?.effective?.channels?.find(x => x.id === 'webhook-1')?.enabled, rev: c.body?.revision });

  result.ok = !!(n1 === n0 + 1 && hist1.body?.records?.length >= 1 && c.body?.effective?.channels?.find(x => x.id === 'webhook-1')?.enabled === true && n3 === n2);
  result.summary = { realTestHitReceiver: n1 - n0, historyAfterRealTest: hist1.body?.records?.length, disabledTestHitReceiver: n3 - n2, historyAfterDisabledTest: hist2.body?.records?.length };
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-real-test-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(R3, 'logs', 'notifier-08-real-test.mjs.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(R3, 'logs', 'notifier-08-real-test.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
