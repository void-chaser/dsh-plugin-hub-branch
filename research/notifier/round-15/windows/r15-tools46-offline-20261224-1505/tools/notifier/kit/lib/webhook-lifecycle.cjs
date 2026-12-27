'use strict';

// Tracks the response lifecycle, not incoming-message EOF: a fully received request
// closes normally before the scripted response delay and is NOT a client disconnect.
function attachResponseLifecycle(req, res, options = {}) {
  const now = typeof options.now === 'function' ? options.now : Date.now;
  let clientClosedAtMs = null;
  let requestEnded = req.readableEnded === true || req.complete === true;
  let responseFinished = false;
  let responseFinishedAtMs = null;

  const noteEarlyClose = () => {
    if (!responseFinished && !res.writableFinished && clientClosedAtMs === null) {
      clientClosedAtMs = now();
    }
  };
  const onRequestEnd = () => { requestEnded = true; };
  const onRequestAborted = () => { if (!requestEnded) noteEarlyClose(); };
  const onResponseFinish = () => {
    responseFinished = true;
    responseFinishedAtMs = now();
  };
  const onResponseClose = () => {
    if (!responseFinished && !res.writableFinished) noteEarlyClose();
  };

  req.on('end', onRequestEnd);
  req.on('aborted', onRequestAborted);
  res.on('finish', onResponseFinish);
  res.on('close', onResponseClose);

  return {
    get clientClosedAtMs() { return clientClosedAtMs; },
    get requestEnded() { return requestEnded; },
    get responseFinished() { return responseFinished; },
    snapshot() {
      return {
        requestEnded,
        requestComplete: req.complete === true || req.readableEnded === true || requestEnded,
        responseWritableEnded: res.writableEnded === true,
        responseWritableFinished: res.writableFinished === true,
        responseFinished,
        responseFinishedAtMs,
        clientClosedAtMs,
      };
    },
    dispose() {
      req.removeListener('end', onRequestEnd);
      req.removeListener('aborted', onRequestAborted);
      res.removeListener('finish', onResponseFinish);
      res.removeListener('close', onResponseClose);
    },
  };
}

async function completeAndRecordResponse({ res, lifecycle, status, body, url, label, arrivedAtMs, record, now = Date.now, terminalTimeoutMs = 10000 }) {
  let outcome = 'error';
  let onFinish;
  let onClose;
  let onError;
  let timer;
  try {
    outcome = await new Promise((resolve) => {
      let settled = false;
      const settle = (kind) => {
        if (settled) return;
        settled = true;
        resolve(kind);
      };
      onFinish = () => settle('finish');
      onClose = () => settle('close');
      onError = () => settle('error');
      res.once('finish', onFinish);
      res.once('close', onClose);
      res.once('error', onError);
      timer = setTimeout(() => settle('timeout'), terminalTimeoutMs);
      try {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      } catch {
        settle('error');
      }
    });
  } finally {
    clearTimeout(timer);
    res.removeListener('finish', onFinish);
    res.removeListener('close', onClose);
    res.removeListener('error', onError);
  }

  const observedAt = now();
  if (outcome === 'finish' && lifecycle.snapshot().responseFinishedAtMs !== null) {
    const respondedAtMs = lifecycle.snapshot().responseFinishedAtMs;
    record({
      kind: 'responded', url, label, status, arrivedAtMs, respondedAtMs,
      elapsedMs: respondedAtMs - arrivedAtMs,
      terminalEvidence: { ...lifecycle.snapshot(), responseHadEnded: true },
    });
  } else if (lifecycle.clientClosedAtMs !== null) {
    const closedAt = lifecycle.clientClosedAtMs;
    record({
      kind: 'client-closed-before-response', url, label, arrivedAtMs,
      closedAtMs: closedAt, elapsedMs: closedAt - arrivedAtMs,
      waitedTotalMs: observedAt - arrivedAtMs,
      terminalEvidence: { ...lifecycle.snapshot(), responseHadEnded: false },
    });
  } else {
    record({
      kind: 'response-terminal-unobserved', url, label, arrivedAtMs,
      waitedTotalMs: observedAt - arrivedAtMs,
      terminalEvidence: { ...lifecycle.snapshot(), responseHadEnded: false },
    });
  }
}

module.exports = { attachResponseLifecycle, completeAndRecordResponse };
