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

const NOTIFIER_CLIENT_ID = '@wingsky-1/dsh-notifier';
const PACKAGE_ID_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
const MODULE_REGISTRATION_RE = /window\.__ModuleLoader__\.load\(\s*\{\s*id\s*:\s*(?:"([^"\\\r\n]+)"|'([^'\\\r\n]+)'|`([^`\\$]+)`)/g;

function parsePluginClientResource(url) {
  try {
    const u = new URL(String(url || ''));
    // rc.4 builds `/plugins/??<id>/client.js,...&rev=<rev>`; the slash after
    // `plugins/` is the only slash before `??`. Encoded or extra separators
    // are not the resource rc.4 serves.
    if (u.pathname !== '/plugins/' || u.hash || !u.search.startsWith('??')) return null;
    const raw = u.search.slice(2);
    const revAt = raw.lastIndexOf('&rev=');
    if (revAt <= 0 || raw.indexOf('&rev=') !== revAt) return null;
    const body = raw.slice(0, revAt);
    const revision = raw.slice(revAt + '&rev='.length);
    if (!/^[A-Za-z0-9._~-]+$/.test(revision)) return null;
    const encodedEntries = body.split(',');
    if (encodedEntries.some((x) => !x)) return null;
    const entries = [];
    for (const encoded of encodedEntries) {
      if (!encoded.endsWith('/client.js')) return null;
      const source = encoded.slice(0, -'/client.js'.length);
      if (!PACKAGE_ID_RE.test(source)) return null;
      entries.push({ source, file: 'client.js' });
    }
    const ids = entries.map((x) => x.source);
    return {
      entries, revision, resourceKey: body,
      scriptUrl: `/plugins/??${body}&rev=${revision}`,
      sourceMapUrl: `??${ids.map((id) => `${id}/client.js.map`).join(',')}&rev=${revision}`,
    };
  } catch {
    return null;
  }
}

function isNotifierClientScriptResource(url, mimeType = '') {
  const parsed = parsePluginClientResource(url);
  const isJsMime = /^(?:text|application)\/(?:javascript|ecmascript)(?:\s*;\s*charset=utf-8)?$/i.test(String(mimeType || '').trim());
  return Boolean(parsed && parsed.entries.filter((x) => x.source === NOTIFIER_CLIENT_ID).length === 1 && isJsMime);
}

// Mirrors rc.4 dsh-client-modules prepareSource/comboScript. The response is
// not the raw package client.js: trailers are stripped, a newline is restored,
// `;\n` joins modules, and the final source-map trailer names all entries.
function prepareClientModuleSource(rawBuffer) {
  let source = Buffer.from(rawBuffer).toString('utf8');
  source = source.replace(/(?:\r?\n)?\/\/# sourceURL=([^\r\n]+)(?:\r?\n)?$/, '');
  source = source.replace(/(?:\r?\n)?\/\/# sourceMappingURL=[^\r\n]*(?:\r?\n)?$/, '');
  if (!source.endsWith('\n')) source += '\n';
  return source;
}

function decodeClientResponseBase64(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64');
  return bytes.toString('base64') === value ? bytes : null;
}

function verifyPluginClientResponse(resource, expectedRawBuffer) {
  const reasons = [];
  const parsed = parsePluginClientResource(resource?.url);
  if (!parsed) return { verified: false, reasons: ['client-combo-url-not-rc4'] };
  if (resource.status !== 200) reasons.push('client-response-status-not-200');
  if (!/^(?:text|application)\/(?:javascript|ecmascript)(?:\s*;\s*charset=utf-8)?$/i.test(String(resource.mimeType || '').trim())) {
    reasons.push('client-response-mime-not-javascript');
  }
  const targetIndexes = parsed.entries.map((x, i) => (x.source === NOTIFIER_CLIENT_ID ? i : -1)).filter((i) => i >= 0);
  if (targetIndexes.length !== 1) return { verified: false, reasons: ['client-combo-notifier-entry-not-unique'], parsed };
  const targetIndex = targetIndexes[0];
  const rawExpected = Buffer.from(expectedRawBuffer || []);
  const expectedModuleSha256 = rawExpected.length > 0 ? sha256Buffer(rawExpected) : null;
  if (!expectedModuleSha256 || (resource.expectedModuleSha256 !== undefined
    && String(resource.expectedModuleSha256).toLowerCase() !== expectedModuleSha256)) {
    reasons.push('expected-client-module-digest-mismatch');
  }
  const body = decodeClientResponseBase64(resource.bodyBase64);
  if (!body) return { verified: false, reasons: reasons.concat('client-response-body-missing-or-noncanonical'), parsed, targetIndex };
  if (resource.sha256 && resource.sha256 !== sha256Buffer(body)) reasons.push('client-response-digest-inconsistent');
  if (resource.bytes !== undefined && resource.bytes !== body.length) reasons.push('client-response-length-inconsistent');

  const mapTrailer = Buffer.from(`//# sourceMappingURL=${parsed.sourceMapUrl}\n`, 'utf8');
  if (!body.subarray(Math.max(0, body.length - mapTrailer.length)).equals(mapTrailer)) {
    reasons.push('client-combo-source-map-trailer-mismatch');
  } else {
    const payload = body.subarray(0, body.length - mapTrailer.length);
    const moduleChunk = Buffer.from(`${prepareClientModuleSource(rawExpected)};\n`, 'utf8');
    const first = payload.indexOf(moduleChunk);
    if (first < 0 || payload.indexOf(moduleChunk, first + 1) >= 0) {
      reasons.push('notifier-module-exact-content-not-found-uniquely');
    } else {
      if (targetIndex === 0 ? first !== 0 : (first < 2 || payload[first - 2] !== 0x3b || payload[first - 1] !== 0x0a)) {
        reasons.push('notifier-module-boundary-or-order-mismatch');
      }
      const after = first + moduleChunk.length;
      if ((targetIndex === parsed.entries.length - 1) !== (after === payload.length)) {
        reasons.push('notifier-module-tail-position-mismatch');
      }
    }
    // rc.4 registers every delivered module through __ModuleLoader__. The
    // registration ids in the actual bytes must form ordered nonempty runs
    // matching the URL list (one file may register several chunks).
    const registrations = [];
    const text = payload.toString('utf8');
    MODULE_REGISTRATION_RE.lastIndex = 0;
    let m;
    while ((m = MODULE_REGISTRATION_RE.exec(text)) !== null) registrations.push(m[1] ?? m[2] ?? m[3]);
    let cursor = 0;
    const observed = [];
    for (let i = 0; i < parsed.entries.length; i += 1) {
      const entry = parsed.entries[i];
      const expectedId = entry.source;
      const start = cursor;
      while (cursor < registrations.length && registrations[cursor] === expectedId) cursor += 1;
      if (cursor === start) { observed.push({ id: entry.source, registrations: 0 }); break; }
      observed.push({ id: entry.source, registrations: cursor - start });
    }
    if (observed.some((x) => x.registrations === 0) || cursor !== registrations.length) {
      reasons.push('client-combo-module-registration-order-mismatch');
    }
    const result = {
      verified: reasons.length === 0,
      reasons,
      targetIndex,
      moduleCount: parsed.entries.length,
      actualResponseBytes: body.length,
      actualResponseSha256: sha256Buffer(body),
      expectedModuleSha256,
      pageIdBeforeTarget: parsed.entries.slice(0, targetIndex).map((x) => x.source),
      moduleRegistrations: observed,
    };
    return result;
  }
  return { verified: false, reasons, parsed, targetIndex };
}

function inspectNotifierClientResources(clientResources, expectedRawBuffer, expectedModuleSha256) {
  const resources = Array.isArray(clientResources) ? clientResources : [];
  const rawExpected = Buffer.isBuffer(expectedRawBuffer) ? expectedRawBuffer : Buffer.from(expectedRawBuffer || []);
  const frozenModuleSha256 = rawExpected.length > 0 ? sha256Buffer(rawExpected) : null;
  const requestedModuleSha256 = expectedModuleSha256 === undefined
    ? frozenModuleSha256 : String(expectedModuleSha256 || '').toLowerCase();
  const frozenBindingValid = Boolean(frozenModuleSha256) && requestedModuleSha256 === frozenModuleSha256;
  const diagnosticReasons = [];
  if (!frozenModuleSha256) diagnosticReasons.push('frozen-client-source-unavailable');
  else if (!frozenBindingValid) diagnosticReasons.push('expected-module-digest-not-bound-to-frozen-package');
  if (resources.length === 0) diagnosticReasons.push('client-module-resource-not-observed');

  const inspected = resources.map((resource) => {
    const parsed = resource && typeof resource.url === 'string'
      ? verifyPluginClientResponse(resource, rawExpected) : null;
    const reasons = parsed ? [...parsed.reasons] : ['client-resource-malformed'];
    if (!frozenBindingValid && !reasons.includes('expected-module-digest-not-bound-to-frozen-package')) {
      reasons.push('expected-module-digest-not-bound-to-frozen-package');
    }
    return {
      url: resource?.url ?? null,
      status: resource?.status ?? null,
      mimeType: resource?.mimeType ?? null,
      verified: frozenBindingValid && Boolean(parsed?.verified),
      reasons,
      targetIndex: parsed?.targetIndex ?? null,
      moduleCount: parsed?.moduleCount ?? null,
      actualResponseBytes: parsed?.actualResponseBytes ?? resource?.bytes ?? null,
      actualResponseSha256: parsed?.actualResponseSha256 ?? resource?.sha256 ?? null,
      expectedModuleSha256: parsed?.expectedModuleSha256 ?? null,
      moduleRegistrations: parsed?.moduleRegistrations || [],
    };
  });
  const matches = inspected.map((x, i) => (x.verified ? i : -1)).filter((i) => i >= 0);
  const selected = frozenBindingValid && resources.length === 1 && matches.length === 1 ? matches[0] : -1;
  const reasons = selected >= 0 ? []
    : matches.length === 0 ? ['client-module-not-verified'] : ['client-module-not-verified-uniquely'];
  if (selected < 0) {
    if (matches.length > 1 || (matches.length >= 1 && resources.length > 1)) {
      diagnosticReasons.push('client-module-match-not-unique');
    }
    inspected.forEach((x, i) => {
      for (const reason of x.reasons) diagnosticReasons.push(`resource[${i}]:${reason}`);
    });
  }
  return {
    matched: selected >= 0 ? resources[selected] : null,
    audit: {
      verified: selected >= 0,
      verifiedModuleCount: matches.length,
      observedResourceCount: resources.length,
      selectedModuleIndex: selected >= 0 ? selected : null,
      resources: inspected,
      reasons,
      diagnosticReasons: [...new Set(diagnosticReasons)],
    },
  };
}

function findVerifiedNotifierClientResource(clientResources, expectedRawBuffer, expectedModuleSha256) {
  return inspectNotifierClientResources(clientResources, expectedRawBuffer, expectedModuleSha256).matched;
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
  let inFlightResourceBodies = 0;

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
        inFlightResourceBodies += 1;
        void send('Network.getResponseBody', { requestId })
          .then((res) => {
            const buf = res.base64Encoded ? Buffer.from(res.body || '', 'base64') : Buffer.from(res.body || '', 'utf8');
            clientResources.push({
              ...meta,
              bytes: buf.length,
              sha256: sha256Buffer(buf),
              bodyBase64: buf.toString('base64'),
            });
          })
          .catch(() => {
            clientResources.push({ ...meta, bytes: null, sha256: null, bodyError: true });
          })
          .finally(() => {
            inFlightResourceBodies -= 1;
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
    hasPendingResourceBodies: () => pendingResourceBodies.size > 0 || inFlightResourceBodies > 0,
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
  prepareClientModuleSource,
  verifyPluginClientResponse,
  findVerifiedNotifierClientResource,
  inspectNotifierClientResources,
};
