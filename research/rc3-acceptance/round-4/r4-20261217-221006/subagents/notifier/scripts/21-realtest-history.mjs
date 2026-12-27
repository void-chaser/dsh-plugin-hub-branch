// Scenario #20: real global test from 通知记录 tab — does the list auto-refresh? Track fetch timing.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet, apiSend } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1200)); };
let page;
const hook = readState('webhook');
if (!hook) throw new Error('webhook state missing');
const wlog = () => { try { return fs.readFileSync(hook.logFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).filter(x => x.id); } catch { return []; } };
try {
  fs.writeFileSync(hook.controlFile, JSON.stringify({ mode: 'ok' }));
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  // clear previous records through the API, then refresh the UI list
  const del = await apiSend(page, '/api/dsh-notifier/history', 'DELETE', null);
  log('delete-history', del);
  await clickText(page, '刷新', { selector: 'button' }); await delay(1000);
  let t = await dialogText(page);
  log('after-clear', { empty: t.includes('暂无通知记录'), api: (await apiGet(page, '/api/dsh-notifier/history')).body?.records?.length });
  const wBefore = wlog().length;
  // instrument window.fetch to timestamp app requests (our probes tagged via x-r4-probe header)
  await page.eval(() => {
    if (window.__r4wrapped) return;
    window.__r4wrapped = true; window.__r4log = [];
    const of = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isNotifier = url.includes('/api/dsh-notifier/');
      const isTest = url.includes('/api/dsh-notifier/test'); const isHist = url.includes('/api/dsh-notifier/history');
      const hdr = (init && init.headers) || {};
      const tag = (hdr['x-r4-probe'] || hdr['X-R4-Probe']) ? 'probe' : 'app';
      const rec = { url: url.replace(/^https?:\/\/[^/]+/, ''), tag, m: (init && init.method) || 'GET', tStart: Date.now() };
      if (isNotifier) window.__r4log.push(rec);
      try {
        const r = await of(input, init);
        rec.tEnd = Date.now(); rec.status = r.status;
        if (isNotifier && (isTest || isHist)) { try { const txt = await r.clone().text(); const j = JSON.parse(txt); if (isHist) rec.n = (j.records || []).length; else rec.respKeys = Object.keys(j || {}); if (j && typeof j.revision === 'number') rec.revision = j.revision; } catch (e) { rec.parseErr = String(e).slice(0, 100); } }
        return r;
      } catch (e) { rec.tEnd = Date.now(); rec.err = String(e).slice(0, 200); throw e; }
    };
  });
  const probeHist = () => page.eval(async () => { const r = await fetch('/api/dsh-notifier/history', { headers: { 'x-r4-probe': '1' } }); return await r.json(); });
  const tClick = Date.now();
  await clickText(page, '发送测试通知', { selector: 'button' });
  const timeline = [];
  let lastApi = null, lastUi = false;
  for (let i = 0; i < 120; i++) {
    const elapsed = Date.now() - tClick;
    const a = await probeHist();
    const n = (a.records || []).length;
    const ui = (await dialogText(page)).includes('DSH：测试通知');
    if (n !== lastApi || ui !== lastUi) { timeline.push({ elapsed, apiCount: n, uiShowsTest: ui, wlog: wlog().length }); lastApi = n; lastUi = ui; }
    if (ui && elapsed > 1500) break;
    await delay(100);
  }
  await delay(500);
  const finalUi = await dialogText(page);
  const hist = { body: await probeHist() };
  const wl = wlog();
  const logData = await page.eval(() => window.__r4log || []);
  const appTest = logData.filter(x => x.tag === 'app' && x.url.includes('/test'));
  const appHist = logData.filter(x => x.tag === 'app' && x.url.includes('/history') && x.m === 'GET');
  const records = hist.body?.records || [];
  log('final', { timeline, appTest, appHist, apiCount: records.length, uiShowsTest: finalUi.includes('DSH：测试通知'), webhookRequests: wl.length - wBefore });
  const rec = records[records.length - 1];
  log('record', rec ? { ts: rec.ts, kind: rec.kind, title: rec.title, channels: rec.channels } : null);
  await page.screenshot('n-31-realtest-auto-refresh');
  result.summary = {
    autoRefreshed: finalUi.includes('DSH：测试通知'), apiRecords: records.length, newWebhookRequests: wl.length - wBefore,
    testPosts: appTest.length, appHistoryGets: appHist.map(h => ({ tStart: h.tStart - tClick, tEnd: h.tEnd - tClick, n: h.n, status: h.status })),
    postWindow: appTest.map(h => ({ tStart: h.tStart - tClick, tEnd: h.tEnd - tClick, status: h.status })),
    timeline, recordChannels: rec ? rec.channels : null
  };
  result.ok = result.summary.autoRefreshed === true && records.length === 1 && appTest.length === 1 && wl.length - wBefore === 1;
  result.histTextTail = finalUi.slice(-1500);
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-realtest-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-08-realtest-history.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;