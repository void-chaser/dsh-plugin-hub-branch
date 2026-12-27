// #20 isolation: does auto-refresh work when the webhook channel is disabled (browser+system only)?
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, apiGet, apiSend } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), runs: [], steps: [] };
let page;
const log = (s, d) => { result.steps.push({ step: s, at: new Date().toISOString(), d }); console.log('[' + s + ']', JSON.stringify(d).slice(0, 900)); };
async function clickCheckboxBySub(page, sub) {
  const r = await page.eval((s) => { const el = [...document.querySelectorAll('input[type=checkbox]')].find(i => (i.getAttribute('aria-label') || '').includes(s)); if (!el) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, label: el.getAttribute('aria-label'), checked: el.checked }; }, sub);
  if (!r) throw new Error('checkbox not found: ' + sub);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: Math.round(r.x), y: Math.round(r.y), button: 'left', clickCount: 1 });
  await delay(400); return r;
}
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知频道', { selector: 'button,[role=tab]' }); await delay(900);
  const cfg0 = (await apiGet(page, '/api/dsh-notifier/config')).body;
  const wh0 = cfg0.effective.channels.find(c => c.type === 'webhook');
  log('before', { rev: cfg0.revision, webhookEnabled: wh0?.enabled });
  if (wh0 && wh0.enabled) {
    await clickCheckboxBySub(page, '频道：R4 本地接收器');
    await clickText(page, '保存频道', { selector: 'button' }); await delay(1200);
  }
  const cfg1 = (await apiGet(page, '/api/dsh-notifier/config')).body;
  const wh1 = cfg1.effective.channels.find(c => c.type === 'webhook');
  log('webhook-disabled', { rev: cfg1.revision, webhookEnabled: wh1?.enabled });
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(800);
  await page.eval(() => {
    if (window.__r4wrapped2) return; window.__r4wrapped2 = true; window.__r4log = [];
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
  for (let i = 1; i <= 2; i++) {
    await apiSend(page, '/api/dsh-notifier/history', 'DELETE', null);
    await clickText(page, '刷新', { selector: 'button' }); await delay(900);
    await page.eval(() => { window.__r4log = []; });
    const t0 = Date.now();
    await clickText(page, '发送测试通知', { selector: 'button' });
    let firstUi = null, firstApi = null;
    for (let k = 0; k < 80; k++) {
      const ui = (await dialogText(page)).includes('DSH：测试通知');
      if (ui && firstUi === null) firstUi = Date.now() - t0;
      const h = await probeHist(); const n = (h.records || []).length;
      if (n > 0 && firstApi === null) firstApi = Date.now() - t0;
      if (ui && n > 0) break; if (Date.now() - t0 > 8000) break; await delay(150);
    }
    const l = await page.eval(() => window.__r4log || []);
    const dt = await dialogText(page); const h = await probeHist();
    await page.screenshot('n-34-nowebhook-realtest-' + i);
    const run = { i, uiAutoShows: dt.includes('DSH：测试通知'), firstUiMs: firstUi, firstApiRecordMs: firstApi, apiCount: (h.records || []).length, record: h.records?.[0]?.channels, appRequests: l.filter(x => x.tag === 'app').map(x => ({ ...x, tStart: x.tStart - t0, tEnd: x.tEnd - t0 })) };
    result.runs.push(run); console.log('RUN', JSON.stringify(run).slice(0, 1400));
  }
  // restore webhook channel enabled=true through UI
  await clickText(page, '通知频道', { selector: 'button,[role=tab]' }); await delay(900);
  await clickCheckboxBySub(page, '频道：R4 本地接收器');
  await clickText(page, '保存频道', { selector: 'button' }); await delay(1400);
  const cfg2 = (await apiGet(page, '/api/dsh-notifier/config')).body;
  const wh2 = cfg2.effective.channels.find(c => c.type === 'webhook');
  log('restored', { rev: cfg2.revision, webhookEnabled: wh2?.enabled, channels: cfg2.effective.channels.map(c => c.id + ':' + c.enabled) });
  result.summary = { autoShows: result.runs.filter(r => r.uiAutoShows).length, webhookRestored: wh2?.enabled === true, webhookWasDisabledTested: wh1?.enabled === false };
  result.ok = result.summary.webhookWasDisabledTested === true && result.summary.webhookRestored === true;
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-nowebhook-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-10-nowebhook-realtest.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
