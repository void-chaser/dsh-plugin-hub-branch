'use strict';

// Tracks the response lifecycle, not incoming-message EOF: a fully received request
// closes normally before the scripted response delay and is NOT a client disconnect.
function attachResponseLifecycle(req, res, options = {}) {
  const now = typeof options.now === 'function' ? options.now : Date.now;
  let clientClosedAtMs = null;
  let requestEnded = req.readableEnded === true || req.complete === true;
  let responseFinished = false;

  const noteEarlyClose = () => {
    if (!responseFinished && !res.writableEnded && clientClosedAtMs === null) {
      clientClosedAtMs = now();
    }
  };
  const onRequestEnd = () => { requestEnded = true; };
  const onRequestAborted = () => { if (!requestEnded) noteEarlyClose(); };
  const onResponseFinish = () => { responseFinished = true; };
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

module.exports = { attachResponseLifecycle };
