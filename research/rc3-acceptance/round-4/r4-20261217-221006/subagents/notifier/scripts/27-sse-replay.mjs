// SSE replay contract with a raw in-page EventSource against the real host (not the production client state machine).
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, hostUrl, readState } from './lib/ui.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (s, d) => { result.steps.push({ step: s, at: new Date().toISOString(), ...d }); console.log('[' + s + ']', JSON.stringify(d).slice(0, 900)); };
let page;
const hook = readState('webhook');
try {
  fs.writeFileSync(hook.controlFile, JSON.stringify({ mode: 'ok' }));
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.eval(() => {
    window.__sse = {};
    window.__sseOpen = (url, key) => new Promise((resolve) => {
      const st = { url, frames: [], hello: null, errors: 0, openedAt: Date.now() }; window.__sse[key] = st;
      const es = new EventSource(url); st.es = es;
      es.onmessage = (e) => { try { const d = JSON.parse(e.data); st.frames.push({ at: Date.now(), type: d.type, seq: d.seq, keys: Object.keys(d) }); if (d.type === 'hello') { st.hello = d; resolve(st); } } catch { st.parseErr = true; } };
      es.onerror = () => { st.errors++; };
      setTimeout(() => resolve(st), 4000);
    });
  });
  const a = await page.eval(() => window.__sseOpen('/api/dsh-notifier/events', 'a'));
  log('a-hello', { hello: a.hello, frames: a.frames, errors: a.errors, url: a.url });
  // POST /test while connected
  await page.eval(async () => { const r = await fetch('/api/dsh-notifier/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-r4-probe': '1' }, body: '{}' }); return r.status; });
  await delay(1200);
  const a2 = await page.eval(() => ({ frames: window.__sse.a.frames, hello: window.__sse.a.hello }));
  log('a-after-test-connected', a2);
  const seq1 = Math.max(...a2.frames.filter(f => typeof f.seq === 'number').map(f => f.seq), 0);
  // close, create a missed notification, reconnect with since=last seen
  await page.eval(() => { window.__sse.a.es.close(); window.__sse.a.closed = true; });
  await page.eval(async () => { const r = await fetch('/api/dsh-notifier/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-r4-probe': '1' }, body: '{}' }); return r.status; });
  await delay(1200);
  const b = await page.eval((s) => window.__sseOpen('/api/dsh-notifier/events?since=' + s, 'b'), seq1);
  await delay(900);
  const b2 = await page.eval(() => ({ frames: window.__sse.b.frames, hello: window.__sse.b.hello, errors: window.__sse.b.errors }));
  log('b-after-resume', { seq1, ...b2, requestedUrl: b.url });
  await page.screenshot('n-38-sse-replay');
  // fresh connection with no since must replay nothing
  const c = await page.eval(() => window.__sseOpen('/api/dsh-notifier/events', 'c'));
  await delay(800);
  const c2 = await page.eval(() => ({ frames: window.__sse.c.frames, hello: window.__sse.c.hello }));
  log('c-fresh-no-since', c2);
  await page.eval(() => { window.__sse.b.es.close(); window.__sse.c.es.close(); });
  const notifiedA = a2.frames.filter(f => f.type === 'notify' && typeof f.seq === 'number');
  const notifiedB = b2.frames.filter(f => f.type === 'notify' && typeof f.seq === 'number');
  result.summary = { initialHello: a.hello, connectedNotifyCount: notifiedA.length, connectedSeq: notifiedA.map(f => f.seq), reconnectUrlHadSince: /since=/.test(b.url), resumeHello: b2.hello, replaySeqs: notifiedB.map(f => f.seq), replayCount: notifiedB.length, replayedOldSeqAgain: notifiedB.some(f => f.seq <= seq1), freshNoSinceReplayCount: c2.frames.filter(f => f.type === 'notify').length };
  result.ok = notifiedA.length === 1 && notifiedA[0].seq === a.hello.seq + 1 && b2.hello && b2.hello.seq === a.hello.seq + 2 && b2.hello.covered === true && notifiedB.length === 1 && notifiedB[0].seq === a.hello.seq + 2 && result.summary.freshNoSinceReplayCount === 0 && result.summary.reconnectUrlHadSince === true;
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-sse-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-14-sse-replay.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;
