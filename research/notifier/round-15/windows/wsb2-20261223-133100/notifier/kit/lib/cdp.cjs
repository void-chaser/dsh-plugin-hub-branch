'use strict';
// Dependency-free Chrome DevTools Protocol client using built-in fetch + WebSocket.
// - Loads exact browser-observer.js source and compiles it via new vm.Script() on load
// - Separates page GET /api/dsh-notifier/history from bypass probes (X-R15-Bypass: 1)
// - Captures real loaded client script URLs & response body SHA-256 (not /api/dsh-notifier/health!)
// - Verifies observer/mute survival after every navigation
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { BYPASS_HEADER_NAME } = require('./constants.cjs');
const { sha256Buffer } = require('./manifest.cjs');
const { decodePng } = require('./png.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OBSERVER_PATH = path.join(__dirname, 'browser-observer.js');
const INIT_SPY_SCRIPT = fs.readFileSync(OBSERVER_PATH, 'utf8');

function compileObserverScript(source = INIT_SPY_SCRIPT) {
  return new vm.Script(source, { filename: 'generated-observer.js' });
}

function isLoopbackUrl(u) {
  return /^((https?|wss?):\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)|about:|data:|blob:|chrome-extension:)/i.test(String(u || ''));
}

function requestHasBypassHeader(headers) {
  if (!headers || typeof headers !== 'object') return false;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === BYPASS_HEADER_NAME && String(v || '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

function classifyPausedRequest({ url, method, headers, faultPlan }) {
  const m = String(method || 'GET').toUpperCase();
  const u = String(url || '');
  if (!isLoopbackUrl(u)) {
    return { role: 'non-loopback', action: 'block-non-loopback' };
  }
  let pathname = '';
  try {
    pathname = new URL(u).pathname;
  } catch {
    pathname = u;
  }
  const isHistoryGet = m === 'GET' && pathname === '/api/dsh-notifier/history';
  const isBypass = requestHasBypassHeader(headers);

  if (isHistoryGet && isBypass) {
    return { role: 'bypass', action: 'continue', pathname };
  }
  if (isHistoryGet && faultPlan) {
    if (faultPlan.failRemaining > 0) {
      return { role: 'page-history-get', action: 'fail', pathname };
    }
    if (faultPlan.holdFirstRecovery && !faultPlan.recoveryReleased) {
      return { role: 'page-history-get', action: 'hold-then-continue', pathname };
    }
    return { role: 'page-history-get', action: 'continue', pathname };
  }
  return { role: isBypass ? 'bypass' : 'page-other', action: 'continue', pathname };
}

function parsePluginClientResource(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.pathname !== '/plugins/' || !u.search.startsWith('??')) return null;
    const raw = u.search.slice(2);
    const revAt = raw.lastIndexOf('&rev=');
    const body = revAt < 0 ? raw : raw.slice(0, revAt);
    const revision = revAt < 0 ? null : raw.slice(revAt + 5);
    const encodedEntries = body.split(',');
    if (encodedEntries.some((x) => !x) || (revision !== null && !revision)) return null;
    const entries = encodedEntries.map((encoded) => {
      const at = encoded.lastIndexOf('/client.js');
      if (at <= 0 || at + '/client.js'.length !== encoded.length) return null;
      try { return { source: decodeURIComponent(encoded.slice(0, at)), file: 'client.js' }; } catch { return null; }
    });
    if (entries.some((x) => !x)) return null;
    return { entries, revision, resourceKey: body };
  } catch {
    return null;
  }
}

function isNotifierClientScriptResource(url, mimeType = '') {
  const parsed = parsePluginClientResource(url);
  const isJsMime = /javascript|ecmascript/i.test(String(mimeType || ''));
  return Boolean(parsed && parsed.entries.some((x) => /dsh-notifier/i.test(x.source)) && isJsMime);
}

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

function decodeScreenshotReply(res, options = {}) {
  const format = options.format || 'png';
  const bad = (detail) => { throw new Error(`SCREENSHOT_CAPTURE_INVALID:${detail}`); };
  if (!res || typeof res !== 'object' || Array.isArray(res)) bad('reply-not-object');
  if (typeof res.data !== 'string' || res.data.length === 0) bad('empty-or-nonstring-data');
  if (res.data.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(res.data)) bad('invalid-base64');
  const bytes = Buffer.from(res.data, 'base64');
  if (bytes.length === 0 || bytes.toString('base64') !== res.data) bad('noncanonical-or-empty-base64');
  if (format !== 'png') bad('unsupported-format');
  const decoded = decodePng(bytes);
  if (!decoded.ok) bad(decoded.code);
  return {
    bytes,
    receipt: {
      format: 'png', encodedBytes: res.data.length, decodedBytes: bytes.length,
      sha256: decoded.sha256, width: decoded.width, height: decoded.height,
    },
  };
}

async function connectCdp(debugPort) {
  compileObserverScript(INIT_SPY_SCRIPT);

  const target = await waitForPageTarget(debugPort);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const networkLog = [];
  const clientResources = [];
  const blockedNonLoopback = [];
  let faultPlan = null;

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const pendingResourceBodies = new Map();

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
      const { requestId, response } = msg.params || {};
      const u = response?.url || '';
      const status = response?.status ?? null;
      const mimeType = response?.mimeType || '';
      const parsedClientResource = parsePluginClientResource(u);
      if (parsedClientResource?.entries.some((x) => /dsh-notifier/i.test(x.source))) {
        const cleanUrl = u.replace(/token=[^&]+/g, 'token=[REDACTED]');
        networkLog.push({ at: Date.now(), url: cleanUrl, status, mimeType });
        if (status === 200 && isNotifierClientScriptResource(u, mimeType)) {
          pendingResourceBodies.set(requestId, { at: Date.now(), url: cleanUrl, status, mimeType, parsedClientResource });
        }
      }
    } else if (msg.method === 'Network.loadingFinished') {
      const { requestId } = msg.params || {};
      const meta = pendingResourceBodies.get(requestId);
      if (meta) {
        pendingResourceBodies.delete(requestId);
        void send('Network.getResponseBody', { requestId })
          .then((res) => {
            const buf = res.base64Encoded ? Buffer.from(res.body || '', 'base64') : Buffer.from(res.body || '', 'utf8');
            clientResources.push({
              ...meta,
              bytes: buf.length,
              sha256: sha256Buffer(buf),
            });
          })
          .catch(() => {
            clientResources.push({ ...meta, bytes: null, sha256: null, bodyError: true });
          });
      }
    } else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      const u = request?.url || '';
      const method = (request?.method || 'GET').toUpperCase();
      const decision = classifyPausedRequest({ url: u, method, headers: request?.headers, faultPlan });

      if (decision.action === 'block-non-loopback') {
        blockedNonLoopback.push({ at: Date.now(), method, origin: u.slice(0, 120) });
        void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
        return;
      }

      if (faultPlan && decision.role === 'bypass') {
        faultPlan.intercepts.push({ at: Date.now(), role: 'bypass', action: 'continue-bypass', url: decision.pathname });
        void send('Fetch.continueRequest', { requestId }).catch(() => {});
        return;
      }

      if (faultPlan && decision.action === 'fail') {
        faultPlan.failRemaining -= 1;
        faultPlan.intercepts.push({ at: Date.now(), role: decision.role, action: 'fail', url: decision.pathname });
        void send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
        return;
      }

      if (faultPlan && decision.action === 'hold-then-continue') {
        faultPlan.recoveryReleased = true;
        const startedAt = Date.now();
        void (async () => {
          let ready = false;
          let timedOut = false;
          try {
            ready = await faultPlan.waitBeforeRelease(2400);
          } catch {
            timedOut = true;
          }
          const heldMs = Date.now() - startedAt;
          faultPlan.intercepts.push({
            at: Date.now(),
            role: decision.role,
            action: timedOut ? 'release-timeout' : 'release-real',
            url: decision.pathname,
            heldMs,
            ready,
          });
          await send('Fetch.continueRequest', { requestId }).catch(() => {});
        })();
        return;
      }

      void send('Fetch.continueRequest', { requestId }).catch(() => {});
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT_SPY_SCRIPT });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });

  async function evalPage(fn, ...args) {
    const expr = `(${fn.toString()})(${args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',')})`;
    const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res?.result?.value;
  }

  async function assertObserverAlive() {
    const status = await evalPage(() => {
      if (!window.__r15Spy || typeof window.__r15Spy.verifyAlive !== 'function') {
        return { alive: false, reason: 'missing-spy' };
      }
      const v = window.__r15Spy.verifyAlive();
      return {
        alive: Boolean(v.installed && v.notificationSilentSpy && v.audioSilentSpy && v.fetchWrapped && v.eventSourceWrapped),
        details: v,
      };
    });
    if (!status || !status.alive) {
      throw new Error(`SAFETY ABORT: browser observer/mute spy not alive after navigation: ${JSON.stringify(status)}`);
    }
    return status;
  }

  return {
    send,
    networkLog,
    clientResources,
    blockedNonLoopback,
    setFaultPlan(plan) { faultPlan = plan; },
    clearFaultPlan() { faultPlan = null; },
    evalPage,
    assertObserverAlive,
    async captureScreenshotPng() {
      let res;
      try {
        res = await send('Page.captureScreenshot', { format: 'png' });
      } catch (error) {
        throw new Error(`SCREENSHOT_CAPTURE_FAILED: ${error?.message || error}`);
      }
      return decodeScreenshotReply(res, { format: 'png' }).bytes;
    },
    close() {
      try { ws.close(); } catch {}
    },
  };
}

module.exports = {
  connectCdp,
  decodeScreenshotReply,
  INIT_SPY_SCRIPT,
  OBSERVER_PATH,
  compileObserverScript,
  isLoopbackUrl,
  requestHasBypassHeader,
  classifyPausedRequest,
  parsePluginClientResource,
  isNotifierClientScriptResource,
};
