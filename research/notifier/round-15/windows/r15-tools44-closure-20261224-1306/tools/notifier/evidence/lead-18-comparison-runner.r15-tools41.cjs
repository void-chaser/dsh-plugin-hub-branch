'use strict';
// R15A.4 independently replays the original 18 R15A.2 lead controls against the R15A.4 evaluator.
// R15A.4 supplies the two observations the stricter evaluator now requires of every fixture:
// enabled savedChannels for the target and the added test's title/message in each test SSE frame.
// It does not alter any of the 18 case-specific mutations or the expected PASS/REJECT outcome.
// Runs under restricted `node --permission` (read-only, zero network, zero writes, zero child processes).
// R15-Tools 41.1 compatibility copy: the R15A.2 lead rows below are preserved as historical synthetic controls.
// The newer evaluator requires readback / manual-refresh / receiver-lifecycle evidence that those rows never captured.
// A separate, explicitly marked SYNTHETIC supplement fills only evaluator evidence holes; it is NOT historical telemetry.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const flag of ['fs.write', 'net', 'child', 'worker', 'addons', 'fs.read']) {
  assert.equal(process.permission?.has(flag), false, `Expected ${flag} restricted`);
}

const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..', '..');
const KIT = path.resolve(__dirname, '..', 'kit');
const R12_PATH = path.join(ROOT, 'research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json');

const R = require(path.join(KIT, 'lib/reason-parser.cjs'));
const E = require(path.join(KIT, 'lib/evaluator.cjs'));

const r12 = JSON.parse(fs.readFileSync(R12_PATH, 'utf8'));
const r12Case500 = r12.cases[2];
const r12CaseTo = r12.cases[3];

function makeRec(ts, kind, title, message, channels) {
  return { ts, kind, title, message, channels };
}
function make500() { return { code: 'reasonWebhookHttp', params: { status: 500 }, detail: '{"ok":false,"error":"synthetic-500"}' }; }
function makeTo() { return { code: 'reasonWebhookRequestFailed', detail: 'The operation was aborted due to timeout' }; }

function makeBaseObs() {
  const t0 = 1766390400000;
  const msg = '测试通知：通知链路工作正常（此通知来自测试按钮）';
  const okTxt = '最近投递成功 · 17:06:36';
  const f500Txt = '最近投递失败 · 17:06:47：Webhook 目标返回 HTTP 500';
  const fToTxt = '最近投递失败 · 17:06:51：Webhook 请求失败（网络或超时）';

  const mk = (name, chId, t, clicks, newRecs, whEvs, stEntry, chDom, fetches, arch, vis, opts = {}) => {
    const base = [makeRec(t - 5000, 'done', 'Prev-0', 'PrevMsg-0', [{ channelId: 'browser', status: 'ok' }])];
    const fin = [...base, ...newRecs];
    const bTxt = base.map((r) => R.renderHistoryEntryDomText(r, 'zh'));
    const fTxt = fin.slice(-10).reverse().map((r) => R.renderHistoryEntryDomText(r, 'zh'));
    const lastPost = fetches.filter((f) => f.method === 'POST').at(-1);
    const openAt = (lastPost ? lastPost.endTs : t) + 18000;
    const closeAt = openAt + 5500;
    return {
      name, t0Ms: t, clickRelMs: clicks, targetChannelId: chId, browserRetained: true,
      savedChannels: [{ id: 'browser', type: 'browser', enabled: true }, ...(chId.startsWith('webhook:') ? [{ id: chId.slice('webhook:'.length), type: 'webhook', enabled: true, url: 'http://127.0.0.1:1/synthetic-fixture-only', timeoutSec: opts.timeoutSec ?? 10 }] : [])],
      effectiveTimeoutSec: opts.timeoutSec ?? 10, priorStatusApiLastStatus: 'ok',
      baselineHistory: base, baselineDom: { count: bTxt.length, texts: bTxt },
      serverHistory: fin, finalHistoryCapturedAtMs: closeAt + 400,
      autoDom: { count: fTxt.length, texts: [...fTxt] }, manualDom: { count: fTxt.length, texts: [...fTxt] },
      channelDom: chDom, statusApi: { channels: { [chId]: stEntry } }, tabSwitchTriggeredRefresh: false,
      pageFetchesAtSample: fetches, pageFetchesAfterHold: [...fetches],
      sampleAtMs: openAt, quietHoldMs: 5500, quietWindow: { openedAtMs: openAt, closedAtMs: closeAt, quietHoldMs: 5500 },
      sseFramesAtSample: newRecs.map((r, i) => ({ at: t + (clicks[i] || 0) + 60, kind: 'test', data: { kind: 'test', title: r.title, message: r.message } })),
      notificationsAtSample: newRecs.map((r, i) => ({ at: t + (clicks[i] || 0) + 65, title: r.title, body: r.message, silent: true })),
      archiveObservedRelMs: arch, autoDomVisibleRelMs: vis, webhookEvents: whEvs,
      manualOrRemountBetweenClicks: false, faultInjectionRealBrowser: Boolean(opts.fault),
      responseBodyForged: false, faultIntercepts: opts.intercepts || [],
    };
  };

  const b3aBase = makeRec(t0 + 235000, 'done', 'Prev-0', 'PrevMsg-0', [{ channelId: 'browser', status: 'ok' }]);
  const b3aNew = makeRec(t0 + 240050, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'failed', reason: make500() }]);
  const b3bBase = makeRec(t0 + 295000, 'done', 'Prev-0', 'PrevMsg-0', [{ channelId: 'browser', status: 'ok' }]);
  const b3bNew = makeRec(t0 + 300050, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'failed', reason: make500() }]);

  return {
    'HIST-01': mk('HIST-01', 'browser', t0, [0], [makeRec(t0 + 40, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }])], [],
      { lastTs: t0 + 160, lastStatus: 'ok', failStreak: 0 }, { matchCount: 1, dotTone: 'ok', failBadgeVisible: false, statusText: okTxt, text: okTxt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 5, endTs: t0 + 35, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 210, endTs: t0 + 220, status: 200, recordCount: 2, error: null }], [166], [284]),
    'HIST-02': mk('HIST-02', 'webhook:wh-slow', t0 + 30000, [0],
      [makeRec(t0 + 30040, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-slow', status: 'ok' }])],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/slow/2000', arrivedAtMs: t0 + 30042 },
       { seq: 2, kind: 'responded', url: '/slow/2000', status: 200, arrivedAtMs: t0 + 30042, respondedAtMs: t0 + 32090, elapsedMs: 2048 }],
      { lastTs: t0 + 32100, lastStatus: 'ok', failStreak: 0 }, { matchCount: 1, dotTone: 'ok', failBadgeVisible: false, statusText: okTxt, text: okTxt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 30005, endTs: t0 + 30040, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 32400, endTs: t0 + 32410, status: 200, recordCount: 2, error: null }], [2101], [2435]),
    'HIST-03': mk('HIST-03', 'webhook:wh-fail', t0 + 60000, [0],
      [makeRec(t0 + 60050, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-fail', status: 'failed', reason: make500() }])],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/fail/500', arrivedAtMs: t0 + 60047 },
       { seq: 2, kind: 'responded', url: '/fail/500', status: 500, arrivedAtMs: t0 + 60047, respondedAtMs: t0 + 60055, elapsedMs: 8 }],
      { lastTs: t0 + 60170, lastStatus: 'failed', lastError: make500(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: f500Txt, text: f500Txt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 60005, endTs: t0 + 60045, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 60210, endTs: t0 + 60215, status: 200, recordCount: 2, error: null }], [170], [288]),
    'HIST-04': mk('HIST-04', 'webhook:wh-to', t0 + 90000, [0],
      [makeRec(t0 + 90045, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-to', status: 'failed', reason: makeTo() }])],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/timeout/3000', arrivedAtMs: t0 + 90042 },
       { seq: 2, kind: 'client-closed-before-response', url: '/timeout/3000', arrivedAtMs: t0 + 90042, closedAtMs: t0 + 91120, elapsedMs: 1078, waitedTotalMs: 3005 }],
      { lastTs: t0 + 91167, lastStatus: 'failed', lastError: makeTo(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: fToTxt, text: fToTxt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 90005, endTs: t0 + 90040, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 91500, endTs: t0 + 91505, status: 200, recordCount: 2, error: null }], [1167], [1609], { timeoutSec: 1 }),
    'B3-01': mk('B3-01', 'webhook:wh-b3', t0 + 120000, [0, 8000],
      [makeRec(t0 + 120040, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'ok' }]),
       makeRec(t0 + 128040, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'failed', reason: make500() }])],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 120050 },
       { seq: 2, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 128050 },
       { seq: 3, kind: 'responded', url: '/hook', status: 200, arrivedAtMs: t0 + 120050, respondedAtMs: t0 + 129050, elapsedMs: 9000 },
       { seq: 4, kind: 'responded', url: '/hook', status: 500, arrivedAtMs: t0 + 128050, respondedAtMs: t0 + 137050, elapsedMs: 9000 }],
      { lastTs: t0 + 137150, lastStatus: 'failed', lastError: make500(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: f500Txt, text: f500Txt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 120010, endTs: t0 + 120040, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 128010, endTs: t0 + 128040, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 137400, endTs: t0 + 137420, status: 200, recordCount: 3, error: null }], [9150, 17150], [9400, 17500], { timeoutSec: 10 }),
    'B3-02': mk('B3-02', 'webhook:wh-b3', t0 + 180000, [0, 15000],
      [makeRec(t0 + 180040, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'ok' }]),
       makeRec(t0 + 195080, 'test', 'DSH', msg, [{ channelId: 'browser', status: 'ok' }, { channelId: 'webhook:wh-b3', status: 'failed', reason: make500() }])],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 180050 },
       { seq: 2, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 195100 },
       { seq: 3, kind: 'responded', url: '/hook', status: 200, arrivedAtMs: t0 + 180050, respondedAtMs: t0 + 196050, elapsedMs: 16000 },
       { seq: 4, kind: 'responded', url: '/hook', status: 500, arrivedAtMs: t0 + 195100, respondedAtMs: t0 + 197100, elapsedMs: 2000 }],
      { lastTs: t0 + 197200, lastStatus: 'failed', lastError: make500(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: f500Txt, text: f500Txt },
      [{ role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 180010, endTs: t0 + 180040, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 194100, endTs: t0 + 194130, status: 200, recordCount: 1, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 195005, endTs: t0 + 195040, status: 200, recordCount: 1, error: null },
       { role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 195050, endTs: t0 + 195080, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 197400, endTs: t0 + 197420, status: 200, recordCount: 3, error: null }], [16150, 17200], [16450, 17450], { timeoutSec: 20 }),
    'B3-03a': mk('B3-03a', 'webhook:wh-b3', t0 + 240000, [0], [b3aNew],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 240046 },
       { seq: 2, kind: 'responded', url: '/hook', status: 500, arrivedAtMs: t0 + 240046, respondedAtMs: t0 + 240048, elapsedMs: 2 }],
      { lastTs: t0 + 240180, lastStatus: 'failed', lastError: make500(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: f500Txt, text: f500Txt },
      [{ role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 240002, endTs: t0 + 240012, status: null, error: 'TypeError' },
       { role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 240015, endTs: t0 + 240045, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 240200, endTs: t0 + 240330, status: 200, recordCount: 2, recordsSnapshot: [b3aBase, b3aNew], error: null }], [180], [350],
      { fault: true, intercepts: [{ at: t0 + 240003, role: 'page-history-get', action: 'fail', url: '/api/dsh-notifier/history' }, { at: t0 + 240050, role: 'bypass', action: 'continue-bypass', url: '/api/dsh-notifier/history' }, { at: t0 + 240220, role: 'page-history-get', action: 'release-real', url: '/api/dsh-notifier/history', heldMs: 120, ready: true }] }),
    'B3-03b': mk('B3-03b', 'webhook:wh-b3', t0 + 300000, [0], [b3bNew],
      [{ seq: 1, kind: 'received', method: 'POST', url: '/hook', arrivedAtMs: t0 + 300046 },
       { seq: 2, kind: 'responded', url: '/hook', status: 500, arrivedAtMs: t0 + 300046, respondedAtMs: t0 + 300148, elapsedMs: 102 }],
      { lastTs: t0 + 300180, lastStatus: 'failed', lastError: make500(), failStreak: 1 }, { matchCount: 1, dotTone: 'err', failBadgeVisible: true, statusText: f500Txt, text: f500Txt },
      [{ role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 300002, endTs: t0 + 300012, status: null, error: 'TypeError' },
       { role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: t0 + 300015, endTs: t0 + 300045, status: 200, hasDraft: false, hasChannelId: false, error: null },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 300060, endTs: t0 + 300070, status: null, error: 'TypeError' },
       { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 300200, endTs: t0 + 300330, status: 200, recordCount: 2, recordsSnapshot: [b3bBase, b3bNew], error: null }], [180], [350],
      { fault: true, intercepts: [{ at: t0 + 300003, role: 'page-history-get', action: 'fail', url: '/api/dsh-notifier/history' }, { at: t0 + 300061, role: 'page-history-get', action: 'fail', url: '/api/dsh-notifier/history' }, { at: t0 + 300050, role: 'bypass', action: 'continue-bypass', url: '/api/dsh-notifier/history' }, { at: t0 + 300220, role: 'page-history-get', action: 'release-real', url: '/api/dsh-notifier/history', heldMs: 120, ready: true }] }),
  };
}

// ---- R15-Tools 41.1 SYNTHETIC compatibility supplement (not observed in the historical R15A.2 run) ----
// Shapes mirror what lib/orchestrator.cjs and lib/webhook-lifecycle.cjs produce in R15-Tools 41.1.
// Timestamps are deterministic fiction on the existing fixture timeline, never claimed as measured values.
const supplementProvenance = Object.freeze({
  synthetic: true,
  historicalTelemetry: false,
  adapter: 'r15-tools41 lead-18 compatibility copy',
  fields: Object.freeze(['savedChannels webhook draft timeoutSec', 'effectiveConfigsAtSend', 'manualRefresh', 'webhookEvents[].terminalEvidence']),
  note: 'Synthetic shapes reconstructed from the R15-Tools 41.1 reader contracts for the missing evidence only; the original R15A.2 rows and their original single mutations remain historical fixtures, not new live measurements.',
});

function synthesizeEffectiveConfigs(obs) {
  const system = { type: 'system', channelId: 'system', enabled: false };
  const browser = { type: 'browser', channelId: 'browser', enabled: true, popup: true, sound: false };
  let target;
  let channels;
  if (obs.targetChannelId === 'browser') {
    target = { kind: 'browser', type: 'browser', channelId: 'browser', enabled: true, popup: true, sound: false };
    channels = [system, browser];
  } else {
    const draft = obs.savedChannels.find((c) => c.type === 'webhook' && c.enabled === true && `webhook:${c.id}` === obs.targetChannelId);
    if (!draft) throw new Error(`synthetic supplement: saved webhook draft missing for ${obs.targetChannelId}`);
    target = { kind: 'webhook', type: 'webhook', id: draft.id, channelId: obs.targetChannelId, enabled: true, url: draft.url, timeoutSec: draft.timeoutSec };
    channels = [system, browser, target];
  }
  return Array.from({ length: obs.clickRelMs.length }, () => JSON.parse(JSON.stringify({
    schemaVersion: 1,
    source: 'SYNTHETIC compatibility supplement (not a historical config readback)',
    target,
    channels,
  })));
}

function synthesizeManualRefresh(obs) {
  const texts = Array.isArray(obs.manualDom?.texts)
    ? [...obs.manualDom.texts]
    : obs.serverHistory.slice(-Math.min(10, obs.serverHistory.length)).reverse().map((r) => R.renderHistoryEntryDomText(r, 'zh'));
  const closedAt = obs.quietWindow.closedAtMs;
  const snapshot = JSON.parse(JSON.stringify(obs.serverHistory));
  return {
    clicked: true,
    clickRequestedAtMs: closedAt + 80,
    pageGet: {
      role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history',
      startTs: closedAt + 100, endTs: closedAt + 120, status: 200,
      recordCount: snapshot.length, recordsSnapshot: snapshot, error: null,
    },
    domBefore: [...texts],
    domBeforeCapturedAtMs: closedAt + 60,
    domAfter: { capturedAtMs: closedAt + 180, count: texts.length, texts },
  };
}

// R15-Tools 41.1 receiver lifecycle only records a terminal response after finish/close evidence was observed.
// Re-derive that SYNTHETIC evidence after the original row's single mutation so the new field stays the same
// lifecycle fact as the mutated timestamp rather than introducing a second, accidental mutation mismatch.
function stampSyntheticTerminalEvidence(obs) {
  for (const e of obs.webhookEvents) {
    if (e.kind === 'responded') {
      e.terminalEvidence = {
        requestEnded: true, requestComplete: true,
        responseWritableEnded: true, responseWritableFinished: true,
        responseFinished: true, responseFinishedAtMs: e.respondedAtMs,
        clientClosedAtMs: null, responseHadEnded: true,
      };
    } else if (e.kind === 'client-closed-before-response') {
      e.terminalEvidence = {
        requestEnded: true, requestComplete: true,
        responseWritableEnded: false, responseWritableFinished: false,
        responseFinished: false, responseFinishedAtMs: null,
        clientClosedAtMs: e.closedAtMs, responseHadEnded: false,
      };
    }
  }
}

function attachSyntheticEvidence(obs) {
  stampSyntheticTerminalEvidence(obs);
  obs.effectiveConfigsAtSend = synthesizeEffectiveConfigs(obs);
  obs.manualRefresh = synthesizeManualRefresh(obs);
  obs.syntheticEvidenceProvenance = supplementProvenance;
  return obs;
}

const assertById = {
  'HIST-01': E.assertHist01,
  'HIST-02': E.assertHist02,
  'HIST-03': E.assertHist03,
  'HIST-04': E.assertHist04,
  'B3-01': E.assertB301,
  'B3-02': E.assertB302,
  'B3-03a': (s) => E.assertB303('B3-03a', 1, s),
  'B3-03b': (s) => E.assertB303('B3-03b', 2, s),
};

const specs = [
  { idx: 1, label: 'fixture-control', id: 'HIST-01', category: 'control', expected: 'PASS', oldR15A2: 'PASS (FAST_BROWSER_DELIVERY_VISIBLE_AND_SILENT)', mutate: () => {} },
  { idx: 2, label: 'known-non-silent', id: 'HIST-01', category: 'control', expected: 'REJECT', oldR15A2: 'FAIL (BROWSER_NOTIFICATION_NOT_EXACTLY_ONE_SILENT)', mutate: (o) => { o.notificationsAtSample[0].silent = false; } },
  { idx: 3, label: 'known-unrelated-second-row', id: 'B3-01', category: 'control', expected: 'REJECT', oldR15A2: 'FAIL (HISTORY_VIEW_CARD_CONTENT:auto:1)', mutate: (o) => { o.autoDom.texts[1] = o.autoDom.texts[1].replace('DSH：', 'Unrelated：'); o.manualDom.texts[1] = o.manualDom.texts[1].replace('DSH：', 'Unrelated：'); } },
  { idx: 4, label: 'known-false-visible-webhook', id: 'HIST-02', category: 'control', expected: 'REJECT', oldR15A2: 'FAIL (HISTORY_VIEW_CHANNEL_STATUS:auto:0:webhook:wh-slow)', mutate: (o) => { o.autoDom.texts[0] = o.autoDom.texts[0].replace('webhook:wh-slow\n已投递', 'webhook:wh-slow\n投递失败\nWebhook 目标返回 HTTP 500'); o.manualDom.texts[0] = o.manualDom.texts[0].replace('webhook:wh-slow\n已投递', 'webhook:wh-slow\n投递失败\nWebhook 目标返回 HTTP 500'); } },
  { idx: 5, label: 'known-missing-receiver-times', id: 'B3-02', category: 'control', expected: 'REJECT', oldR15A2: 'BLOCKED (RECEIVER_RESPONSE_TIME_OR_STATUS)', mutate: (o) => { for (const e of o.webhookEvents) delete e.elapsedMs; } },
  { idx: 6, label: 'no-page-post', id: 'B3-03a', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { o.pageFetchesAtSample = o.pageFetchesAtSample.filter((f) => f.method !== 'POST'); o.pageFetchesAfterHold = [...o.pageFetchesAtSample]; } },
  { idx: 7, label: 'no-page-post', id: 'B3-03b', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { o.pageFetchesAtSample = o.pageFetchesAtSample.filter((f) => f.method !== 'POST'); o.pageFetchesAfterHold = [...o.pageFetchesAtSample]; } },
  { idx: 8, label: 'first-recovery-still-old', id: 'B3-03b', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { const i = o.pageFetchesAtSample.findIndex((f) => f.method === 'GET' && f.status === 200); const g = o.pageFetchesAtSample[i]; o.pageFetchesAtSample.splice(i, 0, { ...g, recordsSnapshot: structuredClone(o.baselineHistory) }); g.startTs += 400; g.endTs += 400; o.pageFetchesAfterHold = [...o.pageFetchesAtSample]; } },
  { idx: 9, label: 'correct-window', id: 'HIST-01', category: 'control', expected: 'PASS', oldR15A2: 'PASS (FAST_BROWSER_DELIVERY_VISIBLE_AND_SILENT)', mutate: () => {} },
  { idx: 10, label: 'late-status-read', id: 'HIST-01', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { const end = o.pageFetchesAtSample[0].endTs; o.pageFetchesAfterHold.push({ role: 'page', method: 'GET', pathname: '/api/dsh-notifier/status', startTs: end + 19000, endTs: end + 19020, status: 200, error: null }); } },
  { idx: 11, label: 'unrelated-notification', id: 'HIST-01', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { o.notificationsAtSample[0].title = 'Different session'; o.notificationsAtSample[0].body = 'Unrelated approval'; } },
  { idx: 12, label: 'response-before-click', id: 'HIST-02', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { for (const e of o.webhookEvents) { if (e.arrivedAtMs) e.arrivedAtMs -= 4000; if (e.respondedAtMs) e.respondedAtMs -= 4000; } } },
  { idx: 13, label: 'wrong-visible-failure-reason', id: 'HIST-03', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { o.autoDom.texts[0] = o.autoDom.texts[0].replace('Webhook 目标返回 HTTP 500', 'Webhook 请求失败（网络或超时）'); o.manualDom.texts[0] = o.manualDom.texts[0].replace('Webhook 目标返回 HTTP 500', 'Webhook 请求失败（网络或超时）'); } },
  { idx: 14, label: 'second-500-after-final-history', id: 'B3-01', category: 'old-false-green', expected: 'REJECT', oldR15A2: 'PASS (MISMATCH: false green)', mutate: (o) => { const last = o.webhookEvents.at(-1); last.respondedAtMs = o.finalHistoryCapturedAtMs + 1500; last.elapsedMs = last.respondedAtMs - last.arrivedAtMs; } },
  { idx: 15, label: 'R12-structured-channels', id: 'HIST-03', category: 'old-false-reject', expected: 'PASS', oldR15A2: 'BLOCKED (MISMATCH: HISTORY_CAPTURE_SHAPE)', mutate: (o) => { o.serverHistory[1].channels = structuredClone(r12Case500.serverChannels); } },
  { idx: 16, label: 'R12-structured-channels', id: 'HIST-04', category: 'old-false-reject', expected: 'PASS', oldR15A2: 'BLOCKED (MISMATCH: HISTORY_CAPTURE_SHAPE)', mutate: (o) => { o.serverHistory[1].channels = structuredClone(r12CaseTo.serverChannels); } },
  { idx: 17, label: 'localized-timeout', id: 'HIST-04', category: 'old-false-reject', expected: 'PASS', oldR15A2: 'FAIL (MISMATCH: TIMEOUT_REASON_NOT_RECORDED)', mutate: (o) => { o.serverHistory[1].channels = structuredClone(r12CaseTo.serverChannels); o.autoDom.texts[0] = r12CaseTo.autoDom.text[0]; o.manualDom.texts[0] = r12CaseTo.autoDom.text[0]; } },
  { idx: 18, label: 'bounded-history-200', id: 'HIST-01', category: 'old-false-reject', expected: 'PASS', oldR15A2: 'FAIL (MISMATCH: HISTORY_BASELINE_NOT_EXACT_PREFIX)', mutate: (o) => { const base200 = Array.from({ length: 200 }, (_, i) => makeRec(1700000000000 + i * 1000, 'done', `Old-${i}`, `OldMsg-${i}`, [{ channelId: 'browser', status: 'ok' }])); const newRec = o.serverHistory.at(-1); o.baselineHistory = base200; o.serverHistory = [...base200.slice(1), newRec]; o.baselineDom = { count: 10, texts: base200.slice(-10).reverse().map((r) => R.renderHistoryEntryDomText(r, 'zh')) }; const finDom = o.serverHistory.slice(-10).reverse().map((r) => R.renderHistoryEntryDomText(r, 'zh')); o.autoDom = { count: 10, texts: [...finDom] }; o.manualDom = { count: 10, texts: [...finDom] }; } },
];

const rows = [];
let mismatches = 0;
for (const sp of specs) {
  const all = makeBaseObs();
  const obs = all[sp.id];
  sp.mutate(obs);
  attachSyntheticEvidence(obs);
  const sample = E.normalizeHistoryObservation(obs);
  const res = assertById[sp.id](sample);
  const matched = sp.expected === 'PASS' ? res.status === 'PASS' : res.status !== 'PASS';
  if (!matched) mismatches += 1;
  rows.push({
    idx: sp.idx,
    label: sp.label,
    id: sp.id,
    category: sp.category,
    expected: sp.expected,
    oldR15A2: sp.oldR15A2,
    newR15A4Status: res.status,
    newR15A4Errors: res.errors,
    matched,
  });
}

process.stdout.write(JSON.stringify({
  compatAdapter: {
    name: 'lead-18-comparison-runner.r15-tools41.cjs',
    originalControls: 18,
    originalExpectedPass: 6,
    originalExpectedReject: 12,
    historicalFixtureRowsPreserved: true,
    syntheticEvidenceSupplement: true,
    supplementProvenance,
  },
  total: rows.length, mismatches, rows,
}, null, 2) + '\n');
process.exitCode = mismatches === 0 ? 0 : 1;
