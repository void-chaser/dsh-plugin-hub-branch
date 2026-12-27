// Round-4 Notifier #3 (adapted from round-3 script, same UI flow, new slot/host): rapid double-click + offline save failure -> button recovery -> retry success.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickSelector, clickText, clickAt, rectOfText, hostUrl } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1200)); };
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  if (!page) throw new Error('app tab not found');
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await page.send('Network.enable');
  await page.eval(() => { const of = window.fetch.bind(window); window.__putCalls = []; window.fetch = function (input, init) { const url = typeof input === 'string' ? input : input.url; const method = (init && init.method) || 'GET'; if (url.indexOf('/api/dsh-notifier/config') >= 0) window.__putCalls.push(method); return of(input, init); }; });
  const cfgBefore = await apiGet(page, '/api/dsh-notifier/config');
  log('open', { rev: cfgBefore.body?.revision, taskError: cfgBefore.body?.effective?.notifyTaskError, turnEnd: cfgBefore.body?.effective?.notifyTurnEnd });

  // --- rapid double-click on Save after toggling 任务出错 back to true ---
  await clickSelector(page, 'input[aria-label="事件开关：任务出错"]'); await delay(200);
  let rr = await rectOfText(page, '保存', { selector: 'button' });
  await clickAt(page, Math.round(rr.x), Math.round(rr.y), { waitMs: 20 });
  await clickAt(page, Math.round(rr.x), Math.round(rr.y), { waitMs: 20 });
  await delay(500);
  await page.screenshot('n-10-double-click-saving');
  let cfgAfterDouble = null;
  for (let i = 0; i < 30; i++) { const g = await apiGet(page, '/api/dsh-notifier/config'); cfgAfterDouble = g; if (g.body?.effective?.notifyTaskError === true) break; await delay(200); }
  await delay(600);
  const afterCounts = await page.eval(() => ({ all: window.__putCalls.slice(), puts: window.__putCalls.filter(x => x === 'PUT').length, footerText: document.querySelector('[role=dialog]')?.innerText.slice(-40) }));
  log('double-click-done', { cfg: { rev: cfgAfterDouble.body?.revision, taskError: cfgAfterDouble.body?.effective?.notifyTaskError }, ...afterCounts });

  // --- offline (blocked config API) save failure ---
  const expectedTurnEnd = !(cfgAfterDouble.body?.effective?.notifyTurnEnd === true);
  await clickSelector(page, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  await page.send('Network.setBlockedURLs', { urls: ['*api/dsh-notifier/config*'] });
  await clickText(page, '保存', { selector: 'button' });
  const sawFail = await waitText(page, '保存失败', 8000);
  await delay(300);
  const failText = await dialogText(page);
  const failInfo = await page.eval(() => ({ saveDisabled: [...document.querySelectorAll('button')].find(b => b.innerText.trim() === '保存')?.disabled ?? null, draftChecked: document.querySelector('input[aria-label="事件开关：轮次完成"]')?.checked ?? null }));
  log('offline-fail', { sawFail, failInfo, failTextTail: failText.slice(-300) });
  await page.screenshot('n-11-save-failed-offline');
  await page.send('Network.setBlockedURLs', { urls: [] });
  await delay(400);
  const cfgFail = await apiGet(page, '/api/dsh-notifier/config');
  log('offline-unchanged', { cfgTurnEnd: cfgFail.body?.effective?.notifyTurnEnd });

  // --- unblocked retry ---
  await clickText(page, '保存', { selector: 'button' });
  let cfgRetry = null;
  for (let i = 0; i < 40; i++) { const g = await apiGet(page, '/api/dsh-notifier/config'); cfgRetry = g; if (g.body?.effective?.notifyTurnEnd === expectedTurnEnd) break; await delay(200); }
  const retrySaved = cfgRetry.body?.effective?.notifyTurnEnd === expectedTurnEnd;
  await delay(300);
  const retryText = await dialogText(page);
  log('retry', { retrySaved, cfg: { rev: cfgRetry.body?.revision, turnEnd: cfgRetry.body?.effective?.notifyTurnEnd }, sawSavedText: retryText.includes('已保存') });
  await page.screenshot('n-12-retry-saved');
  result.ok = afterCounts.puts === 1 && cfgAfterDouble.body?.effective?.notifyTaskError === !cfgBefore.body?.effective?.notifyTaskError && sawFail && failInfo.saveDisabled === false && failInfo.draftChecked === expectedTurnEnd && cfgFail.body?.effective?.notifyTurnEnd !== expectedTurnEnd && retrySaved;
  result.summary = { putCallsOnDoubleClick: afterCounts.puts, offlineFailShown: sawFail, buttonDisabledAfterFail: failInfo.saveDisabled, draftRetained: failInfo.draftChecked, configUnchangedWhileOffline: cfgFail.body?.effective?.notifyTurnEnd !== expectedTurnEnd, retrySaved };
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-network-error'); } catch {} }
try { await page?.send('Network.setBlockedURLs', { urls: [] }); } catch {}
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-04-network.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;