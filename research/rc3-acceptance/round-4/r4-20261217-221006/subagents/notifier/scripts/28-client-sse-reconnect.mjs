// Production client SSE reconnect + dedupe observation, via CDP pre-load EventSource wrapper (no app code changed).
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, hostUrl, readState } from './lib/ui.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (s, d) => { result.steps.push({ step: s, at: new Date().toISOString(), ...d }); console.log('[' + s + ']', JSON.stringify(d).slice(0, 900)); };
let page;
const hook = readState('webhook');
const wrapperSource = [
  '(function () {',
  '  var Native = window.EventSource;',
  '  window.__esLog = [];',
  '  window.__bannerLog = [];',
  '  function Wrapped(url, options) {',
  '    var es = new Native(url, options);',
  '    var rec = { url: String(url), at: Date.now(), msgs: [], raw: [] };',
  '    rec.es = es;',
  '    window.__esLog.push(rec);',
  '    es.addEventListener("message", function (ev) {',
  '      try {',
  '        var d = JSON.parse(ev.data);',
  '        rec.msgs.push({ at: Date.now(), type: d.type, seq: d.seq, title: d.title, keys: Object.keys(d) });',
  '        rec.raw.push(String(ev.data).slice(0, 2000));',
  '      } catch (e) { rec.msgs.push({ at: Date.now(), parseError: true }); }',
  '    });',
  '    return es;',
  '  }',
  '  Wrapped.CONNECTING = 0; Wrapped.OPEN = 1; Wrapped.CLOSED = 2;',
  '  window.EventSource = Wrapped;',
  '  var obs = new MutationObserver(function (muts) {',
  '    for (var i = 0; i < muts.length; i++) {',
  '      for (var j = 0; j < muts[i].addedNodes.length; j++) {',
  '        var n = muts[i].addedNodes[j];',
  '        if (n.nodeType === 1 && n.classList && n.classList.contains("dn-banner")) {',
  '          window.__bannerLog.push({ at: Date.now(), kind: n.dataset ? n.dataset.kind : null, text: String(n.textContent || "").slice(0, 140) });',
  '        }',
  '      }',
  '    }',
  '  });',
  '  document.addEventListener("DOMContentLoaded", function () { obs.observe(document.body, { childList: true }); });',
  '})();'
].join('\n');
try {
  fs.writeFileSync(hook.controlFile, JSON.stringify({ mode: 'ok' }));
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900);
  const add = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: wrapperSource });
  log('script-added', { identifier: add && add.identifier });
  await page.send('Page.reload', {});
  await delay(3500);
  for (let i = 0; i < 30; i++) { const n = await page.eval(() => (window.__esLog || []).length); if (n >= 1) break; await delay(200); }
  const snap = async () => page.eval(() => (window.__esLog || []).filter((r) => r.url.indexOf('/api/dsh-notifier/events') === 0).map((r) => ({ url: r.url, at: r.at, msgs: r.msgs })));
  const s1 = await snap(); log('after-reload', { count: s1.length, entries: s1 });
  const first = s1[0] || {};
  const hello1 = (first.msgs || []).find((m) => m.type === 'hello');
  const seq0 = hello1 ? hello1.seq : null;
  // First error: immediate reconnect (first error has no prior reconnect).
  await page.eval(() => { const rs = window.__esLog.filter((x) => x.url.indexOf('/api/dsh-notifier/events') === 0); const r = rs[rs.length - 1]; r.erroredAt = Date.now(); if (typeof r.es.onerror === 'function') r.es.onerror(new Event('error')); else r.es.dispatchEvent(new Event('error')); });
  await delay(1300);
  const s2 = await snap(); log('after-first-error', { count: s2.length, entries: s2 });
  // Second error: reconnect is throttled (~5s). Post a test notification during the outage.
  const tErr2 = Date.now();
  await page.eval(() => { const rs = window.__esLog.filter((x) => x.url.indexOf('/api/dsh-notifier/events') === 0); const r = rs[rs.length - 1]; r.erroredAt = Date.now(); if (typeof r.es.onerror === 'function') r.es.onerror(new Event('error')); else r.es.dispatchEvent(new Event('error')); });
  await delay(250);
  const s3 = await snap(); log('after-second-error', { at: Date.now() - tErr2, count: s3.length });
  const postRes = await page.eval(async () => { const t = Date.now(); const r = await fetch('/api/dsh-notifier/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-r4-probe': '1' }, body: '{}' }); return { status: r.status, ms: Date.now() - t }; });
  log('posted-during-outage', postRes);
  await delay(300);
  const s4 = await snap(); log('300ms-after-post', { count: s4.length });
  let s5 = await snap();
  for (let i = 0; i < 40 && s5.length < s3.length + 1; i++) { await delay(200); s5 = await snap(); }
  await delay(800);
  const after = await snap(); log('after-throttled-reconnect', { at: Date.now() - tErr2, count: after.length, last: after[after.length - 1] });
  const banners = await page.eval(() => (window.__bannerLog || []).slice());
  log('banners-after-replay', { count: banners.length, banners });
  // Duplicate replay of the same notify frame: production must ignore seq <= lastSeq.
  const dup = await page.eval(() => {
    const rs = window.__esLog.filter((x) => x.url.indexOf('/api/dsh-notifier/events') === 0); const r = rs[rs.length - 1];
    const raw = r.raw.find((x) => { try { return JSON.parse(x).type === 'notify'; } catch { return false; } });
    if (!raw) return { called: false };
    r.dupAt = Date.now();
    if (typeof r.es.onmessage === 'function') r.es.onmessage({ data: raw }); else r.es.dispatchEvent(new MessageEvent('message', { data: raw }));
    return { called: true, seq: JSON.parse(raw).seq };
  });
  await delay(700);
  const banners2 = await page.eval(() => (window.__bannerLog || []).slice());
  log('duplicate-frame-injected', { dup, bannersBefore: banners.length, bannersAfter: banners2.length });
  await page.screenshot('n-39-client-sse-reconnect');
  const last = after[after.length - 1] || {};
  const resumedUrlHasSince = /[?&]since=/.test(last.url || '');
  const lastNotifies = (last.msgs || []).filter((m) => m.type === 'notify');
  const resumedHello = (last.msgs || []).find((m) => m.type === 'hello');
  result.summary = { initialCount: s1.length, initialUrl: first.url, seq0, firstReconnectUrl: (s2[1] || {}).url, secondErrorToReconnectMs: after.length ? (last.at - tErr2) : null, resumedUrlHasSince, resumedHello, lastNotifies, bannersAfterReplay: banners.length, bannersAfterDuplicate: banners2.length, duplicateSeq: dup.seq };
  result.dedupeSilent = banners2.length === banners.length;
  result.ok = !!(banners2.length === banners.length && first.url && !/[?&]since=/.test(first.url) && s2.length === 2 && /[?&]since=/.test((s2[1] || {}).url || '') && after.length >= 3 && resumedUrlHasSince && resumedHello && resumedHello.seq === (seq0 || 0) + 1 && lastNotifies.length === 1 && lastNotifies[0].seq === resumedHello.seq);
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-sse-client-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-15-client-sse-reconnect.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;