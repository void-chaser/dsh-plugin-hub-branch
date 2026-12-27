'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const S = require('./support.cjs');
const V = require(path.join(S.KIT, 'lib/r16/verify.cjs'));
const root = path.resolve(__dirname, '../evidence/independent-tests-r2');
fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root, { recursive: true });
const rows = [];
function get(events, type, testId, nth = 0) { const a = events.filter((x) => x[0] === type && x[1].testId === testId); if (!a[nth]) throw new Error(`missing ${type} ${testId} ${nth}`); return a[nth][1]; }
function remove(events, type, testId, nth = 0) { const idx = events.findIndex((x) => x[0] === type && x[1].testId === testId); if (idx < 0) throw new Error('missing removal'); events.splice(idx, 1); }
function run(id, family, mutate, check, options = {}) {
  const keyset = S.keys(), events = S.fixtureEvents(keyset);
  let result, error = null;
  try { if (mutate) mutate(events, keyset); S.writeBundle(path.join(root, id), events, { observer: keyset.observer, kind: events[0][1].kind, ...options }); result = V.verifyBundle(path.join(root, id), { trust: keyset.trust }); check(result, events); }
  catch (e) { error = e; }
  const overall = result && result.overall;
  rows.push({ id, family, expected: check.toString().slice(0, 260), observed: error ? { harnessError: error.stack } : { overall, results: result.results, counts: result.counts, reportedSummary: result.reportedSummary } });
  if (error) { console.error('FAIL', id, error.stack || error); process.exitCode = 1; } else console.log('ok  ', id, overall && overall.status, overall && overall.code, result.results.map((r) => r.id + ':' + r.status + ':' + r.code).join(' '));
}
const partialBundle = (r) => { assert.equal(r.overall.status, 'BLOCKED'); assert.equal(r.overall.code, 'EVIDENCE_OR_PRECONDITION_BLOCKED'); for (const x of r.results) { if (V.SUPPORTED.includes(x.id)) assert.equal(x.status, 'PASS', x.id + ' ' + x.code); else { assert.equal(x.status, 'BLOCKED'); assert.equal(x.code, 'CHECK_NOT_IMPLEMENTED_IN_V2'); } } assert.equal(r.counts.PASS, 8); assert.equal(r.counts.BLOCKED, 8); };
const notPass = (r, status = 'FAIL') => { assert.notEqual(r.overall.status, 'PASS'); if (status) assert.equal(r.overall.status, status); };
const res = (r, id) => { const x = r.results.find((z) => z.id === id); assert.ok(x, id); return x; };
const nonPass = (r, id, status) => { const x = res(r, id); assert.notEqual(x.status, 'PASS', id + ' unexpectedly PASS'); if (status) assert.equal(x.status, status, id + ': expected ' + status); };
const live = (events) => { events[0][1].kind = 'live'; };

run('T00-fixture-pass-is-not-acceptance', 'positive', null, (r) => { assert.equal(r.overall.status, 'BLOCKED'); assert.equal(r.overall.code, 'FIXTURE_BUNDLE_NOT_PRODUCT_ACCEPTANCE'); assert.equal(r.overall.fixtureChecksPassed, true); for (const x of r.results) assert.equal(x.status, V.SUPPORTED.includes(x.id) ? 'PASS' : 'BLOCKED', x.id + ' ' + x.code); assert.equal(r.reportedSummary, 'absent'); });
run('T01-live-synthetic-positive-control-partial-only', 'positive', (e) => live(e), (r) => { partialBundle(r); assert.equal(r.reportedSummary, 'absent'); });
run('T02-reported-absent-does-not-block', 'positive', (e) => live(e), (r) => { partialBundle(r); assert.equal(r.reportedSummary, 'absent'); });
// Fill reported after first recomputation: recomputation equality is checked against the derived claims, never used as an input.
{
  const keyset = S.keys(), events = S.fixtureEvents(keyset); live(events); const dir = path.join(root, 'T02b-reported-matches-recomputation-not-input'); S.writeBundle(dir, events, { observer: keyset.observer, kind: 'live' }); const first = V.verifyBundle(dir, { trust: keyset.trust }); partialBundle(first); fs.writeFileSync(path.join(dir, 'reported.json'), S.ca(first.recomputed)); const again = V.verifyBundle(dir, { trust: keyset.trust }); partialBundle(again); assert.equal(again.reportedSummary, 'matches-recomputation');
}
// Preconditions, provenance and cryptography.
run('T10-untrusted-ledger-key', 'precondition', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); assert.match(r.overall.code, /^LEDGER_CHECKPOINT_INVALID/); }, { observer: S.keys().observer });
run('T11-ledger-payload-edited', 'precondition', (e) => { live(e); }, (r) => { notPass(r, 'BLOCKED'); assert.match(r.overall.code, /LEDGER/); }, { rawMutator: (s) => s.replace('"title":"Seed-0"', '"title":"TAMPERED"') });
run('T12-grant-tampered', 'precondition', (e) => { live(e); e.find((x) => x[0] === 'gate.permit')[1].actionId = 'other-action'; }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'PRECONDITION_EVIDENCE_INVALID'); });
run('T13-isolation-not-attested', 'precondition', (e) => { live(e); remove(e, 'isolation.attestation', undefined); }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'PRECONDITION_EVIDENCE_INVALID'); });
run('T14-action-before-permit', 'precondition', (e) => { live(e); const i = e.findIndex((x) => x[0] === 'gate.permit'), a = e.findIndex((x) => x[0] === 'run.action'); [e[i], e[a]] = [e[a], e[i]]; }, (r) => { notPass(r, 'BLOCKED'); });
run('T15-injected-fault-without-raw-fault-log', 'precondition/business', (e) => { live(e); for (let i = e.length - 1; i >= 0; i--) if (e[i][0] === 'fault.intercept' && e[i][1].testId === 'B3-03a') e.splice(i, 1); }, (r) => { nonPass(r, 'B3-03a'); assert.equal(res(r, 'B3-03a').code, 'FAULT_INJECTION_RAW_LOG_MISSING'); });
// Operation and real-UI/API history.
run('T20-history-target-missing', 'operation', (e) => { live(e); get(e, 'browser.sse', 'HIST-01').data.kind = 'other'; }, (r) => { nonPass(r, 'HIST-01'); });
run('T21-history-silent-notification-wrong', 'operation', (e) => { live(e); get(e, 'browser.notification', 'HIST-01').silent = false; }, (r) => { nonPass(r, 'HIST-01'); });
run('T22-history-ui-auto-not-top-target', 'operation', (e) => { live(e); get(e, 'browser.historyView', 'HIST-01', 0).cards.unshift({ title: 'Fake', message: '', channels: [] }); }, (r) => { nonPass(r, 'HIST-01'); });
run('T23-history-ui-manual-missing', 'operation', (e) => { live(e); remove(e, 'browser.historyView', 'HIST-01'); }, (r) => { nonPass(r, 'HIST-01'); });
run('T24-history-server-unrelated-extra', 'business', (e) => { live(e); const h = get(e, 'server.history', 'HIST-03', 1); h.records.push(S.record(h.atMs, 'unrelated', [])); }, (r) => { nonPass(r, 'HIST-03'); });
run('T25-history-missing-slow-delivery-proof', 'business', (e) => { live(e); remove(e, 'receiver.event', 'HIST-02'); }, (r) => { nonPass(r, 'HIST-02'); });
run('T26-history-timeout-wrong-cause', 'business', (e) => { live(e); const r = get(e, 'server.history', 'HIST-04', 1).records.at(-1); r.channels.find((c) => c.channelId === 'webhook:wh-to').reason = 'HTTP 500'; }, (r) => { nonPass(r, 'HIST-04', 'FAIL'); assert.equal(res(r, 'HIST-04').code, 'TIMEOUT_REASON_NOT_RECORDED'); });
run('T27-history-failed-must-not-claim-sse', 'business', (e) => { live(e); e.find((x) => x[0] === 'browser.sse' && x[1].testId === 'HIST-01')[1].testId = 'HIST-02'; }, (r) => { nonPass(r, 'HIST-02'); });
// Two-operation ordering and in-flight refresh.
run('T30-B3-gap-too-short-for-coalescing', 'ordering', (e) => { live(e); const a = e.filter((x) => x[0] === 'run.action' && x[1].testId === 'B3-01'); a[1][1].atMs = a[0][1].atMs + 1000; }, (r) => { nonPass(r, 'B3-01'); });
run('T31-B3-first-result-not-settled', 'ordering', (e) => { live(e); const final = get(e, 'server.history', 'B3-01', 1); final.records.find((x) => x.title === 'B3-01-first').channels[0].status = 'failed'; }, (r) => { nonPass(r, 'B3-01'); });
run('T32-B3-second-result-ok-instead-failed', 'ordering', (e) => { live(e); const final = get(e, 'server.history', 'B3-01', 1); final.records.find((x) => x.title === 'B3-01-second').channels[0].status = 'ok'; }, (r) => { nonPass(r, 'B3-01'); });
run('T33-B3-bypass-prefetch-absent', 'ordering', (e) => { live(e); for (let i = e.length - 1; i >= 0; i--) if (e[i][1].testId === 'B3-02' && e[i][1].role === 'bypass') e.splice(i, 1); }, (r) => { nonPass(r, 'B3-02'); });
run('T34-B3-bypass-refresh-too-late', 'ordering', (e) => { live(e); const f = e.find((x) => x[0] === 'browser.fetch' && x[1].testId === 'B3-02' && x[1].role === 'bypass'); f[1].endMs = f[1].startMs + 7000; }, (r) => { nonPass(r, 'B3-02'); });
run('T35-B3-receiver-overlap-not-proven', 'ordering', (e) => { live(e); const rs = e.filter((x) => x[0] === 'receiver.event' && x[1].testId === 'B3-01' && x[1].event.kind === 'responded'); rs[0][1].event.respondedAtMs = rs[0][1].event.arrivedAtMs + 5; }, (r) => { nonPass(r, 'B3-01'); });
run('T40-fault-release-without-failed-intercept', 'fault', (e) => { live(e); const i = e.findIndex((x) => x[0] === 'fault.intercept' && x[1].testId === 'B3-03b' && x[1].action === 'fail'); e[i][1].action = 'continue-bypass'; }, (r) => { nonPass(r, 'B3-03b', 'BLOCKED'); });
run('T41-fault-release-before-failure', 'fault', (e) => { live(e); const fs = e.filter((x) => x[0] === 'fault.intercept' && x[1].testId === 'B3-03b'); fs.at(-1)[1].atMs = fs[0][1].atMs - 1; }, (r) => { nonPass(r, 'B3-03b'); });
run('T42-fault-only-one-injected-when-two-required', 'fault', (e) => { live(e); const fs = e.filter((x) => x[0] === 'fault.intercept' && x[1].testId === 'B3-03b'); fs[1][1].action = 'continue-bypass'; }, (r) => { nonPass(r, 'B3-03b'); });
run('T43-cleanup-empty-is-not-pass', 'cleanup', (e) => { live(e); const c = e.find((x) => x[0] === 'runtime.cleanup')[1]; c.processes = []; c.ports = []; }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'CLEANUP_DID_NOT_PROVE_ANY_PROCESS_OR_PORT'); });
run('T44-cleanup-leftover-process', 'cleanup', (e) => { live(e); e.find((x) => x[0] === 'runtime.cleanup')[1].processes[0].aliveAfter = true; }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'CLEANUP_PROCESS_LEFT_ALIVE_OR_MALFORMED'); });
run('T45-cleanup-leftover-port', 'cleanup', (e) => { live(e); e.find((x) => x[0] === 'runtime.cleanup')[1].ports[0].listeningAfter = true; }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'CLEANUP_PORT_LEFT_LISTENING_OR_MALFORMED'); });
// Screenshot actual bytes, not file existence or self-reported MIME.
run('T50-blank-screenshot-real-pixels', 'artifacts', (e) => live(e), (r) => { notPass(r, 'FAIL'); assert.match(r.overall.code, /^SCREENSHOT_BLANK_OR_TOO_SMALL:HIST-01-auto$/); }, { pngOptions: { 'HIST-01-auto': { blank: true } } });
run('T51-fake-png-extension', 'artifacts', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); assert.match(r.overall.code, /IMAGE|SCREENSHOT|PNG/); }, { pngMutator: (id, b) => id === 'HIST-01-auto' ? Buffer.from('not a png; old kit accepted this as evidence') : b });
run('T52-truncated-png', 'artifacts', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); assert.match(r.overall.code, /IMAGE|SCREENSHOT|PNG/); }, { pngMutator: (id, b) => id === 'HIST-01-auto' ? b.subarray(0, b.length - 9) : b });
run('T53-corrupted-png-crc', 'artifacts', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); assert.match(r.overall.code, /IMAGE|SCREENSHOT|PNG/); }, { pngMutator: (id, b) => { if (id !== 'HIST-01-auto') return b; const c = Buffer.from(b); c[c.length - 20] ^= 0x01; return c; } });
run('T54-bad-screenshot-missing-file', 'artifacts', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); }, { deleteArtifact: 'HIST-01-auto' });
// reported.json is an assertion about evidence, never evidence itself.
run('T60-reported-overall-mismatch', 'summary', (e) => live(e), (r) => { notPass(r, 'BLOCKED'); assert.equal(r.overall.code, 'REPORTED_SUMMARY_MISMATCH'); }, { reported: { schema: 'r16q1-recomputed-verdict/v2', overall: { status: 'FAIL', code: 'NOPE' }, results: [] } });
run('T61-failed-business-not-masked-by-unimplemented-checks', 'summary', (e) => { live(e); get(e, 'browser.notification', 'HIST-01').silent = false; }, (r) => { notPass(r, 'FAIL'); assert.equal(res(r, 'HIST-01').status, 'FAIL'); assert.equal(r.reportedSummary, 'absent'); });
// Cross-check no evidence is treated as a pass.
run('T70-missing-all-business-evidence', 'absence', (e) => { live(e); const keep = e.filter((x) => !(/^(HIST|B3)-/.test(x[1].testId || ''))); e.splice(0, e.length, ...keep); }, (r) => { notPass(r, 'BLOCKED'); assert.equal(r.counts.PASS, 0); });
fs.writeFileSync(path.join(root, 'summary.json'), JSON.stringify({ generatedAt: new Date().toISOString(), oracle: 'tests/support.cjs (independent key/sign/PNG/event construction)', rows }, null, 2));
console.log('completed', rows.length, 'cases; failures', rows.filter((r) => r.observed.harnessError).length);
