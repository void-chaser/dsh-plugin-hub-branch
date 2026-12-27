// Round-4 Notifier #3 (adapted from round-3 script, same UI flow, new slot/host): late-response variant. Simulated at page fetch layer (server really writes, response held >15s).
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickSelector, clickText, hostUrl } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 900)); };
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  const before = await apiGet(page, '/api/dsh-notifier/config');
  log('open', { rev: before.body?.revision, turnEnd: before.body?.effective?.notifyTurnEnd, taskError: before.body?.effective?.notifyTaskError });
  const expected = !(before.body?.effective?.notifyTurnEnd === true);

  await page.eval(() => {
    const of = window.fetch.bind(window);
    window.__late = { called: 0, serverRespondedAt: null, holdMs: 20000, disarm: false };
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input.url;
      const method = (init && init.method) || 'GET';
      if (!window.__late.disarm && method === 'PUT' && url.indexOf('/api/dsh-notifier/config') >= 0) {
        window.__late.called++;
        const signal = init && init.signal;
        const p = of(input, Object.assign({}, init, { signal: undefined })); // real request goes out now -> server writes
        p.then(() => { window.__late.serverRespondedAt = Date.now(); }, () => {});
        return new Promise(function (resolve, reject) {
          let settled = false;
          if (signal) signal.addEventListener('abort', function () { if (!settled) { settled = true; reject(new DOMException('The operation was aborted.', 'AbortError')); } }, { once: true });
          setTimeout(function () { if (!settled) { settled = true; p.then(resolve, reject); } }, window.__late.holdMs);
        });
      }
      return of(input, init);
    };
  });

  await clickSelector(page, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  await clickText(page, '保存', { selector: 'button' });
  const t0 = Date.now();
  const sawTimeout = await waitText(page, '保存超时', 24000);
  log('timeout', { sawTimeout, elapsed: Date.now() - t0 });
  await page.screenshot('n-16-late-timeout');
  const during = await apiGet(page, '/api/dsh-notifier/config');
  const uiDuring = await page.eval(() => ({ checked: document.querySelector('input[aria-label="事件开关：轮次完成"]')?.checked ?? null, late: window.__late }));
  log('during-timeout', { serverEffectiveTurnEnd: during.body?.effective?.notifyTurnEnd, serverRev: during.body?.revision, uiDuring });
  const serverAlreadyApplied = during.body?.effective?.notifyTurnEnd === expected;

  // disarm wrapper, retry -> expected 409 because client revision is stale
  await page.eval(() => { window.__late.disarm = true; });
  await clickText(page, '保存', { selector: 'button' });
  const sawConflict = await waitText(page, '配置已在其他窗口被修改', 8000);
  await delay(300);
  log('retry-conflict', { sawConflict, tail: (await dialogText(page)).slice(-160) });
  await page.screenshot('n-17-late-retry-conflict');
  if (sawConflict) {
    await clickText(page, '加载最新', { selector: 'button', exact: false });
    await delay(1200);
    await page.screenshot('n-18-late-after-load-latest');
  }
  const final = await apiGet(page, '/api/dsh-notifier/config');
  const finalChecked = await page.eval(() => document.querySelector('input[aria-label="事件开关：轮次完成"]')?.checked ?? null);
  const bodyHasLoaded = (await page.eval(() => document.body.innerText)).includes('已加载最新配置');
  log('final', { rev: final.body?.revision, turnEnd: final.body?.effective?.notifyTurnEnd, finalChecked, bodyHasLoaded });
  result.ok = !!(sawTimeout && serverAlreadyApplied && sawConflict && finalChecked === expected && final.body?.effective?.notifyTurnEnd === expected);
  result.summary = { syntheticAt: 'page-level fetch wrapper held response 20s while server applied write', sawTimeout, serverAppliedWhileClientTimedOut: serverAlreadyApplied, retryAfterTimeoutGot409: sawConflict, loadedLatest: bodyHasLoaded, finalTurnEnd: final.body?.effective?.notifyTurnEnd };
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-late-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-06-late-response.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;