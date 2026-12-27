'use strict';
const fs = require('node:fs');
const path = require('node:path');
const C = require('../constants.cjs');
const { canonical, digest, isDigest } = require('./canonical.cjs');
const O = require('./outcome.cjs');
const { readLedgerFile, verifyLedger } = require('./ledger.cjs');
const { DOMAINS, verify, keyFor } = require('./trust.cjs');
const { inspectProbe, verifyAttestation } = require('./gate.cjs');
const { decodePng, pixelVariety } = require('./png.cjs');

const BUNDLE_SCHEMA = 'r16q1-evidence-bundle/v2';
const VERIFIER_VERSION = '2.0.0';
const HIST_IDS = ['HIST-01', 'HIST-02', 'HIST-03', 'HIST-04'];
const B3_IDS = ['B3-01', 'B3-02', 'B3-03a', 'B3-03b'];
const SUPPORTED = [...HIST_IDS, ...B3_IDS];
const EXPECTED_SHOTS = new Map([
  ['HIST-01', 'HIST-01-auto'], ['B3-01', 'B3-01-auto'], ['B3-02', 'B3-02-auto'],
  ['B3-03a', 'B3-03a-auto'], ['B3-03b', 'B3-03b-auto'],
]);
const TYPES = new Set(['run.declaration', 'isolation.probe', 'isolation.attestation', 'gate.permit', 'run.action',
  'server.history', 'browser.fetch', 'browser.sse', 'browser.notification', 'browser.historyView',
  'browser.quietWindow', 'receiver.event', 'fault.intercept', 'artifact.screenshot', 'runtime.cleanup', 'process.exit', 'attestation.checkpoint']);
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => plain(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const B = (code, detail = {}) => O.blocked(code, detail);
const F = (code, detail = {}) => O.fail(code, detail);
const P = (code, detail = {}) => O.pass(code, detail);
const has = (detail, key, type) => detail[key] !== undefined && (type ? typeof detail[key] === type : true);

function validateRun(events) {
  const decl = events.filter((e) => e.type === 'run.declaration');
  if (decl.length !== 1 || decl[0].seq !== 0) return { ok: false, code: 'RUN_DECLARATION_MISSING_OR_DISPLACED' };
  const run = decl[0].payload;
  if (!exact(run, ['schema', 'runId', 'kind', 'candidate', 'executionNonce', 'createdAt', 'producer']) || run.schema !== BUNDLE_SCHEMA) return { ok: false, code: 'RUN_DECLARATION_SHAPE' };
  if (typeof run.executionNonce !== 'string' || run.executionNonce.length < 16) return { ok: false, code: 'RUN_NONCE_INVALID' };
  if (!['live', 'fixture'].includes(run.kind)) return { ok: false, code: 'RUN_KIND_INVALID' };
  if (!exact(run.producer, ['name', 'version']) || run.producer.name !== 'r16-notifier-evidence' || run.producer.version !== VERIFIER_VERSION) return { ok: false, code: 'PRODUCER_NOT_EXPECTED_V2' };
  const c = run.candidate;
  if (!exact(c, ['package', 'version', 'tgzSha256', 'dshVersion']) || c.package !== '@wingsky-1/dsh-notifier' || c.version !== '0.2.13' || c.tgzSha256 !== C.EXPECTED_TGZ_SHA256 || c.dshVersion !== C.EXPECTED_DSH_VERSION) return { ok: false, code: 'CANDIDATE_BINDING_MISMATCH' };
  if (!Number.isFinite(Date.parse(run.createdAt))) return { ok: false, code: 'RUN_TIME_INVALID' };
  const unknown = events.filter((e) => !TYPES.has(e.type));
  if (unknown.length) return { ok: false, code: 'UNKNOWN_EVENT_TYPES: ' + [...new Set(unknown.map((e) => e.type))].join(',') };
  return { ok: true, run };
}

function validateActions(events, trust, run) {
  const probes = events.filter((e) => e.type === 'isolation.probe');
  const attests = events.filter((e) => e.type === 'isolation.attestation');
  const permits = events.filter((e) => e.type === 'gate.permit');
  const actions = events.filter((e) => e.type === 'run.action');
  if (!trust) return { ok: false, code: 'TRUST_ROOT_NOT_SUPPLIED' };
  if (actions.length === 0) return { ok: false, code: 'NO_GATED_ACTIONS_RECORDED' };
  if (probes.length !== 1 || !exact(probes[0].payload, ['probe'])) return { ok: false, code: 'ISOLATION_PROBE_COUNT_OR_SHAPE' };
  if (attests.length !== 1 || !exact(attests[0].payload, ['attestation'])) return { ok: false, code: 'ISOLATION_ATTESTATION_COUNT_OR_SHAPE' };
  const probe = probes[0].payload.probe;
  const attestation = attests[0].payload.attestation;
  const rawFallback = inspectProbe(probe);
  if (!rawFallback.ok) return { ok: false, code: 'ISOLATION_RAW_POLICY: ' + rawFallback.code };
  const usedPermits = new Set();
  const ids = new Set();
  for (const e of actions) {
    if (!exact(e.payload, ['actionId', 'kind', 'target', 'testId', 'atMs', 'completedAtMs', 'terminal'])) return { ok: false, code: `ACTION_SHAPE_AT_${e.seq}` };
    const a = e.payload;
    if (!/^[A-Za-z0-9._-]{3,80}$/.test(a.actionId) || ids.has(a.actionId) || !C.REQUIRED_ITEMS.includes(a.testId) || a.kind !== 'ui-click' || typeof a.target !== 'string' || a.target.length < 2) return { ok: false, code: `ACTION_IDENTITY_AT_${e.seq}` };
    ids.add(a.actionId);
    const matches = permits.filter((p) => plain(p.payload) && p.payload.actionId === a.actionId);
    if (matches.length !== 1) return { ok: false, code: `ACTION_PERMIT_MISSING_OR_DUPLICATE:${a.actionId}` };
    const pe = matches[0];
    if (pe.seq >= e.seq) return { ok: false, code: `ACTION_PERMIT_AFTER_DISPATCH:${a.actionId}` };
    const g = pe.payload;
    const gKeys = 'actionFingerprint,actionId,environmentId,expiresAt,grantId,issuedAt,keyId,nonce,probeDigest,runId,schema,signature,singleUse';
    if (!exact(g, gKeys.split(',')) || g.schema !== 'r16q1-action-grant/v2' || g.singleUse !== true) return { ok: false, code: `ACTION_GRANT_SHAPE:${a.actionId}` };
    const { keyId, signature, ...body } = g;
    const pem = keyFor(trust, 'isolation', g.keyId);
    if (!pem || !verify(DOMAINS.ACTION, body, signature, pem)) return { ok: false, code: `ACTION_GRANT_SIGNATURE:${a.actionId}` };
    const expectedDescriptor = { actionId: a.actionId, kind: a.kind, target: a.target, testId: a.testId };
    if (g.actionFingerprint !== digest(expectedDescriptor) || g.runId !== run.runId || g.nonce !== run.executionNonce || g.environmentId !== probe.environmentId || g.probeDigest !== attestation.probeDigest) return { ok: false, code: `ACTION_GRANT_BINDING:${a.actionId}` };
    if (!isDigest(g.probeDigest) || typeof g.grantId !== 'string' || !g.grantId) return { ok: false, code: `ACTION_GRANT_IDENTITY:${a.actionId}` };
    if (![a.atMs, a.completedAtMs, g.issuedAt, g.expiresAt].every(Number.isFinite) || a.completedAtMs < a.atMs || g.expiresAt <= g.issuedAt || g.expiresAt - g.issuedAt > 30000) return { ok: false, code: `ACTION_GRANT_OR_ACTION_TIME:${a.actionId}` };
    const env = verifyAttestation(probe, attestation, trust, { nowMs: g.issuedAt, nonce: g.nonce });
    if (!env.ok) return { ok: false, code: `ACTION_ISOLATION_NOT_ADMITTED:${a.actionId}:${env.code}` };
    if (a.atMs < g.issuedAt || a.atMs >= g.expiresAt) return { ok: false, code: `ACTION_OUTSIDE_GRANT_WINDOW:${a.actionId}` };
    if (a.terminal !== 'completed') return { ok: false, code: `ACTION_NOT_CONFIRMED_COMPLETED:${a.actionId}` };
    usedPermits.add(pe.seq);
  }
  if (permits.some((p) => !usedPermits.has(p.seq))) return { ok: false, code: 'ORPHAN_ACTION_PERMIT' };
  return { ok: true, probe, attestation, actions: actions.map((e) => e.payload) };
}

function validateRawRecord(r) {
  if (!plain(r) || !Number.isFinite(r.ts) || typeof r.kind !== 'string' || !r.kind || typeof r.title !== 'string' || typeof r.message !== 'string' || !Array.isArray(r.channels)) return false;
  const seen = new Set();
  for (const ch of r.channels) {
    if (!plain(ch) || typeof ch.channelId !== 'string' || !ch.channelId || seen.has(ch.channelId) || typeof ch.status !== 'string' || !(typeof ch.reason === 'string' || ch.reason === null || ch.reason === undefined)) return false;
    seen.add(ch.channelId);
  }
  return true;
}

function validateFetch(f) {
  if (!plain(f) || !['page', 'bypass'].includes(f.role) || !['GET', 'POST', 'PUT', 'DELETE'].includes(f.method) || typeof f.pathname !== 'string' || !f.pathname.startsWith('/') || !Number.isFinite(f.startMs) || !Number.isFinite(f.endMs) || f.endMs < f.startMs) return false;
  if (f.status !== null && !(Number.isInteger(f.status) && f.status >= 100 && f.status <= 599)) return false;
  if (f.error !== null && typeof f.error !== 'string') return false;
  if (f.status === null && f.error === null) return false;
  if (f.recordsSnapshot !== undefined && (!Array.isArray(f.recordsSnapshot) || !f.recordsSnapshot.every(validateRawRecord))) return false;
  return true;
}

function receiverSummary(events, testId) {
  const raw = events.filter((e) => e.type === 'receiver.event' && e.payload.testId === testId).map((e) => e.payload);
  if (raw.some((e) => !exact(e, ['testId', 'event']) || !plain(e.event))) return { ok: false, code: 'RECEIVER_ENVELOPE_SHAPE' };
  const records = raw.map((e) => e.event);
  const seqs = new Set();
  let prior = -Infinity;
  for (const r of records) {
    if (!plain(r) || !Number.isInteger(r.seq) || r.seq <= 0 || seqs.has(r.seq) || r.seq <= prior) return { ok: false, code: 'RECEIVER_SEQUENCE_NON_MONOTONIC' };
    seqs.add(r.seq); prior = r.seq;
  }
  const received = records.filter((r) => r.kind === 'received');
  const terminals = records.filter((r) => r.kind === 'responded' || r.kind === 'client-closed-before-response');
  const other = records.filter((r) => !['received', 'responded', 'client-closed-before-response', 'listening'].includes(r.kind));
  if (other.length) return { ok: false, code: 'RECEIVER_UNKNOWN_EVENT' };
  const pairs = [];
  const used = new Set();
  for (const r of received) {
    if (!Number.isFinite(r.arrivedAtMs) || r.method !== 'POST' || typeof r.url !== 'string' || !r.url.startsWith('/')) return { ok: false, code: 'RECEIVER_RECEIVED_SHAPE' };
    const ts = terminals.filter((t) => t.arrivedAtMs === r.arrivedAtMs);
    if (ts.length !== 1 || used.has(ts[0].seq)) return { ok: false, code: 'RECEIVER_TERMINAL_NOT_ONE_TO_ONE' };
    used.add(ts[0].seq);
    const t = ts[0];
    if (r.seq >= t.seq) return { ok: false, code: 'RECEIVER_TERMINAL_BEFORE_RECEIPT' };
    if (t.kind === 'responded') {
      if (!Number.isInteger(t.status) || t.status < 100 || t.status > 599 || !Number.isFinite(t.respondedAtMs) || t.respondedAtMs < r.arrivedAtMs || t.elapsedMs !== t.respondedAtMs - r.arrivedAtMs) return { ok: false, code: 'RECEIVER_RESPONSE_TIME_OR_STATUS' };
      pairs.push({ arrival: r.arrivedAtMs, terminal: 'responded', status: t.status, elapsedMs: t.elapsedMs, terminalAtMs: t.respondedAtMs });
    } else {
      if (!Number.isFinite(t.closedAtMs) || t.closedAtMs < r.arrivedAtMs || t.elapsedMs !== t.closedAtMs - r.arrivedAtMs || !Number.isFinite(t.waitedTotalMs) || t.waitedTotalMs < t.elapsedMs) return { ok: false, code: 'RECEIVER_CLOSE_TIME' };
      pairs.push({ arrival: r.arrivedAtMs, terminal: 'client-closed', elapsedMs: t.elapsedMs, terminalAtMs: t.closedAtMs, waitedTotalMs: t.waitedTotalMs });
    }
  }
  if (used.size !== terminals.length) return { ok: false, code: 'RECEIVER_ORPHAN_TERMINAL' };
  pairs.sort((a, b) => a.arrival - b.arrival);
  return { ok: true, pairs };
}

function historySnapshot(events, testId) {
  const captures = events.filter((e) => e.type === 'server.history' && e.payload.testId === testId).map((e) => e.payload);
  if (captures.some((c) => !exact(c, ['testId', 'captureId', 'purpose', 'atMs', 'source', 'status', 'records']) || !Number.isFinite(c.atMs) || c.source !== 'http-response-body' || !Array.isArray(c.records) || !c.records.every(validateRawRecord))) return { ok: false, code: 'HISTORY_CAPTURE_SHAPE' };
  const base = captures.filter((c) => c.purpose === 'baseline');
  const fin = captures.filter((c) => c.purpose === 'final');
  if (base.length !== 1 || fin.length !== 1 || captures.length !== 2) return { ok: false, code: 'HISTORY_REQUIRES_ONE_BASELINE_AND_FINAL' };
  if (base[0].atMs > fin[0].atMs || base[0].captureId === fin[0].captureId || base[0].status !== 200 || fin[0].status !== 200) return { ok: false, code: 'HISTORY_CAPTURE_TIME_STATUS_OR_ID' };
  for (let i = 0; i < base[0].records.length; i++) {
    if (canonical(base[0].records[i]) !== canonical(fin[0].records[i])) return { ok: false, code: 'HISTORY_BASELINE_NOT_EXACT_PREFIX' };
  }
  const added = fin[0].records.slice(base[0].records.length);
  if (fin[0].records.length === base[0].records.length) return { ok: true, base: base[0], final: fin[0], added };
  if (added.some((r, i) => i > 0 && r.ts < added[i - 1].ts)) return { ok: false, code: 'HISTORY_ADDED_NOT_CHRONOLOGICAL' };
  return { ok: true, base: base[0], final: fin[0], added };
}

function checkView(events, testId, finalCapture, target, expectedStatus) {
  for (const purpose of ['auto', 'manual']) {
    const views = events.filter((e) => e.type === 'browser.historyView' && e.payload.testId === testId && e.payload.purpose === purpose).map((e) => e.payload);
    if (views.length !== 1) return B('HISTORY_VIEW_MISSING_OR_DUPLICATE:' + purpose);
    const v = views[0];
    if (!exact(v, ['testId', 'captureId', 'purpose', 'atMs', 'windowSize', 'cards']) || !Number.isFinite(v.atMs) || v.windowSize !== 10 || !Array.isArray(v.cards)) return B('HISTORY_VIEW_SHAPE:' + purpose);
    if (v.atMs < finalCapture.atMs) return B('HISTORY_VIEW_STALE:' + purpose);
    const expected = finalCapture.records.slice(-10).reverse();
    if (v.cards.length !== expected.length || v.cards.length === 0) return F('HISTORY_VIEW_WINDOW_MISMATCH:' + purpose);
    for (let i = 0; i < expected.length; i++) {
      const card = v.cards[i], rec = expected[i];
      if (!exact(card, ['title', 'message', 'channels']) || !Array.isArray(card.channels)) return B(`HISTORY_VIEW_CARD_SHAPE:${purpose}:${i}`);
      if (card.title !== rec.title || card.message !== rec.message) return F(`HISTORY_VIEW_CARD_CONTENT:${purpose}:${i}`);
      if (card.channels.length !== rec.channels.length) return F(`HISTORY_VIEW_CHANNEL_COUNT:${purpose}:${i}`);
      for (const ch of rec.channels) {
        const row = card.channels.find((r) => plain(r) && r.channelId === ch.channelId);
        if (!row || row.status !== ch.status || canonical(row).length === 0) return F(`HISTORY_VIEW_CHANNEL_STATUS:${purpose}:${i}:${ch.channelId}`);
      }
    }
    const top = v.cards[0];
    if (!top.channels.some((r) => r.channelId === target && r.status === expectedStatus)) return F('TARGET_STATUS_NOT_VISIBLE_IN_HISTORY:' + purpose);
  }
  return P('AUTO_AND_MANUAL_HISTORY_VIEWS_MATCH_RAW_HISTORY');
}

function browserSignals(events, testId, action, quietRequired = true) {
  const fetches = events.filter((e) => e.type === 'browser.fetch' && e.payload.testId === testId).map((e) => e.payload);
  if (fetches.some((f) => !exact(f, ['testId', 'role', 'method', 'pathname', 'startMs', 'endMs', 'status', 'error', ...(Object.hasOwn(f, 'recordsSnapshot') ? ['recordsSnapshot'] : [])]) || !validateFetch(f))) return { ok: false, code: B('BROWSER_FETCH_SHAPE') };
  const posts = fetches.filter((f) => f.role === 'page' && f.method === 'POST' && f.pathname === '/api/dsh-notifier/test');
  if (posts.length !== 1 || posts[0].status !== 200 || posts[0].startMs < action.atMs - 100 || posts[0].endMs > action.completedAtMs + 100) return { ok: false, code: F('TEST_SEND_POST_NOT_CORRELATED_TO_CLICK') };
  const frames = events.filter((e) => e.type === 'browser.sse' && e.payload.testId === testId).map((e) => e.payload);
  if (frames.some((f) => !exact(f, ['testId', 'atMs', 'kind', 'data']) || !Number.isFinite(f.atMs) || f.kind !== 'test' || !plain(f.data))) return { ok: false, code: B('SSE_FRAME_SHAPE') };
  const notifications = events.filter((e) => e.type === 'browser.notification' && e.payload.testId === testId).map((e) => e.payload);
  if (notifications.some((n) => !exact(n, ['testId', 'atMs', 'title', 'body', 'silent']) || !Number.isFinite(n.atMs) || typeof n.title !== 'string' || typeof n.body !== 'string' || typeof n.silent !== 'boolean')) return { ok: false, code: B('NOTIFICATION_SHAPE') };
  if (quietRequired) {
    const wins = events.filter((e) => e.type === 'browser.quietWindow' && e.payload.testId === testId).map((e) => e.payload);
    if (wins.length !== 1 || !exact(wins[0], ['testId', 'openedAt', 'closedAt', 'quietHoldMs']) || !Number.isFinite(wins[0].openedAt) || !Number.isFinite(wins[0].closedAt) || wins[0].closedAt - wins[0].openedAt < wins[0].quietHoldMs || wins[0].quietHoldMs < 5000) return { ok: false, code: B('QUIET_WINDOW_MISSING_OR_SHORT') };
    if (posts.some((p) => p.startMs > wins[0].openedAt && p.endMs < wins[0].closedAt)) return { ok: false, code: F('DUPLICATE_SEND_DURING_QUIET_WINDOW') };
  }
  return { ok: true, frames, notifications, fetches };
}

function verifyHist(events, id) {
  const actions = events.filter((e) => e.type === 'run.action' && e.payload.testId === id).map((e) => e.payload);
  if (actions.length !== 1) return B('HIST_REQUIRES_ONE_CONFIRMED_CLICK');
  const action = actions[0];
  const hist = historySnapshot(events, id);
  if (!hist.ok) return hist.code.startsWith('HISTORY_BASELINE') || hist.code === 'HISTORY_ADDED_NOT_CHRONOLOGICAL' ? F(hist.code) : B(hist.code);
  if (hist.added.length !== 1) return F('EXPECTED_EXACTLY_ONE_NEW_RECORD', { actual: hist.added.length });
  const rec = hist.added[0];
  if (rec.kind !== 'test') return F('NEW_RECORD_KIND_NOT_TEST');
  if (hist.final.atMs < action.completedAtMs) return B('FINAL_CAPTURE_PREDATES_ACTION_COMPLETION');
  const target = { 'HIST-01': 'browser', 'HIST-02': 'webhook:wh-slow', 'HIST-03': 'webhook:wh-fail', 'HIST-04': 'webhook:wh-to' }[id];
  const expectedStatus = id === 'HIST-01' || id === 'HIST-02' ? 'ok' : 'failed';
  const rows = rec.channels.filter((c) => c.channelId === target);
  if (rows.length !== 1) return F('TARGET_CHANNEL_RESULT_MISSING_OR_DUPLICATED');
  const reason = rows[0].reason || '';
  if (rows[0].status !== expectedStatus) return F('TARGET_CHANNEL_STATUS_MISMATCH', { actual: rows[0].status });
  if (expectedStatus === 'ok' && reason !== '') return F('SUCCESS_REASON_NOT_EMPTY');
  if (id === 'HIST-03' && !(reason.includes('500'))) return F('HTTP500_REASON_NOT_RECORDED');
  if (id === 'HIST-04' && !/timeout/i.test(reason)) return F('TIMEOUT_REASON_NOT_RECORDED');
  const view = checkView(events, id, hist.final, target, expectedStatus);
  if (view.status !== 'PASS') return view;
  const sig = browserSignals(events, id, action);
  if (!sig.ok) return sig.code;
  if (id === 'HIST-01') {
    if (sig.frames.length !== 1 || sig.frames[0].atMs < action.atMs || sig.frames[0].atMs > hist.final.atMs || sig.frames[0].data.kind !== 'test') return F('BROWSER_SSE_NOT_EXACTLY_ONE_MATCHING_FRAME');
    if (sig.notifications.length !== 1 || sig.notifications[0].atMs < action.atMs || sig.notifications[0].atMs > hist.final.atMs || sig.notifications[0].silent !== true) return F('BROWSER_NOTIFICATION_NOT_EXACTLY_ONE_SILENT');
    return P('FAST_BROWSER_DELIVERY_VISIBLE_AND_SILENT');
  }
  if (sig.frames.length !== 0 || sig.notifications.length !== 0) return F('WEBHOOK_CASE_EMITTED_BROWSER_TEST_SIGNAL');
  const rx = receiverSummary(events, id);
  if (!rx.ok) return B(rx.code);
  if (rx.pairs.length !== 1) return F('WEBHOOK_CASE_EXPECTS_ONE_RECEIVED_REQUEST');
  const p = rx.pairs[0];
  if (id === 'HIST-02') {
    if (p.terminal !== 'responded' || p.status !== 200 || p.elapsedMs < 1800) return F('SLOW_SUCCESS_NOT_CONFIRMED_AT_RECEIVER');
    return P('SLOW_200_DELIVERY_RECORDED_AS_OK');
  }
  if (id === 'HIST-03') {
    if (p.terminal !== 'responded' || p.status !== 500) return F('HTTP500_NOT_CONFIRMED_AT_RECEIVER');
    return P('HTTP500_DELIVERY_RECORDED_AS_FAILED');
  }
  if (p.terminal !== 'client-closed' || p.elapsedMs < 900 || p.elapsedMs > 3000) return F('TIMEOUT_NOT_CONFIRMED_BY_EARLY_CLIENT_CLOSE');
  return P('CLIENT_TIMEOUT_RECORDED_AS_FAILED_WITHOUT_RESPONSE');
}

function verifyB3(events, id) {
  const actions = events.filter((e) => e.type === 'run.action' && e.payload.testId === id).map((e) => e.payload).sort((a, b) => a.atMs - b.atMs);
  if (actions.length !== 2) return B('B3_REQUIRES_TWO_CONFIRMED_CLICKS');
  if (id === 'B3-01' && Math.abs((actions[1].atMs - actions[0].atMs) - 8000) > 180) return B('B3_01_TRIGGER_SPACING_INVALID');
  if (id === 'B3-02' && Math.abs((actions[1].atMs - actions[0].atMs) - 15000) > 180) return B('B3_02_TRIGGER_SPACING_INVALID');
  const hist = historySnapshot(events, id);
  if (!hist.ok) return hist.code.startsWith('HISTORY_BASELINE') || hist.code === 'HISTORY_ADDED_NOT_CHRONOLOGICAL' ? F(hist.code) : B(hist.code);
  if (hist.added.length !== 2) return F('EXPECTED_EXACTLY_TWO_NEW_RECORDS', { actual: hist.added.length });
  if (hist.final.atMs < actions[1].completedAtMs) return B('FINAL_CAPTURE_PREDATES_SECOND_ACTION');
  const target = 'webhook:wh-b3';
  const expectedReason = [id === 'B3-01' ? [/HTTP\s*500/i] : [/HTTP\s*500/i]];
  if (hist.added.some((r) => r.kind !== 'test')) return F('B3_NEW_RECORD_KIND_NOT_TEST');
  const states = hist.added.map((r) => r.channels.filter((c) => c.channelId === target));
  if (states.some((s) => s.length !== 1)) return F('B3_TARGET_RESULT_MISSING_OR_DUPLICATED');
  if (states[0][0].status !== 'ok' || (states[0][0].reason || '') !== '' || states[1][0].status !== 'failed' || !expectedReason[0].some((re) => re.test(states[1][0].reason || ''))) return F('B3_RECORD_STATUS_OR_REASON_WRONG');
  for (const action of actions) {
    const posts = events.filter((e) => e.type === 'browser.fetch' && e.payload.testId === id).map((e) => e.payload).filter((f) => f.role === 'page' && f.method === 'POST' && f.pathname === '/api/dsh-notifier/test');
    if (posts.length !== 2 || posts.some((f) => !validateFetch(f)) || !posts.some((f) => f.startMs >= action.atMs - 100 && f.startMs <= action.atMs + 300 && f.endMs >= action.atMs && f.status === 200)) return B('B3_POSTS_NOT_ONE_PER_CONFIRMED_CLICK');
  }
  const rx = receiverSummary(events, id);
  if (!rx.ok) return B(rx.code);
  if (rx.pairs.length !== 2 || rx.pairs[0].terminal !== 'responded' || rx.pairs[0].status !== 200 || rx.pairs[1].terminal !== 'responded' || rx.pairs[1].status !== 500) return F('B3_RECEIVER_TWO_RESPONSES_NOT_200_THEN_500');
  if (id === 'B3-01') {
    if (rx.pairs.some((p) => p.elapsedMs < 8900 || p.elapsedMs > 13000)) return F('B3_01_RESPONSE_HOLD_DURATION_WRONG');
    if (!(rx.pairs[0].terminalAtMs > rx.pairs[1].arrival + 500)) return B('B3_01_RAW_EVIDENCE_DOES_NOT_ESTABLISH_OVERLAP');
  } else {
    if (rx.pairs[0].elapsedMs < 15900 || rx.pairs[0].elapsedMs > 19000 || rx.pairs[1].elapsedMs < 1900 || rx.pairs[1].elapsedMs > 5000) return F('B3_02_RESPONSE_HOLD_DURATION_WRONG');
    if (!(rx.pairs[0].terminalAtMs > rx.pairs[1].arrival + 500)) return B('B3_02_RAW_EVIDENCE_DOES_NOT_ESTABLISH_OVERLAP');
    const prefetch = events.filter((e) => e.type === 'browser.fetch' && e.payload.testId === id).map((e) => e.payload).filter((f) => f.role === 'bypass' && f.method === 'GET' && f.pathname === '/api/dsh-notifier/history');
    if (prefetch.length === 0 || prefetch.some((f) => !validateFetch(f) || f.status !== 200 || f.endMs >= rx.pairs[0].terminalAtMs) || !prefetch.some((f) => f.startMs < actions[1].atMs)) return F('B3_02_PREFETCH_NOT_COMPLETED_BEFORE_LATE_RESPONSE');
  }
  const view = checkView(events, id, hist.final, target, 'failed');
  if (view.status !== 'PASS') return view;
  return P(id === 'B3-01' ? 'OVERLAPPING_SUCCESS_AND_500_BOTH_PRESERVED' : 'CROSS_CYCLE_LATE_SUCCESS_DOES_NOT_OVERWRITE_SECOND_FAILURE');
}

function verifyFault(events, id) {
  const actions = events.filter((e) => e.type === 'run.action' && e.payload.testId === id).map((e) => e.payload);
  if (actions.length !== 1) return B('FAULT_CASE_REQUIRES_ONE_CONFIRMED_CLICK');
  const hist = historySnapshot(events, id);
  if (!hist.ok) return hist.code.startsWith('HISTORY_BASELINE') || hist.code === 'HISTORY_ADDED_NOT_CHRONOLOGICAL' ? F(hist.code) : B(hist.code);
  if (hist.added.length !== 1 || hist.final.atMs < actions[0].completedAtMs) return F('FAULT_CASE_EXPECTS_ONE_ARCHIVED_RECORD');
  const rec = hist.added[0];
  const row = rec.channels.find((c) => c.channelId === 'webhook:wh-b3');
  if (!row || row.status !== 'failed' || !/HTTP\s*500/i.test(row.reason || '')) return F('FAULT_CASE_FAILURE_NOT_ARCHIVED_WITH_STATUS_AND_REASON');
  const view = checkView(events, id, hist.final, 'webhook:wh-b3', 'failed');
  if (view.status !== 'PASS') return view;
  const rx = receiverSummary(events, id);
  if (!rx.ok) return B(rx.code);
  if (rx.pairs.length !== 1 || rx.pairs[0].terminal !== 'responded' || rx.pairs[0].status !== 500) return F('FAULT_CASE_RECEIVER_NOT_EXACTLY_ONE_500');
  if (rx.pairs[0].arrival < actions[0].atMs - 100 || rx.pairs[0].arrival > actions[0].completedAtMs + 100) return F('FAULT_CASE_RECEIVER_NOT_CORRELATED_TO_CLICK');
  const fault = events.filter((e) => e.type === 'fault.intercept' && e.payload.testId === id).map((e) => e.payload);
  if (fault.length === 0) return B('FAULT_INJECTION_RAW_LOG_MISSING');
  if (fault.some((f) => !exact(f, ['testId', 'seq', 'atMs', 'role', 'action', 'url']) || !Number.isInteger(f.seq) || !Number.isFinite(f.atMs) || !['page-history-get', 'bypass'].includes(f.role) || typeof f.action !== 'string' || typeof f.url !== 'string')) return B('FAULT_INJECTION_SHAPE');
  if (new Set(fault.map((f) => f.seq)).size !== fault.length) return B('FAULT_INJECTION_DUPLICATE_SEQUENCE');
  const expectedFails = id === 'B3-03a' ? 1 : 2;
  const fails = fault.filter((f) => f.role === 'page-history-get' && f.action === 'fail' && f.url.startsWith('/api/dsh-notifier/history'));
  const recovery = fault.filter((f) => f.role === 'page-history-get' && f.action === 'release-real' && f.url.startsWith('/api/dsh-notifier/history'));
  const bypass = fault.filter((f) => f.role === 'bypass' && f.url.startsWith('/api/dsh-notifier/history'));
  if (fails.length !== expectedFails || recovery.length < 1 || bypass.length < 1) return B('FAULT_INJECTION_NOT_ACTUALLY_EXERCISED_AS_EXPECTED');
  if (recovery.some((r) => !fails.some((f) => f.seq < r.seq && f.atMs <= r.atMs))) return B('FAULT_RECOVERY_PRECEDES_INJECTED_FAILURE');
  const fetches = events.filter((e) => e.type === 'browser.fetch' && e.payload.testId === id).map((e) => e.payload);
  if (!fetches.every(validateFetch)) return B('FAULT_CASE_FETCH_SHAPE');
  const failedReads = fetches.filter((f) => f.role === 'page' && f.method === 'GET' && f.pathname === '/api/dsh-notifier/history' && f.status === null && f.error !== null);
  if (failedReads.length !== expectedFails) return B('PAGE_READ_FAILURES_DO_NOT_MATCH_FAULT_INJECTION');
  const okRead = fetches.filter((f) => f.role === 'page' && f.method === 'GET' && f.pathname === '/api/dsh-notifier/history' && f.status === 200 && Array.isArray(f.recordsSnapshot));
  if (!okRead.some((f) => canonical(f.recordsSnapshot) === canonical(hist.final.records)) || okRead.some((f) => f.recordsSnapshot && !hist.final.records.slice(0, f.recordsSnapshot.length).every((r, i) => canonical(r) === canonical(f.recordsSnapshot[i])))) return F('RECOVERED_HISTORY_READ_DOES_NOT_MATCH_RAW_HISTORY');
  return P('PREFETCH_FAILURE_RECOVERED_AND_FAILED_STATUS_STILL_PRESENTED');
}

function verifyScreenshots(bundleDir, events, actions) {
  const records = events.filter((e) => e.type === 'artifact.screenshot').map((e) => e.payload);
  const byId = new Set();
  const accepted = [];
  for (const a of records) {
    if (!exact(a, ['artifactId', 'testId', 'actionId', 'purpose', 'path', 'sha256', 'bytes']) || typeof a.artifactId !== 'string' || !a.artifactId || byId.has(a.artifactId) || typeof a.path !== 'string' || !a.path.startsWith('artifacts/screenshots/') || !a.path.endsWith('.png') || a.path.includes('..') || a.path.includes('\\') || !isDigest(a.sha256) || !Number.isInteger(a.bytes) || a.bytes <= 0 || a.purpose !== 'acceptance') return B('SCREENSHOT_DECLARATION_SHAPE_OR_DUPLICATE');
    byId.add(a.artifactId);
    const action = actions.find((x) => x.actionId === a.actionId);
    if (!action || action.testId !== a.testId || action.terminal !== 'completed') return B('SCREENSHOT_NOT_BOUND_TO_COMPLETED_ACTION:' + a.artifactId);
    const abs = path.resolve(bundleDir, a.path);
    const root = path.resolve(bundleDir, 'artifacts', 'screenshots') + path.sep;
    if (!abs.startsWith(root)) return B('SCREENSHOT_PATH_OUTSIDE_ROOT');
    let cur = bundleDir;
    for (const seg of a.path.split('/')) {
      cur = path.join(cur, seg);
      try { if (fs.lstatSync(cur).isSymbolicLink()) return B('SCREENSHOT_SYMLINK'); } catch (_e) { return B('SCREENSHOT_MISSING:' + a.artifactId); }
    }
    const st = fs.lstatSync(abs);
    if (!st.isFile() || st.size > 64 * 1024 * 1024) return B('SCREENSHOT_NOT_REGULAR_FILE_OR_TOO_LARGE');
    const buf = fs.readFileSync(abs);
    const png = decodePng(buf);
    if (!png.ok) return B('SCREENSHOT_PNG_INVALID:' + png.code + ':' + a.artifactId);
    const variety = pixelVariety(png);
    if (png.sha256 !== a.sha256 || buf.length !== a.bytes) return B('SCREENSHOT_BYTES_NOT_BOUND:' + a.artifactId);
    if (variety === null) return B('SCREENSHOT_NOT_8BIT_RGB');
    if (png.width < 320 || png.height < 200 || variety < 2) return F('SCREENSHOT_BLANK_OR_TOO_SMALL:' + a.artifactId);
    accepted.push({ artifactId: a.artifactId, testId: a.testId, sha256: a.sha256, width: png.width, height: png.height, variety });
  }
  for (const [testId, artifactId] of EXPECTED_SHOTS) {
    const found = records.filter((a) => a.artifactId === artifactId);
    if (found.length !== 1 || found[0].testId !== testId) return B('REQUIRED_SCREENSHOT_MISSING:' + artifactId);
  }
  return { ok: true, accepted };
}

function verifyCleanup(events) {
  const cs = events.filter((e) => e.type === 'runtime.cleanup').map((e) => e.payload);
  if (cs.length !== 1 || !exact(cs[0], ['cleanupId', 'startedAt', 'completedAt', 'runtimeRootRemoved', 'ports', 'processes', 'errors'])) return B('CLEANUP_EVIDENCE_MISSING_OR_SHAPE');
  const c = cs[0];
  if (typeof c.cleanupId !== 'string' || !c.cleanupId || !Number.isFinite(c.startedAt) || !Number.isFinite(c.completedAt) || c.completedAt < c.startedAt || typeof c.runtimeRootRemoved !== 'boolean' || !Array.isArray(c.ports) || !Array.isArray(c.processes) || !Array.isArray(c.errors)) return B('CLEANUP_FIELDS_INVALID');
  if (c.errors.length > 0 || !c.runtimeRootRemoved) return B('CLEANUP_LEFTOVER_OR_ERROR');
  if (c.processes.length === 0 || c.ports.length === 0) return B('CLEANUP_DID_NOT_PROVE_ANY_PROCESS_OR_PORT');
  for (const p of c.processes) if (!plain(p) || !Number.isInteger(p.pid) || p.pid <= 0 || p.stopped !== true || p.aliveAfter !== false) return B('CLEANUP_PROCESS_LEFT_ALIVE_OR_MALFORMED');
  for (const p of c.ports) if (!plain(p) || !Number.isInteger(p.port) || p.port < 1 || p.port > 65535 || p.listeningAfter !== false) return B('CLEANUP_PORT_LEFT_LISTENING_OR_MALFORMED');
  if (new Set(c.processes.map((p) => p.pid)).size !== c.processes.length || new Set(c.ports.map((p) => p.port)).size !== c.ports.length) return B('CLEANUP_DUPLICATE_PROCESS_OR_PORT');
  return { ok: true, ...P('RUNTIME_AND_PROCESSES_CLEANED') };
}

function expectedClaims(results, overall) {
  return { schema: 'r16q1-recomputed-verdict/v2', verifierVersion: VERIFIER_VERSION, overall, results: results.map((r) => ({ id: r.id, status: r.status, code: r.code })) };
}

function verifyBundle(bundleDir, { trust = null, nowMs = null } = {}) {
  const base = { schema: 'r16q1-verification/v2', verifierVersion: VERIFIER_VERSION, bundle: path.basename(bundleDir), trustScope: trust ? 'pinned-public-keys' : 'absent', evaluationMode: 'unattested' };
  let ledger;
  try {
    const lines = readLedgerFile(path.join(bundleDir, 'ledger.jsonl'));
    ledger = verifyLedger(lines, { runId: JSON.parse(lines[0]).payload?.runId, trust });
  } catch (error) { return { ...base, overall: B('LEDGER_READ_OR_TRUST_ERROR', { reason: error.message }), results: [] }; }
  if (!ledger.ok) return { ...base, overall: B(ledger.code), results: [] };
  const events = ledger.events;
  const runCheck = validateRun(events);
  if (!runCheck.ok) return { ...base, overall: B(runCheck.code), results: [] };
  const run = runCheck.run;
  base.evaluationMode = run.kind === 'fixture' ? 'synthetic-logic-exercise' : 'live-evidence';
  base.runId = run.runId;
  base.candidate = run.candidate;
  const actionCheck = validateActions(events, trust, run);
  const results = [];
  for (const id of C.REQUIRED_ITEMS) {
    if (!SUPPORTED.includes(id)) { results.push({ id, ...B('CHECK_NOT_IMPLEMENTED_IN_V2') }); continue; }
    if (!actionCheck.ok) { results.push({ id, ...B('ACTION_OR_ISOLATION_GATE_EVIDENCE_INVALID', { detail: actionCheck.code }) }); continue; }
    let r;
    if (id.startsWith('HIST-')) r = verifyHist(events, id);
    else if (id === 'B3-03a' || id === 'B3-03b') r = verifyFault(events, id);
    else r = verifyB3(events, id);
    results.push({ id, ...r });
  }
  const shots = actionCheck.ok ? verifyScreenshots(bundleDir, events, actionCheck.actions) : { ok: false, code: actionCheck.code };
  const cleanup = actionCheck.ok ? verifyCleanup(events) : { ok: false, code: actionCheck.code };
  const business = O.aggregate(results);
  let overall = business;
  if (!actionCheck.ok) overall = B('PRECONDITION_EVIDENCE_INVALID', { detail: actionCheck.code });
  else if (business.status === 'FAIL') overall = business;
  else if (!shots.ok) overall = shots.code.startsWith('SCREENSHOT_BLANK') ? F(shots.code) : B(shots.code);
  else if (!cleanup.ok) overall = B(cleanup.code);
  else if (business.status === 'BLOCKED') overall = business;
  else overall = business;
  if (actionCheck.ok && run.kind === 'fixture' && shots.ok && cleanup.ok && business.counts.FAIL === 0
    && results.filter((r) => SUPPORTED.includes(r.id)).every((r) => r.status === 'PASS')) {
    overall = B('FIXTURE_BUNDLE_NOT_PRODUCT_ACCEPTANCE', { fixtureChecksPassed: true, unimplementedChecksRemainBlocked: business.counts.BLOCKED });
  }
  const claims = expectedClaims(results, overall);
  const claimsPath = path.join(bundleDir, 'reported.json');
  let summaryMatch = null;
  try {
    if (fs.existsSync(claimsPath)) {
      if (fs.lstatSync(claimsPath).isSymbolicLink()) throw new Error('reported summary is a symlink');
      const reported = JSON.parse(fs.readFileSync(claimsPath, 'utf8'));
      summaryMatch = canonical(reported) === canonical(claims);
    }
  } catch (error) { summaryMatch = false; }
  if (summaryMatch === false) overall = B('REPORTED_SUMMARY_MISMATCH', { recomputedOverall: overall });
  return { ...base, overall, counts: { ...business.counts, overall: overall.status }, results, derivedEvidence: { actionsChecked: actionCheck.ok, screenshots: shots.ok ? shots.accepted : { code: shots.code }, cleanup }, reportedSummary: summaryMatch === null ? 'absent' : summaryMatch ? 'matches-recomputation' : 'MISMATCH', recomputed: claims };
}

module.exports = { BUNDLE_SCHEMA, VERIFIER_VERSION, SUPPORTED, validateActions, validateRawRecord, receiverSummary, historySnapshot, verifyBundle };
