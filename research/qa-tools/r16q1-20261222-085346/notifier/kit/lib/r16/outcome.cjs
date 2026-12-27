'use strict';
const STATUS = Object.freeze({ PASS: 'PASS', FAIL: 'FAIL', BLOCKED: 'BLOCKED' });
const EXIT = Object.freeze({ PASS: 0, FAIL: 1, BLOCKED: 2, ISOLATION: 3, USAGE: 4 });
const CATEGORY = Object.freeze({
  PRODUCT: 'PRODUCT_FAILURE',
  INSUFFICIENT: 'EVIDENCE_INSUFFICIENT',
  INTEGRITY: 'EVIDENCE_INTEGRITY',
  TOOL: 'TOOL_ERROR',
  ISOLATION: 'ISOLATION_NOT_ADMITTED',
  USAGE: 'USAGE',
});

function result(status, code, detail = {}) {
  if (!Object.values(STATUS).includes(status)) throw new Error('unknown verdict');
  if (typeof code !== 'string' || !code) throw new Error('verdict code required');
  return Object.freeze({ status, code, ...detail });
}
const pass = (code, detail = {}) => result(STATUS.PASS, code, detail);
const fail = (code, detail = {}) => result(STATUS.FAIL, code, detail);
const blocked = (code, detail = {}) => result(STATUS.BLOCKED, code, detail);

function aggregate(verdicts) {
  if (!Array.isArray(verdicts) || verdicts.length === 0) return blocked('NO_VERDICTS');
  const counts = { PASS: 0, FAIL: 0, BLOCKED: 0 };
  const blocking = [];
  for (const v of verdicts) {
    if (!v || !Object.values(STATUS).includes(v.status)) return blocked('MALFORMED_INNER_VERDICT');
    counts[v.status]++;
    if (v.status === STATUS.BLOCKED) blocking.push(v.code);
  }
  if (counts.FAIL > 0) return result(STATUS.FAIL, 'PRODUCT_ASSERTION_FAILED', { counts, blockedCodes: blocking });
  if (counts.BLOCKED > 0) return result(STATUS.BLOCKED, 'EVIDENCE_OR_PRECONDITION_BLOCKED', { counts, blockedCodes: blocking });
  return result(STATUS.PASS, 'ALL_CHECKS_PASSED', { counts });
}

function exitFor(v) {
  if (!v || !Object.values(STATUS).includes(v.status)) return EXIT.TOOL;
  if (v.status === STATUS.PASS) return EXIT.PASS;
  if (v.status === STATUS.FAIL) return EXIT.FAIL;
  if (v.code === 'ISOLATION_NOT_ADMITTED') return EXIT.ISOLATION;
  return v.code === 'USAGE' ? EXIT.USAGE : EXIT.BLOCKED;
}

module.exports = { STATUS, EXIT, CATEGORY, result, pass, fail, blocked, aggregate, exitFor };
