'use strict';
// Checkpoint 1 (Task #8): HIST-03 calibration with real R12 HTTP 500 record + 1-positive / 3-negative E2E pipeline
// Runs under restricted `node --permission` (no fs.write, no net, no child_process, no worker, no addons).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

for (const flag of ['fs.write', 'net', 'child', 'worker', 'addons', 'fs.read']) {
  assert.equal(process.permission?.has(flag), false, `Expected restricted permission (${flag} must be false)`);
}

const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const KIT = path.resolve(__dirname, '..', 'kit');
const R12_PATH = path.join(ROOT, 'research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json');

const C = require(path.join(KIT, 'lib/constants.cjs'));
const { sha256Buffer, writeManifest } = require(path.join(KIT, 'lib/manifest.cjs'));
const { crc32 } = require(path.join(KIT, 'lib/png.cjs'));
const {
  parseHistoryDomCard,
  validateBackendDeliveryReason,
  verifyDomCardAgainstRecord,
  renderHistoryEntryDomText,
} = require(path.join(KIT, 'lib/reason-parser.cjs'));
const E = require(path.join(KIT, 'lib/evaluator.cjs'));

// Pure-memory valid PNG generator (32x32, 2+ colors, real CRC32 & zlib IDAT)
function makeValidPng(width = 32, height = 32, seed = 1) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = 2; // RGB
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const off = y * (stride + 1) + 1 + x * 3;
      raw[off] = (x * 7 + seed * 13) & 0xff;
      raw[off + 1] = (y * 11 + seed * 5) & 0xff;
      raw[off + 2] = ((x + y) * 3 + 40) & 0xff;
    }
  }
  const idat = zlib.deflateSync(raw);
  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Pure-memory virtual filesystem (zero disk writes!)
function createVirtualFs() {
  const files = new Map();
  const dirs = new Set();
  const norm = (p) => path.resolve(p);
  const ensureDir = (d) => {
    let cur = norm(d);
    while (cur && !dirs.has(cur)) {
      dirs.add(cur);
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  };
  return {
    mkdirSync(p) { ensureDir(p); },
    writeFileSync(p, data) {
      const n = norm(p);
      ensureDir(path.dirname(n));
      files.set(n, Buffer.isBuffer(data) ? Buffer.from(data) : Buffer.from(String(data), 'utf8'));
    },
    existsSync(p) {
      const n = norm(p);
      return files.has(n) || dirs.has(n);
    },
    lstatSync(p) {
      const n = norm(p);
      if (files.has(n)) {
        const b = files.get(n);
        return { isSymbolicLink: () => false, isFile: () => true, isDirectory: () => false, size: b.length };
      }
      if (dirs.has(n)) {
        return { isSymbolicLink: () => false, isFile: () => false, isDirectory: () => true, size: 0 };
      }
      throw new Error(`ENOENT: ${p}`);
    },
    statSync(p) { return this.lstatSync(p); },
    readFileSync(p, enc) {
      const n = norm(p);
      const b = files.get(n);
      if (!b) throw new Error(`ENOENT: ${p}`);
      return enc ? b.toString(enc) : Buffer.from(b);
    },
    readdirSync(p, opts = {}) {
      const n = norm(p);
      const prefix = n.endsWith(path.sep) ? n : n + path.sep;
      const seen = new Map();
      for (const f of files.keys()) {
        if (!f.startsWith(prefix)) continue;
        const rest = f.slice(prefix.length);
        const seg = rest.split(path.sep)[0];
        const isDir = rest.includes(path.sep);
        if (!seen.has(seg)) seen.set(seg, isDir);
      }
      for (const d of dirs) {
        if (!d.startsWith(prefix)) continue;
        const rest = d.slice(prefix.length);
        if (!rest) continue;
        const seg = rest.split(path.sep)[0];
        if (!seen.has(seg)) seen.set(seg, true);
      }
      const names = [...seen.keys()].sort();
      if (!opts.withFileTypes) return names;
      return names.map((name) => ({
        name,
        isSymbolicLink: () => false,
        isDirectory: () => seen.get(name) === true,
        isFile: () => seen.get(name) === false,
      }));
    },
  };
}

// 1. Local calibration against real R12 HTTP 500 record (lines 197-220)
const r12 = JSON.parse(fs.readFileSync(R12_PATH, 'utf8'));
const r12Case500 = r12.cases[2];
assert.equal(r12Case500.caseName, 'fail-webhook-500');
const r12Record500 = {
  ts: 1700001000000,
  kind: 'test',
  title: 'DSH',
  message: '测试通知：通知链路工作正常（此通知来自测试按钮）',
  channels: r12Case500.serverChannels,
};
const r12BackendCheck = validateBackendDeliveryReason(r12Case500.serverChannels[1], 'http500');
const r12DomParsed = parseHistoryDomCard(r12Case500.autoDom.text[0]);
const r12DomMatchErrors = verifyDomCardAgainstRecord(r12Case500.autoDom.text[0], r12Record500, 'r12:auto:0');
assert.equal(r12BackendCheck.ok, true, JSON.stringify(r12BackendCheck));
assert.equal(r12DomParsed.ok, true, JSON.stringify(r12DomParsed));
assert.deepEqual(r12DomMatchErrors, []);

// 2. Build synthetic complete HIST-03 timeline reusing real R12 serverChannels & autoDom shape
function buildSyntheticHist03Obs() {
  const t0 = 1766390400000; // 2026-12-22 synthetic clock anchor
  const baseRec = {
    ts: t0 - 60000,
    kind: 'test',
    title: 'DSH',
    message: '测试通知：通知链路工作正常（此通知来自测试按钮）',
    channels: [
      { channelId: 'browser', status: 'ok' },
      { channelId: 'webhook:wh-fail', status: 'ok' },
    ],
  };
  const newRec = {
    ts: t0 + 50,
    kind: 'test',
    title: 'DSH',
    message: '测试通知：通知链路工作正常（此通知来自测试按钮）',
    channels: structuredClone(r12Case500.serverChannels),
  };
  const baseText = renderHistoryEntryDomText(baseRec, 'zh');
  const newText = r12Case500.autoDom.text[0];
  const autoTexts = [newText, baseText];
  const postStart = t0 + 1;
  const postEnd = t0 + 47;
  const sampleAt = postEnd + 18000;
  const holdEnd = sampleAt + 5500;
  const pageFetchesAtSample = [
    { role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startTs: postStart, endTs: postEnd, status: 200, hasDraft: false, hasChannelId: false, error: null },
    { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 49, endTs: t0 + 55, status: 200, recordCount: 1, error: null },
    { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startTs: t0 + 208, endTs: t0 + 213, status: 200, recordCount: 2, error: null },
    { role: 'page', method: 'GET', pathname: '/api/dsh-notifier/status', startTs: t0 + 220, endTs: t0 + 225, status: 200, error: null },
  ];
  return {
    synthetic: true,
    name: 'HIST-03',
    t0Ms: t0,
    clickRelMs: [0],
    savedChannels: [
      { type: 'browser', id: 'browser', enabled: true, popup: true, sound: false, whenVisible: true },
      { type: 'system', id: 'system', enabled: false, popup: false, sound: false },
      { type: 'webhook', id: 'wh-fail', name: 'R15Fail', url: 'http://127.0.0.1:18080/fail/500', preset: 'custom', auth: 'none', enabled: true, timeoutSec: 10 },
    ],
    targetChannelId: 'webhook:wh-fail',
    browserRetained: true,
    effectiveTimeoutSec: 10,
    priorStatusApiLastStatus: 'ok',
    baselineHistory: [baseRec],
    baselineDom: { count: 1, texts: [baseText] },
    serverHistory: [baseRec, newRec],
    finalHistoryCapturedAtMs: holdEnd + 300,
    autoDom: { count: 2, texts: [...autoTexts] },
    manualDom: { count: 2, texts: [...autoTexts] },
    channelDom: {
      matchCount: 1,
      dotTone: 'err',
      failBadgeVisible: true,
      statusText: '最近投递失败 · 17:06:47：Webhook 目标返回 HTTP 500',
      text: 'R15Fail 最近投递失败 · 17:06:47：Webhook 目标返回 HTTP 500',
    },
    statusApi: {
      channels: {
        'webhook:wh-fail': {
          lastTs: t0 + 170,
          lastStatus: 'failed',
          lastError: structuredClone(r12Case500.serverChannels[1].reason),
          failStreak: 1,
        },
      },
    },
    tabSwitchTriggeredRefresh: false,
    pageFetchesAtSample,
    pageFetchesAfterHold: [...pageFetchesAtSample],
    sampleAtMs: sampleAt,
    quietHoldMs: 5500,
    quietWindow: { openedAtMs: sampleAt, closedAtMs: holdEnd, quietHoldMs: 5500 },
    sseFramesAtSample: [{ at: t0 + 60, kind: 'test', data: { kind: 'test' } }],
    notificationsAtSample: [{ at: t0 + 62, title: 'DSH', body: '测试通知：通知链路工作正常（此通知来自测试按钮）', silent: true }],
    archiveObservedRelMs: [170],
    autoDomVisibleRelMs: [288],
    webhookEvents: [
      { seq: 1, kind: 'received', method: 'POST', url: '/fail/500', arrivedAtMs: t0 + 47 },
      { seq: 2, kind: 'responded', url: '/fail/500', status: 500, arrivedAtMs: t0 + 47, respondedAtMs: t0 + 48, elapsedMs: 1 },
    ],
    manualOrRemountBetweenClicks: false,
    faultInjectionRealBrowser: false,
    responseBodyForged: false,
    faultIntercepts: [],
  };
}

// Serialize single HIST-03 case into a complete virtual result dir and run verifyResultDirectory
function runHist03ThroughVirtualDir(obs, label) {
  const actions = [];
  actions.push('normalizeHistoryObservation');
  const sample = E.normalizeHistoryObservation(obs);
  actions.push('assertHist03');
  const directVerdict = E.assertHist03(sample);

  const vfs = createVirtualFs();
  const dir = path.join(ROOT, '__virtual_checkpoint_hist03__', label);
  const batchId = `ckpt-hist03-${label}`;
  const nowIso = '2026-12-22T02:20:00.000Z';
  const outerObj = {
    environmentId: 'vm-ckpt-01',
    capturedAt: nowIso,
    attachedNicCount: 0,
    hostOnlyOrSharedNatEnabled: false,
    hostToGuestNetworkDisabled: true,
  };
  const outerRaw = Buffer.from(JSON.stringify(outerObj, null, 2) + '\n', 'utf8');
  const outerSha = sha256Buffer(outerRaw);
  const isoEv = {
    schemaVersion: 2,
    environmentId: 'vm-ckpt-01',
    mode: 'no-external-nic-vm',
    capturedAt: nowIso,
    userAuthorized: true,
    publicNetworkProbeSent: false,
    outerEvidence: { file: './outer-isolation-evidence.json', sha256: outerSha, capturedAt: nowIso },
    network: {
      activeNonLoopbackAdapters: [],
      defaultRoutesV4: [],
      defaultRoutesV6: [],
      nonLoopbackDnsServers: [],
      activeTunnelsOrVpns: [],
      proxyEnabled: false,
      winHttpProxy: 'direct',
      forwardingEnabled: false,
      hostOrLanReachable: false,
    },
    processIsolation: {
      dedicatedTempDirs: true,
      inheritsParentCredentials: false,
      reusesExistingDshService: false,
      systemChannelDisabledPreseeded: true,
      realToastOrAudioAuthorized: false,
    },
  };
  const liveState = {
    readable: true,
    capturedAt: nowIso,
    publicNetworkProbeSent: false,
    loopbackUp: true,
    activeNonLoopbackAdapters: [],
    defaultRoutesV4: [],
    defaultRoutesV6: [],
    nonLoopbackDnsServers: [],
    activeTunnelsOrVpns: [],
    proxyEnabled: false,
    winHttpProxy: 'direct',
    forwardingEnabled: false,
    hostOrLanReachable: false,
  };

  actions.push('serialize-virtual-result-dir');
  vfs.writeFileSync(path.join(dir, 'evidence', 'outer-isolation-evidence.json'), outerRaw);
  const isoRec = { batchId, ok: true, checkedAt: nowIso, evidence: isoEv, liveState };
  vfs.writeFileSync(path.join(dir, 'evidence', 'isolation-pre-start.json'), JSON.stringify(isoRec, null, 2));
  vfs.writeFileSync(path.join(dir, 'evidence', 'isolation-pre-restart.json'), JSON.stringify(isoRec, null, 2));
  const instAudit = {
    hostVersion: C.EXPECTED_DSH_VERSION,
    hostVersionVerifiedByRuntime: true,
    tgzSha256: C.EXPECTED_TGZ_SHA256,
    lockHasFileRef: true,
    lockHasSri: true,
    tgzMemberCount: C.EXPECTED_TGZ_MEMBERS,
    installedMemberCount: C.EXPECTED_TGZ_MEMBERS,
    mismatches: [],
    libClientSha256: C.EXPECTED_CLIENT_JS_SHA256,
    libIndexSha256: C.EXPECTED_INDEX_JS_SHA256,
    serverResolvedEntryVerified: true,
    wingskyPackages: ['dsh-notifier'],
    loadedClientScriptUrl: 'http://127.0.0.1:41234/plugins/dsh-notifier/client.js',
    loadedClientScriptStatus: 200,
    loadedClientScriptSha256: C.EXPECTED_CLIENT_JS_SHA256,
    loadedClientResourceVerified: true,
    systemChannelDisabledVerified: true,
    browserSoundMutedVerified: true,
    browserObserverAliveVerified: true,
  };
  vfs.writeFileSync(path.join(dir, 'evidence', 'install-audit.json'), JSON.stringify(instAudit, null, 2));
  vfs.writeFileSync(path.join(dir, 'evidence', 'commands-and-exit-codes.json'), JSON.stringify([
    { step: 'resolve-dsh-version', exitCode: 0 },
    { step: 'official-init', exitCode: 0 },
    { step: 'official-install', exitCode: 0 },
    { step: 'inst-01-audit', exitCode: 0 },
    { step: 'isolation-pre-restart', exitCode: 0 },
  ], null, 2));
  const observations = { _batchId: batchId, 'INST-01': instAudit, 'HIST-03': obs };
  const samples = E.normalizeAllObservations(observations);
  const evalAll = E.evaluateAll16(samples);
  const cleanup = {
    batchId,
    runtimeRemoved: true,
    registeredProcs: ['mock-llm', 'webhook', 'host-1', 'edge-1'],
    procsStopped: [
      { label: 'mock-llm', stopped: true, aliveAfter: false },
      { label: 'webhook', stopped: true, aliveAfter: false },
      { label: 'host-1', stopped: true, aliveAfter: false },
      { label: 'edge-1', stopped: true, aliveAfter: false },
    ],
    portChecks: [{ port: 41234, listeningAfter: false }],
    cleanupErrorsCount: 0,
  };
  const shots = [
    'screenshots/HIST-01-auto.png',
    'screenshots/HIST-03-auto.png',
    'screenshots/B3-01-auto.png',
    'screenshots/B3-02-auto.png',
    'screenshots/B3-03a-auto.png',
    'screenshots/B3-03b-auto.png',
    'screenshots/MULTI-02-b-continued.png',
  ];
  shots.forEach((s, i) => vfs.writeFileSync(path.join(dir, s), makeValidPng(32, 32, i + 1)));
  vfs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    runKind: 'synthetic-checkpoint',
    synthetic: true,
    batchId,
    suiteId: C.SUITE_ID,
    suiteVersion: C.SUITE_VERSION,
    frozenTgzSha256: C.EXPECTED_TGZ_SHA256,
    screenshots: shots,
  }, null, 2));
  vfs.writeFileSync(path.join(dir, 'evidence', 'observations.json'), JSON.stringify(observations, null, 2));
  vfs.writeFileSync(path.join(dir, 'samples.json'), JSON.stringify(samples, null, 2));
  vfs.writeFileSync(path.join(dir, 'results-summary.json'), JSON.stringify({
    batchId,
    overallPassed: evalAll.overallPassed && true,
    counts: evalAll.counts,
    results: evalAll.results.map((r) => ({ id: r.id, status: r.status, errors: r.errors })),
  }, null, 2));
  const matrixRows = ['id\tstatus\terrors', ...evalAll.results.map((r) => `${r.id}\t${r.status}\t${r.errors.join(';')}`)];
  vfs.writeFileSync(path.join(dir, 'matrix.tsv'), matrixRows.join('\n') + '\n');
  vfs.writeFileSync(path.join(dir, 'STATUS.md'), '# Checkpoint Synthetic Status\n');
  vfs.writeFileSync(path.join(dir, 'REPORT.md'), '# Checkpoint Synthetic Report\n');
  vfs.writeFileSync(path.join(dir, 'evidence', 'cleanup.json'), JSON.stringify(cleanup, null, 2));
  vfs.writeFileSync(path.join(dir, 'evidence', 'blocked-non-loopback.json'), '[]\n');
  writeManifest(dir, 'SHA256SUMS.txt', [], vfs);

  actions.push('verifyResultDirectory');
  const verified = E.verifyResultDirectory(dir, { fsOps: vfs });
  const hist03Item = verified.businessEvaluation.results.find((r) => r.id === 'HIST-03');
  return {
    label,
    actions,
    directVerdict: { id: directVerdict.id, status: directVerdict.status, errors: directVerdict.errors },
    verifyResults: {
      exitCode: verified.exitCode,
      directoryIntegrityOk: verified.directoryIntegrity.ok,
      internalConsistencyOk: verified.internalConsistency.ok,
      internalConsistencyErrors: verified.internalConsistency.errors,
      externalProvenanceOk: verified.externalProvenance.ok,
      externalProvenanceErrors: verified.externalProvenance.errors,
      hist03Recomputed: hist03Item,
    },
  };
}

// Execute 1 Positive + 3 Negatives (Task #8)
const cases = [];

// Positive: HTTP 500 properly displayed
{
  const obs = buildSyntheticHist03Obs();
  const res = runHist03ThroughVirtualDir(obs, 'positive-http500');
  assert.equal(res.directVerdict.status, 'PASS', JSON.stringify(res));
  assert.equal(res.verifyResults.hist03Recomputed.status, 'PASS');
  assert.equal(res.verifyResults.directoryIntegrityOk, true);
  assert.equal(res.verifyResults.internalConsistencyOk, true);
  assert.equal(res.verifyResults.externalProvenanceOk, false);
  cases.push({ name: 'positive-http500', expectedSubItem: 'PASS', expectedReasonCode: null, ...res });
}

// Negative 1: Only replace BOTH autoDom and manualDom visible reason with timeout copy
{
  const obs = buildSyntheticHist03Obs();
  obs.autoDom.texts[0] = obs.autoDom.texts[0].replace('Webhook 目标返回 HTTP 500', 'Webhook 请求失败（网络或超时）');
  obs.manualDom.texts[0] = obs.manualDom.texts[0].replace('Webhook 目标返回 HTTP 500', 'Webhook 请求失败（网络或超时）');
  const res = runHist03ThroughVirtualDir(obs, 'neg1-page-reason-swapped-to-timeout');
  assert.equal(res.directVerdict.status, 'BLOCKED');
  assert.equal(res.verifyResults.hist03Recomputed.status, 'BLOCKED');
  assert.ok(res.verifyResults.hist03Recomputed.errors.some((e) => e.startsWith('frontend-dom-reason-mismatch:auto:0:webhook:wh-fail')), JSON.stringify(res.verifyResults.hist03Recomputed.errors));
  assert.ok(res.verifyResults.hist03Recomputed.errors.some((e) => e.startsWith('frontend-dom-reason-mismatch:manual:0:webhook:wh-fail')));
  assert.ok(!res.verifyResults.hist03Recomputed.errors.some((e) => e.includes('parse-failed')));
  cases.push({ name: 'neg1-page-reason-swapped-to-timeout', expectedSubItem: 'BLOCKED', expectedReasonCode: 'frontend-dom-reason-mismatch', ...res });
}

// Negative 2: Only delete page POST /api/dsh-notifier/test
{
  const obs = buildSyntheticHist03Obs();
  obs.pageFetchesAtSample = obs.pageFetchesAtSample.filter((f) => f.method !== 'POST');
  obs.pageFetchesAfterHold = obs.pageFetchesAfterHold.filter((f) => f.method !== 'POST');
  const res = runHist03ThroughVirtualDir(obs, 'neg2-page-post-deleted');
  assert.equal(res.directVerdict.status, 'BLOCKED');
  assert.equal(res.verifyResults.hist03Recomputed.status, 'BLOCKED');
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('post-count-mismatch:0!=1'), JSON.stringify(res.verifyResults.hist03Recomputed.errors));
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('accepted-count-mismatch:0!=1'));
  cases.push({ name: 'neg2-page-post-deleted', expectedSubItem: 'BLOCKED', expectedReasonCode: 'post-count-mismatch', ...res });
}

// Negative 3: Only keep channel card & /status stale at old ok
{
  const obs = buildSyntheticHist03Obs();
  obs.statusApi.channels['webhook:wh-fail'] = { lastTs: obs.t0Ms - 60000, lastStatus: 'ok', failStreak: 0 };
  obs.channelDom = {
    matchCount: 1,
    dotTone: 'ok',
    failBadgeVisible: false,
    statusText: '最近投递成功 · 17:05:47',
    text: 'R15Fail 最近投递成功 · 17:05:47',
  };
  const res = runHist03ThroughVirtualDir(obs, 'neg3-card-stuck-at-old-ok');
  assert.equal(res.directVerdict.status, 'BLOCKED');
  assert.equal(res.verifyResults.hist03Recomputed.status, 'BLOCKED');
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('status-api-stale-or-wrong:ok!=failed'), JSON.stringify(res.verifyResults.hist03Recomputed.errors));
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('channel-dot-tone-wrong:ok!=err'));
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('fail-badge-missing'));
  assert.ok(res.verifyResults.hist03Recomputed.errors.includes('channel-status-text-missing-fail'));
  cases.push({ name: 'neg3-card-stuck-at-old-ok', expectedSubItem: 'BLOCKED', expectedReasonCode: 'status-api-stale-or-wrong+card-ui-stale', ...res });
}

const out = {
  checkpoint: 'HIST-03 (Task #8)',
  r12Calibration: {
    sourceFile: 'research/notifier/round-12/windows/r12n-20261221-1646/evidence/slot-new/history-refresh-4cases.json',
    caseName: r12Case500.caseName,
    backendReasonCheck: r12BackendCheck,
    domParsed: r12DomParsed,
    domMatchErrors: r12DomMatchErrors,
  },
  syntheticNotice: 'Timeline, fetches, receiver events, screenshots, and virtual dir are explicitly synthetic; real R12 serverChannels and DOM text calibrated the parser.',
  cases,
  passed: true,
};
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
