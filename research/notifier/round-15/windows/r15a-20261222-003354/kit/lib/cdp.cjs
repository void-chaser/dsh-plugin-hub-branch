'use strict';
// Dependency-free Chrome DevTools Protocol client using built-in fetch + WebSocket.
// Supports silent Notification/AudioContext spies, passive Network logging, and
// bounded Fetch.enable fault injection on GET /api/dsh-notifier/history ONLY.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const INIT_SPY_SCRIPT = `
(() => {
  if (window.__r15SpyInstalled) return;
  window.__r15SpyInstalled = true;
  const spy = window.__r15Spy = {
    fetches: [],
    notifications: [],
    audioEvents: [],
    sseConnections: [],
    sseFrames: [],
    loadedResources: [],
    lastNotification: null,
  };
  // Silent Notification spy (NO real desktop toast, NO permission prompt)
  class SpyNotification {
    constructor(title, opts = {}) {
      const rec = { at: Date.now(), title: String(title ?? ''), body: String(opts.body ?? ''), silent: Boolean(opts.silent), closed: false };
      spy.notifications.push(rec);
      spy.lastNotification = rec;
      this.onclick = null;
      this._rec = rec;
    }
    close() { this._rec.closed = true; }
    static get permission() { return 'granted'; }
    static requestPermission() { return Promise.resolve('granted'); }
  }
  try { Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: SpyNotification }); } catch {}

  // Silent AudioContext spy (NO speaker sound)
  class SpyAudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; spy.audioEvents.push({ kind: 'ctor', at: Date.now() }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createOscillator() { return { type: 'sine', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  }
  try { Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: SpyAudioContext }); } catch {}

  // Observe SSE frames passively
  const OrigES = window.EventSource;
  if (OrigES) {
    window.EventSource = function (url, init) {
      const es = new OrigES(url, init);
      spy.sseConnections.push({ at: Date.now(), url: String(url) });
      es.addEventListener('message', (ev) => {
        let parsed = null;
        try { parsed = JSON.parse(ev.data); } catch {}
        spy.sseFrames.push({ at: Date.now(), data: parsed, rawLen: String(ev.data || '').length });
      });
      return es;
    };
    window.EventSource.prototype = OrigES.prototype;
  }

  // Passive fetch logger for /api/dsh-notifier/* (does NOT alter responses!)
  const origFetch = window.fetch.bind(window);
  window.__r15OrigFetch = origFetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input?.url || String(input));
    const method = (init?.method || input?.method || 'GET').toUpperCase();
    const isTarget = /\/api\/dsh-notifier\/(test|history|status|config)\b/.test(url);
    if (!isTarget) return origFetch(input, init);
    const rec = {
      method,
      path: url.replace(/^https?:\/\/[^/]+/, ''),
      startTs: Date.now(),
      endTs: null,
      status: null,
      recordCount: null,
      containsFailure: false,
      error: null,
    };
    spy.fetches.push(rec);
    try {
      const resp = await origFetch(input, init);
      rec.endTs = Date.now();
      rec.status = resp.status;
      if (method === 'GET' && rec.path.includes('/history')) {
        try {
          const json = await resp.clone().json();
          if (Array.isArray(json?.records)) {
            rec.recordCount = json.records.length;
            rec.containsFailure = json.records.some((r) =>
              Array.isArray(r?.channels) && r.channels.some((c) => c?.status === 'failed'),
            );
          }
        } catch {}
      }
      return resp;
    } catch (e) {
      rec.endTs = Date.now();
      rec.error = String(e?.name || e);
      throw e;
    }
  };
})();
`;

async function waitForPageTarget(debugPort, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) return page;
      }
    } catch {}
    await sleep(200);
  }
  throw new Error(`CDP page target unavailable on loopback port ${debugPort}`);
}

async function connectCdp(debugPort) {
  const target = await waitForPageTarget(debugPort);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const networkLog = [];
  const blockedNonLoopback = [];
  let faultPlan = null;

  function isLoopbackUrl(u) {
    return /^((https?|wss?):\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/|about:|data:|blob:|chrome-extension:)/i.test(String(u || ''));
  }

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const w = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
      else w.resolve(msg.result);
      return;
    }
    if (msg.method === 'Network.responseReceived') {
      const u = msg.params?.response?.url || '';
      if (u.includes('dsh-notifier')) {
        networkLog.push({ at: Date.now(), url: u.replace(/token=[^&]+/g, 'token=[REDACTED]'), status: msg.params.response.status });
      }
    } else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      const u = request?.url || '';
      const method = (request?.method || 'GET').toUpperCase();
      // Defense in depth: record & fail any unexpected non-loopback request from browser
      if (!isLoopbackUrl(u)) {
        blockedNonLoopback.push({ at: Date.now(), method, origin: u.slice(0, 120) });
        void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
        return;
      }
      // B3-3 fault injection: ONLY GET /api/dsh-notifier/history, never forge response bodies
      if (faultPlan && method === 'GET' && u.includes('/api/dsh-notifier/history')) {
        if (faultPlan.failRemaining > 0) {
          faultPlan.failRemaining -= 1;
          faultPlan.intercepts.push({ at: Date.now(), action: 'fail', url: u.replace(/^https?:\/\/[^/]+/, '') });
          void send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
          return;
        }
        if (faultPlan.holdFirstRecovery && !faultPlan.recoveryReleased) {
          faultPlan.recoveryReleased = true;
          const startedAt = Date.now();
          void (async () => {
            try {
              const ready = await faultPlan.waitBeforeRelease(2500);
              faultPlan.intercepts.push({ at: Date.now(), action: 'release-real', heldMs: Date.now() - startedAt, ready });
            } catch {
              faultPlan.intercepts.push({ at: Date.now(), action: 'release-timeout', heldMs: Date.now() - startedAt });
            }
            await send('Fetch.continueRequest', { requestId }).catch(() => {});
          })();
          return;
        }
      }
      void send('Fetch.continueRequest', { requestId }).catch(() => {});
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT_SPY_SCRIPT });
  // Always enable Fetch interception for non-loopback defense-in-depth
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });

  return {
    send,
    networkLog,
    blockedNonLoopback,
    setFaultPlan(plan) { faultPlan = plan; },
    clearFaultPlan() { faultPlan = null; },
    async evalPage(fn, ...args) {
      const expr = `(${fn.toString()})(${args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',')})`;
      const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (res?.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
      return res?.result?.value;
    },
    async captureScreenshotPng() {
      const res = await send('Page.captureScreenshot', { format: 'png' });
      return res?.data ? Buffer.from(res.data, 'base64') : null;
    },
    close() {
      try { ws.close(); } catch {}
    },
  };
}

module.exports = { connectCdp, INIT_SPY_SCRIPT };
