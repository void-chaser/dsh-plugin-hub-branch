// Webhook hang scenario for real 发送测试通知: mode=hang delayMs=0
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet, apiSend } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), mode: 'hang' };
let page;
const hook = readState('webhook');
const wlog = () => { try { return fs.readFileSync(hook.logFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
try {
  fs.writeFileSync(hook.controlFile, JSON.stringify({ mode: 'hang', delayMs: 0 }));
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  await apiSend(page, '/api/dsh-notifier/history', 'DELETE', null);
  await clickText(page, '刷新', { selector: 'button' }); await delay(900);
  result.emptyUi = (await dialogText(page)).includes('暂无通知记录');
  await page.eval(() => {
    window.__r4wrapped3 = true; window.__r4log = [];
    if (window.__r4origFetch) return;
    window.__r4origFetch = window.fetch.bind(window); const of = window.__r4origFetch;
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const hs = (init && init.headers) || {}; const tag = (hs['x-r4-probe'] || hs['X-R4-Probe']) ? 'probe' : 'app';
      const rec = { url: url.replace(/^https?:\/\/[^/]+/, ''), tag, m: (init && init.method) || 'GET', tStart: Date.now() };
      if (url.includes('/api/dsh-notifier/')) window.__r4log.push(rec);
      try { const r = await of(input, init); rec.tEnd = Date.now(); rec.status = r.status; if (tag === 'app' && url.includes('/api/dsh-notifier/history') && rec.m === 'GET') { try { rec.n = ((await r.clone().json()).records || []).length; } catch {} } return r; } catch (e) { rec.err = String(e).slice(0,100); throw e; }
    };
  });
  const probeHist = () => page.eval(async () => { const r = await fetch('/api/dsh-notifier/history', { headers: { 'x-r4-probe': '1' } }); return await r.json(); });
  const wBefore = wlog().filter(x => !x.event).length;
  const t0 = Date.now();
  await clickText(page, '发送测试通知', { selector: 'button' });
  const timeline = []; let lastUi = null, lastN = null;
  for (let k = 0; k < 140; k++) {
    const dt = await dialogText(page); const ui = dt.includes('DSH：测试通知');
    const h = await probeHist(); const n = (h.records || []).length;
    if (ui !== lastUi || n !== lastN) { timeline.push({ dt: Date.now() - t0, ui, n }); lastUi = ui; lastN = n; }
    const allw = wlog();
    const arr = allw.filter(x => !x.event);
    if (arr.length - wBefore > 0 && !timeline.some(x => x.webhookArrived)) timeline.push({ webhookArrived: true, dt: Date.now() - t0 });
    const resps = allw.filter(x => x.event === 'responded');
    if (resps.length > 0 && !timeline.some(x => x.webhookResponded)) timeline.push({ webhookResponded: true, dt: Date.now() - t0, status: resps[resps.length - 1].status, elapsedMs: resps[resps.length - 1].elapsedMs });
    if (ui && n > 0 && Date.now() - t0 > 6000) break; if (Date.now() - t0 > 14000) break; await delay(150);
  }
  await delay(500);
  const uiAuto = (await dialogText(page)).includes('DSH：测试通知');
  const h = await probeHist(); const l = await page.eval(() => window.__r4log || []);
  const rec = (h.records || [])[h.records?.length - 1];
  await page.screenshot('n-37-timeout-webhook-auto');
  await clickText(page, '刷新', { selector: 'button' }); await delay(1100);
  const dt2 = await dialogText(page); await page.screenshot('n-37-timeout-webhook-after-refresh');
  const status = await apiGet(page, '/api/dsh-notifier/status');
  const diag = await apiGet(page, '/api/dsh-notifier/diagnostics');
  const newW = wlog().filter(x => !x.event).slice(wBefore);
  result.snapshot = { uiAuto, uiAfterManual: dt2.includes('DSH：测试通知'), timeline, apiCount: h.records?.length || 0, appRequests: l.filter(x => x.tag === 'app').map(x => ({ ...x, tStart: x.tStart - t0, tEnd: x.tEnd - t0 })), record: rec, newWebhookArrivals: newW.length, webhookLogTail: wlog().slice(-4), statusKeys: status.body ? Object.keys(status.body) : null, status: status.body, diagKeys: diag.body ? Object.keys(diag.body) : null };
  result.uiTail = dt2.slice(-1600);
  console.log('SNAPSHOT', JSON.stringify(result.snapshot).slice(0, 5000));
  result.ok = (h.records?.length === 1) && dt2.includes('DSH：测试通知') && newW.length === 1;
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-37-timeout-webhook-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-13-timeout-webhook.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, error: result.error }));
process.exitCode = result.ok ? 0 : 1;