// #20 follow-up: repeat the fast-path test 3x and verify manual 刷新 shows the record.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet, apiSend } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), runs: [] };
let page;
const hook = readState('webhook');
const wlog = () => { try { return fs.readFileSync(hook.logFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
try {
  fs.writeFileSync(hook.controlFile, JSON.stringify({ mode: 'ok' }));
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  await page.eval(() => {
    if (window.__r4wrapped) return; window.__r4wrapped = true; window.__r4log = [];
    const of = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const hs = (init && init.headers) || {}; const tag = (hs['x-r4-probe'] || hs['X-R4-Probe']) ? 'probe' : 'app';
      const rec = { url: url.replace(/^https?:\/\/[^/]+/, ''), tag, m: (init && init.method) || 'GET', tStart: Date.now() };
      if (url.includes('/api/dsh-notifier/')) window.__r4log.push(rec);
      try { const r = await of(input, init); rec.tEnd = Date.now(); rec.status = r.status; if (tag === 'app' && url.includes('/api/dsh-notifier/history') && rec.m === 'GET') { try { rec.n = ((await r.clone().json()).records || []).length; } catch {} } return r; } catch (e) { rec.err = String(e).slice(0,100); throw e; }
    };
  });
  const probeHist = () => page.eval(async () => { const r = await fetch('/api/dsh-notifier/history', { headers: { 'x-r4-probe': '1' } }); return await r.json(); });
  for (let i = 1; i <= 3; i++) {
    const del = await apiSend(page, '/api/dsh-notifier/history', 'DELETE', null);
    await clickText(page, '刷新', { selector: 'button' }); await delay(900);
    const emptyUi = (await dialogText(page)).includes('暂无通知记录');
    await page.eval(() => { window.__r4log = []; });
    const wBefore = wlog().filter(x => !x.event).length;
    const t0 = Date.now();
    await clickText(page, '发送测试通知', { selector: 'button' });
    let firstUi = null, firstApi = null; const polls = [];
    for (let k = 0; k < 100; k++) {
      const ui = (await dialogText(page)).includes('DSH：测试通知');
      if (ui && firstUi === null) firstUi = Date.now() - t0;
      const h = await probeHist(); const n = (h.records || []).length;
      if (n > 0 && firstApi === null) firstApi = Date.now() - t0;
      polls.push({ dt: Date.now() - t0, ui, n });
      if (ui && n > 0) break;
      if (Date.now() - t0 > 9000) break;
      await delay(150);
    }
    const l = await page.eval(() => window.__r4log || []);
    const dt = await dialogText(page); const uiAuto = dt.includes('DSH：测试通知');
    const h = await probeHist(); const wl = wlog().filter(x => !x.event).length - wBefore;
    await page.screenshot('n-32-realtest-repeat-' + i);
    const run = { i, emptyUi, deleted: del.body, uiAutoShowsWithin9s: uiAuto, firstUiMs: firstUi, firstApiRecordMs: firstApi, apiCount: (h.records || []).length, webhookPosts: wl, appRequests: l.filter(x => x.tag === 'app').map(x => ({ ...x, tStart: x.tStart - t0, tEnd: x.tEnd - t0 })) };
    result.runs.push(run); console.log('RUN', JSON.stringify(run).slice(0, 1800));
  }
  const beforeManual = (await dialogText(page)).includes('DSH：测试通知');
  await clickText(page, '刷新', { selector: 'button' }); await delay(1200);
  const afterManual = (await dialogText(page)).includes('DSH：测试通知');
  await page.screenshot('n-33-history-after-manual-refresh');
  result.manual = { beforeManual, afterManual };
  result.summary = { runs: result.runs.length, autoShows: result.runs.filter(r => r.uiAutoShowsWithin9s).length, manualShows: afterManual };
  result.ok = result.summary.autoShows === 3 && afterManual === true;
  result.manualTail = (await dialogText(page)).slice(-1200);
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-realtest-repeat-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-09-realtest-repeat.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, manual: result.manual, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
