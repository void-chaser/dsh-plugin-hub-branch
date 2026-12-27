'use strict';
// R15A.4 independent offline replay: 24 R15A.3 lead cases, boundary counters and stop audit.
// Compatibility copy for the r15-tools41 kit. The original T replay and its 24 cases are read-only.
// All original business expectations are retained except `disabled-target`: the r15-tools41 evaluator
// rejects that mutation for the new effective-config/draft reasons, checked exactly below.
// Read-only under Node --permission: all orchestrator I/O is an in-memory VFS and injected fakes.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
for (const flag of ['fs.write', 'net', 'child', 'worker', 'addons', 'fs.read']) {
  assert.equal(process.permission?.has(flag), false, `Expected permission ${flag}=false`);
}
const KIT = path.resolve(__dirname, '..', 'kit');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const manifestBuf = fs.readFileSync(path.join(KIT, 'MANIFEST.sha256'));
const manifestLines = manifestBuf.toString('utf8').trimEnd().split(/\r?\n/);
for (const line of manifestLines) {
  const m = /^([a-f0-9]{64}) \*([a-zA-Z0-9./_-]+)$/.exec(line);
  assert(m);
  const target = path.join(KIT, m[2]);
  assert(!m[2].includes('..') && !path.isAbsolute(m[2]));
  assert.equal(sha(fs.readFileSync(target)), m[1], `manifest mismatch ${m[2]}`);
}
const fixture = path.join(KIT, 'selftest/run-selftest.cjs');
const sourceParts = fs.readFileSync(fixture, 'utf8').split('// ---------- Test runner ----------');
assert.equal(sourceParts.length, 2);
const { buildOrchestrationHarness, E, O, writeManifest } = vm.compileFunction(
  sourceParts[0] + '\nreturn { buildOrchestrationHarness, E, O, writeManifest };',
  ['require', '__dirname'], { filename: fixture },
)(createRequire(fixture), path.dirname(fixture));

const rows = [];
const violations = [];
function inc(obj, key) { obj[key] = (obj[key] || 0) + 1; }
function classifyEval(fn) {
  const s = String(fn);
  if (s.includes('.dn-set-historyTools button') && s.includes('发送测试|Send test')) return 'globalSendTestClick';
  if (s.includes('querySelectorAll(\'button,[role="radio"],label\')') && s.includes('opts[0].click()')) return 'submitOptionClick';
  if (s.includes('提交|确定|发送|回答|Submit|Confirm|Answer') && s.includes('btns[0].click()')) return 'submitConfirmClick';
  if (s.includes('R15-ALLOW-REASON') && s.includes('允许一次|Allow once')) return 'allowOnceClick';
  if (s.includes('R15_VERIFIED:')) return 'continuationMarkerProbe';
  return 'otherEvalPage';
}
function boundaryTrace(h) {
  const trace = [];
  const wrap = (owner, name, classify) => {
    const original = owner[name];
    assert.equal(typeof original, 'function', name);
    owner[name] = (...args) => {
      const label = classify ? classify(args) : name;
      trace.push(label);
      return original.apply(owner, args);
    };
  };
  for (const name of ['spawn', 'spawnSync', 'fetch', 'connectCdp', 'collectLiveIsolation', 'getFreePort', 'isPortListening', 'mkdtemp', 'stopProcess']) {
    wrap(h.deps, name, null);
  }
  return trace;
}

async function runCase(name, options) {
  const h = buildOrchestrationHarness(options);
  const { deps, opts, vfs, actions, outDir } = h;
  assert(deps.syntheticMode && deps.fsOps === vfs && vfs._files instanceof Map);
  for (const f of ['spawn', 'spawnSync', 'stopProcess', 'fetch', 'connectCdp', 'collectLiveIsolation', 'getFreePort', 'isPortListening', 'mkdtemp']) assert.equal(typeof deps[f], 'function');
  delete deps.verifyKitIntegrity;
  delete deps.verifyTgzOnDisk;
  const read = (f) => JSON.parse(vfs.readFileSync(f, 'utf8'));
  let injections = 0;
  const injectionKinds = [];
  if (name === 'outer-null') {
    const input = opts['isolation-evidence'];
    const ev = read(input);
    vfs.writeFileSync(path.join(path.dirname(input), 'outer-isolation-evidence.json'), 'null');
    ev.outerEvidence.sha256 = sha('null');
    vfs.writeFileSync(input, JSON.stringify(ev));
    injections += 1; injectionKinds.push('outer-artifact-replaced-with-json-null-same-digest');
  }
  const rawWrite = vfs.writeFileSync.bind(vfs);
  vfs.writeFileSync = (p, data, ...args) => {
    if (name === 'other-package-lock' && path.basename(p) === 'pnpm-lock.yaml') {
      const sri = /integrity: (sha512-[^,]+)/.exec(data)[1];
      data = ['importers:', '  .:', '    dependencies:', "      '@wingsky-1/dsh-notifier':", '        specifier: 0.2.13', '        version: 0.2.13', '      other:', '        specifier: file:./other.tgz', '        version: file:./other.tgz', 'packages:', "  'other@file:./other.tgz':", `    resolution: {integrity: ${sri}, tarball: file:./other.tgz}`].join('\n');
      injections += 1; injectionKinds.push('other-package-only-lock-with-file-and-sri');
    }
    if (name === 'no-tool-result' && path.basename(p) === 'mock-llm.jsonl' && String(data).includes('answer-verification')) {
      data = String(data).trim().split('\n').map((l) => { const e = JSON.parse(l); delete e.rawToolContent; return JSON.stringify(e); }).join('\n') + '\n';
      injections += 1; injectionKinds.push('remove-rawToolContent-from-actual-model-verification-record');
    }
    return rawWrite(p, data, ...args);
  };
  const origConnect = deps.connectCdp;
  let cdpConnects = 0;
  deps.connectCdp = async (...args) => {
    const c = await origConnect(...args);
    const bootNo = ++cdpConnects;
    const origEval = c.evalPage.bind(c);
    let evalCount = 0;
    c.evalPage = async (fn, ...a) => {
      evalCount += 1;
      const kind = classifyEval(fn);
      inc(boundary.cdpEvalByKind, kind);
      inc(boundary.cdpEvalByBootAndKind, `boot${bootNo}:${kind}`);
      const res = await origEval(fn, ...a);
      if (name === 'preseeded' && kind === 'continuationMarkerProbe' && injections === 0) {
        injections += 1; injectionKinds.push('pre-seed-R15_VERIFIED-marker-before-B-answer-submit');
        return true;
      }
      if (a[0]?.p === '/api/dsh-notifier/history' && Array.isArray(res?.json?.records)) {
        const records = res.json.records;
        if (name === 'restart-drift' && bootNo === 2 && records.length) {
          records[0].title = 'Changed'; injections += 1; injectionKinds.push('mutate-one-history-field-after-restart');
        }
        if (name === 'r14-zh') {
          const sawAsk = records.some((r) => r.kind === 'ask' && r.title === 'DSH：等待审批' && r.message === '任务「MultiSessA」等待审批（工具「r15_noop_guarded」）\n理由：R15-MULTI-A-REASON\n请到 DSH 界面确认或拒绝');
          const sawQuestion = records.some((r) => r.kind === 'question' && r.title === 'DSH：向你提问' && r.message === '任务「MultiSessB」需要你回答\n问题：R15-MULTI-B-QUESTION\n请到 DSH 界面回答');
          if ((sawAsk || sawQuestion) && injections === 0) {
            injections += 1;
            injectionKinds.push(sawAsk && sawQuestion ? 'fixture-native-real-rc4-zh-approval-and-question-records' : sawAsk ? 'fixture-native-real-rc4-zh-approval-record' : 'fixture-native-real-rc4-zh-question-record');
          }
        }
      }
      return res;
    };
    const origSend = c.send.bind(c);
    c.send = async (method, params) => { inc(boundary.cdpSendByMethod, method); return origSend(method, params); };
    return c;
  };
  const boundary = {
    spawnByMode: {}, spawnSyncByMode: {}, fetchByPath: {}, cdpConnect: 0,
    cdpEvalByKind: {}, cdpEvalByBootAndKind: {}, cdpSendByMethod: {},
    collectLiveIsolation: 0, stopProcess: 0, getFreePort: 0, isPortListening: 0, mkdtemp: 0,
  };
  const count = (bucket, key) => inc(bucket, key || 'unknown');
  const origSpawn = deps.spawn;
  deps.spawn = (...args) => { count(boundary.spawnByMode, args[2]?.env?.R15_MODE || 'other'); return origSpawn(...args); };
  const origSpawnSync = deps.spawnSync;
  deps.spawnSync = (...args) => { count(boundary.spawnSyncByMode, args[2]?.env?.R15_MODE || 'other'); return origSpawnSync(...args); };
  const origFetch = deps.fetch;
  deps.fetch = (...args) => {
    let key = 'unparsed';
    try { const u = new URL(String(args[0])); key = `${u.hostname}:${u.pathname}`; } catch {}
    count(boundary.fetchByPath, key);
    return origFetch(...args);
  };
  const origCollect = deps.collectLiveIsolation;
  deps.collectLiveIsolation = (...args) => { boundary.collectLiveIsolation += 1; return origCollect(...args); };
  const origStop = deps.stopProcess;
  deps.stopProcess = (...args) => { boundary.stopProcess += 1; return origStop(...args); };
  const origPort = deps.getFreePort;
  deps.getFreePort = (...args) => { boundary.getFreePort += 1; return origPort(...args); };
  const origListen = deps.isPortListening;
  deps.isPortListening = (...args) => { boundary.isPortListening += 1; return origListen(...args); };
  const origMkdtemp = deps.mkdtemp;
  deps.mkdtemp = (...args) => { boundary.mkdtemp += 1; return origMkdtemp(...args); };
  const origConnectWrapped = deps.connectCdp;
  deps.connectCdp = async (...args) => { boundary.cdpConnect += 1; return origConnectWrapped(...args); };
  // The harness itself calls cdp.connect only via injected deps; trace is reconstructed from counters, not actions.
  const rc = await O.executeRunCommand(opts, deps);
  boundary.cdpConnect = cdpConnects;
  const summary = vfs.existsSync(path.join(outDir, 'results-summary.json')) ? read(path.join(outDir, 'results-summary.json')) : null;
  const meta = vfs.existsSync(path.join(outDir, 'meta.json')) ? read(path.join(outDir, 'meta.json')) : null;
  const row = {
    name, kind: 'orchestration', expectedExit: null, exitCode: rc,
    abortedStage: meta?.abortedStage ?? null,
    abortedReason: meta?.abortedReason ?? null,
    injectionHit: name === 'control' ? null : injections > 0 || ['isolation-control', 'restart-control', 'forced-stop'].includes(name),
    injectionCount: name === 'control' ? 0 : ['isolation-control', 'restart-control', 'forced-stop'].includes(name) ? Math.max(1, injections) : injections,
    injections: name === 'isolation-control' ? ['harness-failPreStartLive'] : name === 'restart-control' ? ['harness-corruptConfigAfterRestart'] : name === 'forced-stop' ? ['harness-forceKillOnRestart-graceful-shutdown-refused'] : [...new Set(injectionKinds)],
    boundaryCounts: boundary,
    workflowActionCounts: actions.reduce((o, a) => { o[a.step] = (o[a.step] || 0) + 1; return o; }, {}),
    lastRecordedAction: actions.length ? actions.at(-1).step : null,
    businessPassCount: summary?.counts?.PASS ?? null,
    businessOverallPassed: summary?.overallPassed ?? null,
    failures: summary ? summary.results.filter((r) => r.status !== 'PASS').flatMap((r) => r.errors).slice(0, 8) : [],
  };
  rows.push(row);
  return h;
}

function reviewCases(h) {
  const { vfs, outDir } = h;
  const read = (f) => vfs.readFileSync(path.join(outDir, f));
  const write = (f, value) => vfs.writeFileSync(path.join(outDir, f), value);
  const original = new Map(vfs._files);
  function review(name, change, category) {
    vfs._files.clear();
    for (const [f, buf] of original) vfs._files.set(f, buf);
    const edit = (p, fn) => { const v = JSON.parse(read(p)); fn(v); write(p, JSON.stringify(v)); };
    const obs = (id, fn) => edit('evidence/observations.json', (v) => fn(v[id]));
    change(edit, obs);
    const changedFiles = [...original].filter(([f, b]) => !vfs._files.get(f).equals(b)).map(([f]) => path.relative(outDir, f).replace(/\\/g, '/'));
    writeManifest(outDir, 'SHA256SUMS.txt', [], vfs);
    const v = E.verifyResultDirectory(outDir, { fsOps: vfs });
    const row = {
      name, kind: 'review', category, injectionHit: name === 'clean-synthetic' ? null : changedFiles.length > 0, injectionCount: name === 'clean-synthetic' ? 0 : changedFiles.length,
      changedFiles,
      directoryIntegrityOk: v.directoryIntegrity.ok,
      internalConsistencyOk: v.internalConsistency.ok,
      businessOverallPassed: v.businessEvaluation.overallPassed,
      passCount: v.businessEvaluation.counts.PASS,
      formalExit: v.exitCode,
      externalProvenanceOk: v.externalProvenance.ok,
      businessFailureReasons: v.businessEvaluation.failed.flatMap((x) => x.errors).map(String),
      reasons: [...v.internalConsistency.errors, ...v.businessEvaluation.failed.flatMap((x) => x.errors)].map(String),
    };
    rows.push(row);
    return row;
  }
  review('clean-synthetic', () => {}, 'control');
  review('nonzero-install', (edit) => edit('evidence/commands-and-exit-codes.json', (v) => { v.find((x) => x.step === 'official-install').exitCode = 1; }), 'control');
  review('card-only-stale', (_, obs) => obs('HIST-03', (o) => { o.channelDom = { matchCount: 1, dotTone: 'ok', statusText: '最近投递成功', failBadgeVisible: false }; }), 'control');
  review('disabled-target', (_, obs) => obs('HIST-03', (o) => { o.savedChannels.find((c) => c.type === 'webhook').enabled = false; }), 'precondition');
  review('no-hold-capture', (_, obs) => obs('HIST-01', (o) => { delete o.pageFetchesAfterHold; }), 'missed-check');
  review('unrelated-sse', (_, obs) => obs('HIST-01', (o) => { Object.assign(o.sseFramesAtSample[0].data, { title: 'Other task', body: 'Other event', message: 'Other event' }); }), 'missed-check');
  review('stale-status', (_, obs) => obs('HIST-03', (o) => { const s = o.statusApi.channels[o.targetChannelId]; s.lastTs = o.t0Ms - 60000; s.lastError = { code: 'reasonWebhookRequestFailed' }; }), 'missed-check');
  review('dom-before-receiver', (_, obs) => obs('HIST-02', (o) => { o.archiveObservedRelMs = [400]; o.autoDomVisibleRelMs = [500]; }), 'missed-check');
  review('wrong-recovery', (_, obs) => obs('B3-03b', (o) => { const r = o.pageFetchesAtSample.find((f) => f.status === 200 && f.recordsSnapshot)?.recordsSnapshot.at(-1); assert(r); r.title = 'Other task'; }), 'missed-check');
  review('missing-marker-times', (_, obs) => obs('MULTI-02', (o) => { delete o.toolResultReceivedAtMs; delete o.markerEmittedAtMs; }), 'missed-check');
  review('different-call', (_, obs) => obs('MULTI-02', (o) => { o.questionCallId = 'other-call'; }), 'missed-check');
  review('one-shot-reused', () => { const buf = read('screenshots/HIST-01-auto.png'); for (const f of JSON.parse(read('meta.json')).screenshots) write(f, buf); }, 'missed-check');
  review('one-port-only', (edit) => edit('evidence/cleanup.json', (c) => { assert.equal(c.portChecks.length, 4); c.portChecks.length = 1; }), 'missed-check');
  review('contradictory-matrix', () => write('matrix.tsv', read('matrix.tsv').toString().replace('HIST-01\tPASS', 'HIST-01\tBLOCKED\tmissing\nHIST-01\tPASS')), 'missed-check');
}

const expectations = {
  'control': (r) => [['exit', r.exitCode, 0], ['pass', r.businessPassCount, 16], ['cdpConnects', r.boundaryCounts.cdpConnect, 2], ['optionClick', r.boundaryCounts.cdpEvalByKind.submitOptionClick, 1], ['confirmClick', r.boundaryCounts.cdpEvalByKind.submitConfirmClick, 1], ['allowClick', r.boundaryCounts.cdpEvalByKind.allowOnceClick, 1], ['boot2SendClicks', r.boundaryCounts.cdpEvalByBootAndKind['boot2:globalSendTestClick'], 1]],
  'isolation-control': (r) => [['exit', r.exitCode, 3], ['cdpConnects', r.boundaryCounts.cdpConnect, 0], ['cdpEvals', Object.values(r.boundaryCounts.cdpEvalByKind).reduce((a, b) => a + b, 0), 0], ['boundaryCalls', Object.keys(r.boundaryCounts.cdpEvalByBootAndKind).length, 0]],
  'restart-control': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'post-restart-audit-failed'], ['pass', r.businessPassCount, 15], ['overall', r.businessOverallPassed, false], ['cdpConnects', r.boundaryCounts.cdpConnect, 2], ['boot2SendClicks', r.boundaryCounts.cdpEvalByBootAndKind['boot2:globalSendTestClick'] ?? 0, 0], ['optionClick', r.boundaryCounts.cdpEvalByKind.submitOptionClick, 1], ['allowClick', r.boundaryCounts.cdpEvalByKind.allowOnceClick, 1], ['reason:configChanged', r.failures.includes('config-changed-after-restart'), true]],
  'outer-null': (r) => [['exit', r.exitCode, 3], ['cdpConnects', r.boundaryCounts.cdpConnect, 0], ['outerGateInvoked', r.boundaryCounts.collectLiveIsolation, 1], ['failures', r.failures.length, 0]],
  'other-package-lock': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'pre-launch-install-audit'], ['pass', r.businessPassCount, 0], ['cdpConnects', r.boundaryCounts.cdpConnect, 0], ['reasonText', /^PRE-LAUNCH INSTALL AUDIT FAILED/.test(r.abortedReason || ''), true]],
  'restart-drift': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'post-restart-audit-failed'], ['pass', r.businessPassCount, 15], ['overall', r.businessOverallPassed, false], ['cdpConnects', r.boundaryCounts.cdpConnect, 2], ['boot2SendClicks', r.boundaryCounts.cdpEvalByBootAndKind['boot2:globalSendTestClick'] ?? 0, 0], ['reason:historyDrift', r.failures.includes('history-content-or-order-changed-after-restart'), true]],
  'forced-stop': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'forced-or-unclean-shutdown'], ['pass', r.businessPassCount, 15], ['overall', r.businessOverallPassed, false], ['cdpConnects', r.boundaryCounts.cdpConnect, 1], ['secondBootCalls', Object.keys(r.boundaryCounts.cdpEvalByBootAndKind).filter((k) => k.startsWith('boot2:')).length, 0], ['reason:forceKill', r.failures.includes('shutdown-used-force-kill'), true]],
  'preseeded': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'multi-continuation-marker-preseeded'], ['pass', r.businessPassCount, 11], ['overall', r.businessOverallPassed, false], ['cdpConnects', r.boundaryCounts.cdpConnect, 1], ['optionClicks', r.boundaryCounts.cdpEvalByKind.submitOptionClick ?? 0, 0], ['confirmClicks', r.boundaryCounts.cdpEvalByKind.submitConfirmClick ?? 0, 0], ['allowClicks', r.boundaryCounts.cdpEvalByKind.allowOnceClick ?? 0, 0], ['markerProbes', r.boundaryCounts.cdpEvalByKind.continuationMarkerProbe, 1]],
  'no-tool-result': (r) => [['exit', r.exitCode, 2], ['stage', r.abortedStage, 'multi-raw-tool-result-unverified'], ['pass', r.businessPassCount, 11], ['overall', r.businessOverallPassed, false], ['cdpConnects', r.boundaryCounts.cdpConnect, 1], ['optionClicks', r.boundaryCounts.cdpEvalByKind.submitOptionClick, 1], ['confirmClicks', r.boundaryCounts.cdpEvalByKind.submitConfirmClick, 1], ['allowClicks', r.boundaryCounts.cdpEvalByKind.allowOnceClick ?? 0, 0], ['markerProbes', r.boundaryCounts.cdpEvalByKind.continuationMarkerProbe, 2]],
  'r14-zh': (r) => [['exit', r.exitCode, 0], ['pass', r.businessPassCount, 16], ['overall', r.businessOverallPassed, true], ['cdpConnects', r.boundaryCounts.cdpConnect, 2], ['allowClicks', r.boundaryCounts.cdpEvalByKind.allowOnceClick, 1], ['boot2SendClicks', r.boundaryCounts.cdpEvalByBootAndKind['boot2:globalSendTestClick'], 1]],
  'clean-synthetic': (r) => [['formalExit', r.formalExit, 2], ['internalOk', r.internalConsistencyOk, true], ['pass', r.passCount, 16], ['overall', r.businessOverallPassed, true], ['reasons', r.reasons.length, 0], ['externalProvenanceOk', r.externalProvenanceOk, false]],
  'nonzero-install': (r) => [['formalExit', r.formalExit, 2], ['internalOk', r.internalConsistencyOk, false], ['pass', r.passCount, 16], ['target', r.reasons.includes('command-exit-nonzero:official-install:1'), true]],
  'card-only-stale': (r) => [['formalExit', r.formalExit, 1], ['internalOk', r.internalConsistencyOk, false], ['pass', r.passCount, 15], ['overall', r.businessOverallPassed, false], ['target:card', r.reasons.some((x) => /^channel-(dot-tone-wrong|fail-badge-missing|status-text-missing-fail)/.test(x)), true]],
  'disabled-target': (r) => [
    ['formalExit', r.formalExit, 1],
    ['internalOk', r.internalConsistencyOk, false],
    ['pass', r.passCount, 15],
    ['overall', r.businessOverallPassed, false],
    // Exact business failures for the one disabled webhook draft, not merely a nonzero exit.
    ['target:effectiveConfig', JSON.stringify(r.businessFailureReasons), JSON.stringify([
      'effective-config-at-send:0:webhook-target-or-draft-mismatch',
      'saved-draft-target-not-enabled:webhook:wh-fail!=null',
    ])],
  ],
  'no-hold-capture': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.includes('missing-page-fetches-after-hold'), true]],
  'unrelated-sse': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.includes('sse-test-payload-mismatch'), true]],
  'stale-status': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.some((x) => x.startsWith('status-api-lastTs-stale-or-unbounded')) && r.reasons.includes('status-api-lastError-mismatch-latest-delivery'), true]],
  'dom-before-receiver': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target:archive', r.reasons.includes('archive-observed-before-receiver-terminal:0'), true], ['target:dom', r.reasons.includes('auto-dom-visible-before-receiver-terminal:0'), true]],
  'wrong-recovery': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.includes('fault-injection-miss:first-recovery-snapshot-not-final-record'), true]],
  'missing-marker-times': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.includes('question-outcome-ts-not-raw-tool-result-receipt') && r.reasons.includes('model-verification-ts-not-raw-marker-emission') && r.reasons.includes('missing-raw-tool-result-or-marker-timestamps'), true]],
  'different-call': (r) => [['formalExit', r.formalExit, 1], ['pass', r.passCount, 15], ['target', r.reasons.includes('question-outcome-call-id-mismatch') && r.reasons.includes('model-verification-call-id-tag-mismatch'), true]],
  'one-shot-reused': (r) => [['formalExit', r.formalExit, 2], ['internalOk', r.internalConsistencyOk, false], ['target:length', r.reasons.includes('screenshot-capture-length-mismatch:screenshots/HIST-02-auto.png'), true], ['target:bytes', r.reasons.includes('screenshot-capture-bytes-mismatch:screenshots/HIST-02-auto.png'), true]],
  'one-port-only': (r) => [['formalExit', r.formalExit, 1], ['internalOk', r.internalConsistencyOk, false], ['target', r.reasons.some((x) => x.startsWith('cleanup-port-check-set-mismatch:')), true]],
  'contradictory-matrix': (r) => [['formalExit', r.formalExit, 2], ['internalOk', r.internalConsistencyOk, false], ['target', r.reasons.includes('matrix-duplicate-id:HIST-01') && r.reasons.includes('matrix-ids-missing-unknown-or-out-of-order'), true]],
};
function validateExpectations() {
  assert.equal(rows.length, 24);
  assert.equal(new Set(rows.map((r) => r.name)).size, 24);
  for (const row of rows) {
    const errs = [];
    if (!expectations[row.name]) errs.push('no-expectation-registered');
    else for (const [label, actual, expected] of expectations[row.name](row)) if (actual !== expected) errs.push(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    const mustInject = row.name !== 'control' && row.name !== 'clean-synthetic';
    if (row.injectionHit !== (mustInject ? true : null)) errs.push(`injectionHit: expected ${mustInject ? true : 'null(clean)'}, got ${JSON.stringify(row.injectionHit)}`);
    if (mustInject && !(row.injectionCount > 0)) errs.push('injectionCount must be > 0');
    if (row.kind === 'review' && row.externalProvenanceOk !== false) errs.push('synthetic review must remain marked externalProvenanceOk=false');
    row.expectationsPassed = errs.length === 0;
    row.expectationErrors = errs;
    for (const e of errs) violations.push(`${row.name}: ${e}`);
  }
}

(async () => {
  const control = await runCase('control', {});
  await runCase('isolation-control', { failPreStartLive: true });
  await runCase('restart-control', { corruptConfigAfterRestart: true });
  await runCase('outer-null', {});
  await runCase('other-package-lock', {});
  await runCase('restart-drift', {});
  await runCase('forced-stop', { forceKillOnRestart: true });
  await runCase('preseeded', {});
  await runCase('no-tool-result', {});
  await runCase('r14-zh', {});
  reviewCases(control);
  validateExpectations();
  const output = {
    schemaVersion: 1,
    compatAdapter: {
      name: 'r15a4-independent-replay.r15-tools41.cjs',
      kit: 'r15-tools41',
      originalCases: 24,
      originalPassedOnNewKit: 23,
      adaptedCases: ['disabled-target'],
      adaptation: 'r15-tools41 emits effective-config-at-send / saved-draft-target-not-enabled; original disabled-target reason name is no longer emitted',
      sourceReplay: 'research/notifier/round-15/windows/r15-tools/r15a4-independent-replay.cjs (historical, untouched)',
    },
    total: rows.length,
    matched: rows.filter((r) => r.expectationsPassed).length,
    mismatches: rows.filter((r) => !r.expectationsPassed).length,
    violations,
    rows,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
  process.exitCode = violations.length === 0 ? 0 : 1;
})().catch((err) => { console.error(err); process.exitCode = 2; });
