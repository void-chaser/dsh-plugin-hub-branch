// Round-4 Notifier #3 (adapted from round-3 script, same UI flow, new slot/host): 15s save timeout using a held (intercepted) PUT; button recovery; late write -> 409 recovery or retry success.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickSelector, clickText, hostUrl } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1000)); };
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  const before = await apiGet(page, '/api/dsh-notifier/config');
  log('open', { rev: before.body?.revision, turnEnd: before.body?.effective?.notifyTurnEnd });
  const expected = !(before.body?.effective?.notifyTurnEnd === true);

  const held = { requestId: null, method: null, url: null, autoContinue: false };
  page.on('Fetch.requestPaused', (p) => {
    const m = p.request?.method; const url = p.request?.url || '';
    if (m === 'PUT') {
      if (held.autoContinue) { page.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}); }
      else { held.requestId = p.requestId; held.method = m; held.url = url.replace(/\?.*/, ''); }
    } else { page.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}); }
  });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*api/dsh-notifier/config*', requestStage: 'Request' }] });

  await clickSelector(page, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  await clickText(page, '保存', { selector: 'button' });
  const t0 = Date.now();
  const sawTimeout = await waitText(page, '保存超时', 22000);
  const timeoutMs = Date.now() - t0;
  await delay(300);
  const afterTimeout = await page.eval(() => ({ saveDisabled: [...document.querySelectorAll('button')].find(b => b.innerText.trim() === '保存')?.disabled ?? null, draftChecked: document.querySelector('input[aria-label="事件开关：轮次完成"]')?.checked ?? null, hasSavingText: [...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText).join('').includes('保存中') }));
  log('timeout', { sawTimeout, timeoutMs, afterTimeout, heldIdCaptured: !!held.requestId, heldMethod: held.method });
  await page.screenshot('n-13-save-timeout');

  // Try to deliver the held request AFTER the client gave up (late write).
  let lateOutcome = null;
  if (held.requestId) {
    try { await page.send('Fetch.continueRequest', { requestId: held.requestId }); lateOutcome = { continued: true }; }
    catch (e) { lateOutcome = { continued: false, error: String(e).slice(0, 300) }; }
    held.requestId = null;
  }
  await delay(1000);
  const afterLate = await apiGet(page, '/api/dsh-notifier/config');
  const lateApplied = afterLate.body?.effective?.notifyTurnEnd === expected;
  log('late-write', { lateOutcome, lateApplied, rev: afterLate.body?.revision });

  // Retry via UI (now auto-continue any further PUT so it can complete).
  held.autoContinue = true;
  await clickText(page, '保存', { selector: 'button' });
  let mode = null;
  for (let i = 0; i < 50; i++) {
    const t = await dialogText(page);
    if (t.includes('配置已在其他窗口被修改')) { mode = 'conflict-banner'; break; }
    const g = await apiGet(page, '/api/dsh-notifier/config');
    if (g.body?.effective?.notifyTurnEnd === expected) { mode = 'saved'; log('retry-saved', { rev: g.body?.revision }); break; }
    await delay(200);
  }
  log('retry-mode', { mode });
  await page.screenshot('n-14-after-timeout-retry');
  if (mode === 'conflict-banner') {
    const t = await dialogText(page);
    log('conflict-banner-text', { tail: t.slice(-260) });
    await clickText(page, '加载最新', { selector: 'button', exact: false });
    await delay(1200);
    await page.screenshot('n-15-after-timeout-conflict-loadlatest');
  }
  const final = await apiGet(page, '/api/dsh-notifier/config');
  const finalChecked = await page.eval(() => document.querySelector('input[aria-label="事件开关：轮次完成"]')?.checked ?? null);
  log('final', { rev: final.body?.revision, turnEnd: final.body?.effective?.notifyTurnEnd, finalChecked });
  result.ok = !!(sawTimeout && afterTimeout.saveDisabled === false && afterTimeout.draftChecked === expected && lateApplied && mode && final.body?.effective?.notifyTurnEnd === expected && finalChecked === expected);
  result.summary = { sawTimeout, timeoutMs, buttonReenabledAfterTimeout: afterTimeout.saveDisabled === false, draftRetained: afterTimeout.draftChecked === expected, lateWriteAppliedOnServer: lateApplied, retryMode: mode, finalTurnEnd: final.body?.effective?.notifyTurnEnd };
  try { await page.send('Fetch.disable'); } catch {}
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-timeout-error'); } catch { try { await page.send('Fetch.disable'); } catch {} } }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-05-timeout.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;